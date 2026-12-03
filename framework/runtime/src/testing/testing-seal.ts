/**
 * テストが識別を作る口(`@kaninabe/runtime/testing/identity`)。
 *
 * 本番の識別は定型(`_template/`)と受信口(`inbound/`)だけが封じる。リポジトリの単体テストは、定型を通さずに
 * 「この実行者・このロールの識別」を渡したいので、封じる手をここに 1 本だけ置く。
 *
 * **これはテストのためだけの封じる口である。** 型では守れず、守るのは境界の分類(テスト基盤の要素)とリンタ規則 `layer/no-wire-identity-keys`
 * (本番のコードがこの口の指定や `testing/testing-seal` の相対の指定を import すると赤。免除は無い)。
 * 口の実体は条件で 2 つに分かれる(`kaninabe-source` 条件はソース・利用側は配布物)。1 つの世界に実体は 1 つなので、
 * この口で作った識別は、同じ世界の開ける口(`@kaninabe/runtime/actor/wire`)で開ける。
 */

import { sealIdentity } from '../operation/actor/wire-identity';
import type { Assurance, WireIdentity } from '../operation/actor/wire-identity';

/**
 * テストの識別を封じる。
 *
 * @param opened - 封じる値(実行者 ID・ロール。`assurance` を省くと `null`)
 * @param opened.actorId - 実行者 ID(未ログイン・system は `null`)
 * @param opened.roles - ロール
 * @param opened.assurance - 認証の強さ(省略は `null`)
 * @returns 封じた識別
 */
export function testIdentity(opened: {
  readonly actorId: string | null;
  readonly roles: readonly string[];
  readonly assurance?: Assurance | null;
}): WireIdentity {
  return sealIdentity({ actorId: opened.actorId, roles: opened.roles, assurance: opened.assurance ?? null });
}
