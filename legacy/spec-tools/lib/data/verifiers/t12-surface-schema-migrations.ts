/**
 * T12 の土台の判定が共有する、**公開スキーマに関数・ビューを作る生成 migration の全数**(名前と出どころ)。
 *
 * 土台の連番の前後(`t12-surface-base.ts`)と、土台の宣言の閉世界(`t12-surface-base-declared.ts`)が、同じ 1 つの一覧を読む
 * (一覧を 2 か所に書くと、片方にだけ新しい生成 migration の種類が足される)。
 */

import type { ExternalSpecModel } from '../../model/external/types.js';
import { isInbound } from '../../model/external/types.js';
import type { UsecaseSpecModel } from '../../model/usecase/types.js';
import type { DataTableSpecModel } from '../../model/data/types.js';

/** 公開スキーマに関数・ビューを作る生成 migration 1 本(名前と、どの宣言が出すか)。 */
export interface SchemaMigration {
  readonly migration: string;
  readonly origin: string;
}

/**
 * 公開スキーマに関数・ビューを作る生成 migration の全数。
 *
 * 数えるのは、空の DB に順に当てるとき公開スキーマがまだ無ければその場で落ちるもの: 定型 RPC・RLS 補助関数・ポリシー
 * (`{公開スキーマ}.session_alive()` を呼ぶ)・`surface` のビュー・保存点の複合 RPC・受信の RPC。権限の migration は、公開スキーマを
 * 名指すが `to_regnamespace` の存在ガードの中に出るので数えない(スキーマが無くても落ちない)。
 *
 * @param dataTables 読み込み済みの data_table
 * @param usecases 読み込み済みの usecase_spec(保存点の複合 RPC。無ければ見ない)
 * @param external 読み込み済みの external_spec(受信の RPC。無ければ見ない)
 * @returns 全数(宣言順。並べ替えは呼び手が行う)
 */
export function surfaceSchemaMigrations(
  dataTables: DataTableSpecModel,
  usecases: UsecaseSpecModel | undefined,
  external: ExternalSpecModel | undefined,
): readonly SchemaMigration[] {
  return [
    ...dataTables.tables.flatMap((table) => [
      ...(table.policiesMigration === undefined
        ? []
        : [{ migration: table.policiesMigration, origin: `table ${table.table} の policies_migration` }]),
      ...(table.surfaceMigration === undefined
        ? []
        : [{ migration: table.surfaceMigration, origin: `table ${table.table} の surface_migration` }]),
      ...table.functions
        .filter((fn) => fn.migration !== undefined)
        .map((fn) => ({ migration: fn.migration ?? '', origin: `function ${fn.name}` })),
    ]),
    ...(usecases?.usecases ?? []).flatMap((usecase) =>
      usecase.saves.map((save) => ({
        migration: save.migration,
        origin: `usecase ${usecase.id} の保存点 ${save.id}`,
      })),
    ),
    ...(external?.catalog?.integrations ?? [])
      .filter(isInbound)
      .map((integration) => ({
        migration: integration.migration,
        origin: `受信 ${integration.id}`,
      })),
  ];
}
