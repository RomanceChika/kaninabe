/**
 * ビルドの関所(`cli/build-gate-routes.ts`)が指摘を範囲で外す仕分け(`findingsInScope`)は、verify と**同じ持ち主の一覧・同じ仕分け**で答える。
 *
 * 関所が部分的な一覧(画面と一部のカタログだけ)で仕分けると、同じ `implemented` に対して verify と関所の「何が範囲の中か」が食い違う
 * (操作・ユースケース・表などの持ち主の不在が、verify は外し、関所は赤のまま残す)。守るのは次の振る舞い。
 *   範囲の外の操作・ユースケースの持ち主の error は外れ、範囲の中のもの・印の無いもの・一覧に無い持ち主のものは残る。宣言が無ければ全部残る
 *   (関所の指摘が持つ持ち主は今は画面・認証フロー・外部連携だけなので、全部の一覧と部分的な一覧を見分ける挙動のテストは、関所の検査が別の種類の持ち主を持った日に足す。known gaps)
 */

import { describe, expect, it } from 'vitest';
import { makeFinding, type Finding } from '../../../lib/kernel/finding.js';
import { absentFor, type ScopeOwner } from '../../../lib/kernel/scope-owner.js';
import type { ProductImplemented } from '../../../lib/model/product/implemented.js';
import { findingsInScope } from '../../../lib/scope/partition.js';
import { ALL_USES } from '../../helpers/needs-fixture.js';

/** `needs` の材料(この test の指摘は `needs` を持たない)。 */
const NEED_ENV = { uses: ALL_USES, unloaded: [] } as const;

const ACTION: ScopeOwner = { kind: 'action', id: 'hold-cancel-action' };
const OTHER_ACTION: ScopeOwner = { kind: 'action', id: 'loan-checkout-action' };
const USECASE: ScopeOwner = { kind: 'usecase', id: 'usecase-borrow-self' };
const SCREEN: ScopeOwner = { kind: 'screen', id: 'screen-item-list' };
const AUTH: ScopeOwner = { kind: 'catalog', id: 'auth-flow' };
const GHOST: ScopeOwner = { kind: 'action', id: 'ghost-action' };
const UNIVERSE: readonly ScopeOwner[] = [ACTION, OTHER_ACTION, USECASE, SCREEN, AUTH];

const NOT_DECLARED: ProductImplemented = { declared: false };
const only = (...ids: readonly string[]): ProductImplemented => ({ declared: true, ids });

/** 持ち主の不在の error(関所の指摘と同じ形)。 */
function absent(owner: ScopeOwner): Finding {
  return absentFor(owner, makeFinding('S7', { message: `${owner.id} の実ルートがありません`, location: { file: 'docs/specs/frontend/x.md' }, suggestion: '作る' }));
}

const plain = makeFinding('S7', { message: '宣言していない実ルートがあります', location: { file: 'app/src/app/secret/page.tsx' }, suggestion: '宣言する' });
const messages = (findings: readonly Finding[]): string[] => findings.map((finding) => finding.message);

describe('関所の仕分け(findingsInScope)は verify の仕分けと同じ答えを返す', () => {
  const all = [absent(ACTION), absent(OTHER_ACTION), absent(USECASE), absent(SCREEN), absent(AUTH), absent(GHOST), plain];

  it('範囲の外の操作の持ち主の error は外れる(関所が操作を知らない一覧で仕分けて、赤のまま残さない)', () => {
    const kept = findingsInScope([absent(ACTION), absent(OTHER_ACTION)], only(OTHER_ACTION.id), UNIVERSE, NEED_ENV);

    expect(messages(kept)).toEqual([`${OTHER_ACTION.id} の実ルートがありません`]);
  });

  it('範囲の外のユースケースの持ち主の error は外れる', () => {
    expect(findingsInScope([absent(USECASE)], only(SCREEN.id), UNIVERSE, NEED_ENV)).toEqual([]);
  });

  it('範囲の中の持ち主・印の無い指摘・一覧に無い持ち主の指摘は残り、宣言が無ければ全部残る', () => {
    expect(messages(findingsInScope([absent(ACTION), plain, absent(GHOST)], only(ACTION.id), UNIVERSE, NEED_ENV))).toEqual([`${ACTION.id} の実ルートがありません`, plain.message, `${GHOST.id} の実ルートがありません`]);
    expect(findingsInScope(all, NOT_DECLARED, UNIVERSE, NEED_ENV)).toHaveLength(all.length);
  });
});
