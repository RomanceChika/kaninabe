/**
 * 封じた識別を開く口(`@kaninabe/runtime/actor/wire`)。
 *
 * import してよいのは adapter の識別の口(`identityArgs`)だけである(リンタ規則 `layer/no-wire-identity-keys` が、
 * ほかのファイルの import を止める)。
 */

import { openSealed } from './wire-identity';
import type { OpenedIdentity, WireIdentity } from './wire-identity';

/**
 * 封じた識別を開く。封じていない値(型の断言で偽造した値も)は `WireIdentityError` で止まる。
 *
 * @param identity - 封じた識別
 * @returns 凍った中身の写し
 */
export function openIdentity(identity: WireIdentity): OpenedIdentity {
  return openSealed(identity);
}
