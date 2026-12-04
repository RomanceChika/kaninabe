/**
 * **トリガの本文は advisory lock を取らない**(点検 D25s3-4・調整役の決め 11-09 02:53Z。`trigger-advisory-parity.test.ts` が実 DB のトリガ関数の
 * 全部に当てる。純関数)。
 *
 * 発火の順は書いた順・行の順に従うので、トリガの中の鍵は、発火ごとに違う順で取られて輪を作る(相手の端の行ごとの鍵が害のない更新どうしで
 * 40P01 になった。点検 D25s-1 → D25s2-1)。掴む順の見張り lock-order-parity の軸 8(行ごとの鍵)を外した後は、手書きのトリガに鍵を足しても
 * 誰も止めなかった。そこで**生成物も手書きも**、トリガの本文に `pg_advisory_*` があれば赤にする。例外は閉じた表の行だけで、行には理由と
 * 試験の ID(表 → 不変条件の登録簿。その表の data_table の md の test_cases で spec_ids にその不変条件を持つもの)が要る。
 *
 * **受け入れの条件は掴む順の閉包で確かめる**(点検 D25s4-1)。以前の理由「行を掴んだ後には取らない」は成り立たなかった —— 書き込んだ行を
 * 持ったままコミット時に鍵を取るのはどの取引も同じで、同じ取引で積まれた遅延の相手の端が鍵の後に行を掴むと、行を持って鍵を待つ相手と輪になり、
 * 2 つの受け入れた鍵を逆の順に取る 2 本も輪になった(点検の台本 round4/h2・h4 で 40P01)。輪にならない本当の条件は「**鍵を持った取引は、その後に
 * 新しい行も別の鍵も待たない**」で、行の受け入れは api の関数の全部の閉包(`lock-order.ts` の `readLocks`)でこれを機械に確かめる
 * ({@link acceptedKeyProblems})。理由の自由文だけでは通さない。RPC の外の直の書き込み(service_role の DML)は閉包の外で、掴む順の見張りと同じ境界である。
 *
 * **呼んだ関数の中も見る**(点検 D25s4-3)。本文が名指す関数(実 DB の組み込みでない関数。呼び手が名前 → 定義の写しを渡す)の本文を閉包まで辿り、
 * どこかで鍵を取れば赤にする。動的 SQL(`execute`)と鎖の上限を越えた呼び出しは鍵を読めないので赤に倒す(隔離の門の側が
 * 組み込みでない関数の呼び出しを行の外を読むと読むのと揃える)。
 */

import 'server-only';
import { dataTableParityAccepts } from '@/domain/generated/data-table-expectations';
import { bodyOf } from './isolation-gate';
import { readForms } from './lock-order-forms';
import { grabsAfterAdvisory } from './lock-order-judge';
import { splitStatements, stripComments } from './lock-order-sql';
import type { LockReading } from './lock-order-types';
import { maskStrings, statementsOf } from './plpgsql-strings';
import { acceptEvidenceProblems, type AcceptEvidence, type AcceptRegistries, type TriggerFunction } from './trigger-accept-rows';

/**
 * advisory lock を受け入れる 1 行。理由はなぜトリガの中で鍵を取ってよいか(鍵が 1 つで、発火の順に依らないこと)。表・不変条件・試験の ID の
 * 照らしは `trigger-accept-rows.ts`(関数を付けた表・その表の集約の不変条件・試験の登録簿。点検 D25s4-4)。
 */
export type AdvisoryTriggerAccept = AcceptEvidence;

/**
 * 受け入れの閉じた表(関数名の順)。**正は表の data_table の `parity_accepts`(`check: trigger_advisory`)**で、ここは生成物を読むだけである
 * (点検 26 回目 A26-1: 製品の関数名を文字列で持つと、題材の通し実行でこの突合ごと外れた)。
 */
export const ADVISORY_TRIGGER_ACCEPTS: readonly AdvisoryTriggerAccept[] = dataTableParityAccepts.triggerAdvisory;

