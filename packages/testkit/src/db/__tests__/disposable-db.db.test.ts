import { randomBytes } from "node:crypto";
import type { DisposableDb } from "@kaninabe/testkit/db";
import { createDisposableDb } from "@kaninabe/testkit/db";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const adminUrl = String(process.env["V3_DB_URL"]);
const admin = new pg.Client({ connectionString: adminUrl });
const role = "testkit_reader";
/** Made only where it is missing, because roles outlive a database. The wait between the look and the making is where two callers would meet. */
const bootstrapSql = `do $$ begin if not exists (select from pg_roles where rolname = '${role}') then perform pg_sleep(0.2); create role ${role} nologin; end if; end $$`;

type File = { name: string; sql: string };
/** `DbConnection` of the entry point `./ports` of `runtime`, copied from section 22 of the design book until that entry point has it. The book omits `readonly` (K1) and the code writes it. */
interface DbConnection { exec(sql: string, params?: readonly unknown[]): Promise<{ readonly rows: readonly Record<string, unknown>[] }>; as(role: string, claims: Record<string, unknown>): Promise<{ readonly exec: DbConnection["exec"]; close(): Promise<void> }> }
const open: DisposableDb[] = [];
const make = async (migrations: File[] = [], bootstrap = bootstrapSql, url = adminUrl): Promise<DisposableDb> => {
  const db = await createDisposableDb({ adminUrl: url, bootstrapSql: bootstrap, migrations });
  open.push(db);
  return db;
};
/** The address with a role of these tests alone, so that what is left behind can be told from the databases of a test file that runs at the same time. */
const owner = `testkit_owner_${randomBytes(4).toString("hex")}`;
const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;
const addressAs = (name: string): string => { const url = new URL(adminUrl); url.searchParams.set("options", `-c role=${name}`); url.searchParams.set("application_name", owner); return url.href; };
const count = async (text: string, value: string): Promise<number> => Number((await admin.query<{ n: string }>(text, [value])).rows[0]?.n);
const isThere = async (db: DisposableDb): Promise<boolean> => (await count("select count(*) as n from pg_database where datname = $1", nameOf(db))) === 1;
const leftBehind = async (): Promise<number> => (await count("select count(*) as n from pg_database where pg_get_userbyid(datdba) = $1", owner)) + (await count("select count(*) as n from pg_stat_activity where application_name = $1", owner));
const nameOf = ({ url }: DisposableDb): string => new URL(url).pathname.slice(1);
const sessionsOf = (db: DisposableDb): Promise<number> => count("select count(*) as n from pg_stat_activity where datname = $1 and backend_type = 'client backend'", nameOf(db));
const until = async (read: () => Promise<number>, wanted: number): Promise<void> => { await expect.poll(read, { timeout: 5_000 }).toBe(wanted); };
const dropRole = async (): Promise<void> => { await admin.query(`drop role if exists ${role}`); };

beforeAll(async () => { await admin.connect(); await admin.query(`create role ${quoted(owner)} superuser`); });
afterEach(async () => { for (const db of open.splice(0)) await db.drop(); });
afterAll(async () => { await dropRole(); await admin.query(`drop role ${quoted(owner)}`); await admin.end(); });

const books = { name: "0001_books.sql", sql: "create table books (title text); insert into books values ('first')" };
const renamed = { name: "0002_rename.sql", sql: "alter table books rename column title to name" };

