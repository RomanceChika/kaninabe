/** 製品の ESLint が生成物の表のとおりに配線されているかを実効の設定から見る(`wiring.mjs`)。 */

/** 実効の設定を返せる ESLint(`new ESLint({ cwd })` がそのまま満たす)。 */
export interface WiringEslint {
  calculateConfigForFile(filePath: string): Promise<unknown>;
}

/** 生成物の表。中身の形は生成物が決める(ここは受け渡しだけ)。 */
export interface LintWiringInput {
  /** 製品の設定を読んだ ESLint。 */
  readonly eslint: WiringEslint;
  /** 製品の木の根(絶対パス)。 */
  readonly root: string;
  /** 生成物 `sdk-homes.json` の中身。 */
  readonly sdkHomes: unknown;
  /** 生成物 `lint-exceptions.json` の中身。 */
  readonly lintExceptions: Readonly<Record<string, unknown>>;
  /** 生成物 `framework-structure.json` の中身。 */
  readonly frameworkStructure: unknown;
}

/** 食い違い(空 = 配線は表のとおり)を文で返す。 */
export function lintWiringProblems(input: LintWiringInput): Promise<string[]>;
