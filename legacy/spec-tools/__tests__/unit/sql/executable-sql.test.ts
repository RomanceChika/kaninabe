/**
 * `executableSql`(migration の本文から、当てるときに実行される部分だけを取り出す字句の読み分け)のテスト。
 *
 * 向きは 1 つである: **「表を作った」と認める根拠を狭める側に倒す**(読み落としても T29 は赤の側に動くだけで、
 * 読み過ぎると偽の緑になる)。閉じない引用は、後ろを全部落とす。
 */

import { describe, expect, it } from 'vitest';
import { executableSql } from '../../../lib/sql/executable-sql.js';

/** 空白をつぶして比べる(読み分けの結果だけを見る)。 */
const squash = (sql: string): string => executableSql(sql).replace(/\s+/g, ' ').trim();

describe('executableSql', () => {
  it('行注釈と、入れ子の塊の注釈を落とす', () => {
    expect(squash('select 1; -- create table a (id int);\nselect 2;')).toBe('select 1; select 2;');
    expect(squash('select 1 /* a /* create table a (id int) */ still comment */ ; select 2;')).toBe('select 1 ; select 2;');
  });

  it("文字列の中身を空にする(`''` の連続は 1 つの文字列の中の引用符)", () => {
    expect(squash("select 'create table a (id int)';")).toBe("select '';");
    expect(squash("select 'it''s create table a (id int)'; select 2;")).toBe("select ''; select 2;");
    expect(squash("select '''' ; select 'x';")).toBe("select '' ; select '';");
  });

  it("E'' では `\\'` が文字列を閉じない", () => {
    expect(squash("select E'a\\' create table a (id int)'; select 2;")).toBe("select E''; select 2;");
    // 通常の文字列では `\\` は普通の文字で、直後の `'` が閉じる。
    expect(squash("select 'a\\'; create table a (id int);")).toBe("select ''; create table a (id int);");
  });

  it('文字列の中の `--` が同じ行の後ろの文を消さない', () => {
    expect(squash("select 'a -- b'; create table a (id int);")).toBe("select ''; create table a (id int);");
  });

  it('関数の本文(ドル引用)を落とす。入れ子の別のタグも本文の一部', () => {
    expect(squash('create function f() returns void language plpgsql as $$ begin create table a (id int); end $$; select 2;')).toContain("as '' ; select 2;");
    expect(squash('create function f() returns void as $outer$ begin execute $inner$create table a (id int)$inner$; end $outer$; select 2;')).toContain("as '' ; select 2;");
  });

  it('do ブロックの本文も落とす(実行されるかは静的には決められない。`language` の指定があっても、タグつきでも)', () => {
    expect(squash('do $$ begin create table a (id int); end $$;')).toBe("do '' ;");
    expect(squash('do language plpgsql $x$ begin create table a (id int); end $x$;')).toBe("do language plpgsql '' ;");
    expect(squash('do $$ begin if x then create table a (id int); end if; end $$; create table b (id int);')).toBe("do '' ; create table b (id int);");
  });

  it('閉じていない do の本体も、後ろを全部落とす', () => {
    expect(squash('select 1; do $$ begin create table a (id int);')).toBe("select 1; do ''");
  });

  it('識別子の一部の `undo` の後ろのドル引用も本文として落とす', () => {
    expect(squash('select undo $$ create table a (id int) $$;')).toBe("select undo '' ;");
  });

  it('引用した識別子は残す', () => {
    expect(squash('create table "public"."a" (id int);')).toBe('create table "public"."a" (id int);');
  });

  it("閉じていない `'` は、後ろを全部落とす", () => {
    expect(squash("select 1; select 'unclosed; create table a (id int);")).toBe("select 1; select ''");
  });

  it('閉じていないドル引用は、後ろを全部落とす', () => {
    expect(squash('select 1; select $$ unclosed; create table a (id int);')).toBe("select 1; select ''");
  });

  it('閉じていない `"` も、後ろを全部落とす(残すと、後ろの create table を作成と数える偽の緑になる)', () => {
    const out = squash('select 1; select "unclosed; create table a (id int);');
    expect(out).not.toContain('create table');
  });
});
