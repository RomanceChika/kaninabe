/**
 * **掴む順の判定**(`lock-order.ts` が読んだ並びを裁く純関数)。仕様: ARCH-SP-BE-0001 §書き込み RPC の形。
 *
 * 見る軸は 7 つである。
 *
 * 1. **最初に触る位置**の順が表名のバイト順であること(先掴みの段がこれを満たす)。
 * 2. **格上げ**が無いこと(点検 19 回目 A19-1)。同じ表を、それまでより強く掴み直す(共有 → 排他)と、2 本の txn が共有を
 *    持ったまま互いの排他を待つ。順が正しくても単独で詰まりうるので、それだけで赤にする。先掴みをトリガの要求の強さに
 *    上げれば消える。
 * 3. **新しい掴み**が、それより前に掴んだどの表よりも後ろの名前であること。掴み済みとしてよいのは、本文の直の掴みなら先掴みした表を
 *    同じかより弱く掴むとき、**トリガ・連鎖の中の掴みなら、先掴みの文が掴んだ行の集合がその行(`{列}={値}` の等式の全部の and)を
 *    含み、その強さ以上で掴んだと言えるとき**だけである(以前は表の名前だけで外していたので、別の行・より強い掴みが素通りした。
 *    点検 20 回目 A20-2 までは等式の 1 つの一致で覆いと読み、絞った先掴みが素通りした。包含の本体は `lock-order-rowsets.ts`)。
 * 4. advisory lock の鍵が、鍵の接頭辞のバイト順に並ぶこと(点検 19 回目 O19-2。送信の上限の宣言の順と同じ規則)。
 * 5. advisory lock を取った後に、行を新しく掴まないこと(行の掴みは advisory lock より前に済ませる。ARCH-SP-BE-0001 §送信の上限)。
 * 6. 個人列を写すトリガ(`copies_from` の写し元が個人列)を発火させる本文は、写し元の行を共有以上で先に掴むこと(点検 19 回目 A19-3)。
 * 7. **同じ表の複数の行**を掴む文(1 行を id で名指さない `for update` / `for share` / `update` / `delete`・連鎖)は、`order by {別名}.id` の
 *    昇順で掴むか、それより前の**順序つきの掴み**に覆われること(点検 20 回目 A20-3。同じ表の行を 2 本が逆の順で掴み合わない)。
 *    覆いは行の集合の包含(前の順序つきの掴みの集合が、その文の行を含む)だけである(点検 21 回目 A21-3。以前は本文の直なら表の単位
 *    —— 先掴みの段にその表を順に掴む文が 1 つでもあれば —— で覆いと読み、別の行の集合を順序なしで掴む文を緑にした)。受け入れの口は
 *    持たない(点検 27 回目の決め。読みの外れを受け入れの閉じた表で埋めていたのは手書きの本文のためで、走査の母集合が生成物だけになって要らなくなった)。
 *    1 行の掴み(id か一意の索引の全部の列を、1 つの値と言い切れる形で名指す。形は閉じた表 `lock-order-single.ts` だけで、表の外の形 ——
 *    `->>` で派生の別名から取り出した値・`with ordinality` の列・宣言に無い名前など —— は複数の行と読む。点検 23 回目 A23-3)と
 *    待たない掴み(`skip locked` / `nowait`)は対象の外。
 *    文と文の間の行の順(先に掴んだ行と後で掴む別の行)は軸 8 が先掴みの段で見る。
 * 8. **先掴みの段で同じ表を掴む文は 1 つまで**(本文の直の掴み。畳んだ文を開いた枝は同じ文と数える。点検 fix26 6 回目 D26f-2・7 回目 D26g-1 / D26g-4)。
 *    同じ表の別の行を別の文で掴むと、文の順で行を掴み、2 行を 1 文で id の順に掴む別の txn と輪になる(強さを問わない —— 共有の 2 文の間に
 *    排他の 1 文が挟まると輪になる。D26f-1)。「後の文の行が前の文の行に含まれる」の分岐は持たない(文ごとに snapshot が違うので、同じ言葉
 *    = 同じ行とは言えない)。受け入れの口も持たない(読みの理由だけの受け入れが実在の 40P01 を開けた。D26g-1)。生成 RPC も手書きの本文も
 *    同じ表を 1 文に畳む(`… lmN where lmN.id in (… union …) order by lmN.id for {強い方} of lmN`)。
 */

