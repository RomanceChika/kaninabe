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

  it('do ブロックの本文は実行されるので残す(`language` の指定があっても、タグつきでも)', () => {
    expect(squash('do $$ begin create table a (id int); end $$;')).toContain('create table a (id int);');
    expect(squash('do language plpgsql $x$ begin create table a (id int); end $x$;')).toContain('create table a (id int);');
  });

  it('do ブロックの中でも、注釈と文字列は同じ読み方で落とす', () => {
    const out = squash("do $$ begin -- create table a (id int);\n perform 'create table b (id int)'; end $$;");
    expect(out).not.toContain('create table');
  });

  it('識別子の一部の `undo` は do ではない(後ろのドル引用は本文として落とす)', () => {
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
