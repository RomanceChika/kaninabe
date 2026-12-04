/**
 * C23 の改名の台帳(`lib/gates/migration-renames.ts`)のテスト。
 *
 * 台帳は「まだどの永続環境にも当てていない migration の振り直し」だけを通す口である。
 * ここで固定するのは、**行があるときだけ**改名・削除と「末尾より前」が通ること、
 * そして台帳そのものが壊れていたり余っていたりすれば**赤**になること(通す口を 1 本に絞る)。
 *
 * git は使い捨てリポジトリに向けた本物を回す(偽の git では「本当に git がそう答えるか」を
 * 確かめたことにならない。migration-diff.test.ts と同じ分け方)。
 */

import { mkdtempSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GitRunner } from '../../../lib/gates/migration-diff.js';
import { rangeDiff, stagedDiff } from '../../../lib/gates/migration-diff.js';
import {
  judgeMigrations,
  parseRenameLedger,
  renameLedgerPath,
} from '../../../lib/gates/migration-renames.js';
import { isolatedGit, spawnIsolatedGit } from '../../helpers/git-env.js';
import { TEST_ROOTS } from '../../helpers/product-roots.js';

let repo = '';

const GIT_CONFIG = [
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'commit.gpgsign=false',
  '-c', 'user.email=t@example.com',
  '-c', 'user.name=t',
];

function git(...args: string[]): string {
  return isolatedGit(repo, [...GIT_CONFIG, ...args]);
}

const runner: GitRunner = (args) => {
  const result = spawnIsolatedGit(repo, [...GIT_CONFIG, ...args]);
  if (result.status === 0) return { ok: true, stdout: result.stdout };
  return { ok: false, reason: result.stderr.trim() === '' ? String(result.error ?? result.status) : result.stderr.trim() };
};

function write(relative: string, body: string): void {
  const absolute = path.join(repo, relative);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, body, 'utf-8');
}

function remove(relative: string): void {
  unlinkSync(path.join(repo, relative));
}

const DIR = 'supabase/migrations/';
const LEDGER = 'supabase/migration-renames.tsv';
const HEADER = 'old\tnew\treason';
const A = '20260101000001_a.sql';
const B = '20260101000002_b.sql';
const TAIL = '20260101000009_tail.sql';
const BODY_A = 'create table a (id uuid primary key);\n';

/** 基点になる歴史(a・b・tail の 3 本)を積む。 */
function commitBase(): void {
  write(DIR + A, BODY_A);
  write(DIR + B, 'create table b (id uuid primary key);\n');
  write(DIR + TAIL, 'create table z (id uuid primary key);\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'base');
}

function commitHead(): void {
  git('add', '-A');
  git('commit', '--quiet', '-m', 'head');
}

/** 台帳(ヘッダ + 行)を書く。 */
function ledger(...rows: string[]): void {
  write(LEDGER, [HEADER, ...rows].join('\n') + '\n');
}

/** 基点 HEAD~1 と比較先 HEAD の判定を回す(印字する行の並びを返す)。 */
function judgeRange(): string[] {
  const source = rangeDiff(runner, 'HEAD~1', 'HEAD', TEST_ROOTS);
  if (source.kind !== 'diff') throw new Error(`diff を取れません: ${JSON.stringify(source)}`);
  const result = judgeMigrations({ run: runner, base: source.base, raw: source.raw, revision: 'HEAD', roots: TEST_ROOTS, today: '20260102' });
  if (result.kind !== 'judged') throw new Error(`判定できません: ${result.reason}`);
  return result.lines;
}

/** 赤の中身を 1 つの文字列にして読む。 */
const text = (lines: readonly string[]): string => lines.join('\n');

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), 'migration-renames-'));
  git('init', '--quiet', '-b', 'main');
});

afterEach(() => {
  if (repo !== '') rmSync(repo, { recursive: true, force: true });
  repo = '';
});