import 'server-only';
import { createHash } from 'node:crypto';
import type { LockReading, Strength, Touch } from './lock-order';
import { covers } from './lock-order-rowsets';

/** 強さの順位(共有 < 排他)。 */
const RANK: Readonly<Record<Strength, number>> = { share: 0, update: 1 };

/** 触った位置の説明(トリガの中なら道を添える)。 */
function where(entry: Touch): string {
  return entry.via === '' ? '' : `(${entry.via} の中)`;
}

/**
 * 掴む順が表名のバイト順と一致し、格上げも advisory lock の後の行の掴みも無いか。
 *
 * @param reading - `readLocks` の結果
 * @returns 逆順・格上げ・読めないものの説明、順序どおりなら null
 */
export function inversion(reading: LockReading): string | null {
  return inversions(reading)[0] ?? null;
}

/**
 * 逆順の全部(軸ごとに、最初の 1 件で止めずに全部。点検 fix26 8 回目の後の決め 07:25Z)。並びは軸の順(読めない → 軸 1 → 2 → 3 → 4・5 → 6 → 7 → 8)。
 *
 * @param reading - `readLocks` の結果
 * @returns 逆順の説明の全部(無ければ空)
 */
export function inversions(reading: LockReading): readonly string[] {
  const rows = reading.touches.filter((entry) => entry.kind === 'row');
  return [
    ...(reading.unreadable.length > 0 ? [`読めない掴みがあります: ${reading.unreadable.join(' / ')}`] : []),
    ...firstTouchOrder(rows),
    ...upgrade(rows),
    ...lazyOrder(rows),
    ...advisoryOrder(reading.touches),
    ...copySources(reading, rows),
    ...rowOrder(rows),
    ...samePreLock(rows),
  ];
}

/**
 * 軸 8 で、先掴みの段で同じ表を前の文に続けて掴む後の文(本文の直の掴み。畳んだ文を開いた枝どうしは同じ文。点検 fix26 6 回目 D26f-2・7 回目 D26g-4)。
 *
 * @param reading - `readLocks` の結果
 * @returns 同じ表の 2 つ目以降の先掴みの文の触り(並びの順)
 */
export function sameTablePreLockNeeds(reading: LockReading): readonly Touch[] {
  const pre = reading.touches.filter((entry) => entry.kind === 'row' && entry.preAcquired && entry.via === '');
  return pre.filter((entry, index) => pre.slice(0, index).some((candidate) => candidate.table === entry.table && candidate.origin !== entry.origin));
}

/** 軸 8: 先掴みの段で同じ表を掴む文は 1 つまで(受け入れの口は持たない)。 */
function samePreLock(rows: readonly Touch[]): readonly string[] {
  return sameTablePreLockNeeds({ touches: rows, copyNeeds: [], unreadable: [] }).map((entry) => `先掴みの段で ${entry.table} を 2 文以上で掴んでいます(後の文 ${coverKey(entry) ?? '字面なし'}。同じ表の別の行を文の順で掴むと、2 行を 1 文で id の順に掴む相手と輪になる。1 文に id の順で畳む)`);
}

/** 軸 6: 個人列を写すトリガを発火させる本文は、写し元の行を共有以上で先に掴む(点検 19 回目 A19-3)。 */
function copySources(reading: LockReading, rows: readonly Touch[]): readonly string[] {
  const out: string[] = [];
  for (const need of reading.copyNeeds) {
    const wanted = need.needs;
    const held = wanted !== null && rows.some((entry) => entry.preAcquired && entry.table === need.fromTable && covers(entry.cover, wanted));
    if (!held) {
      out.push(`${need.via} が個人列を写す写し元 ${need.fromTable}${wanted === null ? '' : `(${wanted.join(' and ')})`} の行を、先掴みの段で掴んでいません(写しの作成と写し元の消去が 1 本ずつに並ばない。copies_from の写し元を共有で先に掴む)`);
    }
  }
  return out;
}

