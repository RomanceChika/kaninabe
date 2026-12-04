/**
 * 掴む順の走査の軸 7 が使う「**1 行と言い切れる値**」の閉じた表(点検 23 回目 A23-3。純関数)。この仕組みの持ち主はこのモジュールである。
 *
 * 書き込み・`for update` の文が表の行を id(か一意の索引の全部の列)で名指すとき、その値が 1 つの値か(= 掴みは 1 行か)を決める。
 * 21 回目(A21-2)・22 回目(A22-2)までは「揃えられない式は 1 つの値」に倒す既定の上で、集合の形(`any(…)`・`unnest` の別名・型の変換つきの
 * 別名の列)を 1 つずつ足して閉じてきた。23 回目にも `->>` の取り出し・`with ordinality` の別名・`delete … using` が抜けた。そこで既定を
 * 逆にする —— 1 つの値と言えるのは下の {@link SINGLE_FORMS} の形だけで、表の外の形は「複数の行かもしれない」として軸 7 の判定
 * (順序つきの先掴みの行の包含・呼び手の名指しの受け入れ)に回す。新しい形を書けば赤になり、表に足すかどうかを決める。
 *
 * 24 回目(A24-1)には、表の「引数・宣言の変数」の行が名前の綴り(`p_` / `v_`)と宣言にあることを 1 つの値の証拠にしていたため、ループの
 * 変数(`foreach`・`for v_row in select * …`)とループの中で代入した変数が 1 行に化けた。名前は {@link singleNames} が**宣言の型と代入の位置で
 * 証明したものだけ**を 1 つの値とし、ループの変数・ループの中で代入される名前・配列の型は全部集合に倒す(綴りの約束は生成器のもので、検査は写さない)。
 *
 * 表の行は、ライブ DB の生成物と手書きの関数(実 migration を全部流した使い捨ての DB)で 1 行の掴みに実際に使われている形を数えたもの。
 * 値の揃え(呼び出しの言葉)は `lock-order-values.ts`、行の集合の読みは `lock-order-rowsets.ts` が持つ。
 */

import 'server-only';
import type { TableRef } from './lock-order-forms';
import { isSetValue } from './lock-order-rowsets';
import { bareValue, maskLiterals, splitTopLevel } from './lock-order-sql';
import type { RowValue } from './lock-order-values';

/** 1 つの値の判定の文脈(文と、本文の名前)。 */
export interface SingleContext {
  /** 文(コメントを落として小文字にしたもの)。 */
  readonly statement: string;
  /** `for … in select … loop` の変数と `returning * into` の変数(→ その行)。 */
  readonly variables: ReadonlyMap<string, RowValue>;
  /** 1 つの値と証明できる名前({@link singleNames}。引数・宣言の変数のうち、型が 1 つの値で、ループで値が変わらないもの)。 */
  readonly names: ReadonlySet<string>;
  /** 文が名指す表の別名(か別名の無い表の名前)の引き当て。 */
  readonly refOf: (name: string) => TableRef | undefined;
  /** その表の行が 1 行に名指されているか(結合の先の表の列を値に使うとき)。 */
  readonly refSingle: (ref: TableRef) => boolean;
}

/** 名前 1 つ。 */
const NAME = /^[a-z_][a-z0-9_]*$/;