describe('台帳の場所', () => {
  it('migration の置き場と同じ親の直下に置く', () => {
    expect(renameLedgerPath(TEST_ROOTS)).toBe(LEDGER);
  });
});

describe('台帳の読み方(parseRenameLedger)', () => {
  it('ヘッダ + 行を読み、空行は飛ばす。削除は new が -', () => {
    const parsed = parseRenameLedger(`${HEADER}\nx.sql\t20260101000001_y.sql\tbecause\n\nz.sql\t-\tdropped\n`);
    expect(parsed.problems).toEqual([]);
    expect(parsed.rows).toEqual([
      { oldName: 'x.sql', newName: '20260101000001_y.sql', reason: 'because' },
      { oldName: 'z.sql', newName: '-', reason: 'dropped' },
    ]);
  });

  it.each([
    ['ヘッダが違う', 'from\tto\twhy\nx.sql\ty.sql\tr\n'],
    ['空', ''],
    ['列が足りない', `${HEADER}\nx.sql\ty.sql\n`],
    ['列が多い', `${HEADER}\nx.sql\t20260101000001_y.sql\tr\textra\n`],
    ['理由が空', `${HEADER}\nx.sql\ty.sql\t  \n`],
    ['old が空', `${HEADER}\n\ty.sql\tr\n`],
    ['old が重複', `${HEADER}\nx.sql\t20260101000001_y.sql\tr\nx.sql\t20260101000002_z.sql\tr\n`],
    ['new が重複', `${HEADER}\nx.sql\t20260101000001_z.sql\tr\nw.sql\t20260101000001_z.sql\tr\n`],
    ['new が名前の形ではない', `${HEADER}\nx.sql\ty.sql\tr\n`],
    ['old と new が同じ', `${HEADER}\nx.sql\tx.sql\tr\n`],
    ['ディレクトリを含む名前', `${HEADER}\nsupabase/migrations/x.sql\ty.sql\tr\n`],
  ])('壊れた台帳は問題を返す: %s', (_name, body) => {
    expect(parseRenameLedger(body).problems.length).toBeGreaterThan(0);
  });

  it('削除の - は複数あってよい', () => {
    expect(parseRenameLedger(`${HEADER}\nx.sql\t-\tr\ny.sql\t-\tr\n`).problems).toEqual([]);
  });
});

describe('改名と削除', () => {
  it('行なしの改名は赤', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    commitHead();
    const out = text(judgeRange());
    expect(out).toContain('[改名]');
    expect(out).toContain('[末尾より前]');
  });

  it('行ありの改名(中身が同じ)は緑 —— 「末尾より前」も通る', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    ledger(`${A}\t20251231000001_a.sql\tre-number before first apply`);
    commitHead();
    expect(judgeRange()).toEqual([]);
  });

  it('行なしの削除は赤、行(new が -)があれば緑', () => {
    commitBase();
    remove(DIR + B);
    commitHead();
    expect(text(judgeRange())).toContain('[削除]');

    git('reset', '--quiet', '--hard', 'HEAD~1');
    remove(DIR + B);
    ledger(`${B}\t-\tduplicate of a later file`);
    commitHead();
    expect(judgeRange()).toEqual([]);
  });

  it('行があっても内容が違う改名は赤', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    write(DIR + '20251231000001_a.sql', BODY_A + '-- changed\n');
    ledger(`${A}\t20251231000001_a.sql\tre-number`);
    commitHead();
    const out = text(judgeRange());
    expect(out).toContain('内容');
    expect(out).toContain(A);
  });

  it('行があっても内容の変更(M)は通さない', () => {
    commitBase();
    write(DIR + A, BODY_A + '-- changed\n');
    ledger(`${A}\t-\tnot a deletion`);
    commitHead();
    expect(text(judgeRange())).toContain('[変更]');
  });
});

