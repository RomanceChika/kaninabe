/**
 * **不変条件の書き込みの端のうち、どの DB の執行点も発火しないもの**を、理由つきで受け入れる閉じた表と、その照らし
 * (`data-table-parity.test.ts` が呼ぶ。fix25s)。
 *
 * 端の母集合は生成物 `invariantEdgeGaps`(判定の本体は legacy/spec-tools/lib/sql/ddl-ref-check-edges.ts の `invariantEdgeGapsOf`。
 * `formal` が check / state_dependency の不変条件ごとに、式が読む表の挿入・読む列と参照の欄の更新(状態の遷移を含む)を数え、
 * `db_constraint` / `trigger` / 生成した相手の端のどれも発火しない端)である。**表に無い端は赤・表にあって母集合に無い行も赤**
 * (直ったのに行を残すと、次に同じ端が開いても黙る)。受け入れは名指しの行と**理由と、理由を示す試験の ID** だけで、試験の ID は
 * **その行の表と不変条件の組の試験の登録簿**(その表の data_table の md の test_cases で `spec_ids` にその不変条件の ID を持つもの。
 * 生成物 `dataTableInvariantTestCaseIds`)に実在しなければ赤(以前は ID の形しか見ず(点検 D25s-4)、次に登録簿のどこかにあれば通したので
 * 別の表の実在する ID の打ち間違いが緑で(点検 D25s2-3)、その次は表の範囲で照らしたので同じ表の別の不変条件の ID が緑だった。点検 D25s3-5)。
 * 表や不変条件の単位の免除は無い。
 *
 * 受け入れの行は表の data_table の宣言 `parity_accepts` が正で、生成物 `dataTableParityAccepts.invariantEdges` を読む(点検 26 回目 A26-1)。
 * 照らしの本体を仕組みの側へ移すこと(観察 O-2)は、製品のテストの部品が `@kaninabe/runtime/testing/**` を引けない境界(テストの軸の
 * 3 分類だけ。testing/integration.md)から、ここでは見送った。
 */

import 'server-only';
import { dataTableParityAccepts } from '@/domain/generated/data-table-expectations';

/** 端 1 つ。 */
interface InvariantEdge {
  readonly invariant: string;
  readonly table: string;
  readonly edge: string;
}

/** 受け入れる端 1 行。 */
export interface InvariantEdgeAccept extends InvariantEdge {
  /** なぜ執行点が要らないか(その端を書く口が無い・別の執行点が先に断る、など)。 */
  readonly reason: string;
  /** 理由を示す試験の ID(data_table の md の test_cases に載る `TC-…`。理由が本当かを実 DB で見張る)。 */
  readonly test: string;
}

/**
 * 受け入れる端の閉じた表(不変条件 ID・表・端の順)。**正は表の data_table の `parity_accepts`(`check: invariant_edge`)**で、ここは生成物を
 * 読むだけである(点検 26 回目 A26-1: 以前は製品の表名・関数名をここに文字列で持ち、題材の通し実行で data-table-parity ごと外れた)。
 */
export const INVARIANT_EDGE_ACCEPTS: readonly InvariantEdgeAccept[] = dataTableParityAccepts.invariantEdges;

/** 照らしの鍵。 */
function keyOf(edge: InvariantEdge): string {
  return `${edge.invariant} / ${edge.table} / ${edge.edge}`;
}

/**
 * 覆われていない端と受け入れの表の食い違い。
 *
 * @param gaps 覆われていない端(生成物 `invariantEdgeGaps`)
 * @param accepts 製品の受け入れの表
 * @param registry 試験の登録簿(表 → 不変条件 → その不変条件を見る試験の ID。生成物 `dataTableInvariantTestCaseIds`)
 * @returns 食い違いの文面(無ければ空)
 */
export function edgeGapProblems(gaps: readonly InvariantEdge[], accepts: readonly InvariantEdgeAccept[], registry: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>): string[] {
  const problems: string[] = [];
  const accepted = new Set(accepts.map(keyOf));
  const open = new Set(gaps.map(keyOf));
  for (const gap of gaps) {
    if (!accepted.has(keyOf(gap)))
      problems.push(
        `[覆われていない端] ${keyOf(gap)} —— この書き込みで不変条件が破れても、どの DB の執行点も発火しません` +
          '(相手の表の執行点を足す・fires の列を足す。受け入れるなら理由つきで受け入れの表に名指す)',
      );
  }
  for (const accept of accepts) {
    if (accept.reason.trim() === '') problems.push(`[理由の無い受け入れ] ${keyOf(accept)}`);
    if (!(registry[accept.table]?.[accept.invariant] ?? []).includes(accept.test)) {
      problems.push(
        `[試験の無い受け入れ] ${keyOf(accept)} —— 試験の ID「${accept.test}」が ${accept.table} の ${accept.invariant} の試験の登録簿(その表の data_table の md の test_cases のうち、` +
          `spec_ids に ${accept.invariant} を持つもの)にありません(理由を示す試験をその表の test_cases に載せて spec_ids に不変条件の ID を書き、その ID を test に書く。理由が本当かを実 DB で見張る)`,
      );
    }
    if (!open.has(keyOf(accept))) problems.push(`[要らなくなった受け入れ] ${keyOf(accept)} —— 端はもう覆われています(行を消す)`);
  }
  return problems;
}
