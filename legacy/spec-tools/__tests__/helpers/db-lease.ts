/** 単体テスト用の、DB の許可(`DbLease`)の偽物。ロックを持つ子プロセスを起こさずに「持っている」状態を作る。 */

import type { ChildProcess } from 'node:child_process';
import type { DbLease } from '../../lib/targets/supabase/samples/db-reset.js';

/**
 * いま持っている許可(子は生きていて、取り直しに失敗していない)。
 *
 * @returns 許可
 */
export function heldLease(): DbLease {
  return { holder: { exitCode: null, signalCode: null, stdin: { end: () => undefined }, on: (_event: string, done: () => void) => done(), kill: () => true } as unknown as ChildProcess, lost: false };
}
