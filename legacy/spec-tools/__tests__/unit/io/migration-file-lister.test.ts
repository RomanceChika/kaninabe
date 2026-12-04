/**
 * `migrationFileLister`(T29 が「手書きの migration が表を先に作っていないか」を引く読み手)のテスト。
 *
 * 数えるのは Supabase CLI が当てるファイル名(`{数字}_{説明}.sql`)だけである。当たらないファイルの `create table` を
 * 「最初の作成」に数えると、表より前に当たる生成 migration を見逃す。
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrationFileLister } from '../../../lib/io/migration-text.js';

let root = '';

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'lister-'));
  mkdirSync(path.join(root, 'supabase/migrations'), { recursive: true });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(name: string): void {
  writeFileSync(path.join(root, 'supabase/migrations', name), 'create table public.t (id uuid);');
}

describe('migrationFileLister', () => {
  it('数字で始まる `_` 区切りの .sql だけを辞書順に返す', () => {
    for (const name of ['20260102000000_b.sql', '20260101000000_a.sql', 'README.sql', 'notes.md', '20260103000000_x.sql.bak', '_x.sql', 'abc_create.sql', '20260104000000.sql']) put(name);
    expect(migrationFileLister(root, 'supabase/migrations')().map((file) => file.name)).toEqual(['20260101000000_a.sql', '20260102000000_b.sql']);
  });

  it('置き場が無ければ空', () => {
    expect(migrationFileLister(root, 'nowhere')()).toEqual([]);
  });
});