describe('「末尾より前」', () => {
  it('行の無い追加が末尾より前に並べば赤(台帳が別の行を持っていても)', () => {
    commitBase();
    write(DIR + '20251231000001_new.sql', 'select 1;\n');
    ledger(`${B}\t-\tunrelated`);
    remove(DIR + B);
    commitHead();
    const out = text(judgeRange());
    expect(out).toContain('[末尾より前]');
    expect(out).toContain('20251231000001_new.sql');
  });

  it('台帳の new だけが免除で、同じ変更の別の追加は末尾の鎖をゆるめない', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    write(DIR + '20251231000002_extra.sql', 'select 1;\n');
    ledger(`${A}\t20251231000001_a.sql\tre-number`);
    commitHead();
    const out = text(judgeRange());
    expect(out).toContain('[末尾より前] supabase/migrations/20251231000002_extra.sql');
    expect(out).not.toContain('[末尾より前] supabase/migrations/20251231000001_a.sql');
  });

  it('旧名が基点に無い行(でっち上げ)では、いま足した new を免除しない', () => {
    commitBase();
    write(DIR + '20251231000001_fake.sql', 'select 1;\n');
    ledger('20251231000000_ghost.sql\t20251231000001_fake.sql\tfabricated');
    commitHead();
    expect(text(judgeRange())).toContain('[末尾より前]');
  });
});

describe('台帳の new にも、採番の「末尾より前」以外の判定は掛かる', () => {
  it('既にある file と 14 桁の版が同じ new は赤(名前が違っても版が同じなら Supabase の履歴の鍵が重なる)', () => {
    commitBase();
    git('mv', DIR + B, DIR + '20260101000001_b.sql');
    ledger(`${B}\t20260101000001_b.sql\tre-number onto an existing version`);
    commitHead();
    const out = text(judgeRange());
    expect(out).toContain('版');
    expect(out).toContain('20260101000001_b.sql');
  });

  it('台帳の new どうしで 14 桁の版が同じなら赤', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    git('mv', DIR + B, DIR + '20251231000001_b.sql');
    ledger(`${A}\t20251231000001_a.sql\tre-number`, `${B}\t20251231000001_b.sql\tre-number`);
    commitHead();
    expect(text(judgeRange())).toContain('版');
  });

  it('台帳に無い追加と版が同じ new は赤', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    write(DIR + '20260101000010_other.sql', 'select 1;\n');
    git('mv', DIR + B, DIR + '20260101000010_b.sql');
    ledger(`${B}\t20260101000010_b.sql\tre-number onto an added version`);
    commitHead();
    expect(text(judgeRange())).toContain('版');
  });

  it('版が互いに違えば、複数の new は緑のまま', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    git('mv', DIR + B, DIR + '20251231000002_b.sql');
    ledger(`${A}\t20251231000001_a.sql\tre-number`, `${B}\t20251231000002_b.sql\tre-number`);
    commitHead();
    expect(judgeRange()).toEqual([]);
  });
});

describe('台帳が外すのは「辞書順で末尾より前」だけで、連番の検査は残る', () => {
  it('辞書順では末尾より後だが、日付をまたいで連番が逆行する new は赤', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20260102000003_a.sql');
    ledger(`${A}\t20260102000003_a.sql\tre-number across a date`);
    commitHead();
    const out = text(judgeRange());
    expect(out).toContain('[連番の逆行]');
    expect(out).toContain('20260102000003_a.sql');
  });

  it('末尾より後で連番も進む new は緑', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20260102000010_a.sql');
    ledger(`${A}\t20260102000010_a.sql\tre-number after the tail`);
    commitHead();
    expect(judgeRange()).toEqual([]);
  });

  it('末尾より後の台帳つきの new は、後に続く追加の連番を比べる列に入る', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20260102000020_a.sql');
    write(DIR + '20260103000012_x.sql', 'select 1;\n');
    ledger(`${A}\t20260102000020_a.sql\tre-number after the tail`);
    commitHead();
    const out = text(judgeRange());
    expect(out).toContain('[連番の逆行] supabase/migrations/20260103000012_x.sql');
    expect(out).not.toContain('20260102000020_a.sql(');
  });

  it('末尾より前の台帳つきの new は列に入らない(後に続く追加は基点の末尾と比べる)', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    write(DIR + '20260101000010_x.sql', 'select 1;\n');
    ledger(`${A}\t20251231000001_a.sql\tre-number before the tail`);
    commitHead();
    expect(judgeRange()).toEqual([]);
  });
});

