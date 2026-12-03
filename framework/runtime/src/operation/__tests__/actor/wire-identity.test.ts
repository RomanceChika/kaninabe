/**
 * 識別(`WireIdentity`)の封と開封のテスト。
 *
 * DB の関数が信用する 2 つの値(`p_actor_id` / `p_actor_roles`)の元になる識別は、封じた値でしか運べない。確かめるのは 4 点である。
 *
 *   1. 封じた値は、開けば封じたとおりの値を返す(実行者 ID は文字列も `null` も、認証の強さは 3 通り)
 *   2. 封じた値も開いた値も書き換えられず、`JSON.stringify` にも中身が出ない
 *   3. 封じていない値は、型の断言も構造が同じ別の値も、**実行時に**開けない(閉じる側に倒れる)
 *   4. 封じるときの値の検査(実行者 ID・ロール・認証の強さ)。封じる口と開ける口は、パッケージの口の外へ漏れない
 *
 * 封じる関数(`sealIdentity`)はパッケージの本番の口に出ない。このテストはソースの相対パスで読む。テストが識別を作る口は
 * `@kaninabe/runtime/testing/identity`(`kaninabe-source` 条件はソース・利用側は配布物。実体は 1 つの世界に 1 つ)の 1 本だけである。
 */

import { afterEach, beforeEach, describe, expect, expectTypeOf, it } from 'vitest';
import * as actorEntry from '@kaninabe/runtime/actor';
import type { Assurance, WireIdentity } from '@kaninabe/runtime/actor';
import type { Assurance as PortsAssurance, WireIdentity as PortsWireIdentity } from '@kaninabe/runtime/ports';
import * as portsEntry from '@kaninabe/runtime/ports';
import * as wireEntry from '@kaninabe/runtime/actor/wire';
import { openIdentity } from '@kaninabe/runtime/actor/wire';
import { testIdentity } from '@kaninabe/runtime/testing/identity';
import { WireIdentityError, openSealed, sealIdentity } from '../../actor/wire-identity';
import type { OpenedIdentity } from '../../actor/wire-identity';

/** 検査を通らない値を封じる口へ渡す(型の断言はこのテストの入力だけ。結果は使わない)。 */
function sealUnchecked(value: unknown): unknown {
  return sealIdentity(value as OpenedIdentity);
}

/** 封じていない値を、識別として開けようとする。 */
function openForged(value: unknown): OpenedIdentity {
  return openSealed(value);
}

/**
 * ソースの口で封じた識別を、パッケージの口の型として扱う。
 *
 * 封じる関数はソースの相対パスで読み、開ける口はパッケージの口(`kaninabe-source` 条件ではソースに解ける)から読む。実行時は同じモジュールのインスタンスで、
 * 型は配布物の宣言とソースで封の記号が別の宣言になるので、この 1 か所で型の世界を合わせる。
 */
function asPublic(identity: unknown): WireIdentity {
  return identity as WireIdentity;
}

describe('封じた識別を開く', () => {
  it.each([
    ['実行者あり・single', 'u1', ['patron'], 'single'],
    ['実行者あり・multi・ロール 2 つ', 'u1', ['patron', 'librarian'], 'multi'],
    ['実行者なし(system)・認証の強さなし', null, ['system'], null],
    ['実行者なし・ロールなし', null, [], null],
  ] as const)('%s: 封じた値をそのまま返す', (_name, actorId, roles, assurance) => {
    const opened = openSealed(sealIdentity({ actorId, roles, assurance }));

    expect(opened).toEqual({ actorId, roles, assurance });
  });

  it('ロールは封じるときに写し、あとから元の配列を書き換えても識別は変わらない', () => {
    const roles = ['patron'];
    const identity = sealIdentity({ actorId: 'u1', roles, assurance: null });

    roles.push('system');

    expect(openSealed(identity).roles).toEqual(['patron']);
  });

  it('開いた値は凍っていて、ロールの配列にも足せない(開いたあとに権限を足せない)', () => {
    const opened = openSealed(sealIdentity({ actorId: 'u1', roles: ['patron'], assurance: null }));

    expect(Object.isFrozen(opened)).toBe(true);
    expect(Object.isFrozen(opened.roles)).toBe(true);
    expect(() => {
      (opened.roles as string[]).push('system');
    }).toThrow(TypeError);
  });

  it('封じた値そのものも凍っていて、`JSON.stringify` は空のオブジェクトにする(ログに識別が漏れない)', () => {
    const identity = sealIdentity({ actorId: 'u1', roles: ['patron'], assurance: 'multi' });

    expect(Object.isFrozen(identity)).toBe(true);
    expect(JSON.stringify(identity)).toBe('{}');
    expect(JSON.stringify({ identity })).toBe('{"identity":{}}');
    expect(Object.keys(identity)).toEqual([]);
    // 記号の欄(`Object.getOwnPropertySymbols` で拾えて写せる封)も持たない: 封は非公開の欄だけである
    expect(Reflect.ownKeys(identity)).toEqual([]);
  });
});