/** 軸 1: 各表を最初に触る位置の順。 */
function firstTouchOrder(rows: readonly Touch[]): readonly string[] {
  const out: string[] = [];
  const first = new Map<string, Touch>();
  for (const entry of rows) if (!first.has(entry.table)) first.set(entry.table, entry);
  const order = [...first.values()];
  for (let i = 1; i < order.length; i += 1) {
    const previous = order[i - 1];
    const current = order[i];
    if (previous !== undefined && current !== undefined && current.table < previous.table) {
      out.push(`${previous.table} を掴んだ後に ${current.table}${where(current)} を掴んでいます(バイト順なら逆)`);
    }
  }
  return out;
}

/** 軸 2: 格上げ(同じ表をそれまでより強く掴む)。 */
function upgrade(rows: readonly Touch[]): readonly string[] {
  const out: string[] = [];
  const strongest = new Map<string, Strength>();
  for (const entry of rows) {
    const before = strongest.get(entry.table);
    if (before !== undefined && RANK[entry.strength] > RANK[before]) {
      out.push(`${entry.table} を ${before} で掴んだ後に ${entry.strength}${where(entry)} で掴み直しています(格上げ。共有を持った 2 本が互いの排他を待つ。先掴みを強い方で取る)`);
    }
    if (before === undefined || RANK[entry.strength] > RANK[before]) strongest.set(entry.table, entry.strength);
  }
  return out;
}

/** 掴み済みとしてよいか(上の軸 3 の規則)。 */
function held(entry: Touch, rows: readonly Touch[]): boolean {
  if (entry.preAcquired) return true;
  const earlier = rows.filter((candidate) => candidate.preAcquired && candidate.table === entry.table && RANK[candidate.strength] >= RANK[entry.strength]);
  if (entry.via === '') return earlier.length > 0;
  return earlier.some((candidate) => covers(candidate.cover, entry.needs));
}

/**
 * 軸 7 の表の単位の覆いを受け入れる文の指紋(`{表}:{文の字面の sha256 の頭 12 桁}`。点検 22 回目 A22-3)。文の字面が 1 文字でも変われば
 * 指紋も変わるので、受け入れた文を直す・同じ表に別の文を足すと受け入れから外れて赤になる。
 *
 * @param entry - 触った位置(本文の直の掴み)
 * @returns 指紋(文の字面が無ければ null)
 */
export function coverKey(entry: Touch): string | null {
  if (entry.statement === undefined) return null;
  return `${entry.table}:${createHash('sha256').update(entry.statement).digest('hex').slice(0, 12)}`;
}

/** 軸 7 の対象の文の、前にある順序つきの同じ表の掴み(対象でなければ null)。 */
function coverCandidates(rows: readonly Touch[], index: number): readonly Touch[] | null {
  const entry = rows[index];
  if (entry === undefined || entry.ordered || entry.single || !entry.waits) return null;
  return rows.slice(0, index).filter((candidate) => candidate.ordered && candidate.table === entry.table && RANK[candidate.strength] >= RANK[entry.strength]);
}

/** 軸 7: 同じ表の複数の行を掴む文は、id の昇順で掴むか、順序つきの先掴みに覆われる(点検 20 回目 A20-3)。 */
function rowOrder(rows: readonly Touch[]): readonly string[] {
  const out: string[] = [];
  for (const [index, entry] of rows.entries()) {
    const before = coverCandidates(rows, index);
    if (before === null) continue;
    if (!before.some((candidate) => covers(candidate.cover, entry.needs))) {
      out.push(`${entry.table} の複数の行を順序なしで掴んでいます${where(entry)}(同じ表の行を 2 本が逆の順で掴み合う。order by {別名}.id で掴むか、順序つきの先掴みで覆う)`);
    }
  }
  return out;
}

/** 軸 3: 新しい掴みは、それより前に掴んだどの表よりも後ろの名前でなければならない(前に掴んだ表を持ったまま、前の名前の行を待たない)。 */
function lazyOrder(rows: readonly Touch[]): readonly string[] {
  return lazyOrderEntries(rows).map(({ entry, largest }) => `${largest.table} を掴んだ後に ${entry.table}${where(entry)} の行を新しく掴んでいます(先掴みがその行をその強さで掴んだと言えない。バイト順なら逆)`);
}

