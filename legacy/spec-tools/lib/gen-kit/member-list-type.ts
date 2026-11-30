/**
 * メンバーを**一覧から作る**型の宣言(`interface X { … }` / `type X = { … }`)の組み立て。
 *
 * 一覧が空になりうる宣言を `interface X {` と `}` で手で挟むと、空の製品で `interface X {\n}`(空のオブジェクト型)が出て、
 * 製品の lint(`@typescript-eslint/no-empty-object-type`)が落ちる(型検査は通すので、`tsc` では気づけない)。
 * 空の一覧の出し方を生成器ごとに考えると、新しい生成器がまた同じ穴を開ける —— ここに 1 本だけ置く。
 *
 * - **一覧が空でなければ**、従来の字面を 1 byte も変えない(`export interface X {` / メンバー / `}`、`export type X = {` / メンバー / `};`)。
 * - **空なら**、どちらも `export type X = Record<never, never>;` にする。lint を通り、`keyof X` は `never`、`Record<keyof X, V>` は空の表、
 *   `[] as const satisfies readonly (keyof X)[]` も通る。型の別名なので、添字シグネチャの型へも渡せる(`interface` では渡せない)。
 *
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

/** 宣言の置き方(`export` を付けるか)。 */
export interface MemberListOptions {
  /** `export` を付ける(既定 true)。部品の中だけで使う型(export しない宣言)は false にする。 */
  readonly exported?: boolean;
}

/** 空のオブジェクト型の別名(メンバーが 1 つも無い宣言の出し方)。 */
function emptyAlias(prefix: string, name: string): readonly string[] {
  return [`${prefix}type ${name} = Record<never, never>;`];
}

/**
 * メンバーの一覧から `interface` の宣言の行を組み立てる。
 *
 * @param name 型の名前
 * @param members メンバーの行(インデント付き。空なら空の型の別名になる)
 * @param options `export` の有無
 * @returns 宣言の行
 */
export function interfaceLines(name: string, members: readonly string[], options: MemberListOptions = {}): readonly string[] {
  const prefix = options.exported === false ? '' : 'export ';
  return members.length === 0 ? emptyAlias(prefix, name) : [`${prefix}interface ${name} {`, ...members, '}'];
}

/**
 * メンバーの一覧から、オブジェクト型の別名(`type X = { … };`)の宣言の行を組み立てる。
 *
 * `interface` ではなく別名で書くのは、添字シグネチャの型へ渡せる形が要るとき(暗黙の添字シグネチャは型の別名にだけ与えられる)。
 *
 * @param name 型の名前
 * @param members メンバーの行(インデント付き。空なら空の型の別名になる)
 * @param options `export` の有無
 * @returns 宣言の行
 */
export function objectTypeLines(name: string, members: readonly string[], options: MemberListOptions = {}): readonly string[] {
  const prefix = options.exported === false ? '' : 'export ';
  return members.length === 0 ? emptyAlias(prefix, name) : [`${prefix}type ${name} = {`, ...members, '};'];
}
