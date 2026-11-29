/**
 * 実行者の識別(`WireIdentity`)の封と開封。
 *
 * DB の関数が信用する 2 つの値(`p_actor_id` / `p_actor_roles`)の元になる識別は、**封じた値でしか運べない**。封は型だけの
 * 印ではなく、値そのものが持つ非公開の欄(ES の `#` 欄)である —— 構造が同じ別の値・`{}`・複製・`Proxy`・型の断言は、
 * 実行時にも開けず `WireIdentityError` で止まる(閉じる側に倒れる)。封じた値は凍っていて、`JSON.stringify` は `{}` を返す
 * (ログに識別が漏れない)。
 *
 * **封じる口(`sealIdentity`)と開ける口(`openSealed`)はパッケージの本番の口に出ない。** 開ける口は
 * `@kaninabe/runtime/actor/wire`(`openIdentity`)の 1 本で、import してよいのは adapter の識別の口だけである(リンタ規則
 * `layer/no-wire-identity-keys`)。封じるのは定型(`_template/`)と受信口(`inbound/`)だけで、テストが識別を作る口は
 * `./testing-seal` の 1 本である。
 *
 * @see ../../../../docs/rules/process/backend/system/standards/conventions/server-actions.md
 */

/** 認証の強さ(`multi` は多要素認証を済ませたセッション)。 */
export type Assurance = 'single' | 'multi';

declare const wireIdentityBrand: unique symbol;

/** DB に運んでよい識別。作れるのは封じる口だけで、構造が同じ値は代入できない(型の封)。 */
export interface WireIdentity {
  readonly [wireIdentityBrand]: true;
}

/** 開いた識別の中身。 */
export interface OpenedIdentity {
  /** 実行者 ID(未ログイン・system・受信は `null`)。 */
  readonly actorId: string | null;
  /** 判断に使った解決済みロール。 */
  readonly roles: readonly string[];
  /** 認証の強さ(まだ運ばないときは `null`)。 */
  readonly assurance: Assurance | null;
}

/** 識別を封じられない・開けないときの誤り(値は文面に出さない)。 */
export class WireIdentityError extends Error {
  /**
   * 理由を持つ誤りを作る。
   *
   * @param message - 理由(固定の語。実行者 ID・ロールの値は載せない)
   */
  constructor(message: string) {
    super(message);
    this.name = 'WireIdentityError';
  }
}

/** 封じた値の実体(`#` 欄が封である。外からは名前も型も届かない)。 */
class Sealed {
  readonly #actorId: string | null;
  readonly #roles: readonly string[];
  readonly #assurance: Assurance | null;

  /**
   * 検査を通った中身を封じる(ロールは写して凍らせ、封じた値そのものも凍らせる)。
   *
   * @param opened - 検査を通った中身
   */
  constructor(opened: OpenedIdentity) {
    this.#actorId = opened.actorId;
    this.#roles = Object.freeze([...opened.roles]);
    this.#assurance = opened.assurance;
    Object.freeze(this);
  }

  /**
   * 封じた値から中身を取り出す(凍った写しを返す)。
   *
   * @param value - 開ける値
   * @returns 中身
   * @throws {WireIdentityError} 封じた値でないとき
   */
  static open(value: unknown): OpenedIdentity {
    if (typeof value !== 'object' || value === null || !(#actorId in value)) {
      throw new WireIdentityError('the value is not a sealed identity');
    }
    return Object.freeze({ actorId: value.#actorId, roles: Object.freeze([...value.#roles]), assurance: value.#assurance });
  }
}

/**
 * 封じる前の値の検査(実行者 ID は `null` か空でない文字列・ロールは空でない文字列の配列・認証の強さは決まった 3 通り)。
 *
 * @param value - 検査する値
 * @returns 検査を通った中身
 * @throws {WireIdentityError} 形が違うとき(値は文面に出さない)
 */
function checked(value: unknown): OpenedIdentity {
  if (typeof value !== 'object' || value === null) throw new WireIdentityError('the identity is not an object');
  const { actorId, roles, assurance } = value as Record<string, unknown>;
  if (actorId !== null && (typeof actorId !== 'string' || actorId === '')) throw new WireIdentityError('the actor id is neither null nor a non-empty string');
  if (!Array.isArray(roles) || roles.some((role) => typeof role !== 'string' || role === '')) throw new WireIdentityError('the roles are not an array of non-empty strings');
  if (assurance !== null && assurance !== 'single' && assurance !== 'multi') throw new WireIdentityError('the assurance is not single, multi or null');
  return { actorId, roles: roles as readonly string[], assurance };
}

/**
 * 識別を封じる(定型・受信口・テストの口だけが呼ぶ。パッケージの本番の口には出ない)。
 *
 * @param opened - 封じる値(実行者 ID・ロール・認証の強さ)。ロールは写して凍らせる
 * @returns 封じた識別
 * @throws {WireIdentityError} 値の形が違うとき
 */
export function sealIdentity(opened: OpenedIdentity): WireIdentity {
  return new Sealed(checked(opened)) as unknown as WireIdentity;
}

/**
 * 封じた識別を開く(adapter の識別の口だけが、`@kaninabe/runtime/actor/wire` の `openIdentity` を通して呼ぶ)。
 *
 * @param value - 開ける値(型の断言で偽造した値も受ける。封が無ければ止まる)
 * @returns 凍った中身の写し
 * @throws {WireIdentityError} 封じた値でないとき
 */
export function openSealed(value: unknown): OpenedIdentity {
  return Sealed.open(value);
}
