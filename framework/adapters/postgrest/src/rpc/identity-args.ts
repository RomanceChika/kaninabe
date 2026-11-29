import { WireIdentityError } from '@kaninabe/runtime/actor';
import { openIdentity } from '@kaninabe/runtime/actor/wire';
import type { WireIdentity } from '@kaninabe/runtime/ports';

/**
 * **RPC の引数に実行者の識別(`p_actor_id` / `p_actor_roles`)を書く唯一の場所**(`identityArgs`)。
 *
 * DB の関数が信用する 2 つの値は、ここだけが書く(`usecase.repository.ts` の暫定の例外を除く。known-gaps)。呼び出し側(手書きのリポジトリ)は
 * 識別を除いた引数と、封じた識別(`WireIdentity`)を渡す。口が 1 つなので、ロールに `system` を足す・`p_actor_id` を固定する、
 * といった書き間違いは、この関数の 1 か所の問題になる。書く場所は規則 `layer/no-wire-identity-keys`(S23)が閉じる。
 *
 * 引数の表(生成物の `rpcSignatures`)が識別の引数を載せている関数にだけ、識別から値を足す。失敗は、I/O の前に `WireIdentityError` で止まる。
 *
 * 呼び出し側の引数は、**自分の列挙できる欄と値を 1 度だけ写した写し**を検査し、送る引数もその写しだけから作る(元の引数は、
 * もう列挙も読みもしない)。列挙のたびに答えが変わる引数(`Proxy`・getter)でも、検査していない欄は送らない。
 */

/** 識別の引数の名前(`p_actor_` で始まる)。 */
export type IdentityParamName = `p_actor_${string}`;

/** 呼び出し側の引数の型(識別の引数は載せない。呼び出し側が書けない)。 */
export type ParamsWithoutIdentity<A> = { readonly [K in keyof A as K extends IdentityParamName ? never : K]: A[K] };

/** 関数 1 つの引数の表(引数名の並び)。 */
export interface IdentitySignature {
  /** 引数名(識別の引数を含む)。 */
  readonly params: readonly string[];
}

/** 関数名 → 引数の表(生成物 `rpcSignatures` と同じ形)。 */
export type IdentitySignatures = Readonly<Record<string, IdentitySignature>>;

/**
 * 引数名が識別の引数(`p_actor_` で始まる)かを返す。識別なしの口の拒否が、綴りを自分で書かずにこれを使う。
 *
 * @param name - 引数名
 * @returns 識別の引数か
 */
export function isIdentityParam(name: string): boolean {
  return /^p_actor_/u.test(name);
}

/**
 * 表が載せる識別の引数に、識別から値を作る。対応を持たない識別の引数は断る(新しい識別の引数は、先に対応を足す)。
 *
 * @param name - 識別の引数名
 * @param identity - 封じた識別
 * @returns 引数の値
 * @throws {WireIdentityError} 対応が無い・ロールが空のとき
 */
function identityValue(name: string, identity: WireIdentity): unknown {
  const opened = openIdentity(identity);
  switch (name) {
    case 'p_actor_id':
      return opened.actorId;
    case 'p_actor_roles':
      if (opened.roles.length === 0) throw new WireIdentityError('the identity has no roles, but the function requires them');
      return [...opened.roles];
    default:
      throw new WireIdentityError('the function lists an identity parameter that has no mapping');
  }
}

/**
 * 呼び出し側の引数に、識別の引数を足した引数を作る(呼び出し側の引数は書き換えない。返すのは別のオブジェクト)。
 *
 * 次の場合は I/O の前に `WireIdentityError` で止まる: ①関数名が表に無い ②呼び出し側が識別の引数を書いた ③表の載せていない引数がある
 * ④表が識別の引数を載せるのに対応が無い ⑤ロールを載せる関数なのにロールが空 ⑥識別が封じられていない(識別を使わない関数でも断る)。
 *
 * @param signatures - 関数の引数の表
 * @param fn - 関数名
 * @param params - 呼び出し側の引数(識別の引数を含まない)
 * @param identity - 封じた識別
 * @returns RPC に送る引数
 * @throws {WireIdentityError} 上の場合
 */
export function identityArgs(
  signatures: IdentitySignatures,
  fn: string,
  params: Readonly<Record<string, unknown>>,
  identity: WireIdentity,
): Readonly<Record<string, unknown>> {
  if (!Object.hasOwn(signatures, fn)) throw new WireIdentityError('the function is not in the signature table');
  const listed = (signatures[fn] as IdentitySignature).params;
  const given = Object.entries(params);
  if (given.some(([name]) => isIdentityParam(name))) throw new WireIdentityError('the caller wrote an identity parameter');
  if (given.some(([name]) => !listed.includes(name))) throw new WireIdentityError('the caller wrote a parameter the function does not list');
  // 識別は、足すものが無い関数でも先に開く(封じていない識別は、どの関数でも断る)。
  openIdentity(identity);
  const added = listed.filter(isIdentityParam).map((name) => [name, identityValue(name, identity)] as const);
  return Object.fromEntries([...given, ...added]);
}
