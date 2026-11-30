/**
 * migration の置き場から、ファイル名で本文を引く読み手を作る(io 層)。
 *
 * 検証器が**手書きの migration の中身**を見る項(T12 の手書きの土台の接地)に、本文を引く口として渡す。検証器は `node:fs` を直に触らず、
 * 読み手を引数で受ける(純粋な判定を、メモリ上の読み手でテストできる)。
 */

import path from 'node:path';
import { isDirectory } from './paths.js';
import { tryReadText } from './read-text.js';

/**
 * migration の置き場の読み手を作る。
 *
 * ファイル名だけを受ける(`/` を含む名前・置き場が無いときは読まずに null)。読めなければ null で、呼び手が「無い」と扱う。
 *
 * @param repoRoot リポジトリルートの絶対パス
 * @param migrations migration の置き場(リポジトリルート相対。製品が宣言した根)
 * @returns ファイル名 → 本文(無い・読めないなら null)
 */
export function migrationTextReader(repoRoot: string, migrations: string): (name: string) => string | null {
  const dir = path.join(repoRoot, migrations);
  return (name) => (path.basename(name) !== name || !isDirectory(dir) ? null : tryReadText(path.join(dir, name)));
}
