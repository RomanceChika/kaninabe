/**
 * 台帳のエントリが持つ `needs`(test case が、入口の持ち主のあとに実装を走らせるカタログ。ADR-0021)。
 *
 * `TcRegistryEntry` の型そのものには欄を足さない(C24 の写し元の閉包に入る葉で、触ると RPC のモデルの hash が動く)。
 * 構造的に上位の型として足し、読む口はこのファイルの `needsOf` 1 本にする(`owner.ts` の `ownerOf` と同じ流儀)。
 * `needs` を持たない test case のエントリには鍵ごと無く、持つのは仕様に `needs` を書いた test case だけである。
 */

import type { TcRegistryEntry } from './types.js';

/** `needs` つきの台帳エントリ(仕様の `needs` を写し取ったもの)。 */
export interface NeedingTcRegistryEntry extends TcRegistryEntry {
  readonly needs: readonly string[];
}

/**
 * エントリの `needs`。
 *
 * @param entry 台帳のエントリ
 * @returns 書かれた持ち主の id の並び(書かれていなければ空)
 */
export function needsOf(entry: TcRegistryEntry): readonly string[] {
  return 'needs' in entry && Array.isArray(entry.needs) ? (entry.needs as readonly string[]) : [];
}
