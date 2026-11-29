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

/** 封じる口と開ける口の組。 */
interface Sealing {
  /** 検査を通った中身を封じる。 */
  readonly seal: (opened: OpenedIdentity) => WireIdentity;
  /** 封じた値から中身を取り出す(封じた値でなければ止まる)。 */
  readonly open: (value: unknown) => OpenedIdentity;
}

/**
 * 封じた値の実体(`#` 欄が封である)を閉じ込めて、封じる口と開ける口だけを返す。
 *
 * **実体のクラスは、この関数の外から作れも開けもしない。** 構築子は、この関数だけが持つ印(`proof`)を渡さないと止まる
 * (`prototype.constructor` を直に呼ぶ・`Reflect.construct`・継承は、印を持たない)。開ける手は静的な欄ではなく、クラスの内側の
 * 静的ブロックでだけ作られる(構築子にも prototype にも届く場所に無い)。prototype と構築子は凍らせ、手を入れて挙動を変えられない。
 *
 * @returns 封じる口と開ける口
 */
function createSealing(): Sealing {
  const proof = Symbol('wire-identity-seal');
  let read: ((value: unknown) => OpenedIdentity) | null = null;

  class Sealed {
    readonly #actorId: string | null;
    readonly #roles: readonly string[];
    readonly #assurance: Assurance | null;

    /**
     * 検査を通った中身を封じる(ロールは写して凍らせ、封じた値そのものも凍らせる)。
     *
     * @param given - 封じる口だけが持つ印(違えば止まる)
     * @param opened - 検査を通った中身
     * @throws {WireIdentityError} 印が違うとき(封じる口の外から作ろうとしたとき)
     */
    constructor(given: symbol, opened: OpenedIdentity) {
      if (given !== proof) throw new WireIdentityError('a sealed identity is made only by the sealing entry');
      this.#actorId = opened.actorId;
      this.#roles = Object.freeze([...opened.roles]);
      this.#assurance = opened.assurance;
      Object.freeze(this);
    }

    static {
      read = (value) => {
        if (typeof value !== 'object' || value === null || !(#actorId in value)) {
          throw new WireIdentityError('the value is not a sealed identity');
        }
        return Object.freeze({ actorId: value.#actorId, roles: Object.freeze([...value.#roles]), assurance: value.#assurance });
      };
    }
  }
  Object.freeze(Sealed.prototype);
  Object.freeze(Sealed);

  return {
    seal: (opened) => new Sealed(proof, opened) as unknown as WireIdentity,
    open: (value) => (read as (value: unknown) => OpenedIdentity)(value),
  };
}

/** このモジュールの封じる口と開ける口(外へは `sealIdentity` と `openSealed` だけを出す)。 */
const sealing = createSealing();

/**
 * 封じる前の値の検査(実行者 ID は `null` か空でない文字列・ロールは空でない文字列の配列・認証の強さは決まった 3 通り)。
 *
 * **各欄は 1 度だけ読む**。ロールは 1 度の `Array.from` で写し、**写しを**添字で検査する(穴は `undefined` になって落ちる。読むたびに答えが変わる
 * 値でも、検査した値だけが封じられる)。
 *
 * @param value - 検査する値
 * @returns 検査を通った中身
 * @throws {WireIdentityError} 形が違うとき(値は文面に出さない)
 */
function checked(value: unknown): OpenedIdentity {
  if (typeof value !== 'object' || value === null) throw new WireIdentityError('the identity is not an object');
  const { actorId, roles, assurance } = value as Record<string, unknown>;
  if (actorId !== null && (typeof actorId !== 'string' || actorId === '')) throw new WireIdentityError('the actor id is neither null nor a non-empty string');
  if (!Array.isArray(roles)) throw new WireIdentityError('the roles are not an array');
  const copied: unknown[] = Array.from(roles as ArrayLike<unknown>);
  if (copied.some((role) => typeof role !== 'string' || role === '')) throw new WireIdentityError('the roles are not non-empty strings');
  if (assurance !== null && assurance !== 'single' && assurance !== 'multi') throw new WireIdentityError('the assurance is not single, multi or null');
  return { actorId, roles: copied as string[], assurance };
}

/**
 * 識別を封じる(定型・受信口・テストの口だけが呼ぶ。パッケージの本番の口には出ない)。
 *
 * @param opened - 封じる値(実行者 ID・ロール・認証の強さ)。ロールは写して凍らせる
 * @returns 封じた識別
 * @throws {WireIdentityError} 値の形が違うとき
 */
export function sealIdentity(opened: OpenedIdentity): WireIdentity {
  return sealing.seal(checked(opened));
}

/**
 * 封じた識別を開く(adapter の識別の口だけが、`@kaninabe/runtime/actor/wire` の `openIdentity` を通して呼ぶ)。
 *
 * @param value - 開ける値(型の断言で偽造した値も受ける。封が無ければ止まる)
 * @returns 凍った中身の写し
 * @throws {WireIdentityError} 封じた値でないとき
 */
export function openSealed(value: unknown): OpenedIdentity {
  return sealing.open(value);
}