describe("createDisposableDb", () => {
  it("TK-001 runs the migrations in the order of their names, whatever order they are given in", async () => {
    const db = await make([renamed, books]);
    expect((await db.exec("select * from books")).rows).toEqual([{ name: "first" }]);
  });
  it("TK-001 the order is that of `sort()`, where a capital letter comes before a small one", async () => {
    const db = await make([{ ...renamed, name: "a.sql" }, { ...books, name: "B.sql" }]);
    expect((await db.exec("select * from books")).rows).toEqual([{ name: "first" }]);
  });
  it("TK-001 control: with the names the other way round the same two files fail", async () => {
    await expect(make([{ ...renamed, name: books.name }, { ...books, name: renamed.name }])).rejects.toThrow('relation "books" does not exist');
  });

  it("TK-002 runs the bootstrap before the first migration", async () => {
    const db = await make([{ name: "0001", sql: "create table shelf.t (x int)" }], "create schema shelf");
    expect((await db.exec("select * from shelf.t")).rows).toEqual([]);
  });
  it("TK-002 control: with a bootstrap that makes no schema the same migration fails", async () => {
    await expect(make([{ name: "0001", sql: "create table shelf.t (x int)" }], "select 1")).rejects.toThrow('schema "shelf" does not exist');
  });

  it("TK-003 refuses two migrations with one name, and makes no database", async () => {
    await expect(make([books, renamed, { ...books, sql: "select 1" }], bootstrapSql, addressAs(owner))).rejects.toThrow("two migrations have the name 0001_books.sql");
    expect(await leftBehind()).toBe(0);
  });
  it("TK-003 control: takes the same files under three names", async () => {
    const db = await make([books, renamed, { name: "0003", sql: "select 1" }]);
    expect(await isThere(db)).toBe(true);
  });

  it.each([["the bootstrap", "commit", "select 1"], ["the migration 0001", "select 1", "create table t (x int); commit; create table u (x int)"], ["the migration 0001", "select 1", "commit; begin"]])("TK-004 refuses a file that ends its transaction (%s, %#)", async (named, bootstrap, sql) => {
    await expect(make([{ name: "0001", sql }], bootstrap)).rejects.toThrow(`${named} ends the transaction that it runs in`);
  });
  it("TK-004 runs a migration in a transaction of its own and refuses one that ends it", async () => {
    await expect(make([{ name: "0001", sql: "rollback" }])).rejects.toThrow("the migration 0001 ends the transaction that it runs in");
  });
  it("TK-004 control: takes a file that goes back to a savepoint", async () => {
    const db = await make([{ name: "0001", sql: "create table t (x int); savepoint s; insert into t values (1); rollback to s" }]);
    expect((await db.exec("select * from t")).rows).toEqual([]);
  });

  it("TK-005 what a file sets for its session reaches neither the next file nor `exec`", async () => {
    const show = "current_user = session_user as same_user, current_setting('search_path') as path";
    const change = `set search_path = pg_catalog; set role ${role}`;
    const db = await make([{ name: "0001", sql: `create table public.seen_first as select ${show}; ${change}` }, { name: "0002", sql: `create table public.seen as select ${show}` }], `${bootstrapSql}; ${change}`);
    const usual = [{ same_user: true, path: '"$user", public' }];
    expect((await db.exec("select * from public.seen_first")).rows).toEqual(usual);
    expect((await db.exec("select * from public.seen")).rows).toEqual(usual);
    expect((await db.exec(`select ${show}`)).rows).toEqual(usual);
  });
  it("TK-005 control: what a file makes reaches both", async () => {
    const db = await make([books, { name: "0002", sql: "insert into books values ('second')" }]);
    expect((await db.exec("select count(*)::int as n from books")).rows).toEqual([{ n: 2 }]);
  });

  it.each([["the bootstrap", "boom", "select 1"], ["a migration", "select 1", "create table t (x int); boom"]])("TK-006 a failure of %s goes on and leaves neither a database nor a session", async (_, bootstrap, sql) => {
    await expect(make([{ name: "0001", sql }], bootstrap, addressAs(owner))).rejects.toThrow('syntax error at or near "boom"');
    await until(leftBehind, 0);
  });
  it("TK-006 a failure goes on as the server said it", async () => {
    await expect(make([{ name: "0001", sql: "select 1 / 0" }])).rejects.toMatchObject({ code: "22012" });
  });
  it("TK-006 so does the refusal to make a database", async () => {
    await admin.query(bootstrapSql);
    await expect(make([], "select 1", addressAs(role))).rejects.toThrow("permission denied to create database");
    await until(leftBehind, 0);
  });
  it("TK-006 when the database cannot be removed either, both failures are told, and only the database is left", async () => {
    const kept = "do $$ begin execute format('alter database %I is_template true', current_database()); end $$";
    const failure = await make([{ name: "0001", sql: kept }, { name: "0002", sql: "boom" }], "select 1", addressAs(owner)).catch((cause: unknown) => cause);
    const { rows } = await admin.query<{ name: string }>("select datname as name from pg_database where pg_get_userbyid(datdba) = $1", [owner]);
    try {
      expect(rows).toHaveLength(1);
      await until(leftBehind, 1);
    } finally {
      for (const { name } of rows) {
        await admin.query(`alter database ${quoted(name)} is_template false`);
        await admin.query(`drop database ${quoted(name)} with (force)`);
      }
    }
    expect(String(failure)).toMatch(/syntax error at or near "boom".*cannot drop a template database/u);
  });
  it("TK-006 control: without a failure the database is there until `drop`", async () => {
    const db = await make([], bootstrapSql, addressAs(owner));
    expect(await isThere(db)).toBe(true);
    expect(await leftBehind()).toBeGreaterThan(1);
  });

  it("TK-007 callers at the same time, with one `adminUrl`, do not make one role twice", async () => {
    await dropRole();
    const made = await Promise.all([make(), make(), make(), make()]);
    expect(new Set(made.map(nameOf)).size).toBe(4);
  });
  it("TK-007 control: two plain sessions that run the same bootstrap at the same time do", async () => {
    await dropRole();
    const plain = [new pg.Client({ connectionString: adminUrl }), new pg.Client({ connectionString: adminUrl })];
    await Promise.all(plain.map((client) => client.connect()));
    const ends = await Promise.allSettled(plain.map((client) => client.query(bootstrapSql).finally(() => client.end())));
    expect(ends.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("TK-008 starts from an empty database, also when the server's own template is not", async () => {
    const template = new pg.Client({ connectionString: Object.assign(new URL(adminUrl), { pathname: "/template1" }).href });
    await template.connect();
    try {
      await template.query("drop table if exists left_over; create table left_over (x int)");
      const db = await make();
      expect((await db.exec("select to_regclass('public.left_over') as x")).rows).toEqual([{ x: null }]);
    } finally {
      await template.query("drop table if exists left_over");
      await template.end();
    }
  });
  it("TK-008 control: the same reading finds a table that a migration made", async () => {
    const db = await make([{ name: "0001", sql: "create table left_over (x int)" }]);
    expect((await db.exec("select to_regclass('public.left_over')::text as x")).rows).toEqual([{ x: "left_over" }]);
  });
});

describe("DisposableDb", () => {
  it("TK-009 `exec` sends its parameters as values", async () => {
    const db = await make([books]);
    const text = "'); drop table books; --";
    await db.exec("insert into books values ($1)", [text]);
    expect((await db.exec("select title from books where title = $1", [text])).rows).toEqual([{ title: text }]);
  });
  it("TK-009 control: the same reading finds nothing for a text that no row has", async () => {
    const db = await make([books]);
    expect((await db.exec("select title from books where title = $1", ["second"])).rows).toEqual([]);
  });

  it("TK-015 for a text of more than one statement `exec` answers with the rows of the last", async () => {
    const db = await make([books]);
    expect((await db.exec("select 1 as x; select title from books")).rows).toEqual([{ title: "first" }]);
  });
  it("TK-015 a last statement that has no rows answers with none", async () => {
    const db = await make();
    expect((await db.exec("select 1 as x; reset role")).rows).toEqual([]);
  });
  it("TK-015 control: with the two statements the other way round it is the other answer", async () => {
    const db = await make([books]);
    expect((await db.exec("select title from books; select 1 as x")).rows).toEqual([{ x: 1 }]);
  });

  it("TK-016 is a `DbConnection` as the design book writes it, so an app takes it without the testkit", async () => {
    const asked = async (db: DbConnection): Promise<readonly Record<string, unknown>[]> => {
      const session = await db.as(role, {});
      const { rows } = await session.exec("select current_user::text as role");
      await session.close();
      return rows;
    };
    expect(await asked(await make())).toEqual([{ role }]);
  });
  it("TK-016 control: the same value without `as` is none", async () => {
    const { exec } = await make();
    const none = { exec };
    const type: typeof none extends DbConnection ? "a connection" : "none" = "none";
    expect([type, "as" in none]).toEqual(["none", false]);
  });

  it("TK-010 `url` opens the same database", async () => {
    const db = await make([books]);
    const other = new pg.Client({ connectionString: db.url });
    await other.connect();
    try { expect((await other.query("select title from books")).rows).toEqual([{ title: "first" }]); } finally { await other.end(); }
  });
  it("TK-010 control: another disposable database does not have its table", async () => {
    await make([books]);
    await expect((await make()).exec("select title from books")).rejects.toThrow('relation "books" does not exist');
  });

  const who = "select current_user::text as role, current_setting('request.jwt.claims', true) as claims, pg_backend_pid() as pid";
  it("TK-011 `as` gives a session of its own with the role and the claims", async () => {
    const db = await make();
    const [one, two] = [await db.as(role, { sub: "a'b" }), await db.as(role, {})];
    const rows = [await one.exec(who), await two.exec(who), await db.exec(who)].flatMap((answer) => answer.rows);
    expect(rows.slice(0, 2)).toMatchObject([{ role, claims: '{"sub":"a\'b"}' }, { role, claims: "{}" }]);
    expect(new Set(rows.map(({ pid }) => pid)).size).toBe(3);
  });
  it("TK-011 control: `exec` keeps the role of the server's address and has no claims", async () => {
    const db = await make();
    await db.as(role, { sub: "a" });
    expect((await db.exec(who)).rows).toMatchObject([{ role: new URL(adminUrl).username, claims: null }]);
  });

  it("TK-012 `as` refuses a role that is not there, and leaves no session", async () => {
    const db = await make();
    const before = await sessionsOf(db);
    await expect(db.as("nobody_has_this_role", {})).rejects.toThrow('role "nobody_has_this_role" does not exist');
    await until(() => sessionsOf(db), before);
  });
  it("TK-012 `as` refuses `none`, which would be the user of the address", async () => {
    const db = await make();
    const before = await sessionsOf(db);
    await expect(db.as("none", {})).rejects.toThrow('"none" is not a role');
    await until(() => sessionsOf(db), before);
  });
  it("TK-012 control: a role that is there leaves one session more, until `close`", async () => {
    const db = await make();
    const before = await sessionsOf(db);
    const session = await db.as(role, {});
    expect(await sessionsOf(db)).toBe(before + 1);
    await session.close();
    await until(() => sessionsOf(db), before);
  });

  it("TK-013 `drop` removes the database under open sessions, and their next `exec` is refused", async () => {
    const db = await make();
    const session = await db.as(role, {});
    await db.drop();
    expect(await isThere(db)).toBe(false);
    await expect(session.exec("select 1")).rejects.toThrow();
    await expect(db.exec("select 1")).rejects.toThrow();
  });
  it("TK-013 control: the session of another disposable database goes on", async () => {
    const session = await (await make()).as(role, {});
    await (await make()).drop();
    expect((await session.exec("select 1 as x")).rows).toEqual([{ x: 1 }]);
  });

  it("TK-014 a second `drop` does nothing", async () => {
    const db = await make();
    await Promise.all([db.drop(), db.drop()]);
    await expect(db.drop()).resolves.toBeUndefined();
  });
  it("TK-014 a `drop` that failed can be sent again", async () => {
    const db = await make();
    await admin.query(`alter database ${quoted(nameOf(db))} is_template true`);
    try {
      await expect(db.drop()).rejects.toThrow("cannot drop a template database");
    } finally {
      await admin.query(`alter database ${quoted(nameOf(db))} is_template false`);
    }
    await db.drop();
    expect(await isThere(db)).toBe(false);
  });
  it("TK-014 control: the first one leaves neither a database nor a session", async () => {
    const db = await make([], bootstrapSql, addressAs(owner));
    expect(await leftBehind()).toBeGreaterThan(1);
    await db.drop();
    await until(leftBehind, 0);
  });
});
