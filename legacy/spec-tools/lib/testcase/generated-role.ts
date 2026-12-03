/**
 * 台帳のエントリが持つ `generatedRole`(行が、実装の木に生成されるテストで実現される宣言。仕組みの台帳だけが書く)。
 *
 * `TcRegistryEntry` の型そのものには欄を足さない(`needs.ts` の `needsOf` ・`owner.ts` の `ownerOf` と同じ流儀)。
 * 構造的に上位の型として足し、読む口はこのファイルの `generatedRoleOf` 1 本にする。
 * 書いた行のエントリの `implementation` は実装の参照を持たない空の参照(`file` と `testName` が空)なので、
 * `implementation.file` を読む前に必ずこの口で分ける。
 */

import type { TcRegistryEntry } from './types.js';

/** `generated_role` を書いた行の台帳エントリ。 */
export interface GeneratedRoleTcRegistryEntry extends TcRegistryEntry {
  readonly generatedRole: string;
}

/**
 * エントリの `generatedRole`。
 *
 * @param entry 台帳のエントリ
 * @returns 書かれた役割の名前(書かれていなければ null)
 */
export function generatedRoleOf(entry: TcRegistryEntry): string | null {
  return 'generatedRole' in entry && typeof entry.generatedRole === 'string' ? entry.generatedRole : null;
}
