/**
 * T12 のうち **surface_spec の宣言**(土台の名前・前後関係と、手書きで残すビューの宣言)の検査。
 *
 * T12 の下位検査の 1 つで、見る相手は surface_spec の宣言である。土台の宣言が**あるか**(どちらか 1 つ・手書きの土台の接地)は
 * `t12-surface-base-declared.ts`、surface のビューは `t12-surface-views.ts`、ビューと RLS 補助関数の前後関係は
 * `t12-surface-view-order.ts`、表の権限は `t12-grants.ts` が見る。
 *
 * 見るのは 3 つ。
 *
 * | 何 | なぜ |
 * |---|---|
 * | 土台の名前が `{14 桁}_{exposedSchema}_base.sql` の形で(`surface_base_migration`)、**連番が公開スキーマに関数・ビューを作る生成 migration すべてより前**であること。手書きの土台(`hand_written_base`)も連番は同じ規則 | 空の DB に順に当てるとき、スキーマがまだ無ければ `create or replace function {公開スキーマ}.…` はその場で落ちる。**番号でしか表せない前後関係**なので宣言の段で見る。名前の規則は適用済みでないファイルにだけ効く(`t12-surface-naming.ts`)。手書きの土台の名前は規則の外(適用済みの歴史の名前であり、動かせない) |
 * | `hand_written_views` に宣言できるのが `internal: true` の data_table だけであること | 列の正が仕様に無い表だけが「生成物にできない」。entity_spec を持つ表を宣言できるなら、それは免除リストである |
 * | 同じ表が `hand_written_views` と `surface_migration` の**両方を宣言しない**こと | 「手書きで残す」と「生成する」を同時に宣言すると、どちらが正か読めない。生成物にしたら宣言を外す |
 *
 * ## 土台を宣言しない道は無い
 *
 * かつては土台の宣言が無い構成(歴史のあるリポジトリ)で 1 つも鳴らなかった。宣言が無いことが、空の DB に当てると最初の文で落ちる系を
 * 緑のまま通す穴になっていたので、いまは `surface_base_migration` か `hand_written_base` のどちらかが必須である(`t12-surface-base-declared.ts`)。
 * 免除の口でも消し込み式の warning でもない。
 */

import type { SurfaceSpecModel, HandWrittenViewDecl } from '../../model/surface/types.js';
import type { Finding } from '../../kernel/finding.js';
import type { SourceLocation } from '../../model/types.js';
import type { ExternalSpecModel } from '../../model/external/types.js';
import type { UsecaseSpecModel } from '../../model/usecase/types.js';
import type { DataTableSpecModel } from '../../model/data/types.js';
import { judgeSurfaceName, nameSuggestion } from './t12-surface-naming.js';
import { hasSequence, sequenceOf, t12Finding } from './t12-surface-views.js';
import { surfaceSchemaMigrations, type SchemaMigration } from './t12-surface-schema-migrations.js';

/**
 * surface_spec の宣言(土台の名前・手書きで残すビュー)を見る。
 *
 * @param model 読み込み済みの surface_spec
 * @param dataTables 読み込み済みの data_table
 * @param seen 既に使われている migration 名(出どころつき)
 * @param exposedSchema 外に出すスキーマの名前(名前の規則の正)
 * @returns 違反のリスト
 */
export function checkSurfaceSpec(
  model: SurfaceSpecModel,
  dataTables: DataTableSpecModel,
  seen: Map<string, string>,
  exposedSchema: string,
): Finding[] {
  const spec = model.spec;
  if (spec === null) return [];
  const findings: Finding[] = [];
  const declared = spec.surfaceBaseMigration;
  if (declared !== undefined) {
    findings.push(...checkBaseName(declared, spec.location, exposedSchema));
    const first = seen.get(declared);
    if (first !== undefined) {
      findings.push(
        t12Finding({
          message: `surface_base_migration ${declared} が ${first} と重複しています`,
          location: { ...spec.location, pointer: 'surface_base_migration' },
          suggestion: '生成物 1 つにつき migration 1 本にする(生成器は同じファイルを 2 度書けない)',
          counterexample: { migration: declared, first },
        }),
      );
    }
    seen.set(declared, 'surface_spec の surface_base_migration');
  }
  return [...findings, ...checkHandWrittenViews(spec.handWrittenViews, dataTables)];
}

/** 土台の名前を名前の規則で見る(置き場の実在では免除しない)。 */
function checkBaseName(declared: string, location: { readonly file: string }, exposedSchema: string): Finding[] {
  const verdict = judgeSurfaceName(declared, { kind: 'base' }, exposedSchema);
  if (verdict.kind === 'ok') return [];
  return [
    t12Finding({
      message: `surface_base_migration ${declared} が決まった名前になっていません`,
      location: { ...location, pointer: 'surface_base_migration' },
      suggestion: nameSuggestion(verdict.expected, '中身はどのアプリでも同じ 1 枚である'),
      counterexample: { migration: declared, expected: `{14 桁}${verdict.expected}` },
    }),
  ];
}

