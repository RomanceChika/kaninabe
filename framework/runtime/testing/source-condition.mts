import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * ソースを指す `exports` の条件の名前。このリポジトリのテストだけが `ssr.resolve.conditions` に置く(ADR-0013 の細目 7)。
 * 製品は置かない: 写しの木(`install-links=true`)に `src` は無く、vitest は `ssr.resolve.conditions` をワーカーの Node の
 * `--conditions` に渡すので、`dist` の自己参照の `require` が `Cannot find module …/src/….ts` で、入口によって落ちる。
 */
export const SOURCE_CONDITION = 'kaninabe-source';

/** ワーカーの `execArgv`(と `NODE_OPTIONS`)が運ぶ条件(`--conditions x`・`--conditions=x`・`-C x` の 3 つの書き方)。 */
function conditionsOf(execArgv: readonly string[]): readonly string[] {
  const found: string[] = [];
  execArgv.forEach((arg, index) => {
    if (arg.startsWith('--conditions=')) found.push(arg.slice('--conditions='.length));
    else if ((arg === '--conditions' || arg === '-C') && index + 1 < execArgv.length) found.push(execArgv[index + 1] ?? '');
  });
  return found;
}

/**
 * ワーカーが条件を持つのに、パッケージの `src` が無い(= 写しの木)ときの報告。無ければ `undefined`。
 * 判定の材料は引数で受ける(純関数。`exists` は `src` の存在を聞く)。
 */
export function sourceConditionProblem(
  execArgv: readonly string[],
  packageDir: string,
  exists: (path: string) => boolean,
  nodeOptions?: string,
): string | undefined {
  // `NODE_OPTIONS` も Node の起動の条件を運ぶ(空白で区切った項目。同じ 3 つの書き方)
  const fromEnv = (nodeOptions ?? '').split(/\s+/u).filter((item) => item !== '');
  if (!conditionsOf([...execArgv, ...fromEnv]).includes(SOURCE_CONDITION)) return undefined;
  if (exists(join(packageDir, 'src'))) return undefined;
  return (
    `@kaninabe/runtime の \`${SOURCE_CONDITION}\` 条件がテストの実行(ワーカーの --conditions)に載っていますが、この写し(${packageDir})には ` +
    `その指す先の src がありません。vitest の ssr.resolve.conditions(と resolve.conditions)から \`${SOURCE_CONDITION}\` を外してください。` +
    'この条件は仕組みのリポジトリ自身のテスト用で、製品は付けません(ADR-0013 の細目 7)。付けたままだと、入口によって ' +
    '存在しない src の .ts を探して落ちます。'
  );
}

// 読み込んだ時点で判定する(セットアップファイルの先頭の import。入口を 1 つも読む前に止める)。
const problem = sourceConditionProblem(process.execArgv, fileURLToPath(new URL('..', import.meta.url)), existsSync, process.env.NODE_OPTIONS);
if (problem !== undefined) throw new Error(problem);