describe('余った行・壊れた台帳', () => {
  it('旧名がそのまま残っている行は余り = 赤', () => {
    commitBase();
    ledger(`${A}\t20251231000001_a.sql\tnever done`);
    commitHead();
    expect(text(judgeRange())).toContain('余った行');
  });

  it('旧名が基点に無く、新名も無い行は余り = 赤', () => {
    commitBase();
    ledger('20260101000500_gone.sql\t20260101000501_gone.sql\tnothing happened');
    commitHead();
    expect(text(judgeRange())).toContain('余った行');
  });

  it('旧名が基点に無く新名が在る行(済んだ改名)は緑 —— 台帳は歴史として残る', () => {
    commitBase();
    ledger(`20260101000500_old.sql\t${B}\tdone in an earlier change`);
    commitHead();
    expect(judgeRange()).toEqual([]);
  });

  it('旧名が基点に無く、削除(-)も済んだ行は緑', () => {
    commitBase();
    ledger('20260101000500_old.sql\t-\tdone in an earlier change');
    commitHead();
    expect(judgeRange()).toEqual([]);
  });

  it('旧名が基点に在り、削除でも改名でもなく消えただけの行は赤(new が無い)', () => {
    commitBase();
    remove(DIR + B);
    ledger(`${B}\t20251231000001_b.sql\tnew was never written`);
    commitHead();
    expect(text(judgeRange())).toContain('新名');
  });

  it('壊れた台帳(ヘッダ違い)は赤 —— 行があっても通さない', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    write(LEDGER, `old\tnew\n${A}\t20251231000001_a.sql\n`);
    commitHead();
    const out = text(judgeRange());
    expect(out).toContain(LEDGER);
    expect(out).toContain('[改名]');
  });

  it('台帳が無いときは何も許さず、台帳の問題も出さない', () => {
    commitBase();
    write('docs/x.md', 'x\n');
    commitHead();
    expect(judgeRange()).toEqual([]);
  });

  it('台帳が読めない(指す先が木)ときは赤', () => {
    commitBase();
    write(`${LEDGER}/inner.txt`, 'x\n');
    commitHead();
    expect(text(judgeRange())).toContain(LEDGER);
  });
});

describe('ステージ(pre-commit)', () => {
  it('ステージの台帳を読む', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    ledger(`${A}\t20251231000001_a.sql\tre-number`);
    git('add', '-A');
    const source = stagedDiff(runner, TEST_ROOTS);
    if (source.kind !== 'diff') throw new Error('diff を取れません');
    const result = judgeMigrations({ run: runner, base: source.base, raw: source.raw, revision: '', roots: TEST_ROOTS, today: '20260102' });
    expect(result).toEqual({ kind: 'judged', lines: [] });
  });

  it('ステージに台帳が無ければ(作業ツリーにだけ在っても)改名は赤', () => {
    commitBase();
    git('mv', DIR + A, DIR + '20251231000001_a.sql');
    ledger(`${A}\t20251231000001_a.sql\tre-number`);
    const source = stagedDiff(runner, TEST_ROOTS);
    if (source.kind !== 'diff') throw new Error('diff を取れません');
    const result = judgeMigrations({ run: runner, base: source.base, raw: source.raw, revision: '', roots: TEST_ROOTS, today: '20260102' });
    expect(result.kind).toBe('judged');
    if (result.kind === 'judged') expect(text(result.lines)).toContain('[改名]');
  });
});
