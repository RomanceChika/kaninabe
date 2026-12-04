/**
 * ロックを取ったあとの準備が例外で終わったら、いま持っている自分のロックを返してから元の例外を投げ直す(`lock-scope.mts`)。
 * 対照: 成功したときは後始末(teardown)まで持つ。
 */

import { describe, expect, it } from 'vitest';
import type { DbLock } from '@kaninabe/runtime/testing/local/db-lock';
import { held, retake, runLocked } from '@kaninabe/runtime/testing/local/lock-scope';

const lockNamed = (name: string): DbLock => ({ client: { name } as never, databaseUrl: name });

function recorder(failOn?: string): { readonly released: string[]; readonly release: (lock: DbLock) => Promise<void> } {
  const released: string[] = [];
  return {
    released,
    release: (lock) => {
      released.push(lock.databaseUrl);
      return failOn === lock.databaseUrl ? Promise.reject(new Error('release failed')) : Promise.resolve();
    },
  };
}

describe('ロックを取ったあとの準備', () => {
  it.each([
    ['取り直し後の Kong の再起動が失敗', 'restart failed'],
    ['待ち合わせが失敗', 'wait failed'],
    ['migration が失敗', 'migration failed'],
  ])('%s: 持っているロックを返し、元の例外が出る', async (_name, message) => {
    const r = recorder();
    await expect(
      runLocked({
        lock: lockNamed('first'),
        release: r.release,
        body: async (slot) => {
          await retake(slot, () => Promise.resolve(lockNamed('second')), r.release);
          throw new Error(message);
        },
      }),
    ).rejects.toThrow(message);
    // 古い(外れた)ロックを返したあと、取り直した「いまの」ロックを返す。返却は 1 つずつ。
    expect(r.released).toEqual(['first', 'second']);
  });

  it('取り直しに失敗して持っていないときは、何も返さず(他人のロックも解放済みのものも触らない)、取り直しの例外が出る', async () => {
    const r = recorder();
    await expect(
      runLocked({
        lock: lockNamed('first'),
        release: r.release,
        body: async (slot) => {
          await retake(slot, () => Promise.reject(new Error('conflict')), r.release);
        },
      }),
    ).rejects.toThrow('conflict');
    expect(r.released).toEqual(['first']);
  });

  it('返すのに失敗しても、元の例外を隠さない', async () => {
    const r = recorder('first');
    await expect(
      runLocked({
        lock: lockNamed('first'),
        release: r.release,
        body: () => Promise.reject(new Error('original')),
      }),
    ).rejects.toThrow('original');
    expect(r.released).toEqual(['first']);
  });

  it('対照: 成功したときは返さず、後始末で 1 回だけ返す', async () => {
    const r = recorder();
    const teardown = await runLocked({ lock: lockNamed('first'), release: r.release, body: () => Promise.resolve() });
    expect(r.released).toEqual([]);
    await teardown();
    expect(r.released).toEqual(['first']);
    await teardown();
    expect(r.released).toEqual(['first']);
  });

  it('持っていない置き場から取り出そうとすると例外', () => {
    expect(() => held({ current: null })).toThrow('持っていません');
    expect(held({ current: lockNamed('x') }).databaseUrl).toBe('x');
  });
});