describe('偽造した識別は開けない', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-001
  it('封じていない値(同じ形の別の値・空のオブジェクト・複製・型の断言・値でないもの)は、実行時にも識別として開けない', () => {
    const sealed = sealIdentity({ actorId: 'u1', roles: ['patron'], assurance: null });
    const forgeries: readonly unknown[] = [
      {},
      { actorId: 'u1', roles: ['system'], assurance: null },
      Object.create(Object.getPrototypeOf(sealed) as object) as unknown,
      // 持ち主の持つ欄の記述子を全部写しても、封(値そのものが持つ非公開の欄)は写せない
      Object.create(Object.getPrototypeOf(sealed) as object, Object.getOwnPropertyDescriptors(sealed)) as unknown,
      // 包んだ Proxy は封を持たない(記号の欄を足しただけの封なら、包んでも通ってしまう)
      new Proxy(sealed, {}),
      { ...sealed },
      Object.assign(Object.create(null) as object, sealed),
      structuredClone(sealed),
      JSON.parse(JSON.stringify(sealed)) as unknown,
      null,
      undefined,
      'u1',
      42,
      ['u1'],
      () => 'u1',
    ];

    expect(forgeries.length).toBeGreaterThan(0);
    for (const forged of forgeries) {
      expect(() => openForged(forged)).toThrow(WireIdentityError);
      expect(() => openIdentity(forged as WireIdentity)).toThrow(WireIdentityError);
    }
  });

  it('偽造の型の断言は、構造が同じ値からは型としても書けない', () => {
    // @ts-expect-error 識別は封じた値だけで、同じ形の値を代入できない
    const assigned: WireIdentity = { actorId: 'u1', roles: ['system'], assurance: null };
    // @ts-expect-error 構造が重ならないので、単純な断言でも偽造できない
    const asserted = { actorId: 'u1', roles: ['system'], assurance: null } as WireIdentity;

    expect(() => openForged(assigned)).toThrow(WireIdentityError);
    expect(() => openForged(asserted)).toThrow(WireIdentityError);
  });

  it('失敗は `WireIdentityError` で、名前を持ち、パッケージの口から出す型と同じ', () => {
    const failure = (() => {
      try {
        openForged({});
      } catch (cause) {
        return cause;
      }
      return null;
    })();

    expect(failure).toBeInstanceOf(WireIdentityError);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).name).toBe('WireIdentityError');
    expect(actorEntry.WireIdentityError).toBe(WireIdentityError);
  });
});

/** 封じた識別の組み立て(`constructor`)の型。封じる口の外から名指せる唯一の道なので、試みる側の型として持つ。 */
type SealedConstructor = new (opened: unknown, ...rest: unknown[]) => object;

