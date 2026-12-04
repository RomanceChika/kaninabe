/**
 * 題材の生成 SQL を**宣言された名前の順(ファイル名の辞書順)のまま**、一時 workdir の `supabase/` に置く。
 *
 * ## 並べ直さない
 *
 * Supabase は migration をファイル名の辞書順で当てる。製品はその順で空の DB から作られるので、通し実行も同じ順で当てる ——
 * 種類(`_ddl_` など)で並べ直して当てると、宣言した番号が「空の DB に順に当てて通る」ことを誰も確かめない
 * (番号の付け方を誤った題材が緑になる)。通る番号であること自体は T29(表は、その表を名指す生成 migration より前に作られる)が
 * 宣言の段で見て、ここは**実際に当てて**それを確かめる。
 *
 * ここで一時 workdir に置くのは写しである。リポジトリの `supabase/migrations/` には触らない(適用済みの歴史は凍結されている)。
 */

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stackConfigPath, stackDirPath } from '../../../model/product/paths.js';
import type { ProductRoots } from '../../../model/product/types.js';

/**
 * 生成 migration の種類を示すファイル名の印(**当てる順序ではない**。順序は宣言した番号 = ファイル名の辞書順が決める)。
 *
 *   - `_api_base` … スキーマと呼び出し主体を解決する関数
 *   - `_ddl_` … 表そのもの
 *   - `_grants` … 表の権限(系に 1 本)
 *   - `_helper_` … RLS 補助関数
 *   - `_policies_` … RLS のポリシーと権限
 *   - `_api_view_` … 外から届く surface のビュー
 *   - `_rpc_` … 定型 5 形の RPC の本体
 *   - `_usecase_` … 保存点の複合 RPC
 *   - `_inbound_` … 受信口
 *
 * **印の後ろは対象の名前である**(`_ddl_{表}` / `_rpc_{関数}`)。構造の突合の判定
 * (`db-parity.ts`)はここから「この題材が宣言した名前」を引くので、印の表はここ 1 つに置く。
 * **系に 1 本の生成物(`_api_base` / `_grants`)は後ろに名前を持たない**ので、そこからは
 * 名前が 1 つも出ない(引く側が空の名前を捨てる)。
 */
export const MIGRATION_ORDER: readonly string[] = [
  '_api_base',
  '_ddl_',
  '_grants',
  '_helper_',
  '_policies_',
  '_api_view_',
  '_rpc_',
  '_usecase_',
  '_inbound_',
];

/**
 * 生成物から SQL を取り出し、宣言された名前の順(ファイル名の辞書順)に並べる。
 *
 * @param generatedFiles 生成物(リポジトリルート相対パス → 内容)
 * @param roots 製品が宣言した根(migration の置き場)
 * @returns 当てる順(ファイル名の辞書順)の `[パス, 内容]`
 */
export function orderMigrations(
  generatedFiles: ReadonlyMap<string, string>,
  roots: ProductRoots,
): readonly (readonly [string, string])[] {
  const sql = [...generatedFiles.entries()].filter(
    ([file]) => file.startsWith(`${roots.migrations}/`) && file.endsWith('.sql'),
  );
  return sql.sort(([left], [right]) => {
    const a = path.basename(left);
    const b = path.basename(right);
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/**
 * 一時 workdir に `supabase/`(設定 + 宣言した名前のままの migrations + 空のシード)を組む。
 *
 * 設定は**リポジトリのものをそのまま写す** —— `project_id` とポートが同じであることが
 * 「同じローカルスタックを使い回す」ことの条件であり、別の値にすると別のコンテナが上がる。
 *
 * シードを空で置くのは、設定が `./seed.sql` を名指しているためである(無いファイルを
 * 名指した `db reset` は落ちる)。**題材の行は挿さない** —— world を作るのはテストの仕事であり、
 * ここが固定データを置くと「テストが自分で作った world」でなくなる。
 *
 * @param args 一時ルート・リポジトリルート・宣言順の migration
 * @returns 置いた migration の名前(当てる順)
 */
export function writeDbWorkdir(args: {
  readonly root: string;
  readonly repoRoot: string;
  readonly migrations: readonly (readonly [string, string])[];
  readonly roots: ProductRoots;
}): readonly string[] {
  const supabase = path.join(args.root, stackDirPath(args.roots));
  mkdirSync(path.join(args.root, args.roots.migrations), { recursive: true });
  cpSync(path.join(args.repoRoot, stackConfigPath(args.roots)), path.join(supabase, 'config.toml'));
  writeFileSync(path.join(supabase, 'seed.sql'), '');
  const placed: string[] = [];
  for (const [file, content] of args.migrations) {
    // 宣言した名前のまま置く(落ちたときに `supabase` が示す名前が、仕様の宣言と同じになる)。
    const name = path.basename(file);
    writeFileSync(path.join(supabase, 'migrations', name), content);
    placed.push(name);
  }
  return placed;
}
