/**
 * `boundaries`(順序のある比較の境界の行。ADR-0020)を読む。
 *
 * 置き場は state_spec の `events[]` と access_spec の `creates` / `writes` / `deletes` / `reads`。
 * ここで見るのは**構造だけ**である —— 書いた型が読めるか・知らないキーが無いか。
 * 行が式の比較と合うか・結果が式と合うか・欠けている欄は V27 が見る(1 か所で名指すため、
 * 欠けた欄はパーサーでは落とさず、そのまま持ち上げる)。
 */

import type { BoundaryOutcome, BoundaryRow } from './types-boundary.js';
import { elementPointer, type SpecReporter } from './parse-common.js';
import { eachRecord, type YamlReader } from './yaml-reader.js';

/** 行に書けるキー(`BoundaryRow` と 1 対 1)。 */
const BOUNDARY_KEYS: readonly string[] = ['left', 'right', 'before', 'at', 'after', 'note', 'step'];

/** 結果に書ける、真偽以外の唯一の値(欄の範囲で断たれる点)。 */
export const OUT_OF_RANGE = 'out_of_range';

const BOUNDARIES_SUGGESTION =
  'boundaries: は "- left / right / before / at / after / note" を持つ要素のリストで書く' +
  '(left / right は式に書いた両辺。before / at / after は true / false / out_of_range)';

/** 両辺(パスの綴りか数値)を綴りへ。読めなければ null。 */
function operandText(reader: YamlReader, key: 'left' | 'right', reporter: SpecReporter): string | null {
  const value = reader.raw(key);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (value === undefined || value === null) {
    reporter.error(reader.pointer(key), `${key} がありません`, BOUNDARIES_SUGGESTION);
  } else {
    reporter.error(reader.pointer(key), `${key} は式に書いた両辺の綴りで書きます`, BOUNDARIES_SUGGESTION, { value: String(value) });
  }
  reporter.dropRows();
  return null;
}

/** 点の結果を読む。書かれていなければ undefined(V27 が不完全として名指す)。型違いは違反。 */
function outcomeOf(reader: YamlReader, key: 'before' | 'at' | 'after', reporter: SpecReporter): BoundaryOutcome | undefined {
  const value = reader.raw(key);
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean' || value === OUT_OF_RANGE) return value;
  reporter.error(reader.pointer(key), `${key} は true / false / ${OUT_OF_RANGE} で書きます`, BOUNDARIES_SUGGESTION, { value: String(value) });
  reporter.dropRows();
  return undefined;
}

/**
 * 規則・遷移の要素から `boundaries` を読む(書かれていなければ空)。
 *
 * @param reader `guard` / `when` を持つ要素の読み取り器
 * @param reporter 違反の記録先
 * @returns 読み取れた行(宣言順)
 */
export function parseBoundaries(reader: YamlReader, reporter: SpecReporter): readonly BoundaryRow[] {
  const base = reader.pointer('boundaries');
  const rows: BoundaryRow[] = [];
  eachRecord(reader.optionalList('boundaries', BOUNDARIES_SUGGESTION), base, reporter, BOUNDARIES_SUGGESTION, (row, index) => {
    row.rejectUnknownKeys(BOUNDARY_KEYS, 'boundaries の要素', `書けるのは ${BOUNDARY_KEYS.join(' / ')} だけ`);
    const left = operandText(row, 'left', reporter);
    const right = operandText(row, 'right', reporter);
    if (left === null || right === null) return;
    const before = outcomeOf(row, 'before', reporter);
    const at = outcomeOf(row, 'at', reporter);
    const after = outcomeOf(row, 'after', reporter);
    const note = row.optionalNote('note', BOUNDARIES_SUGGESTION);
    const step = row.optionalNumber('step', BOUNDARIES_SUGGESTION);
    rows.push({
      left,
      right,
      ...(before === undefined ? {} : { before }),
      ...(at === undefined ? {} : { at }),
      ...(after === undefined ? {} : { after }),
      ...(note === undefined ? {} : { note }),
      ...(step === undefined ? {} : { step }),
      location: reporter.location(elementPointer(base, index)),
    });
  });
  return rows;
}
