/**
 * 生成コードに**空のオブジェクト型**(メンバーの無い `interface` / 型の別名 / `{}` の型)が出ていないことの走査。
 *
 * 製品が使う lint(`typescript-eslint` の推奨。`@typescript-eslint/no-empty-object-type`)は、`interface X {}`・`type X = {}`・
 * 型の位置の `{}` を error にする。メンバーを**一覧から作る**生成器(送信の上限の語・セッションの欄など)は、一覧が空の製品で
 * この形を出しうる。型検査は空の型を通すので、`tsc` を通す通し実行では気づけない —— 出力に、**その規則そのもの**を当てる
 * (字面の正規表現で近似しない。値の空のオブジェクト `{}` は型ではないので規則が見ない)。
 *
 * 規則 1 本・構文の読みだけで、型の情報(`parserOptions.project`)は要らない。製品の lint の全部を回すものではない。
 */

import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';

/** 走査する規則(製品の lint の推奨に入っている)。 */
const RULE = '@typescript-eslint/no-empty-object-type';

const CONFIG: Linter.Config[] = [
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: { [RULE]: 'error' },
  },
];

/** 空のオブジェクト型 1 件(読めなかった本文もここに載せる。黙って緑にしない)。 */
export interface EmptyObjectType {
  /** 生成物のパス(リポジトリルート相対)。 */
  readonly file: string;
  /** 何が起きたか(規則の名前 or 構文の読み違い)。 */
  readonly problem: string;
  /** 該当の行(前後の空白を除く)。 */
  readonly line: string;
}

/**
 * 生成コード 1 本から、空のオブジェクト型を探す。
 *
 * @param file 生成物のパス(拡張子で TS / TSX を決める)
 * @param text 生成物の本文
 * @returns 見つけた件(無ければ空)。構文を読めなかったときは 1 件の `parse error`
 */
export function emptyObjectTypesIn(file: string, text: string): readonly EmptyObjectType[] {
  const lines = text.split('\n');
  return new Linter({ configType: 'flat' })
    .verify(text, CONFIG, file)
    .filter((message) => message.fatal === true || message.ruleId === RULE)
    .map((message) => ({
      file,
      problem: message.fatal === true ? `parse error: ${message.message}` : RULE,
      line: (lines[message.line - 1] ?? '').trim(),
    }));
}

/**
 * 生成物の全体(`.ts` / `.tsx` だけ)から、空のオブジェクト型を探す。
 *
 * @param files 生成物(パス → 本文)
 * @returns 見つけた件(パス順)
 */
export function emptyObjectTypes(files: ReadonlyMap<string, string>): readonly EmptyObjectType[] {
  return [...files.keys()]
    .filter((file) => file.endsWith('.ts') || file.endsWith('.tsx'))
    .sort()
    .flatMap((file) => emptyObjectTypesIn(file, files.get(file) ?? ''));
}
