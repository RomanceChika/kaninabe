/**
 * `normalize`(SQL の字面の読み方)のユニットテスト。コメント・文字列リテラル・ドル引用の本体はコードではないので潰し、
 * 引用符つきの識別子は残す。ドル引用のタグは PostgreSQL の規則(識別子の先頭の文字、続けて文字・数字・`_`。`$` は含まない)に従う。
 *
 * 利用者: `identifier-length.ts`(識別子の長さ)と T12 の手書きの土台の接地(`t12-surface-base-declared.ts`)。
 * 前者は `identifier-length.test.ts`、後者は `t12-surface-base-declared.test.ts` が通して見る。
 */

import { describe, expect, it } from 'vitest';
import { normalize } from '../../../lib/sql/sql-code-view.js';

describe('normalize: ドル引用', () => {
  it('タグなし・文字だけのタグの本体は潰す', () => {
    expect(normalize('a $$ create schema x $$ b')).not.toContain('create schema');
    expect(normalize('a $body$ create schema x $body$ b')).not.toContain('create schema');
  });

  it('数字を含むタグ($f1$ / $_1$ / $body2$)の本体も潰す', () => {
    for (const tag of ['f1', '_1', 'body2', 'a1b2']) {
      const out = normalize(`select 1; $${tag}$ create schema api $${tag}$; select 2;`);
      expect(out, tag).not.toContain('create schema');
      expect(out, tag).toContain('select 2');
    }
  });

  it('本体の中の別のタグ・$$ は、閉じのタグが来るまで本体のまま', () => {
    const out = normalize('$f1$ a $$ create schema api $$ b $f1$ select 3;');
    expect(out).not.toContain('create schema');
    expect(out).toContain('select 3');
  });

  it('$1 は引数でありタグではない。$1$ もタグではない(先頭が数字)ので、後ろの文は読まれたまま残る', () => {
    expect(normalize('select $1; create schema api;')).toContain('create schema api');
    expect(normalize('select $1$ create schema api $1$;')).toContain('create schema api');
  });

  it('識別子の途中の $(a$b)はタグの始まりではない', () => {
    expect(normalize('select a$f1$ create schema api $f1$;')).toContain('create schema api');
  });
});

describe('normalize: コメント・文字列・引用符つきの識別子', () => {
  it('コメントは空白に、文字列は空にする。文字列の -- が後ろの文を飲み込まない', () => {
    expect(normalize("select '--'; create schema api;")).toContain('create schema api');
    expect(normalize('-- create schema api\nselect 1')).not.toContain('create schema');
    expect(normalize('/* a /* nested */ create schema api */ select 1')).not.toContain('create schema');
    expect(normalize("select 'it''s create schema api';")).not.toContain('create schema');
  });

  it('引用符つきの識別子は中身(大文字小文字)を残す', () => {
    expect(normalize('create schema "API";')).toContain('"API"');
  });
});
