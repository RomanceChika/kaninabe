/**
 * `check:exposure` の引数と環境変数の読み方(`lib/gates/exposure-probe-args.ts`)のユニットテスト。
 *
 * 規約網羅(surface-spec-writing.md §本番は deploy のたびに確かめる):
 *   - 値は環境変数の**名前**でだけ受ける(`--url-env` / `--key-env`)。名前の指す変数が未設定・空なら読めない(2)
 *   - `--timeout-ms` は正の整数だけ(既定 10000)。壊れた値は読めない
 *   - 知らない引数・値のない指定・同じ指定の重なりは読めない
 *   - 読めない理由の文面に、環境変数の値(鍵・URL)を入れない
 */

import { describe, expect, it } from 'vitest';
import { parseProbeArgs } from '../../../lib/gates/exposure-probe-args.js';

describe('parseProbeArgs', () => {
  const env = { P_URL: 'https://x.example.test', P_KEY: 'sb_publishable_zzz' };

  it('--url-env と --key-env の名前から値を引く(既定の時間切れは 10000)', () => {
    expect(parseProbeArgs(['--url-env', 'P_URL', '--key-env', 'P_KEY'], env)).toEqual({ ok: true, url: env.P_URL, key: env.P_KEY, timeoutMs: 10_000 });
    expect(parseProbeArgs(['--url-env=P_URL', '--key-env=P_KEY', '--timeout-ms=2500'], env)).toMatchObject({ ok: true, timeoutMs: 2500 });
  });

  it('名前が無い・値が無いなら読めない', () => {
    for (const args of [[], ['--url-env', 'P_URL'], ['--key-env', 'P_KEY'], ['--url-env', '--key-env', 'P_KEY'], ['--url-env=', '--key-env=P_KEY']]) {
      expect(parseProbeArgs(args, env).ok, args.join(' ')).toBe(false);
    }
  });

  it('名前の指す変数が未設定・空なら読めない(どちらの変数かを言い、値は言わない)', () => {
    const unsetKey = parseProbeArgs(['--url-env', 'P_URL', '--key-env', 'NOPE'], env);
    expect(unsetKey).toMatchObject({ ok: false });
    expect(JSON.stringify(unsetKey)).toContain('--key-env');
    expect(JSON.stringify(unsetKey)).not.toContain(env.P_URL);
    expect(parseProbeArgs(['--url-env', 'P_URL', '--key-env', 'P_KEY'], { ...env, P_KEY: '' }).ok).toBe(false);
    expect(parseProbeArgs(['--url-env', 'NOPE', '--key-env', 'P_KEY'], env)).toMatchObject({ ok: false });
  });

  it('--timeout-ms は正の整数だけ', () => {
    for (const bad of ['0', '-5', '1.5', 'abc', '', '99999999999']) {
      expect(parseProbeArgs(['--url-env', 'P_URL', '--key-env', 'P_KEY', `--timeout-ms=${bad}`], env).ok, bad).toBe(false);
    }
  });

  it('知らない引数・同じ指定の重なりは読めない', () => {
    expect(parseProbeArgs(['--url-env', 'P_URL', '--key-env', 'P_KEY', '--other'], env).ok).toBe(false);
    expect(parseProbeArgs(['--url-env', 'P_URL', '--url-env', 'P_URL', '--key-env', 'P_KEY'], env).ok).toBe(false);
    expect(parseProbeArgs(['--url-env', 'P_URL', '--key-env', 'P_KEY', 'P_KEY'], env).ok).toBe(false);
  });

  it('鍵そのものを引数に書いた(値が名前の形でない)ときは読めない(argv に鍵を出さない)', () => {
    const result = parseProbeArgs(['--url-env', 'P_URL', '--key-env', 'sb_publishable_zzz'], { ...env });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('sb_publishable_zzz');
  });
});
