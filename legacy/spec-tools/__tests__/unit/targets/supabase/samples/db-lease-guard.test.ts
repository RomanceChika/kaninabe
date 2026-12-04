/**
 * DB を作り直す口(`resetWithWorkdir`)は、許可(多重起動ガードのロック)を持っているときだけ開く。
 *
 * 取り直しに失敗したあと(別の実行が入り込んだ)に、次の題材の reset や戻しの reset が別の実行の stack に起こると、Kong の再起動より破壊的である。
 * ここは、許可を失ったら以後 `supabase db reset` が 1 回も打たれないこと(偽の `supabase` が呼ばれた回数で数える)と、
 * docker の `ps` / `inspect` の標準エラー(警告の行)が値に混ざらないことを固定する。
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { containerOf, runDocker } from '@kaninabe/runtime/testing/local/supabase-ready';
import { leaseHeld, reacquireDbLease, releaseDbLease, resetWithWorkdir, LEASE_LOST } from '../../../../../lib/targets/supabase/samples/db-reset.js';
import { heldLease } from '../../../../helpers/db-lease.js';

const STACK = { apiUrl: 'http://127.0.0.1:9', anonKey: 'a', serviceRoleKey: 's', databaseUrl: 'postgresql://127.0.0.1:1/none' };
const REPO_ROOT = join(import.meta.dirname, '..', '..', '..', '..', '..', '..', '..');

describe('許可を失ったら DB を作り直さない', () => {
  let bin = '';
  let workdir = '';
  let marker = '';
  let inherited: string | undefined;
  let inheritedExpect: string | undefined;

  beforeEach(() => {
    bin = mkdtempSync(join(tmpdir(), 'lease-bin-'));
    workdir = mkdtempSync(join(tmpdir(), 'lease-workdir-'));
    marker = join(bin, 'calls');
    // 呼ばれるたびに 1 行足す偽の supabase(reset は成功したことにする)と、偽の docker(何も見つからない)。
    writeFileSync(join(bin, 'supabase'), `#!/bin/sh\necho "$@" >> ${marker}\nexit 0\n`, { mode: 0o755 });
    writeFileSync(join(bin, 'docker'), `#!/bin/sh\necho "$@" >> ${marker}\nexit 0\n`, { mode: 0o755 });
    mkdirSync(join(workdir, 'supabase'), { recursive: true });
    writeFileSync(join(workdir, 'supabase', 'config.toml'), 'project_id = "lease-guard"\n');
    inherited = process.env['PATH'];
    inheritedExpect = process.env['ST_EXPECT_PROJECT_ID'];
    process.env['ST_EXPECT_PROJECT_ID'] = 'lease-guard';
    process.env['PATH'] = [bin, '/usr/bin', '/bin'].join(delimiter);
  });
  afterEach(() => {
    if (inherited === undefined) delete process.env['PATH'];
    else process.env['PATH'] = inherited;
    if (inheritedExpect === undefined) delete process.env['ST_EXPECT_PROJECT_ID'];
    else process.env['ST_EXPECT_PROJECT_ID'] = inheritedExpect;
    rmSync(bin, { recursive: true, force: true });
    rmSync(workdir, { recursive: true, force: true });
  });

  const calls = (): string => (existsSync(marker) ? readFileSync(marker, 'utf-8') : '');

  it('対照: 許可を持っていれば db reset は打たれる', async () => {
    await resetWithWorkdir(workdir, STACK, REPO_ROOT, heldLease()).catch(() => undefined);
    expect(calls()).toContain('db reset');
  });

  it('取り直しに失敗したら lost が立ち、以後の reset(次の題材・戻し)は CLI も docker も 1 回も呼ばれない', async () => {
    const lease = heldLease();
    // 取れない接続先(ロックを持つ子が接続できずに終わる)で取り直す。
    expect(await reacquireDbLease(lease, STACK.databaseUrl, REPO_ROOT)).toBe(false);
    expect(lease.lost).toBe(true);
    expect(leaseHeld(lease)).toBe(false);
    for (let again = 0; again < 3; again += 1) {
      const result = await resetWithWorkdir(workdir, STACK, REPO_ROOT, lease);
      expect(result.ok).toBe(false);
      expect(result.output).toBe(LEASE_LOST);
    }
    expect(calls()).toBe('');
  });

  it('子が死んでいる許可でも reset は打たれない', async () => {
    const lease = heldLease();
    (lease.holder as { exitCode: number | null }).exitCode = 1;
    expect((await resetWithWorkdir(workdir, STACK, REPO_ROOT, lease)).ok).toBe(false);
    expect(calls()).toBe('');
  });
});

describe('reset が落ちたあとも、必ず取り直す', () => {
  let bin = '';
  let workdir = '';
  let marker = '';
  let inherited: string | undefined;
  let inheritedExpect: string | undefined;
  beforeEach(() => {
    bin = mkdtempSync(join(tmpdir(), 'lease-fail-bin-'));
    workdir = mkdtempSync(join(tmpdir(), 'lease-fail-workdir-'));
    marker = join(bin, 'calls');
    // reset が落ちる(題材の migration が通らない)偽の supabase。docker は呼ばれたら記録する。
    writeFileSync(join(bin, 'supabase'), `#!/bin/sh\necho "$@" >> ${marker}\necho migration failed >&2\nexit 1\n`, { mode: 0o755 });
    writeFileSync(join(bin, 'docker'), `#!/bin/sh\necho "docker $@" >> ${marker}\nexit 0\n`, { mode: 0o755 });
    mkdirSync(join(workdir, 'supabase'), { recursive: true });
    writeFileSync(join(workdir, 'supabase', 'config.toml'), 'project_id = "lease-guard"\n');
    inherited = process.env['PATH'];
    inheritedExpect = process.env['ST_EXPECT_PROJECT_ID'];
    process.env['ST_EXPECT_PROJECT_ID'] = 'lease-guard';
    process.env['PATH'] = [bin, '/usr/bin', '/bin'].join(delimiter);
  });
  afterEach(() => {
    if (inherited === undefined) delete process.env['PATH'];
    else process.env['PATH'] = inherited;
    if (inheritedExpect === undefined) delete process.env['ST_EXPECT_PROJECT_ID'];
    else process.env['ST_EXPECT_PROJECT_ID'] = inheritedExpect;
    rmSync(bin, { recursive: true, force: true });
    rmSync(workdir, { recursive: true, force: true });
  });
  const calls = (): string => (existsSync(marker) ? readFileSync(marker, 'utf-8') : '');
  const newHolder = (): ChildProcess => heldLease().holder;

  it('reset が落ち、取り直しも失敗したら lost が立ち、以後の reset は 0 回(docker も呼ばれない)', async () => {
    const lease = heldLease();
    let acquired = 0;
    const refuse = (): Promise<null> => {
      acquired += 1;
      return Promise.resolve(null);
    };
    const first = await resetWithWorkdir(workdir, STACK, REPO_ROOT, lease, refuse);
    expect(first.ok).toBe(false);
    expect(first.output).toContain('migration failed');
    expect(first.output).toContain(LEASE_LOST);
    expect(acquired).toBe(1);
    expect(lease.lost).toBe(true);
    const resetsBefore = calls().split('\n').filter((line) => line.startsWith('db reset')).length;
    expect(resetsBefore).toBe(1);
    for (let again = 0; again < 2; again += 1) await resetWithWorkdir(workdir, STACK, REPO_ROOT, lease, refuse);
    expect(calls().split('\n').filter((line) => line.startsWith('db reset'))).toHaveLength(1);
    expect(calls()).not.toContain('docker');
    expect(acquired).toBe(1);
  });

  it('reset が落ちても取り直しが成功すれば、許可は持ち直され、次の題材の reset は進む(docker には触れない)', async () => {
    const lease = heldLease();
    const grant = (): Promise<{ holder: ChildProcess; lost: boolean }> => Promise.resolve({ holder: newHolder(), lost: false });
    const first = await resetWithWorkdir(workdir, STACK, REPO_ROOT, lease, grant);
    expect(first.ok).toBe(false);
    expect(first.output).not.toContain(LEASE_LOST);
    expect(leaseHeld(lease)).toBe(true);
    await resetWithWorkdir(workdir, STACK, REPO_ROOT, lease, grant);
    expect(calls().split('\n').filter((line) => line.startsWith('db reset'))).toHaveLength(2);
    expect(calls()).not.toContain('docker');
  });

  it('reset を打つ前に止まった失敗(印の照らし)は DB に触れていないので、取り直さない', async () => {
    process.env['ST_EXPECT_PROJECT_ID'] = 'someone-else';
    let acquired = 0;
    const lease = heldLease();
    const result = await resetWithWorkdir(workdir, STACK, REPO_ROOT, lease, () => {
      acquired += 1;
      return Promise.resolve(null);
    });
    expect(result.ok).toBe(false);
    expect(acquired).toBe(0);
    expect(calls()).toBe('');
    expect(leaseHeld(lease)).toBe(true);
  });
});

describe('docker の標準エラーは値に混ぜない', () => {
  let bin = '';
  let inherited: string | undefined;
  beforeEach(() => {
    bin = mkdtempSync(join(tmpdir(), 'docker-stderr-'));
    // ps は ID を標準出力に、警告を標準エラーに出す。
    writeFileSync(join(bin, 'docker'), '#!/bin/sh\necho "WARNING: a warning line" >&2\necho abc123\n', { mode: 0o755 });
    inherited = process.env['PATH'];
    process.env['PATH'] = [bin, '/usr/bin', '/bin'].join(delimiter);
  });
  afterEach(() => {
    if (inherited === undefined) delete process.env['PATH'];
    else process.env['PATH'] = inherited;
    rmSync(bin, { recursive: true, force: true });
  });

  it('ps の警告の行は container の ID に数えられない', () => {
    expect(containerOf('demo', 'kong', runDocker)).toBe('abc123');
  });

  it('標準エラーを連結するのは頼んだときだけ(logs の分類用)', () => {
    expect(runDocker(['ps'])).toBe('abc123\n');
    expect(runDocker(['logs'], { withStderr: true })).toContain('WARNING');
  });
});

describe('許可を手放す後始末は、差し替わった新しい子を殺さない', () => {
  it('古い子の終了を待つ間の時限が、取り直しで入った新しい子に届かない', async () => {
    vi.useFakeTimers();
    try {
      const kills: string[] = [];
      const child = (name: string, exitsAtOnce: boolean): ChildProcess =>
        ({
          exitCode: null,
          signalCode: null,
          stdin: { end: () => undefined },
          on: (_event: string, done: () => void) => {
            if (exitsAtOnce) setTimeout(done, 10);
          },
          kill: () => {
            kills.push(name);
            return true;
          },
        }) as unknown as ChildProcess;
      const lease = { holder: child('old', true), lost: false };
      const released = releaseDbLease(lease);
      await vi.advanceTimersByTimeAsync(20);
      await released;
      lease.holder = child('new', false);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(kills).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
