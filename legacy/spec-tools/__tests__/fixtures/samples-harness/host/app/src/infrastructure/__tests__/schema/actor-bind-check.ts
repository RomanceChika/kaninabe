/**
 * 遷移 RPC の本文が `records_actor` の列の引数を**書き込みの前に**実行者へ縛っているかを見る純粋関数(rpc-parity が使う)。
 *
 * 期待は生成器が出す縛りの代入文の字面そのもの(`rpc-expectations.ts` の `actorBound`。生成する本文と同じ 1 本から引く)。
 * 見るのは 3 つ(点検 8 回目 A8-2 —— 以前は句の頭 `case when p_event_id in (…) then p_actor_id` だけを見ていた):
 *   1. 期待の文が本文にある(`else` の枝が呼び手の値 `p_{列}` になる・受けるイベントの枝が増える、は字面が違うので赤)
 *   2. その引数への代入がちょうど 1 回 = その文だけ(後ろで上書きして縛りを外す形・同じ文の重複を拒む)。代入は `p_{列} :=` だけで
 *      なく、PL/pgSQL が引数を書き換える形を数える(`parameterAssignments` の一覧。点検 9 回目 A9-3 で `=`・`into`・
 *      `get diagnostics`、10 回目 A10-4 で修飾名・ループ変数・別名・位置引数・同名の宣言を足した)
 *   3. その文が最初の `update` 文より前にある(書き込みの後に縛っても効かない)
 *
 * 本文は `readableBody` で注釈を落とし、文字列リテラルの外を小文字にしてから読む(注釈の中の文で通さない)。
 * 空白の差だけは畳む(`pg_get_functiondef` は本文をそのまま返すが、手書きの本文の改行で落とさない)。
 */

import 'server-only';
import { readableBody } from './rpc-body-writes';

/** 空白の並びを 1 つに畳み、括弧・区切りの前後の空白を落とす。 */
function squeeze(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/\s*([(),;])\s*/g, '$1').trim();
}

/** 自表への書き込みの `update`(行ロックの `for update` と UPSERT の `do update` を除く)の最初の位置。 */
function firstUpdate(code: string): number {
  const match = /(?<!\bfor )(?<!\bfor no key )(?<!\bdo )\bupdate (?:only )?(?:public\.)?[a-z_]/.exec(code);
  return match === null ? -1 : match.index;
}

/** 識別子の続きの文字ではない(列名の前後の境界)。 */
const EDGE_BEFORE = '(?<![a-z0-9_.$])';
const EDGE_AFTER = '(?![a-z0-9_$])';

/** 書き込みの行き先の並びの、ほかの 1 項(変数・修飾名・位置引数)。 */
const OTHER_TARGET = '(?:[a-z_][a-z0-9_.$]*|\\$\\d+)';

/** 文の頭(`;`・ブロックのラベル `<<…>>` の直後・`begin` / `then` / `else` / `loop` / `declare` の後)。 */
const STATEMENT_START = '(?:^|;|>> ?|\\b(?:begin|then|else|loop|declare) )';

/**
 * 引数 `p_{列}` を指す書き方(行き先 1 つ)。
 *
 * - 素の `p_{列}`
 * - ブロックのラベル・関数名で修飾した `{ラベル}.p_{列}`(PL/pgSQL は関数名を外側のブロックのラベルとして持つ)
 * - 位置引数 `$n`(本文からは何番目の引数かが分からないので、**どの列についても**引数への書き込みとして数える。
 *   生成する本文は位置引数を使わないので、現れたら赤でよい)
 */
function targetOf(param: string): string {
  return `(?:${EDGE_BEFORE}(?:[a-z_][a-z0-9_$]*\\.)?${param}${EDGE_AFTER}|(?<![a-z0-9_$])\\$\\d+(?![0-9]))`;
}

