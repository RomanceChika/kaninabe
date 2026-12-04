/**
 * RLS のポリシーの閉世界の判定(`policy-parity.test.ts` が実 DB の `pg_policies` に当てる純関数。DB に触れない)。
 *
 * 見るのは**全コマンド**である(点検 5 回目 A5-3)。以前は `cmd in ('SELECT', 'ALL')` だけを読んでいたので、書き込みの
 * ポリシー(`for insert` / `for update` / `for delete`)は突合の目の外にあり、消したはずの直接 UPDATE のポリシーが
 * migration の作り直しで実 DB に残っていても誰も気づかなかった。書き込みは service_role の RPC だけ(保証 writes_only_via_rpc)
 * なので、期待は「書き込みのポリシーが 0 本」で、1 本でもあれば余分として落とす(付与が 1 つ戻れば、本人の状態も
 * セッションの生死も見ない直接の書き込みが開く)。
 */

import 'server-only';

/** `pg_policies` の 1 行(突合に使う欄だけ)。 */
export interface PolicyRow {
  readonly table: string;
  readonly policy: string;
  /** `SELECT` / `INSERT` / `UPDATE` / `DELETE` / `ALL`。 */
  readonly cmd: string;
}

/** 閉世界の分類(期待表のテーブルと内部テーブル)。 */
export interface PolicyClosedWorld {
  /** `access_spec` を持つテーブル(期待表のキー)。 */
  readonly specTables: readonly string[];
  /** 誰にも読ませない内部テーブル(data_table の `internal: true`)。 */
  readonly internalTables: readonly string[];
}

/** 書き込みのコマンド(期待は 0 本)。 */
const WRITE_COMMANDS: ReadonlySet<string> = new Set(['INSERT', 'UPDATE', 'DELETE']);

/**
 * 実 DB の 1 行が、閉世界のどこにも属さない・属してはいけない場合の指摘(名前の過不足は別に見る)。
 *
 * @param row - `pg_policies` の 1 行
 * @param world - 閉世界の分類
 * @returns 指摘の並び(空 = この行は閉世界に収まっている)
 */
export function policyRowProblems(row: PolicyRow, world: PolicyClosedWorld): readonly string[] {
  const problems: string[] = [];
  if (!world.specTables.includes(row.table) && !world.internalTables.includes(row.table)) {
    problems.push(
      `[対象外] ${row.table}: 検査の閉世界に無いテーブルにポリシー ${row.policy}(${row.cmd})があります` +
        `（access_spec を書いて期待表に載せるか、読ませない内部テーブルとして data_table に internal: true を宣言する）`,
    );
  }
  if (row.cmd === 'ALL') {
    problems.push(
      `[余分] ${row.table}: ポリシー ${row.policy} が for all で作られています` +
        `（読み取りは for select で書く。for all は読み取りと書き込みを許しながら突合の検査を素通りする）`,
    );
  }
  if (WRITE_COMMANDS.has(row.cmd)) {
    problems.push(
      `[余分] ${row.table}: 書き込みのポリシー ${row.policy}(for ${row.cmd.toLowerCase()})があります` +
        `（書き込みは service_role の RPC だけで、書き込みのポリシーは 0 本が期待。migration で drop policy する）`,
    );
  }
  if (row.cmd === 'SELECT' && world.internalTables.includes(row.table)) {
    problems.push(
      `[余分] ${row.table}: 内部テーブルに読み取りポリシー ${row.policy} があります` +
        `（access_spec を持たないテーブルは全不可視が期待。ポリシーを消すか、ドメイン仕様に載せる）`,
    );
  }
  return problems;
}

/**
 * 期待表のテーブルごとの、実 DB の `for select` のポリシー名(名前の過不足の材料。ALL と書き込みは `policyRowProblems` が別に落とす)。
 *
 * @param rows - `pg_policies` の全行
 * @param specTables - 期待表のテーブル
 * @returns テーブル → select のポリシー名
 */
export function selectPoliciesByTable(rows: readonly PolicyRow[], specTables: readonly string[]): ReadonlyMap<string, readonly string[]> {
  const byTable = new Map<string, string[]>(specTables.map((table) => [table, []]));
  for (const row of rows) if (row.cmd === 'SELECT') byTable.get(row.table)?.push(row.policy);
  return byTable;
}