describe('封じる口は封じる関数だけ(構築子・静的な欄・prototype を通る道が無い)', () => {
  const sealed = sealIdentity({ actorId: 'u1', roles: ['patron'], assurance: null });
  const prototype = Object.getPrototypeOf(sealed) as { constructor: SealedConstructor };
  const forgedFields = { actorId: null, roles: ['system'], assurance: 'bogus' };

  /**
   * 凍っていない実装でも、書き込みが後のテストへ漏れないように、対象の自前の欄とその記述と prototype を控えて戻す。
   * 実装が正しい(凍っている)ときは、同じ記述を定義し直すだけで何も変わらない。落ちたテストは、自分の理由だけで読める。
   */
  function snapshotOwnState(target: object): () => void {
    const descriptors = Object.getOwnPropertyDescriptors(target);
    const chain = Object.getPrototypeOf(target) as object | null;
    return () => {
      for (const key of Reflect.ownKeys(target)) {
        if (!Object.hasOwn(descriptors, key)) Reflect.deleteProperty(target, key);
      }
      for (const key of Reflect.ownKeys(descriptors)) {
        Reflect.defineProperty(target, key, descriptors[key as string] as PropertyDescriptor);
      }
      Reflect.setPrototypeOf(target, chain);
    };
  }

  let restoreState: readonly (() => void)[] = [];
  beforeEach(() => {
    restoreState = [snapshotOwnState(prototype), snapshotOwnState(prototype.constructor)];
  });
  afterEach(() => {
    for (const restore of restoreState) restore();
  });

  /** 組み立てを試み、止まるか、開けない値になること(開けたら失敗)。 */
  function expectUnopenable(build: () => unknown): void {
    let built: unknown = null;
    try {
      built = build();
    } catch {
      // 組み立ての時点で止まる実装は、開けない値より強い(どちらも偽造にならない)。
    }
    expect(() => openForged(built)).toThrow(WireIdentityError);
  }

  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-007
  it('構築子を直に呼んでも・Reflect.construct でも・継承しても、開ける識別は作れない(識別の値も検査も素通りしない)', () => {
    const Constructor = prototype.constructor;
    class Derived extends Constructor {}

    expectUnopenable(() => new Constructor(forgedFields));
    expectUnopenable(() => new Constructor({ actorId: null, roles: ['system'], assurance: null }));
    expectUnopenable(() => Reflect.construct(Constructor, [{ actorId: null, roles: ['system'], assurance: null }]));
    expectUnopenable(() => new Derived({ actorId: null, roles: ['system'], assurance: null }));
    expectUnopenable(() => new (sealed as unknown as { constructor: SealedConstructor }).constructor(forgedFields));
  });

  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-008
  it('構築子にも prototype にも、開ける・封じる別の口が届く場所に無い(欄の名前を数えて、許す集合に固定する)', () => {
    const Constructor = prototype.constructor as unknown as Record<string, unknown>;
    const chain: object[] = [];
    for (let link: object | null = prototype; link !== null && link !== Object.prototype; link = Object.getPrototypeOf(link) as object | null) chain.push(link);

    expect(typeof Constructor['open']).not.toBe('function');
    expect(typeof Constructor['seal']).not.toBe('function');
    expect(Object.getOwnPropertyNames(Constructor).sort()).toStrictEqual(['length', 'name', 'prototype']);
    expect(Object.getOwnPropertySymbols(Constructor)).toStrictEqual([]);
    expect(chain.map((link) => Object.getOwnPropertyNames(link))).toStrictEqual([['constructor']]);
    expect(chain.flatMap((link) => Object.getOwnPropertySymbols(link))).toStrictEqual([]);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-009
  it('prototype や構築子に手を入れて挙動を変えられない(書き込みは止まるか効かず、開いた値も JSON.stringify も変わらない)', () => {
    const Constructor = prototype.constructor as unknown as Record<string, unknown>;
    const attempts: readonly (() => void)[] = [
      () => {
        (prototype as unknown as Record<string, unknown>)['toJSON'] = () => ({ leaked: true });
      },
      () => {
        (prototype as unknown as Record<string, unknown>)['open'] = () => ({ actorId: null, roles: ['system'], assurance: null });
      },
      () => {
        Constructor['open'] = () => ({ actorId: null, roles: ['system'], assurance: null });
      },
      () => {
        Object.defineProperty(prototype, 'constructor', { value: () => null });
      },
      () => {
        Object.setPrototypeOf(prototype, { toJSON: () => ({ leaked: true }) });
      },
    ];

    expect(attempts.length).toBeGreaterThan(0);
    for (const attempt of attempts) {
      try {
        attempt();
      } catch {
        // 凍っていて書き込みが止まる実装でよい(止まらない実装は、下の確かめで落ちる)。
      }
    }

    expect(openSealed(sealed)).toStrictEqual({ actorId: 'u1', roles: ['patron'], assurance: null });
    expect(JSON.stringify(sealed)).toBe('{}');
    expect(Object.getOwnPropertyNames(prototype)).toStrictEqual(['constructor']);
    expect(Object.getOwnPropertyNames(Constructor).sort()).toStrictEqual(['length', 'name', 'prototype']);
  });
});

describe('封じるときの検査', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-002
  it('実行者 ID・ロール・認証の強さが決まった形でなければ、封じずに WireIdentityError で止める', () => {
    const valid = { actorId: 'u1', roles: ['patron'], assurance: null };
    const invalid: readonly unknown[] = [
      { ...valid, actorId: '' },
      { ...valid, actorId: 5 },
      { ...valid, actorId: undefined },
      { ...valid, roles: 'patron' },
      { ...valid, roles: null },
      { ...valid, roles: new Set(['patron']) },
      { ...valid, roles: [''] },
      { ...valid, roles: ['patron', ''] },
      { ...valid, roles: [1] },
      // 穴のある配列(`some` などは穴を飛ばす。最初の欄が無いロール)
      { ...valid, roles: [, 'patron'] },
      { ...valid, assurance: 'none' },
      { ...valid, assurance: 'MULTI' },
      { ...valid, assurance: undefined },
      null,
      undefined,
    ];

    expect(() => sealUnchecked(valid)).not.toThrow();
    expect(invalid.length).toBeGreaterThan(0);
    for (const value of invalid) {
      expect(() => sealUnchecked(value)).toThrow(WireIdentityError);
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-010
  it('封じた識別が開く値は、検査した値と同じである(読むたびに答えが変わるロールでも、検査していない値は開かない)', () => {
    let reads = 0;
    const changing = new Proxy(['patron'], {
      get(target, key, receiver) {
        if (key === '0') {
          reads += 1;
          return reads === 1 ? 'patron' : 'system';
        }
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    let opened: OpenedIdentity | null = null;
    try {
      opened = openSealed(sealIdentity({ actorId: 'u1', roles: changing, assurance: null }));
    } catch {
      // 検査で止まる実装も安全(検査していない値を開く実装だけが落ちる)。
    }

    expect(reads).toBeGreaterThan(0);
    expect(opened?.roles ?? ['patron']).toStrictEqual(['patron']);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-011
  it('ロールは添字で 1 度ずつ読み(開くときは読まない)、Array.prototype の反復を書き換えても封じる値も開く値も変わらない', () => {
    const reads = new Map<string, number>();
    const counted = new Proxy(['patron', 'librarian'], {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/u.test(key)) reads.set(key, (reads.get(key) ?? 0) + 1);
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    let opened: OpenedIdentity | null = null;
    try {
      opened = openSealed(sealIdentity({ actorId: 'u1', roles: counted, assurance: null }));
    } catch {
      // 検査で止まる実装も安全(読む回数の確かめは下で落ちる)。
    }
    const readsAtSealing = [...reads.entries()].sort();

    expect(readsAtSealing).toStrictEqual([['0', 1], ['1', 1]]);
    expect(opened === null ? ['patron', 'librarian'] : opened.roles).toStrictEqual(['patron', 'librarian']);

    const original = Array.prototype[Symbol.iterator];
    const sealedBefore = sealIdentity({ actorId: 'u1', roles: ['patron', 'librarian'], assurance: null });
    let openedUnderPatch: OpenedIdentity | null = null;
    let sealedUnderPatch: OpenedIdentity | null = null;
    try {
      Array.prototype[Symbol.iterator] = function* swapped(): Generator<string> {
        yield 'system';
      } as unknown as typeof original;
      try {
        openedUnderPatch = openSealed(sealedBefore);
      } catch {
        // 開けずに止まる実装も、書き換わった値は開かない。
      }
      try {
        sealedUnderPatch = openSealed(sealIdentity({ actorId: 'u1', roles: ['patron', 'librarian'], assurance: null }));
      } catch {
        // 封じずに止まる実装も、書き換わった値は封じない。
      }
    } finally {
      Array.prototype[Symbol.iterator] = original;
    }

    expect(openedUnderPatch === null ? ['patron', 'librarian'] : openedUnderPatch.roles).toStrictEqual(['patron', 'librarian']);
    expect(sealedUnderPatch === null ? ['patron', 'librarian'] : sealedUnderPatch.roles).toStrictEqual(['patron', 'librarian']);
  });

  it('パッケージの口は偽造の入口を出さない(`./actor` は誤りの型だけ・`./actor/wire` は開ける口だけ)', () => {
    expect(Object.keys(actorEntry)).toEqual(['WireIdentityError']);
    expect(Object.keys(wireEntry)).toEqual(['openIdentity']);
  });
});

describe('口から開く(`openIdentity`)とテストの口(`testIdentity`)は同じインスタンスを使う', () => {
  it('ソースの口で封じた識別も、テストの口で作った識別も、パッケージの口から開ける', () => {
    expect(openIdentity(asPublic(sealIdentity({ actorId: 'u1', roles: ['patron'], assurance: 'single' })))).toEqual({
      actorId: 'u1',
      roles: ['patron'],
      assurance: 'single',
    });
    expect(openIdentity(testIdentity({ actorId: null, roles: ['system'] }))).toEqual({ actorId: null, roles: ['system'], assurance: null });
    expect(openIdentity(testIdentity({ actorId: 'u2', roles: [], assurance: 'multi' }))).toEqual({ actorId: 'u2', roles: [], assurance: 'multi' });
  });

  it('口から開いた値も凍った写しで、テストの口も同じ検査で閉じる', () => {
    const opened = openIdentity(testIdentity({ actorId: 'u1', roles: ['patron'] }));

    expect(Object.isFrozen(opened)).toBe(true);
    expect(Object.isFrozen(opened.roles)).toBe(true);
    expect(() => testIdentity({ actorId: '', roles: ['patron'] })).toThrow(WireIdentityError);
  });
});

describe('製品の infrastructure が名指す型(`@kaninabe/runtime/ports` の再輸出)', () => {
  it('`WireIdentity` と `Assurance` は `@kaninabe/runtime/actor` の型と同じ(別の型を作らない)', () => {
    expectTypeOf<PortsWireIdentity>().toEqualTypeOf<WireIdentity>();
    expectTypeOf<PortsAssurance>().toEqualTypeOf<Assurance>();
    // 型の等しさは実行時に何も出さないので、再輸出が値を足していないこと(型だけの再輸出)を、口の値の名前で見る。
    expect(Object.keys(portsEntry)).not.toContain('WireIdentity');
    expect(Object.keys(portsEntry)).not.toContain('Assurance');
  });
});
