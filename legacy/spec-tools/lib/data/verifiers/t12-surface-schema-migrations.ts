/**
 * T12 の土台の判定が共有する、**公開スキーマに関数・ビューを作る生成 migration の全数**(名前と出どころ)。
 *
 * 土台の連番の前後(`t12-surface-base.ts`・手書きの土台は `t12-surface-base-declared.ts`)と、土台の宣言の閉世界(同)が、同じ 1 つの一覧を読む
 * (各行は、作成時に要る土台の関数 `needs` も持つ。正は種類ごとにビルダーの隣の宣言で、ここに表を手で書かない)
 * (一覧を 2 か所に書くと、片方にだけ新しい生成 migration の種類が足される)。
 */

import type { ExternalSpecModel } from '../../model/external/types.js';
import { isInbound } from '../../model/external/types.js';
import type { UsecaseSpecModel } from '../../model/usecase/types.js';
import type { SpecModel } from '../../model/types.js';
import { INBOUND_CREATION_NEEDS, SAVE_POINT_CREATION_NEEDS, creationNeedsOf } from '../../sql/api-base.js';
import { viewCreationNeeds } from '../../sql/api-migration.js';
import { POLICY_CREATION_NEEDS } from '../../sql/rls-session-alive.js';
import { RPC_CREATION_NEEDS } from '../../sql/rpc-body.js';
import { hasMaskedColumns } from './t12-surface-view-order.js';
import type { DataTableSpecModel } from '../../model/data/types.js';

/** 公開スキーマに関数・ビューを作る生成 migration 1 本(名前と、どの宣言が出すか、作成時に要る土台の関数)。 */
export interface SchemaMigration {
  readonly migration: string;
  readonly origin: string;
  /**
   * 作成時に要る土台の関数(スキーマのほかに)。正は種類ごとにビルダーの隣にある宣言(`*_CREATION_NEEDS` / `viewCreationNeeds`)で、
   * 実際の生成 SQL との突合は `creation-needs-parity` が固定する(ここに表を手で書かない)。
   */
  readonly needs: readonly string[];
}

/**
 * 公開スキーマに関数・ビューを作る生成 migration の全数。
 *
 * 数えるのは、空の DB に順に当てるとき公開スキーマがまだ無ければその場で落ちるもの(**どれも SQL の組み立てが公開スキーマを直に書く**ことを
 * 種類ごとに確かめてある): 表の `kind: rpc` の関数(`create or replace function {公開スキーマ}.…`)・ポリシー(`{公開スキーマ}.session_alive()` を呼ぶ)・
 * `surface` のビュー・保存点の複合 RPC・受信の RPC。数えないもの: 権限の migration(公開スキーマを名指すが `to_regnamespace` の存在ガードの中に
 * 出るので、スキーマが無くても落ちない)と、`public` に作る関数 —— `kind: trigger` / `helper`(RLS 補助関数) / `send_limit`(送信の上限)。
 * 後者は公開スキーマを必要としない(`public.…` で作る)ので、「公開スキーマの関数」とは呼ばない。
 *
 * @param domain ドメイン仕様(隠し列の有無でビューの要るものが決まる)
 * @param dataTables 読み込み済みの data_table
 * @param usecases 読み込み済みの usecase_spec(保存点の複合 RPC。無ければ見ない)
 * @param external 読み込み済みの external_spec(受信の RPC。無ければ見ない)
 * @returns 全数(宣言順。並べ替えは呼び手が行う)
 */
export function surfaceSchemaMigrations(
  domain: SpecModel,
  dataTables: DataTableSpecModel,
  usecases: UsecaseSpecModel | undefined,
  external: ExternalSpecModel | undefined,
): readonly SchemaMigration[] {
  return [
    ...dataTables.tables.flatMap((table) => [
      ...(table.policiesMigration === undefined
        ? []
        : [{ migration: table.policiesMigration, origin: `table ${table.table} の policies_migration`, needs: creationNeedsOf(POLICY_CREATION_NEEDS) }]),
      ...(table.surfaceMigration === undefined
        ? []
        : [{ migration: table.surfaceMigration, origin: `table ${table.table} の surface_migration`, needs: creationNeedsOf(viewCreationNeeds(hasMaskedColumns(domain, table))) }]),
      ...table.functions
        .filter((fn) => fn.kind === 'rpc' && fn.migration !== undefined)
        .map((fn) => ({ migration: fn.migration ?? '', origin: `function ${fn.name}`, needs: creationNeedsOf(RPC_CREATION_NEEDS) })),
    ]),
    ...(usecases?.usecases ?? []).flatMap((usecase) =>
      usecase.saves.map((save) => ({
        migration: save.migration,
        origin: `usecase ${usecase.id} の保存点 ${save.id}`,
        needs: creationNeedsOf(SAVE_POINT_CREATION_NEEDS),
      })),
    ),
    ...(external?.catalog?.integrations ?? [])
      .filter(isInbound)
      .map((integration) => ({
        migration: integration.migration,
        origin: `受信 ${integration.id}`,
        needs: creationNeedsOf(INBOUND_CREATION_NEEDS),
      })),
  ];
}
