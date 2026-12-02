/**
 * テスト突合の入力(`registry` と `tests`)の既定値。J 群・N 群の実行口は、テストケース ID 台帳と app/ の走査結果を必須で受ける
 * (渡し忘れは型が止める)ので、突合を見ないテストはここの「何も走査できていない」値を渡す。
 */

import { buildTcRegistry } from '../../lib/testcase/registry.js';
import type { TcRegistry, TestScanResult } from '../../lib/testcase/types.js';
import { scanResult } from './trace-builder.js';

/** 台帳が空で、app/ を走査できていない(突合は何も見ない)。 */
export const NO_TRACE: { readonly registry: TcRegistry; readonly tests: TestScanResult } = { registry: buildTcRegistry([]), tests: scanResult({ available: false }) };
