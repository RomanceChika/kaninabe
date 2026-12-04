/**
 * `realized_by` の効果の目印の突き合わせ(samples:db の RPC の構造の突合が使う部品。`samples-harness/host/.../effect-marker.ts`)のテスト。
 *
 * 目印を要るかは**本文が生成物か**で決まる(`migration` の有無)。形では決めない。
 */

import { describe, expect, it } from 'vitest';
import { missingEffectMarkers } from '../../fixtures/samples-harness/host/app/src/infrastructure/__tests__/schema/effect-marker.js';

describe('missingEffectMarkers', () => {
  const none = () => false;

  it('手書きの本文は、名指す効果の目印が無ければ指摘する(形が遷移でも)', () => {
    const found = missingEffectMarkers('apply_transition', { realizes: ['record_return'] }, none);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('record_return');
  });

  it('手書きの本文に目印があれば指摘しない', () => {
    expect(missingEffectMarkers('apply_transition', { realizes: ['record_return'] }, (effect) => effect === 'record_return')).toEqual([]);
  });

  it('生成した本文(migration を宣言)は目印を要らない', () => {
    expect(missingEffectMarkers('apply_transition', { migration: '20260101000000_rpc_x.sql', realizes: ['record_return'] }, none)).toEqual([]);
  });

  it('名指す効果が無ければ何も要らない', () => {
    expect(missingEffectMarkers('insert_x', { realizes: [] }, none)).toEqual([]);
  });
});
