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
 * 送る引数は、写した欄(元の順)に識別の欄(表の順)を足して、**欄名と添字の代入だけ**で組み立てる(展開構文・反復子・`Object.entries` /
 * `Object.fromEntries`・`map` / `concat` / `push` などに頼らない)。ロールは開いた新しい配列をそのまま運ぶ。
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
 * 文字列の並びを、添字で 1 つずつ新しい配列へ写す(展開構文も反復子も `slice` も使わない。送る引数までの道は、配列の反復に頼らない)。
 *
 * @param source - 写す並び
 * @returns 新しい配列
 */
export function copyStrings(source: readonly string[]): string[] {
  const copy: string[] = [];
  for (let index = 0; index < source.length; index += 1) copy[index] = source[index] as string;
  return copy;
}

/**
 * 表が載せる識別の引数に、開いた識別から値を作る。対応を持たない識別の引数は断る(新しい識別の引数は、先に対応を足す)。
 *
 * @param name - 識別の引数名
 * @param opened - 開いた識別(ロールは開くたびの新しい凍った配列。そのまま運ぶ)
 * @returns 引数の値
 * @throws {WireIdentityError} 対応が無い・ロールが空のとき
 */
function identityValue(name: string, opened: ReturnType<typeof openIdentity>): unknown {
  switch (name) {
    case 'p_actor_id':
      return opened.actorId;
    case 'p_actor_roles':
      if (opened.roles.length === 0) throw new WireIdentityError('the identity has no roles, but the function requires them');
      return opened.roles;
    default:
      throw new WireIdentityError('the function lists an identity parameter that has no mapping');
  }
}

/**
 * 表が名前を載せているかを、添字で探す(`includes` を使わない)。
 *
 * @param listed - 表の引数名
 * @param name - 探す名前
 * @returns 載せていれば真
 */
function lists(listed: readonly string[], name: string): boolean {
  for (let index = 0; index < listed.length; index += 1) {
    if (listed[index] === name) return true;
  }
  return false;
}

/**
 * 送る引数に 1 つ欄を足す(代入ではなく定義なので、`__proto__` という名前でも prototype を書き換えない)。
 *
 * @param target - 送る引数
 * @param name - 欄名
 * @param value - 値
 */
function put(target: Record<string, unknown>, name: string, value: unknown): void {
  Object.defineProperty(target, name, { value, enumerable: true, writable: true, configurable: true });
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
  const names = Object.keys(params);
  for (let index = 0; index < names.length; index += 1) {
    const name = names[index] as string;
    if (isIdentityParam(name)) throw new WireIdentityError('the caller wrote an identity parameter');
    if (!lists(listed, name)) throw new WireIdentityError('the caller wrote a parameter the function does not list');
  }
  // 識別は、足すものが無い関数でも先に開く(封じていない識別は、どの関数でも断る)。
  const opened = openIdentity(identity);
  // 識別の値を全部作ってから(対応が無い・ロールが空はここで断る)、呼び出し側の値を読む。断りは、値を 1 つも読む前に決まる。
  const identityNames: string[] = [];
  const identityValues: unknown[] = [];
  for (let index = 0; index < listed.length; index += 1) {
    const name = listed[index] as string;
    if (!isIdentityParam(name)) continue;
    identityNames[identityNames.length] = name;
    identityValues[identityValues.length] = identityValue(name, opened);
  }
  const wire: Record<string, unknown> = {};
  for (let index = 0; index < names.length; index += 1) put(wire, names[index] as string, params[names[index] as string]);
  for (let index = 0; index < identityNames.length; index += 1) put(wire, identityNames[index] as string, identityValues[index]);
  return wire;
}
