/**
 * 掴む順の走査(`lock-order.ts`)が読む**同じ表の畳んだ先掴みの文**(点検 fix26 5 回目 D26e-1。純関数)。
 *
 * 生成 RPC の先掴みは、同じ表に排他を含む文が 2 つ以上あれば 1 文に畳む(生成器の `rpc-body-lock.ts` の lockPlan・`rpc-lock-merge.ts`):
 *
 *     perform 1 from public.{表} lm0 where lm0.id in (select a.id from … where … union select b.id from … where …) order by lm0.id for update of lm0
 *
 * 畳んだ 1 文が掴む行は、和の各枝の `select {別名}.id from … where …` を、同じ強さの先掴みの文(`perform 1 from … where … order by {別名}.id
 * for … of {別名}`)として掴む行の和と同じで、順は全部の行を通して id の昇順である。走査はこの形の文を枝ごとの文に開いて読む(行の名指しは
 * 枝の `from` と `where` の等式で揃う)。開くのは**この形に全部一致し、各枝の別名が畳んだ表の行である文だけ**で、ほかの文は 1 字も変えない。
 */

import 'server-only';

/** 畳んだ先掴みの文の形(小文字・コメントを落とした文。前に `begin` などの文でない語が付いてよい —— 本文の最初の文は `begin` から始まる)。 */
const MERGED = /^([\s\S]*?)\bperform\s+1\s+from\s+public\.([a-z_][a-z0-9_]*)\s+(lm\d+)\s+where\s+\3\.id\s+in\s*\(([\s\S]*)\)\s+order\s+by\s+\3\.id\s+for\s+(update|share)\s+of\s+\3\s*$/;

/** 枝 1 つの形(`select {別名}.id from {from} where {where}`)。 */
const BRANCH = /^\s*select\s+([a-z_][a-z0-9_]*)\.id\s+from\s+([\s\S]+)$/;

/**
 * 畳んだ先掴みの文なら、枝ごとの先掴みの文に開く(そうでなければその文だけを返す)。
 *
 * @param statement - 文(小文字・コメントを落としたもの。区切りの `;` を含まない)
 * @returns 読む文の並び
 */
export function expandMergedLock(statement: string): readonly string[] {
  const found = MERGED.exec(statement);
  if (found === null) return [statement];
  const [, prefix = '', table = '', , inner = '', mode = ''] = found;
  const branches = splitTopLevelWord(inner, 'union');
  const opened = branches.map((branch) => {
    const head = BRANCH.exec(branch);
    if (head === null) return null;
    const [, alias = '', rest = ''] = head;
    const at = topLevelWord(rest, 'where');
    // 枝が選ぶ別名が畳んだ表の行であること(`from` に `public.{表} {別名}` がある)。別の表の id を選ぶ枝は開かない(開けば掴む表を取り違える。
    // 開かなければ畳んだ文の行を名指せず、今の赤のまま残る。点検 fix26 6 回目 D26f-3)。
    if (at < 0 || !new RegExp(String.raw`(?:^|[\s,])public\.${table}\s+${alias}(?:\s|,|$)`).test(rest.slice(0, at))) return null;
    return `perform 1 from ${rest.slice(0, at).trim()} where ${rest.slice(at + 'where'.length).trim()} order by ${alias}.id for ${mode} of ${alias}`;
  });
  if (opened.some((text) => text === null)) return [statement];
  return opened.map((text, index) => (index === 0 ? `${prefix}${text ?? ''}` : (text ?? '')));
}

/** 括弧の外の語 `word` の最初の位置(前後が語の区切り)。無ければ -1。 */
function topLevelWord(text: string, word: string): number {
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (depth === 0 && text.startsWith(word, index) && !/[a-z0-9_]/.test(text[index - 1] ?? ' ') && !/[a-z0-9_]/.test(text[index + word.length] ?? ' ')) return index;
  }
  return -1;
}

/** 括弧の外の語 `word` で割る。 */
function splitTopLevelWord(text: string, word: string): readonly string[] {
  const parts: string[] = [];
  let rest = text;
  for (let at = topLevelWord(rest, word); at >= 0; at = topLevelWord(rest, word)) {
    parts.push(rest.slice(0, at));
    rest = rest.slice(at + word.length);
  }
  parts.push(rest);
  return parts;
}