/** 手書きで残すビューが「列の正が仕様に無い表」だけであることを見る。 */
function checkHandWrittenViews(
  views: readonly HandWrittenViewDecl[],
  dataTables: DataTableSpecModel,
): Finding[] {
  return views.flatMap((view) => {
    const target = dataTables.tables.find((table) => table.table === view.table);
    if (target === undefined) {
      return [
        t12Finding({
          message: `hand_written_views の ${view.table} に対応する data_table がありません`,
          location: view.location,
          suggestion: 'table にその表の data_table の table を書く(綴り違いを直すか、宣言を消す)',
          counterexample: { table: view.table },
        }),
      ];
    }
    if (!target.internal) {
      return [
        t12Finding({
          message: `hand_written_views に ${view.table} は宣言できません(内部テーブルではありません)`,
          location: view.location,
          suggestion:
            'ドメイン仕様に現れる表のビューは entity_spec と access_spec から導けるので生成物にする' +
            '(surface_migration を宣言する)。ここは導けない表だけの欄であり、免除リストではない',
          counterexample: { table: view.table, reason: view.reason },
        }),
      ];
    }
    if (target.surfaceMigration !== undefined) {
      return [
        t12Finding({
          message: `hand_written_views の ${view.table} は surface_migration も宣言しています`,
          location: view.location,
          suggestion:
            'そのビューは生成物である。hand_written_views の行を削除する' +
            '(「手書きで残す」と「生成する」の両方を宣言すると、どちらが正か読めない)',
          counterexample: { table: view.table, surface_migration: target.surfaceMigration },
        }),
      ];
    }
    return [];
  });
}

/**
 * 公開スキーマの土台が、公開スキーマに関数・ビューを作るどの生成 migration よりも前に当たることを見る。
 *
 * 土台は生成する(`surface_base_migration`)か手書き(`hand_written_base`)かのどちらでも、連番の規則は同じである。
 * 両方を宣言しているときは生成するほうを見る(両方の宣言そのものは `checkBaseDeclaration` が error にする)。
 * 手書きの土台が複数のファイルなら、ファイルごとに見る(土台の一部が遅れていれば、そのファイルを名指す)。
 *
 * @param model 読み込み済みの surface_spec
 * @param dataTables 読み込み済みの data_table
 * @param usecases 読み込み済みの usecase_spec(保存点の複合 RPC。無ければ見ない)
 * @param external 読み込み済みの external_spec(受信の RPC。無ければ見ない)
 * @returns 違反のリスト(前に当たらない相手を 1 つ名指す)
 */
export function checkSurfaceBaseOrder(
  model: SurfaceSpecModel,
  dataTables: DataTableSpecModel,
  usecases?: UsecaseSpecModel,
  external?: ExternalSpecModel,
): Finding[] {
  const spec = model.spec;
  if (spec === null || spec === undefined) return [];
  const needing = surfaceSchemaMigrations(dataTables, usecases, external);
  const location = { ...spec.location };
  if (spec.surfaceBaseMigration !== undefined) {
    return orderFinding(spec.surfaceBaseMigration, needing, { key: 'surface_base_migration', location: { ...location, pointer: 'surface_base_migration' }, handWritten: false });
  }
  // 手書きの土台は、一覧のファイルごとに見る(遅れているファイルを名指す)。生成 migration の名前なら、原因は名前の衝突
  // (`checkBaseDeclaration` が 1 件で言う)なので、連番の前後を重ねて言わない。
  return (spec.handWrittenBase?.migrations ?? []).flatMap((declared, index) =>
    needing.some((entry) => entry.migration === declared)
      ? []
      : orderFinding(declared, needing, {
          key: 'hand_written_base の migration',
          location: { ...location, pointer: `hand_written_base.migrations[${index}]` },
          handWritten: true,
        }),
  );
}

/** 土台 1 つ(ファイル)の連番の前後の指摘の置き方。 */
interface OrderTarget {
  readonly key: string;
  readonly location: SourceLocation;
  readonly handWritten: boolean;
}

/** 土台のファイル 1 つが、スキーマを要る生成 migration より前に当たらなければ、一番早い相手を 1 つ名指す。 */
function orderFinding(declared: string, needing: readonly SchemaMigration[], target: OrderTarget): Finding[] {
  const base = sequenceOf(declared);
  const earlier = needing
    // 連番を持たない名前は並びに位置が無い(名前の形の指摘が 1 つの原因を言うので、順序の相手に数えない)。
    .filter((entry) => hasSequence(entry.migration) && sequenceOf(entry.migration) <= base)
    .sort((a, b) => a.migration.localeCompare(b.migration));
  const first = earlier[0];
  if (first === undefined) return [];
  // 相手は 1 つだけ名指す(全部並べても直し方は「土台の連番を一番早い相手より小さくする」の 1 つで、
  // 残りは同じ 1 手で一緒に消える)。件数は反例に添える。
  return [
    t12Finding({
      message:
        `${target.key} ${declared} が ${first.migration}(${first.origin})より後に当たります` +
        `(公開スキーマに関数・ビューを作る生成 migration ${earlier.length} 本より後)`,
      location: target.location,
      suggestion: target.handWritten
        ? `生成 migration の連番を手書きの土台(${declared})より後にする(公開スキーマに関数・ビューを作る生成 migration は、` +
          'スキーマを作る土台より後でなければ当たらない)。適用済みの migration の名前は動かせないので、直せるのは未適用の生成 migration だけである'
        : `surface_base_migration の連番を ${first.migration} より小さくする` +
          '(公開スキーマに関数・ビューを作る生成 migration は、スキーマを作る土台より後でなければ当たらない)。' +
          '既に適用済みの版より小さい番号は後から宣言できないので、歴史のある DB でこれを満たせないなら、' +
          'surface_base_migration を消し、hand_written_base で土台を持つ手書きの migration を名指す',
      counterexample: { surface_base: declared, after: first.migration, origin: first.origin, count: String(earlier.length) },
    }),
  ];
}