/**
 * 引数 `p_{列}` を書き換える箇所の数(PL/pgSQL の代入の形)。
 *
 * 数える形(`{行き先}` は `targetOf` の 3 つの書き方のどれか):
 * - `{行き先} :=`(どこでも)
 * - 文頭の `{行き先} =`(条件の中の比較 `where p_{列} = …` は文頭でないので数えない)
 * - `into [strict] …, {行き先}`(`select … into` / `returning … into` / `fetch … into` / `execute … into` の行き先の並び)
 * - `get [current|stacked] diagnostics …, {行き先} = …`
 * - `for …, {行き先}, … in …`(問い合わせ・整数の FOR はループ変数に代入し、ループの後も最後の値が残る)
 * - `foreach {行き先} [slice n] in array …`
 * - `alias for {行き先}`(別名からの代入は名前を数えても見えないので、別名を作った時点で 1 回と数える)
 * - 文頭・`declare` の後の `{行き先} {型}`(同じ名前の変数の宣言。内側のブロックで引数を隠すと、後ろの `update` が隠した方を読む)
 *
 * **数えない形**(この字面の検査が見ない。どれも生成物の手書きの書き換えが要り、遷移の RPC は service_role だけが実行できる):
 * - `call {手続き}(p_{列})` の INOUT の引数への書き戻し
 * - 動的 SQL(`execute format(…)`)の中の文(PL/pgSQL の変数は動的 SQL から書けないので、行き先は `into` だけで、それは数える)
 * - 引数を丸ごと入れた複合型の変数(`v_row := row(…)` の後で `v_row` の欄を読む)を介した付け替え
 *
 * 数え過ぎは赤になる(縛りの検査は「ちょうど 1 回」を見るので、読み違えても縛りの外れを通さない側)。
 *
 * @param code 注釈を落として畳んだ本文
 * @param column 列名
 * @returns 代入の数
 */
export function parameterAssignments(code: string, column: string): number {
  const target = targetOf(`p_${column}`);
  const patterns = [
    new RegExp(`${target} ?:=`, 'g'),
    new RegExp(`${STATEMENT_START}${target} ?=(?![=>])`, 'g'),
    new RegExp(`\\binto (?:strict )?(?:${OTHER_TARGET} ?, ?)*${target}`, 'g'),
    new RegExp(`\\bdiagnostics (?:${OTHER_TARGET} ?:?= ?[a-z_]+ ?, ?)*${target} ?:?=`, 'g'),
    new RegExp(`\\bfor (?:${OTHER_TARGET} ?, ?)*${target}(?: ?, ?${OTHER_TARGET})* in\\b`, 'g'),
    new RegExp(`\\bforeach ${target}(?: slice \\d+)? in array\\b`, 'g'),
    new RegExp(`\\balias for ${target}`, 'g'),
    new RegExp(`(?:^|;|\\bdeclare )${target} (?!:?=)(?:constant )?[a-z]`, 'g'),
  ];
  return patterns.reduce((sum, pattern) => sum + (code.match(pattern)?.length ?? 0), 0);
}

/**
 * 縛りの食い違いを列挙する。
 *
 * @param name 関数名
 * @param bound 列 → 期待する縛りの代入文(末尾の `;` なし)
 * @param body 関数本体(`functionBody` の結果)
 * @returns 食い違いの文(無ければ空)
 */
export function actorBindProblems(name: string, bound: Readonly<Record<string, string>>, body: string): string[] {
  const code = squeeze(readableBody(body).code);
  const update = firstUpdate(code);
  const problems: string[] = [];
  for (const [column, statement] of Object.entries(bound)) {
    const expected = `${squeeze(readableBody(statement).code)};`;
    const at = code.indexOf(expected);
    const assignments = parameterAssignments(code, column);
    if (at === -1) {
      problems.push(
        `[不足] ${name}: 列 ${column} の引数 p_${column} を縛る文「${statement}」が本文にありません` +
          '(state_spec の records_actor が宣言する列。記録する遷移では p_actor_id・input で受ける遷移では引数・それ以外は null に決まる文だけを認めます)',
      );
      continue;
    }
    if (assignments !== 1) {
      problems.push(`[相違] ${name}: 引数 p_${column} への代入が ${assignments} 回あります(縛りの文の後で上書きすると、どの遷移の呼び手もこの列を任意の値で書けます)`);
    }
    if (update !== -1 && at > update) {
      problems.push(`[相違] ${name}: 引数 p_${column} を縛る文が update より後ろにあります(書き込みの前に縛らないと効きません)`);
    }
  }
  return problems;
}
