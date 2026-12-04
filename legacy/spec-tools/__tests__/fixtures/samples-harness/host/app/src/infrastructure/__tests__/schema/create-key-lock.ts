/**
 * **作成 RPC の冪等キーの行の掴み**の性質を本文から読む純粋関数(点検 26 回目 D26-1。create-key-lock-parity と create-resend-before-trigger が使う)。
 *
 * 性質: 本文の `insert into public.{表} … on conflict (id) do nothing` のそれぞれについて、
 *   1. その挿入の前に、同じ id の実在を見る再送の枝 `if exists (select 1 from public.{表} where id = p_id)` がある
 *   2. その枝の前に、**その表の `p_id` の行を掴む文**がある —— `perform 1 from … public.{表} {別名} … where … {別名}.id = p_id`
 *      (または `{別名}.id in (…, p_id, …)`)`… for {update | no key update | share | key share} of {別名};`。強さは問わない ——
 *      どの強さも削除の排他と衝突するので、消す txn のコミットを待つ(作る表 = 実行者の表なら共有で掴む。排他のまま挿入へ進むと
 *      外部キーの確かめが親に掛ける key share と輪になる。点検 fix26 2 回目 D26b-1)
 *
 * 掴みの文の字面は 1 つに決め打ちしない(実行者の表と同じなら `la.id in (p_actor_id, p_id)` の 1 文で掴む。点検 26 回目 D26-1 で
 * 1 つの字面だけを数えた見張りが、その形の掴みの欠けを見なかった)。代わりに「どの文が・どの別名で・どの表の・どの行を・どの強さで掴むか」を
 * 読み、表と行と強さが揃う文が 1 つでもあれば満たす。本文は `readableBody` で注釈を落として読む(注釈の中の字面で通さない)。
 */

import 'server-only';
import { readableBody } from './rpc-body-writes';

/** 本文の 1 つの冪等の挿入と、その前の枝・掴みの有無。 */
export interface CreateKeyLockFinding {
  readonly table: string;
  /** 挿入の前に同じ id の実在を見る枝がある。 */
  readonly branch: boolean;
  /** 枝の前に、その表の p_id の行を掴む文がある。 */
  readonly locked: boolean;
}

/** `perform 1 from {from} where {where} [order by …] for {強さ} of {別名};`。 */
const LOCK_STATEMENT = /perform\s+1\s+from\s+([^;]*?)\s+where\s+([^;]*?)(?:\s+order\s+by\s+[^;]*?)?\s+for\s+(update|no\s+key\s+update|share|key\s+share)\s+of\s+(\w+)\s*;/gu;

/** 識別子の正規表現の字面(英数字と _ だけなのでそのまま)。 */
function word(text: string): string {
  return text.replace(/[^a-z0-9_]/gu, '');
}

/**
 * 掴みの文が、表 `table` の `p_id` の行を掴むか(強さは 4 つのどれでもよい。どれも削除の排他を待つ)。
 *
 * @param from `from` 句の中身
 * @param where `where` 句の中身
 * @param alias `of` の別名
 * @param table 表名
 */
function locksKeyRow(from: string, where: string, alias: string, table: string): boolean {
  const names = from.split(',').map((part) => part.trim().split(/\s+/u));
  const own = names.some((parts) => (parts[0] === `public.${table}` || parts[0] === table) && parts[1] === alias);
  if (!own) return false;
  const a = word(alias);
  const equal = new RegExp(`\\b${a}\\.id\\s*=\\s*p_id\\b`, 'u');
  const among = new RegExp(`\\b${a}\\.id\\s+in\\s*\\(([^)]*)\\)`, 'u').exec(where);
  return equal.test(where) || (among !== null && (among[1] ?? '').split(',').some((item) => item.trim() === 'p_id'));
}

/**
 * 本文の冪等の挿入ごとに、挿入の前の再送の枝と、その前の冪等キーの行の掴みがあるかを読む。
 *
 * @param body 関数本体(ドル引用符の内側)
 * @returns 冪等の挿入ごとの結果(本文の順)
 */
export function createKeyLocks(body: string): readonly CreateKeyLockFinding[] {
  const code = readableBody(body).code;
  // 表の名前は修飾の有無を問わない(引用符は readableBody が外す。点検 fix26 D26-2 の洗い出し: 字面の形を 1 つに決め打ちしない)。
  return [...code.matchAll(/insert\s+into\s+(?:public\.)?(\w+)[\s\S]*?on\s+conflict\s*\(\s*id\s*\)\s*do\s+nothing/gu)].map((match) => {
    const table = match[1] ?? '';
    const head = code.slice(0, match.index);
    const guard = new RegExp(`if\\s+exists\\s*\\(\\s*select\\s+1\\s+from\\s+(?:public\\.)?${word(table)}\\s+where\\s+id\\s*=\\s*p_id\\s*\\)`, 'u');
    const at = head.search(guard);
    if (at < 0) return { table, branch: false, locked: false };
    const before = head.slice(0, at);
    const locked = [...before.matchAll(LOCK_STATEMENT)].some((lock) =>
      locksKeyRow(lock[1] ?? '', lock[2] ?? '', lock[4] ?? '', table),
    );
    return { table, branch: true, locked };
  });
}

/**
 * 性質の破れを文言にする。
 *
 * @param name 関数名
 * @param body 関数本体
 * @returns 破れ(無ければ空)。冪等の挿入が 1 つも無い本文も破れとして名指す(作成 RPC と期待したものが作成でない)
 */
export function createKeyLockProblems(name: string, body: string): readonly string[] {
  const findings = createKeyLocks(body);
  if (findings.length === 0) return [`[作成でない] ${name}: 本文に insert into public.{表} … on conflict (id) do nothing がありません`];
  return findings.flatMap((finding) => [
    ...(finding.branch ? [] : [`[枝なし] ${name} → ${finding.table}: 挿入の前に同じ id の実在を見る再送の枝がありません`]),
    ...(finding.branch && !finding.locked
      ? [`[掴みなし] ${name} → ${finding.table}: 再送の枝の前に、その表の p_id の行を掴む文がありません(消す txn のコミットを待たずに消える前の行を再送として返す)`]
      : []),
  ]);
}
