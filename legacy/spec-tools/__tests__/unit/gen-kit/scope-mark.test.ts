/**
 * 生成セクションに付ける実装の範囲の印(`gen-kit/scope-mark.ts`)の 4 つの関数。
 *
 * 印は 3 つの形(`owned` / `supports` / `ownerless`)のどれか 1 つで、`requiring` だけが `owned` に前提の持ち主を足す。
 * どの関数も元のセクションを変えず、内容(`content`)にも触れない。
 */

import { describe, expect, it } from 'vitest';
import { ownedBy, ownerless, requiring, supportFor, type GeneratedScope } from '../../../lib/gen-kit/scope-mark.js';
import type { ScopeOwner } from '../../../lib/kernel/scope-owner.js';

const ACTION: ScopeOwner = { kind: 'action', id: 'loan-checkout' };
const SCREEN: ScopeOwner = { kind: 'screen', id: 'item-list' };
const JOBS: ScopeOwner = { kind: 'catalog', id: 'job-catalog' };

/** 印を付ける前のセクション(印以外の欄を持たせて、保たれることを見る)。 */
interface Plain {
  readonly file: string;
  readonly marker: string;
  readonly content: string;
  readonly wholeFile: boolean;
  readonly scope?: GeneratedScope;
}
const BASE: Plain = { file: 'app/src/x.ts', marker: 'm', content: 'body', wholeFile: true };

describe('ownedBy', () => {
  it('持ち主 1 つを owned の一覧にし、ほかの欄はそのまま保つ', () => {
    const marked = ownedBy(ACTION, BASE);

    expect(marked.scope).toEqual({ owned: [ACTION] });
    expect(marked).toMatchObject(BASE);
  });

  it('持ち主の一覧(複数)をそのまま並びを保って受ける', () => {
    expect(ownedBy([ACTION, SCREEN], BASE).scope).toEqual({ owned: [ACTION, SCREEN] });
  });

  it('元のセクションと持ち主を変えず、持ち主は写しを持つ(後から元を書き換えても印は動かない)', () => {
    const owner = { kind: 'action', id: 'loan-checkout' } as { kind: 'action'; id: string };
    const marked = ownedBy(owner, BASE);
    owner.id = 'changed';

    expect(marked.scope).toEqual({ owned: [ACTION] });
    expect('scope' in BASE).toBe(false);
  });

  it('requires の欄は付けない(前提は requiring だけが足す)', () => {
    expect(ownedBy(ACTION, BASE).scope).not.toHaveProperty('requires');
  });
});

describe('supportFor', () => {
  it('使う側の鍵(種類だけ・特定のカタログ)を supports にする', () => {
    const marked = supportFor([{ kind: 'screen' }, { kind: 'catalog', id: 'auth-flow' }], BASE);

    expect(marked.scope).toEqual({ supports: [{ kind: 'screen' }, { kind: 'catalog', id: 'auth-flow' }] });
    expect(marked).toMatchObject(BASE);
  });

  it('鍵を写して持つ(元の鍵を書き換えても印は動かない)', () => {
    const key: { kind: 'screen' | 'action' } = { kind: 'screen' };
    const marked = supportFor([key], BASE);
    key.kind = 'action';

    expect(marked.scope).toEqual({ supports: [{ kind: 'screen' }] });
  });
});

describe('ownerless', () => {
  it('持ち主を引けない印だけを付ける', () => {
    const marked = ownerless(BASE);

    expect(marked.scope).toEqual({ ownerless: true });
    expect(marked).toMatchObject(BASE);
    expect('scope' in BASE).toBe(false);
  });
});

describe('requiring', () => {
  it('ownedBy のセクションに前提の持ち主を足し、持ち主はそのまま保つ', () => {
    const marked = requiring([JOBS], ownedBy(ACTION, BASE));

    expect(marked.scope).toEqual({ owned: [ACTION], requires: [JOBS] });
    expect(marked).toMatchObject(BASE);
  });

  it('前提を足し直すと置き換える(足し重ねない)', () => {
    const once = requiring([JOBS], ownedBy(ACTION, BASE));

    expect(requiring([SCREEN], once).scope).toEqual({ owned: [ACTION], requires: [SCREEN] });
  });

  it('印の無いセクションには付けられず throw する', () => {
    expect(() => requiring([JOBS], BASE)).toThrow('requiring は ownedBy で印を付けたセクションにだけ付けられます');
  });

  it('supports の印・ownerless の印のセクションにも付けられず throw する', () => {
    expect(() => requiring([JOBS], supportFor([{ kind: 'screen' }], BASE))).toThrow('requiring');
    expect(() => requiring([JOBS], ownerless(BASE))).toThrow('requiring');
  });
});

describe('印の形は 3 つのどれか 1 つ', () => {
  it('owned / supports / ownerless は同時に 2 つ持たない', () => {
    const forms = [ownedBy(ACTION, BASE), supportFor([{ kind: 'screen' }], BASE), ownerless(BASE)].map((section) =>
      Object.keys(section.scope ?? {}).filter((key) => key !== 'requires'),
    );

    expect(forms).toEqual([['owned'], ['supports'], ['ownerless']]);
  });
});