/** 軸 3 の破れの全部(新しい掴みと、それより前に掴んだ一番後ろの名前の表)。 */
function lazyOrderEntries(rows: readonly Touch[]): readonly { readonly entry: Touch; readonly largest: Touch }[] {
  const out: { entry: Touch; largest: Touch }[] = [];
  let largest: Touch | null = null;
  for (const entry of rows) {
    if (!held(entry, rows) && largest !== null && entry.table < largest.table) out.push({ entry, largest });
    if (largest === null || entry.table > largest.table) largest = entry;
  }
  return out;
}

/**
 * 軸 5 の本体: advisory lock の後の触りが**新しい行の掴み**か(鍵より前の先掴みが、その行をその強さで掴んだと言えない。鍵の後の先掴みの文も
 * 新しい掴み)。トリガの中の鍵の受け入れの条件(`trigger-advisory.ts` の `acceptedKeyProblems`。点検 D25s4-1)も同じ読みで裁く。
 *
 * @param entry - 鍵の後の触り
 * @param before - 鍵より前の行の触り
 * @returns 新しい行の掴みなら true(advisory lock 自身は false)
 */
export function grabsAfterAdvisory(entry: Touch, before: readonly Touch[]): boolean {
  return entry.kind === 'row' && (entry.preAcquired || !held(entry, before));
}

/** 軸 4・5: advisory lock の鍵の順と、その後の行の掴み(advisory lock より前の先掴みが覆う行だけを、後で掴んでよい)。 */
function advisoryOrder(touches: readonly Touch[]): readonly string[] {
  const out: string[] = [];
  let lastKey: string | null = null;
  let before: readonly Touch[] = [];
  for (const [index, entry] of touches.entries()) {
    if (entry.kind === 'advisory') {
      if (lastKey !== null && entry.table < lastKey) out.push(`advisory lock の鍵 ${lastKey} の後に ${entry.table}${where(entry)} を取っています(鍵の字面のバイト順なら逆)`);
      if (lastKey === null) before = touches.slice(0, index).filter((candidate) => candidate.kind === 'row');
      lastKey = entry.table;
      continue;
    }
    if (lastKey !== null && grabsAfterAdvisory(entry, before)) {
      out.push(`advisory lock(${lastKey})の後に ${entry.table}${where(entry)} の行を新しく掴んでいます(行の掴みは advisory lock より前に済ませる)`);
    }
  }
  return out;
}

/**
 * **判定の前提の見張り**(点検 20 回目の後 11-06 01:37Z): 判定が「作成の後に書き換わらない」と当てにする列(`SchemaFacts.fixedColumns`。
 * 宣言から決めた前提)を、カタログの関数が作成の後に書き換えていないこと。書き換える関数があれば、書き込みの確かめの等式を先掴みの
 * 時点の行に当てはめる推論(`guardFacts`)が崩れる —— 先掴みと書き込みの間に別の txn がその列を変えうる。
 *
 * @param fixed 表 → 書き換わらない列(スキーマなしの表名)
 * @param writers 関数の名前と、その関数が表(スキーマ付き)の列を作成の後に書き換えるか
 * @returns 破れの文面(無ければ空)
 */
export function premiseProblems(
  fixed: ReadonlyMap<string, ReadonlySet<string>>,
  writers: readonly { readonly name: string; readonly updates: (table: string, column: string) => boolean }[],
): readonly string[] {
  const problems: string[] = [];
  for (const [table, columns] of fixed) {
    for (const column of columns) {
      for (const writer of writers.filter((candidate) => candidate.updates(`public.${table}`, column))) {
        problems.push(
          `${writer.name}: ${table}.${column} を作成の後に書き換えます —— 掴む順の判定は宣言からこの列を「作成の後に書き換わらない」と読み、` +
            '書き込みの確かめの等式を先掴みの時点の行に当てはめています(書き換えるなら宣言にその書き込みを足して前提を外すか、関数から外す)',
        );
      }
    }
  }
  return problems;
}
