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
 * `@kaninabe/runtime/testing/identity`(`test` 条件はソース・利用側は配布物。実体は 1 つの世界に 1 つ)の 1 本だけである。
 */

import { describe, expect, expectTypeOf, it } from 'vitest';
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
 * 封じる関数はソースの相対パスで読み、開ける口はパッケージの口(`test` 条件ではソースに解ける)から読む。実行時は同じモジュールのインスタンスで、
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