/** advisory lock の関数(取る・試す・外す。共有も)。 */
const ADVISORY_CALL = /\bpg_(?:try_)?advisory_[a-z_]*\s*\(/;

/** 関数の呼び出し(`[{スキーマ}.]{名前}(`)。 */
const CALL = /\b(?:([a-z_][a-z0-9_]*)\s*\.\s*)?([a-z_][a-z0-9_]*)\s*\(/g;

/** 動的 SQL(本文の字面から鍵を読めない)。 */
const DYNAMIC_SQL = /\bexecute\b/;

/** 呼び出しの鎖の上限(越えたら鍵を読めないとする)。 */
const MAX_CALL_DEPTH = 8;

/** 本文が鍵に届くか(届くなら、届いた呼び出しの道)。 */
export type AdvisoryReach = { readonly kind: 'none' } | { readonly kind: 'lock' | 'unreadable'; readonly path: readonly string[] };

/** 呼び出しの先の定義(`{スキーマ}.{名前}` と `{名前}` の両方の鍵で引く。同じ名前の多重定義は全部)。 */
export type CalleeDefinitions = ReadonlyMap<string, readonly string[]>;

/** 呼び出しの先が無い(本文の直だけを読む)。 */
const NO_CALLEES: CalleeDefinitions = new Map();

/**
 * 本文が advisory lock に届くか(注釈と文字列の中は見ない。呼んだ関数の本文を閉包まで辿る。点検 D25s4-3)。
 *
 * @param definition - 関数の定義(`pg_get_functiondef`)
 * @param callees - 呼び出しの先の定義(実 DB の組み込みでない関数。無い名前は組み込みとして辿らない)
 * @param path - ここまでの呼び出しの道(再帰の内側だけが渡す)
 * @returns 届かない・届く・読めない(動的 SQL か鎖の上限)
 */
export function advisoryReach(definition: string, callees: CalleeDefinitions = NO_CALLEES, path: readonly string[] = []): AdvisoryReach {
  // 引用符つきの識別子(`"pg_advisory_xact_lock"(…)`・`pg_catalog."pg_advisory_lock"`)も同じ名前として読む(点検 fix26 D26-2 の洗い出し: 字面の形で数える読み手が引用符の形を 0 と数えた)。
  const statements = statementsOf(bodyOf(definition)).map((statement) => maskStrings(statement).replaceAll('"', '').toLowerCase());
  if (statements.some((statement) => ADVISORY_CALL.test(statement))) return { kind: 'lock', path };
  if (statements.some((statement) => DYNAMIC_SQL.test(statement))) return { kind: 'unreadable', path: [...path, '動的 SQL(execute)'] };
  for (const statement of statements) {
    for (const call of statement.matchAll(CALL)) {
      const name = call[1] === undefined ? (call[2] ?? '') : `${call[1]}.${call[2] ?? ''}`;
      if (path.includes(name)) continue;
      for (const callee of callees.get(name) ?? []) {
        if (path.length >= MAX_CALL_DEPTH) return { kind: 'unreadable', path: [...path, name, `鎖が ${String(MAX_CALL_DEPTH)} 段を越えた`] };
        const reach = advisoryReach(callee, callees, [...path, name]);
        if (reach.kind !== 'none') return reach;
      }
    }
  }
  return { kind: 'none' };
}

/**
 * 本文が advisory lock を取るか(呼んだ関数の中も。鍵を読めない本文も取るとみなす)。
 *
 * @param definition - 関数の定義(`pg_get_functiondef`)
 * @param callees - 呼び出しの先の定義
 * @returns 取る(か読めない)なら true
 */
export function takesAdvisoryLock(definition: string, callees: CalleeDefinitions = NO_CALLEES): boolean {
  return advisoryReach(definition, callees).kind !== 'none';
}

/** 届いた道の説明。 */
function reachText(reach: AdvisoryReach): string {
  if (reach.kind === 'none' || reach.path.length === 0) return '';
  return `(呼び出し ${reach.path.join(' → ')} の中)`;
}

/**
 * advisory lock と受け入れの食い違い。
 *
 * @param functions - 実 DB のトリガ関数(名前と定義と、関数を付けた表)
 * @param accepts - 受け入れの表
 * @param registries - 試験の登録簿と表の集約の不変条件(生成物 `dataTableInvariantTestCaseIds`・`dataTableOwnInvariants`)
 * @param callees - 呼び出しの先の定義(実 DB の組み込みでない関数。既定は無し = 本文の直だけ)
 * @returns 食い違いの文面(無ければ空)
 */
export function advisoryTriggerProblems(
  functions: readonly TriggerFunction[],
  accepts: readonly AdvisoryTriggerAccept[],
  registries: AcceptRegistries,
  callees: CalleeDefinitions = NO_CALLEES,
): string[] {
  const reaches = new Map(functions.map((fn) => [fn.name, advisoryReach(fn.body, callees)] as const));
  const locking = new Set([...reaches].filter(([, reach]) => reach.kind !== 'none').map(([name]) => name));
  const accepted = new Set(accepts.map((accept) => accept.function));
  const problems = [...reaches]
    .filter(([name, reach]) => reach.kind !== 'none' && !accepted.has(name))
    .map(([name, reach]) =>
      reach.kind === 'unreadable'
        ? `[鍵を読めないトリガ] ${name} —— 本文か呼んだ関数の鍵を字面で読めません(${reach.path.join(' → ')}。動的 SQL をやめるか、呼び出しの鎖を短くする)`
        : `[トリガの中の advisory lock] ${name}${reachText(reach)} —— トリガの本文が pg_advisory_* を呼びます(発火ごとの順で輪を作る。行の掴みで直列化するか、理由と試験の ID つきで受け入れの表に名指す)`,
    );
  for (const accept of accepts) {
    if (!locking.has(accept.function)) problems.push(`[要らなくなった受け入れ] ${accept.function} —— トリガの本文が advisory lock を取らないか、実 DB に無い(行を消す)`);
    problems.push(...acceptEvidenceProblems(accept, functions.find((candidate) => candidate.name === accept.function), registries));
  }
  return problems.sort();
}

/** api の関数 1 つの掴む順の閉包(名前と `readLocks` の読み)。 */
export interface ClosureReading {
  readonly name: string;
  readonly reading: LockReading;
}

/**
 * 本文の直で取る advisory lock の鍵(鍵の接頭辞。掴む順の読み `lock-order-forms.ts` と同じ読み方。重なりは 1 つ)。
 *
 * @param definition - 関数の定義
 * @returns 鍵の並び(出てくる順・重なりなし)
 */
export function advisoryKeysOf(definition: string): readonly string[] {
  const keys = splitStatements(stripComments(bodyOf(definition)).toLowerCase()).flatMap((statement) =>
    readForms(statement).forms.flatMap((form) => (form.kind === 'advisory' ? [form.key] : [])),
  );
  return [...new Set(keys)];
}

/**
 * 受け入れた鍵の条件を、api の関数の全部の掴む順の閉包で確かめる(点検 D25s4-1)。どれか 1 つでも破れれば赤。
 *
 * 1. 受け入れた関数は、本文の直で**ちょうど 1 つ**の鍵を取り、その鍵は宣言の鍵である(閉包が読める)。
 * 2. その鍵は、api の関数の**どれかの閉包に現れる**(現れなければ、条件を確かめる取引が無い)。
 * 3. 鍵が現れる閉包では、鍵の後に**新しい行の掴み**(鍵より前の先掴みが覆わない行。読み方は掴む順の軸 5 と同じ `grabsAfterAdvisory`)も、
 *    **別の鍵**(受け入れた鍵なら `[受け入れた鍵の重なり]`)も無い。
 *
 * 3 が成り立てば、鍵を持った取引は誰も待たないので、行を持って鍵を待つ相手(書き込んだ行を持ってコミット時に鍵を取る取引 = どの取引も)と輪にならない。
 *
 * @param accepts - 受け入れの表
 * @param functions - 実 DB のトリガ関数(受け入れた関数の本文から鍵を読む)
 * @param readings - api の関数の全部の閉包(`readLocks` に実 DB のカタログを渡した読み)
 * @param declared - 宣言の鍵(`advisoryLockKeys`)
 * @returns 食い違いの文面(無ければ空)
 */
export function acceptedKeyProblems(
  accepts: readonly AdvisoryTriggerAccept[],
  functions: readonly TriggerFunction[],
  readings: readonly ClosureReading[],
  declared: ReadonlySet<string>,
): string[] {
  const problems: string[] = [];
  const keys = new Map<string, string>();
  for (const accept of accepts) {
    const fn = functions.find((candidate) => candidate.name === accept.function);
    if (fn === undefined) continue;
    const taken = advisoryKeysOf(fn.body);
    if (taken.length === 1 && taken[0] !== undefined) keys.set(accept.function, taken[0]);
    else problems.push(`[鍵が 1 つでない受け入れ] ${accept.function} —— 本文の直で取る鍵が ${String(taken.length)} 個です(受け入れは発火ごとに鍵 1 つの形だけ)`);
  }
  const accepted = new Set(keys.values());
  for (const [name, key] of keys) {
    if (!declared.has(key)) problems.push(`[宣言の無い鍵の受け入れ] ${name} —— 鍵「${key}」が宣言の鍵(lock-expectations の advisoryLockKeys)にありません(掴む順の閉包が読めない)`);
    const reaching = readings.filter((entry) => entry.reading.touches.some((touch) => touch.kind === 'advisory' && touch.table === key));
    if (reaching.length === 0) problems.push(`[閉包に現れない受け入れ] ${name} —— api の関数のどの閉包にも鍵「${key}」が現れません(受け入れの条件を確かめられない)`);
    for (const { name: caller, reading } of reaching) {
      const at = reading.touches.findIndex((touch) => touch.kind === 'advisory' && touch.table === key);
      const before = reading.touches.slice(0, at).filter((touch) => touch.kind === 'row');
      for (const touch of reading.touches.slice(at + 1)) {
        const where = touch.via === '' ? '' : `(${touch.via} の中)`;
        if (touch.kind === 'advisory' && touch.table !== key) {
          problems.push(
            accepted.has(touch.table)
              ? `[受け入れた鍵の重なり] ${name} —— ${caller} の取引が鍵「${key}」の後に、受け入れた鍵「${touch.table}」${where}を取ります(2 本が逆の順に取ると輪になる)`
              : `[鍵の後の掴み] ${name} —— ${caller} の取引が鍵「${key}」の後に鍵「${touch.table}」${where}を取ります(鍵を持ったまま別の鍵を待つ)`,
          );
        } else if (grabsAfterAdvisory(touch, before)) {
          problems.push(`[鍵の後の掴み] ${name} —— ${caller} の取引が鍵「${key}」の後に ${touch.table} の行${where}を新しく掴みます(鍵を持ったまま行を待つと、行を持って鍵を待つ相手と輪になる)`);
        }
      }
    }
  }
  return [...new Set(problems)].sort();
}
