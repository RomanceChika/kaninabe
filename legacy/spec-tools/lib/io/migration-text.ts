/**
 * migration の置き場から、ファイル名で本文を引く読み手を作る(io 層)。
 *
 * 検証器が**手書きの migration の中身**を見る項(T12 の手書きの土台の接地)に、本文を引く口として渡す。検証器は `node:fs` を直に触らず、
 * 読み手を引数で受ける(純粋な判定を、メモリ上の読み手でテストできる)。
 */

import path from 'node:path';
import { isDirectory, listEntries } from './paths.js';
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

/** Supabase CLI が当てるファイル名(`{数字}_{説明}.sql`)。これ以外のファイルは当たらないので、表の作成の候補に数えない。 */
const SUPABASE_MIGRATION_NAME = /^\d+_.*\.sql$/;

/**
 * migration の置き場の `.sql` を全部読む読み手を作る(T29 が「手書きの migration が表を先に作っていないか」を引く)。
 *
 * 呼ぶまで読まない(判定に要らない製品では置き場を開かない)。置き場が無い・読めないファイルは数えない。
 *
 * @param repoRoot リポジトリルートの絶対パス
 * @param migrations migration の置き場(リポジトリルート相対。製品が宣言した根)
 * @returns ファイル名の辞書順に並べた `{ name, text }`
 */
export function migrationFileLister(repoRoot: string, migrations: string): () => readonly { readonly name: string; readonly text: string }[] {
  const dir = path.join(repoRoot, migrations);
  return () => {
    if (!isDirectory(dir)) return [];
    return listEntries(dir)
      .filter((name) => SUPABASE_MIGRATION_NAME.test(name))
      .sort()
      .flatMap((name) => {
        const text = tryReadText(path.join(dir, name));
        return text === null ? [] : [{ name, text }];
      });
  };
}
