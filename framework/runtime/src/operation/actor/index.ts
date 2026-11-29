/**
 * 実行者の識別の型と誤り(`@kaninabe/runtime/actor`)。
 *
 * 出すのは**型と誤りだけ**で、識別を封じる口も開ける口も出さない。開ける口は `@kaninabe/runtime/actor/wire`、封じる口は
 * 定型・受信口・テストの口だけが持つ(`wire-identity.ts` の注記)。
 */

export type { Assurance, OpenedIdentity, WireIdentity } from './wire-identity';
export { WireIdentityError } from './wire-identity';