/** `{名前}.{列}`。 */
const FIELD = /^([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)$/;

/**
 * 1 行と言い切れる値の形の閉じた表(値から型の変換と外側の括弧を外した字面に当てる)。`form` が真で `holds` が成り立てば 1 つの値である。
 * 行の名前はテスト(`lock-order-single.unit.test.ts`)の正例と対応する。
 */
const SINGLE_FORMS: readonly { readonly name: string; readonly holds: (bare: string, context: SingleContext) => boolean }[] = [
  // 定数(文字列・数・真偽・null)。
  { name: '定数', holds: (bare) => /^(?:'(?:[^']|'')*'|-?\d+(?:\.\d+)?|true|false|null)$/.test(bare) },
  // 引数と宣言の変数のうち、1 つの値と証明できるもの({@link singleNames}。綴りは証拠にしない)。ループの変数・ループの中で代入される
  // 名前は周回ごとに別の行なので外れる(点検 24 回目 A24-1)。`from` の関数・副問い合わせ・with の名前と同じ綴りなら外す。
  { name: '引数・宣言の変数', holds: (bare, context) => NAME.test(bare) && declared(bare, context) },
  // 引数の jsonb の 1 つの取り出し(`p_items->>0`・`p_item->>'id'`)。引数は 1 つの値なので、その鍵の値も 1 つ。
  { name: '引数の取り出し', holds: (bare, context) => { const head = /^([a-z_][a-z0-9_]*)\s*->>?\s*(?:'[^']*'|\d+)$/.exec(bare)?.[1]; return head !== undefined && declared(head, context); } },
  // トリガの発火させた行の欄(`new.{列}` / `old.{列}`。行のトリガは 1 行ごとに走る)。
  { name: '発火させた行の欄', holds: (bare) => /^(?:new|old)\.[a-z_][a-z0-9_]*$/.test(bare) },
  // 記録型の変数の欄(1 つの値と証明できる記録型の変数・`returning * into` の変数の欄)。for ループの変数の欄は、ループの select の where が
  // 定数・引数に揃える列だけ。
  { name: '記録型の変数の欄', holds: (bare, context) => recordField(bare, context) },
  // 結合の先の表の列で、その表を 1 行に名指したもの(`from public.entries e where e.id = p_e and t.id = e.lead_item_id`)。
  { name: '1 行に名指した表の列', holds: (bare, context) => { const ref = FIELD.exec(bare)?.[1]; const found = ref === undefined ? undefined : context.refOf(ref); return found !== undefined && context.refSingle(found); } },
  // `= (select …)` の副問い合わせ(2 行以上なら DB が例外にするので 1 つの値。挿入の副問い合わせの形)。
  { name: '副問い合わせの 1 つの値', holds: (bare) => /^select\b/.test(bare) },
];

/**
 * 値が 1 つの値か(閉じた表 {@link SINGLE_FORMS} のどれかの形)。表の外の形は 1 つの値と言えない。
 *
 * @param value - 等式の右辺(か、表の列が右辺にある等式の左辺)
 * @param context - 文と本文の名前
 * @returns 1 つの値と言い切れるなら true
 */
export function singleValue(value: string, context: SingleContext): boolean {
  const bare = bareValue(value);
  if (isSetValue(bare)) return false;
  return SINGLE_FORMS.some((form) => form.holds(bare, context));
}

/** 名前が引数か宣言の変数か(for ループの変数・派生の別名・文の表の別名でない)。 */
function declared(name: string, context: SingleContext): boolean {
  if (context.variables.has(name) || derivedAlias(context.statement, name) || context.refOf(name) !== undefined) return false;
  return context.names.has(name);
}

/** 記録型の変数の欄か(`{変数}.{列}`)。 */
function recordField(bare: string, context: SingleContext): boolean {
  const field = FIELD.exec(bare);
  const head = field?.[1];
  if (field === null || head === undefined || head === 'new' || head === 'old') return false;
  const row = context.variables.get(head);
  if (row !== undefined) {
    // for ループの変数(id が行の集合)は、select の where が揃えた列だけが 1 つの値。returning * into の変数は書いた 1 行。
    const id = row('id');
    if (id !== null && isSetValue(id)) {
      const column = row(field[2] ?? '');
      return column !== null && !isSetValue(column);
    }
    // returning * into の変数も、ループの中で代入されれば周回ごとに別の行(singleNames が外す)。
    return context.names.has(head);
  }
  if (derivedAlias(context.statement, head) || context.refOf(head) !== undefined) return false;
  return context.names.has(head);
}

/**
 * 文の `from` / `using` の関数の呼び出しか副問い合わせに付けた別名か、`with` の名前か(`unnest(p_ids) as u(x)`・`(select …) s`・
 * `unnest(p) with ordinality as u(x, n)`・`with s as (…)`)。その別名の列は行ごとに変わる。
 *
 * @param statement - 文
 * @param alias - 別名
 * @returns 関数・副問い合わせ・with の名前なら true
 */
export function derivedAlias(statement: string, alias: string): boolean {
  return (
    new RegExp(String.raw`\)\s*(?:with\s+ordinality\s+)?(?:as\s+)?${alias}\b(?!\s*\.)`).test(statement) ||
    new RegExp(String.raw`(?:\bwith|,)\s*(?:recursive\s+)?${alias}\s*(?:\([^)]*\)\s*)?as\s*(?:not\s+)?(?:materialized\s*)?\(`).test(statement)
  );
}

/** 名前 1 つの字面(引数・変数の宣言の先頭の語)。 */
const WORD = String.raw`[a-z_][a-z0-9_]*`;

/** 型の字面が 1 つの値でないもの(配列・可変長の引数・カーソル・別名)。 */
const SET_TYPE = /\[\]|\barray\b|\bcursor\b|\brefcursor\b|\balias\s+for\b|\bsetof\b|\banyarray\b/;

/**
 * 本文の**1 つの値と証明できる名前**(点検 24 回目 A24-1。名前の綴りは証拠にしない —— 生成器の `p_` / `v_` の約束を検査に写さない)。
 *
 * - 関数の引数のうち、宣言の型が 1 つの値のもの(配列・`variadic` でない)。
 * - `declare` の変数のうち、型が 1 つの値のもの(配列・カーソル・`alias for` でない)。
 *
 * そこから、周回ごとに値が変わる名前を全部外す: `for X in …`(select・execute・整数の範囲・カーソル)と `foreach X in array` の変数、
 * それにループ(`for` / `foreach` / `while` / 素の `loop`)の中で `:=` / `=` / `into` / `get diagnostics` で代入される名前と、ループの中の
 * `declare` の初期値つきの変数。ループの外で 1 回だけ代入された変数は、代入の元が何であっても 1 つの値である(`into` は 1 行だけを入れ、
 * `:=` の式は 1 回だけ評価される)。読めない頭(引数の名前の無い `$1`)は名前を作らないので、使えば表の外 = 複数の行になる。
 * 代入先の読みは閉じた表(素の名前・記録型の変数の欄)だけで、表の外の形(ラベル・関数名で修飾した `main.v_id`)と `call` の引数(inout)に
 * 現れた名前は、ループの内外を問わず集合に倒す(点検 25 回目 A25-1。修飾の先頭を名前と読むと本物の変数が 1 つの値に残っていた)。
 *
 * @param body - 関数の定義(`pg_get_functiondef`)か本文(トリガの `prosrc`。引数は無い)。コメントを落として小文字にしたもの
 * @returns 1 つの値の名前の集合
 */
export function singleNames(body: string): ReadonlySet<string> {
  const masked = maskLiterals(body);
  const names = new Map<string, boolean>();
  for (const parameter of parameterList(masked)) {
    const found = new RegExp(String.raw`^\s*(in|out|inout|variadic)?\s*(${WORD})\s+(\S[\s\S]*)$`).exec(parameter);
    const name = found?.[2];
    if (found !== null && name !== undefined && !['in', 'out', 'inout', 'variadic'].includes(name)) names.set(name, found[1] !== 'variadic' && !SET_TYPE.test(found[3] ?? ''));
  }
  const varying = new Set<string>();
  const depth = loopDepth(masked);
  const declares: (readonly [number, number])[] = [];
  for (const block of masked.matchAll(/\bdeclare\b([\s\S]*?)\bbegin\b/g)) {
    const from = block.index + 'declare'.length;
    declares.push([from, from + (block[1] ?? '').length]);
    let at = from;
    for (const line of (block[1] ?? '').split(';')) {
      const found = new RegExp(String.raw`^\s*(${WORD})\s+([\s\S]*)$`).exec(line);
      const name = found?.[1];
      if (found !== null && name !== undefined) {
        names.set(name, !SET_TYPE.test(found[2] ?? ''));
        if (depth(at) > 0 && /:=|\bdefault\b|=/.test(found[2] ?? '')) varying.add(name);
      }
      at += line.length + 1;
    }
  }
  for (const loop of masked.matchAll(new RegExp(String.raw`\bfor\s+(${WORD}(?:\s*,\s*${WORD})*)\s+in\b`, 'g'))) {
    for (const name of (loop[1] ?? '').split(',')) varying.add(name.trim());
  }
  for (const loop of masked.matchAll(new RegExp(String.raw`\bforeach\s+(${WORD})\s+(?:slice\s+\d+\s+)?in\s+array\b`, 'g'))) varying.add(loop[1] ?? '');
  const outside = (at: number): boolean => declares.some(([from, to]) => at >= from && at < to);
  for (const { at, names: assigned, readable } of assignments(masked, new Set(names.keys()))) {
    // 閉じた表の形の代入はループの中だけが値を変える。表の外の形・CALL の引数は位置によらず集合に倒す(点検 25 回目 A25-1)。
    if (!outside(at) && (!readable || depth(at) > 0)) for (const name of assigned) varying.add(name);
  }
  return new Set([...names].flatMap(([name, single]) => (single && !varying.has(name) ? [name] : [])));
}

/** 関数の頭の引数の並び(括弧の釣り合いで閉じる。頭が無ければ空)。 */
function parameterList(masked: string): readonly string[] {
  const head = /\bfunction\s+[a-z0-9_."]+\s*\(/.exec(masked);
  if (head === null) return [];
  let level = 1;
  const from = head.index + head[0].length;
  for (let index = from; index < masked.length; index += 1) {
    if (masked[index] === '(') level += 1;
    if (masked[index] === ')') level -= 1;
    if (level === 0) return splitTopLevel(masked.slice(from, index)).filter((part) => part !== '');
  }
  return [];
}

/** 位置 → ループの入れ子の深さ(`loop` で開き、`end loop` で閉じる)。 */
function loopDepth(masked: string): (at: number) => number {
  const opens = [...masked.matchAll(/(?<!\bend\s+)\bloop\b/g)].map((found) => found.index);
  const closes = [...masked.matchAll(/\bend\s+loop\b/g)].map((found) => found.index);
  return (at) => opens.filter((index) => index < at).length - closes.filter((index) => index < at).length;
}

/** 代入の 1 つ(位置・代入先の字面の名前・代入先が閉じた表の形か)。 */
interface Assignment {
  readonly at: number;
  /** 閉じた表の形なら代入される変数の名前 1 つ。表の外の形なら字面に現れた名前の全部。 */
  readonly names: readonly string[];
  /** 代入先が {@link TARGET_FORMS} の形か(表の外の形・CALL の引数は false)。 */
  readonly readable: boolean;
}

/** 代入先の字面(名前を `.` でつないだものと、末尾の添字)。形の判定は {@link targetOf} が閉じた表で行う。 */
const TARGET = String.raw`${WORD}(?:\s*\.\s*${WORD})*(?:\s*\[[^\]]*\])?`;

/**
 * 代入先として読める形の閉じた表(点検 25 回目 A25-1)。表の外の形(ブロックのラベル・関数名での修飾 `main.v_id`、3 段以上の修飾、宣言に
 * 無い頭の欄)は、どの名前に代入したかを読み切れないので、字面に現れた名前を全部「値が変わる名前」に倒す。綴りの許可は足さない。
 */
const TARGET_FORMS: readonly { readonly name: string; readonly read: (parts: readonly string[], heads: ReadonlySet<string>) => string | null }[] = [
  // 素の名前(添字つきを含む): `v_id :=`・`v_ids[1] :=`。
  { name: '素の名前', read: (parts) => (parts.length === 1 ? (parts[0] ?? null) : null) },
  // 記録型の変数の欄(添字つきを含む): 頭が引数・宣言の変数か `new` / `old` のときだけ(ラベルは除く)。代入されるのは頭の変数。
  { name: '記録型の変数の欄', read: (parts, heads) => (parts.length === 2 && parts[0] !== undefined && heads.has(parts[0]) ? parts[0] : null) },
];

/** 代入先の字面を閉じた表で読む(表の外なら字面の名前の全部を読めない形として返す)。 */
function targetOf(at: number, text: string, heads: ReadonlySet<string>): Assignment {
  const parts = text.replace(/\[[^\]]*\]\s*$/, '').split('.').map((part) => part.trim());
  for (const form of TARGET_FORMS) {
    const name = form.read(parts, heads);
    if (name !== null) return { at, names: [name], readable: true };
  }
  return { at, names: parts, readable: false };
}

/**
 * 代入の位置と名前(`x :=`・文の頭の `x =`・`into [strict] x, y`・`get diagnostics x = …`・`call proc(…)` の引数)。代入先の形は
 * {@link TARGET_FORMS} の閉じた表で読み、表の外の形と CALL の引数(inout は手続きの宣言を引かないと分からない)は読めない代入として返す。
 *
 * @param masked - 文字列を伏せた本文
 * @param declaredNames - 引数・宣言の変数の名前(記録型の変数の欄の頭として認める名前)
 * @returns 代入の並び
 */
function assignments(masked: string, declaredNames: ReadonlySet<string>): readonly Assignment[] {
  const labels = new Set([...masked.matchAll(new RegExp(String.raw`<<\s*(${WORD})\s*>>`, 'g'))].map((hit) => hit[1] ?? ''));
  const heads = new Set([...declaredNames, 'new', 'old'].filter((name) => !labels.has(name)));
  const found: Assignment[] = [];
  for (const hit of masked.matchAll(new RegExp(String.raw`(?<![a-z0-9_.\]])(${TARGET})\s*:=`, 'g'))) found.push(targetOf(hit.index, hit[1] ?? '', heads));
  for (const hit of masked.matchAll(new RegExp(String.raw`(?:^|;|\bbegin\b|\bloop\b|\bthen\b|\belse\b)\s*(${TARGET})\s*=(?!=)`, 'g'))) found.push(targetOf(hit.index, hit[1] ?? '', heads));
  for (const hit of masked.matchAll(new RegExp(String.raw`(?<!\b(?:insert|merge)\s+)\binto\s+(?:strict\s+)?(${TARGET}(?:\s*,\s*${TARGET})*)`, 'g'))) {
    for (const item of splitTopLevel(hit[1] ?? '')) found.push(targetOf(hit.index, item, heads));
  }
  for (const hit of masked.matchAll(/\bget\s+(?:current\s+|stacked\s+)?diagnostics\b([^;]*)/g)) {
    for (const item of (hit[1] ?? '').split(',')) {
      const target = new RegExp(String.raw`^\s*(${TARGET})\s*:?=`).exec(item)?.[1];
      if (target !== undefined) found.push(targetOf(hit.index, target, heads));
    }
  }
  for (const hit of masked.matchAll(/\bcall\s+[a-z0-9_."]+\s*\(([^;]*)/g)) {
    found.push({ at: hit.index, names: [...(hit[1] ?? '').matchAll(new RegExp(WORD, 'g'))].map((word) => word[0]), readable: false });
  }
  return found;
}
