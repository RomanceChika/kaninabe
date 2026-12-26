import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SILENT, lint, names } from "./support.ts";

const FILE = "packages/x/src/a.ts";
const EMIT = "compiler/emit/src/sql/table.ts";
const DB = "packages/testkit/src/db/index.ts";
const QUOTED = String.raw`const quoted = (name: string): string => ` + "`\"${name.replaceAll('\"', '\"\"')}\"`; ";

const sql = (code: string, file = FILE): string[] => lint("value-in-sql", code, file);
const quoting = (code: string): string[] => sql(`${QUOTED}${code}`);
const red = (messages: readonly string[]): void => expect(messages.length).toBeGreaterThan(0);
const green = (messages: readonly string[]): void => expect(messages).toEqual(SILENT);

describe("LC-050 what is sent is written in the source", () => {
  it.each([
    "db.exec(`select ${id}`);",
    "db.query(`select ${id}`);",
    "db?.exec(t);",
    "await (db.exec)(t);",
    "db['exec'](t);",
    "db[`query`](t);",
    "DB.exec(`select ${id}`);",
    "exec(t);",
    "query(t);",
    "db.exec(...args);",
    "exec(...args);",
    "(db?.exec)(t);",
    "db.exec!(t);",
    "(db.exec as F)(t);",
    "(db.exec satisfies F)(t);",
    "(<F>db.exec)(t);",
    "(db.query<Row>)(t);",
    "(c ? db.exec : run)(t);",
    "(c ? run : db.exec)(t);",
    "(db.exec ?? run)(t);",
    "(run || db.exec)(t);",
    "(run && db.exec)(t);",
    "(0, db.exec)(t);",
    "(exec as F)(t);",
    "exec!(t);",
  ])("is an error for %s", (code) => red(sql(code)));

  it("names the expression that is sent", () => {
    expect(names(sql("db.exec(`select ${id}`);"), "`select ${id}`")).toBe(true);
  });

  it.each(["db.exec('select 1', [id]);", "db?.exec('select 1');", "db['exec']('select 1');", "exec('select 1');", "db.exec();", "db.exec(``);", "db.run(t);", "db[key](t);"])("LC-050 control: is silent for %s", (code) => green(sql(code)));

  it("LC-050 control: judges the first argument only", () => {
    green(sql("db.exec('select 1', t);"));
    red(sql("db.exec(t, 'select 1');"));
  });

  it("gives the same verdict for an absolute path and for capital words", () => {
    const file = path.join(process.cwd(), FILE);
    red(sql("db.exec(`SELECT ${id}`);", file));
    green(sql("db.exec(`SELECT $1`, [id]);", file));
  });
});

describe("LC-051 the closed list of what counts as written", () => {
  it.each([
    ["a string", "db.exec('select 1');", "db.exec(t);"],
    ["a number", "db.exec(1);", "db.exec(true);"],
    ["a template of written parts", "db.exec(`select ${1} from ${'a'}`);", "db.exec(`select ${1} from ${a}`);"],
    ["a sum", "db.exec('select ' + '1' + ' from a');", "db.exec('select * from a where id = ' + id);"],
    ["an operator that is not +", "db.exec(1 + 1);", "db.exec(1 - 1);"],
    ["a logical choice", "db.exec('select 1');", "db.exec('select 1' || 'x');"],
    ["a const without a value", "const t = 'select 1'; db.exec(t);", "declare const t: string; db.exec(t);"],
    ["both branches", "db.exec(c ? 'select 1' : 'select 2');", "db.exec(c ? 'select 1' : t);"],
    ["a const", "const t = 'select 1'; db.exec(t);", "let t = 'select 1'; db.exec(t);"],
    ["a let that is written again", "const t = 'select 1'; db.exec(t);", "let t = 'select 1'; t = o; db.exec(t);"],
    ["a const of a value", "const t = `select $1`; db.exec(t);", "const t = `select ${id}`; db.exec(t);"],
    ["a name of another file", "const t = 'select 1'; db.exec(t);", "import { t } from './t.ts'; db.exec(t);"],
    ["a parameter", "const go = () => db.exec('select 1');", "const go = (t: string) => db.exec(t);"],
    ["a name that no file declares", "db.exec('select 1');", "db.exec(elsewhere);"],
    ["a name of a pattern", "const t = 'select 1'; db.exec(t);", "const { t } = o; db.exec(t);"],
    ["a member", "db.exec('select 1');", "db.exec(o.text);"],
    ["a call", "db.exec('select 1');", "db.exec(make());"],
    ["a tagged template", "db.exec(`select 1`);", "db.exec(String.raw`select ${id}`);"],
    ["an object", "db.query('select 1');", "db.query({ text: `select ${id}` });"],
    ["a cast", "db.exec('select 1');", "db.exec(t as string);"],
    ["the String of the language", "db.exec(`select ${String(1)}`);", "db.exec(`select ${String(id)}`);"],
    ["a String of the file", "db.exec(`select ${String(1)}`);", "const String = (x: number) => `${y}`; db.exec(`select ${String(1)}`);"],
    ["a call of String without an argument", "db.exec(`select ${String(1)}`);", "db.exec(`select ${String()}`);"],
  ])("%s, and its control", (_, written, not) => {
    green(sql(written));
    red(sql(not));
  });

  it("takes the second parameter of the function given to map, which is a number, and its control is the first", () => {
    green(quoting("db.exec(`select ${n.map((_, i) => `$${i + 1}`).join(', ')}`);"));
    green(quoting("db.exec(`select ${n.map((_, i) => `$${String(i + 1)}`).join(', ')}`);"));
    red(quoting("db.exec(`select ${n.map((v, i) => `$${v}`).join(', ')}`);"));
  });

  it("does not take a second parameter that is written again or is not of map", () => {
    green(sql("db.exec(`${n.map((_, i) => `${i}`).join(',')}`);"));
    red(sql("n.map((v, i) => { i = v; return db.exec(`select ${i}`); });"));
    green(sql("n.map((v, i) => { return db.exec(`select ${i}`); });"));
    red(sql("n.forEach((_, i) => db.exec(`select ${i}`));"));
    green(sql("n.map((_, i) => db.exec(`select ${i}`));"));
  });

  it("takes list.map(each).join(between) with quoted or a one-expression arrow, and its controls", () => {
    green(quoting("db.exec(`select ${n.map(quoted).join(', ')} from a`);"));
    red(quoting("db.exec(`select ${n.map(other).join(', ')} from a`);"));
    green(quoting("db.exec(`select ${n.map(([a]) => quoted(a)).join(', ')} from a`);"));
    red(quoting("db.exec(`select ${n.map(([a]) => a).join(', ')} from a`);"));
    red(quoting("db.exec(`select ${n.map((a) => { return quoted(a); }).join(', ')} from a`);"));
    red(quoting("db.exec(`select ${n.map(quoted).join(between)} from a`);"));
    red(quoting("db.exec(`select ${n.map(quoted).join()} from a`);"));
    red(quoting("db.exec(`select ${n.join(', ')} from a`);"));
    red(quoting("db.exec(`select ${n.filter(quoted).join(', ')} from a`);"));
    red(quoting("db.exec(`select ${n.map().join(', ')} from a`);"));
    red(quoting("db.exec(`select ${n.map(quoted).concat(', ')} from a`);"));
  });

  it("takes a call of a const arrow of the file whose parameter is as good as its argument", () => {
    green(sql("const c = (t: string) => `(${t})`; db.exec(`select ${c('1')}`);"));
    red(sql("const c = (t: string) => `(${t})`; db.exec(`select ${c(l)}`);"));
    red(sql("const c = (t: string) => `(${t})`; db.exec(`select ${c()}`);"));
    red(sql("const c = (t: string) => { return t; }; db.exec(`select ${c('1')}`);"));
    red(sql("function c(t: string) { return t; } db.exec(`select ${c('1')}`);"));
    red(sql("const f = (x: string): string => `${f(x)}`; db.exec(f('1'));"));
  });

  it("reads a name as what it means at its place, whatever else is spelled the same", () => {
    red(sql("const id = 'x'; const go = (id: string) => db.exec(`select ${id} from a`);"));
    green(sql("const id = 'x'; const go = () => db.exec(`select ${id} from a`);"));
  });

  it("works out up to 256 forms of one expression and no more", () => {
    const forms = (count: number): string => `db.exec(\`select ${"${c ? 'a' : 'b'}".repeat(count)}\`);`;
    green(sql(forms(8)));
    red(sql(forms(9)));
  });
});

describe("LC-051 the work for one expression ends", () => {
  const show = 'const show = (e) => e.k === "not" ? `not ${show(e.a)}` : e.k === "and" ? `(${show(e.a)} and ${show(e.b)})` : "true"; ';

  it("ends for a function that calls itself, and is an error (control: one that does not)", () => {
    red(sql(`${show}db.exec(\`select 1 where \${show(e)}\`);`));
    red(sql("const f = (e) => f(e) + f(e) + f(e) + f(e); db.exec(f('1'));"));
    green(sql("const f = (e) => c ? `not ${e}` : 'true'; db.exec(`select 1 where ${f('1')}`);"));
  }, 5000);

  it("ends for names that stand many times in the next one", () => {
    const chain = (length: number): string => `const t0 = '1'; ${Array.from({ length }, (_, at) => `const t${at + 1} = t${at} + t${at} + t${at};`).join(" ")} db.exec(t${length});`;
    green(sql(chain(6)));
    red(sql(chain(9)));
  }, 5000);

  it("ends for a text that grows with every call", () => {
    const nested = (times: number): string => `const f = (e) => e + e; db.exec(${"f(".repeat(times)}'1'${")".repeat(times)});`;
    green(sql(nested(13)));
    red(sql(nested(14)));
    red(sql(nested(60)));
  }, 5000);

  it("does not count the places of a spread, nor a parameter that is written again (control: neither)", () => {
    red(sql("const f = (a, b) => `select ${b}`; db.exec(f(...x, '1'));"));
    red(sql("const f = (a) => ((a = o) ? `select ${a}` : 'x'); db.exec(f('1'));"));
    green(sql("const f = (a, b) => `select ${b}`; db.exec(f(x, '1'));"));
  });
});

describe("LC-052 quoted is believed by its body", () => {
  const send = "db.exec(`select ${quoted(l)} from a`);";

  it("believes the declared text, and not another body under the name (LC-052 control: the declared text)", () => {
    green(quoting(send));
    red(sql(`const quoted = (name: string): string => name; ${send}`));
  });

  it("does not believe an imported quoted (control: the declared one)", () => {
    red(sql(`import { quoted } from './q.ts'; ${send}`));
    green(quoting(send));
  });
});

describe("LC-053 a quoted name stands where SQL reads a name", () => {
  it.each([
    ["inside '…'", "db.exec(`select '${quoted(l)}'`);", "db.exec(`select 'x' || ${quoted(l)}`);"],
    ['inside "…"', 'db.exec(`select "${quoted(l)}"`);', 'db.exec(`select "x", ${quoted(l)}`);'],
    ["inside quotes put around by +", 'db.exec("select \'" + quoted(l) + "\'");', 'db.exec("select " + quoted(l));'],
    ["after --", "db.exec(`select 1 -- ${quoted(l)}`);", "db.exec(`select 1 -- x\n ${quoted(l)}`);"],
    ["inside /* */", "db.exec(`select /* ${quoted(l)} */ 1`);", "db.exec(`select /* x */ ${quoted(l)}`);"],
    ["inside $a$", "db.exec(`select $a$ ${quoted(l)} $a$`);", "db.exec(`select $a$ x $a$, ${quoted(l)}`);"],
    ["inside $$", "db.exec(`select $$ ${quoted(l)} $$`);", "db.exec(`select $$ x $$, ${quoted(l)}`);"],
    ["inside a quote that never ends", "db.exec(`select ' ${quoted(l)}`);", "db.exec(`select ${quoted(l)} '`);"],
    ["after a literal with a backslash", "db.exec(`select E'\\\\'' || ${quoted(l)}`);", "db.exec(`select E'x' || ${quoted(l)}`);"],
    ["after a comment inside a comment", "db.exec(`select /* /* */ ${quoted(l)}`);", "db.exec(`select /* x */ ${quoted(l)}`);"],
  ])("is an error %s, and its control is not", (_, inside, outside) => {
    red(quoting(inside));
    green(quoting(outside));
  });

  it("LC-053 reads the tag of a dollar body in any language, and a dollar inside a word as a part of the word", () => {
    red(quoting("db.exec(`do $本文$ begin ${quoted(x)} end $本文$`);"));
    red(quoting("db.exec(`do $é1$ begin ${quoted(x)} end $é1$`);"));
    red(quoting("db.exec(`do $a$ $a$$b$ ${quoted(x)} $b$`);"));
    red(quoting("db.exec(`select a$b$, ' $b$ ${quoted(x)} '`);"));
    green(quoting("db.exec(`do $本文$ begin end $本文$; drop table ${quoted(x)}`);"));
    green(quoting("db.exec(`select a$b$ from ${quoted(x)} where c$b$ = 1`);"));
  });

  it("LC-053 ends a comment of one line at a carriage return too (control: at a line feed)", () => {
    red(quoting("db.exec(`select 1 -- a\\r' \\n ${quoted(y)} '`);"));
    green(quoting("db.exec(`select 1 -- a' \\n from ${quoted(y)}`);"));
    green(quoting("db.exec(`select 1 -- a' \\r from ${quoted(y)}`);"));
  });

  it("LC-053 control: is silent for a doubtful literal that no name follows", () => {
    green(quoting("db.exec(`select ${quoted(l)}, E'\\\\n'`);"));
  });
});

/** The rows of `handed-on.table.ts`, listed by hand, each with a text of its file that sends it as it got it. */
const ROWS = [
  { text: "sql", code: "const m = (d) => { for (const { sql } of d.migrations) o.exec(sql); };", made: "const sql = `x ${y}`; o.exec(sql);" },
  { text: "d.bootstrapSql", code: "const m = (d) => { o.exec(d.bootstrapSql); };", made: "const d = make(); o.exec(d.bootstrapSql);" },
];

describe("LC-054 a statement from elsewhere passes only by a row", () => {
  it("LC-054 the table has as many rows as this list", () => {
    const table = readFileSync(new URL("../sql/handed-on.table.ts", import.meta.url), "utf8");
    expect(table.match(/\bfile:/g)).toHaveLength(ROWS.length);
    for (const row of ROWS) expect(table).toContain(`file: "${DB}", text: "${row.text}"`);
  });

  it.each(ROWS)("passes the row $text in its file (LC-054 control) and not in another, nor when the file makes the text", ({ code, made }) => {
    green(sql(code, DB));
    green(sql(code, path.join(process.cwd(), DB)));
    red(sql(code, FILE));
    red(sql(code, `x${DB}`));
    red(sql(made, DB));
  });

  it("passes a parameter, and not the same name after a write (control)", () => {
    green(sql("const m = (sql: string) => o.exec(sql);", DB));
    red(sql("const m = (sql: string) => { sql = sql + x; o.exec(sql); };", DB));
  });

  it("does not pass a name that is taken apart from a made value (control: the variable of a loop over something given)", () => {
    red(sql("const m = (d) => { const { sql } = make(d); o.exec(sql); };", DB));
    green(sql("const m = (d) => { for (const { sql } of d.migrations) o.exec(sql); };", DB));
    for (const list of ["[...d.migrations]", "d.migrations.sort(byName)", "d.migrations.toSorted(byName)", "d.migrations.toReversed()", "d.migrations.filter(isNew)", "d.migrations.slice(1)"]) green(sql(`const m = (d) => { for (const { sql } of ${list}) o.exec(sql); };`, DB));
  });

  it.each([
    ["a list made in the file", "for (const sql of [`create role ${role}`]) o.exec(sql);"],
    ["a list with one thing made in the file", "const m = (d) => { for (const sql of [...d.list, extra]) o.exec(sql); };"],
    ["a list that a function of the file makes", "const m = (d) => { for (const sql of made(d)) o.exec(sql); };"],
    ["a list that is changed on the way", "const m = (d) => { for (const sql of d.list.map(change)) o.exec(sql); };"],
    ["a list that something is put on", "const m = (d) => { for (const sql of d.list.concat(`drop ${x}`)) o.exec(sql); };"],
    ["a list that nobody declares", "for (const sql of list) o.exec(sql);"],
    ["an index of a loop", "const m = (d) => { for (const sql in d.list) o.exec(sql); };"],
    ["a name that is a function", "function sql() {} o.exec(sql);"],
  ])("does not pass %s", (_title, code) => red(sql(code, DB)));

  it.each(["const run = (o, sql) => o.exec(sql);", "function run(o, sql) { return o.exec(sql); }"])("does not pass a parameter of a function that the file uses by its name (control: the one it only declares): %s", (code) => {
    green(sql(code, DB));
    red(sql(`${code} run(db, "x" + y);`, DB));
    red(sql(`${code} list.forEach(run);`, DB));
  });

  it.each([
    "[`reset ${role}`].forEach((sql) => o.exec(sql));",
    "names.map((n) => `truncate ${n}`).map((sql) => o.exec(sql));",
    "class D { run(sql) { return o.exec(sql); } wipe(t) { return this.run(`truncate ${t}`); } }",
    "const x = { run: (sql) => o.exec(sql) };",
    "const m = (sql = x + y) => o.exec(sql);",
    "const m = ({ sql = `truncate ${x}` }) => o.exec(sql);",
    "run(function (sql) { return o.exec(sql); });",
  ])("does not pass the parameter of a callback or of a method, or one with a default value: %s", (code) => red(sql(code, DB)));

  it("passes the parameter of the function that an object has as its `exec` (control: the row above with another key)", () => {
    green(sql("const x = { exec: async (sql, params) => client.query(sql, params) };", DB));
    green(sql("const x = { query: (sql) => client.query(sql) };", DB));
  });

  it("does not pass the variable of a loop that has a value of its own (control: without one)", () => {
    green(sql("export const run = (o, d) => { for (const { sql } of d.migrations) o.exec(sql); };", DB));
    red(sql("export const run = (o, d) => { for (const { sql = `truncate ${x}` } of d.migrations) o.exec(sql); };", DB));
    red(sql("export const run = (o, d) => { for (const { m: { sql } = made } of d.migrations) o.exec(sql); };", DB));
  });

  it("does not pass a text that no row holds (control: the row)", () => {
    red(sql("const m = (text: string) => o.exec(text);", DB));
    green(sql("const m = (sql: string) => o.exec(sql);", DB));
  });

  it("does not pass a name that the file does not declare", () => {
    red(sql("o.exec(sql);", DB));
  });
});

describe("LC-055 a statement is judged where it is made", () => {
  it.each([
    "const t = `insert into app.loans values ('${l}')`;",
    "const t = 'select * from a where id = ' + id;",
    "const t = `select * from ` + name;",
    "function g() { return `drop table ${x}`; }",
    "const t = `SELECT ${id} FROM a`;",
    "const t = `select api.f(${id})`;",
  ])("is an error for %s", (code) => red(sql(code)));

  it.each([
    "const t = `insert into app.loans values ($1)`;",
    "const t = 'select * from a where id = ' + '$1';",
    "const t = `select the ${thing} you like`;",
    "const t = `the list from ${name}`;",
    "const t = 'select ' + name;",
  ])("LC-055 control: is silent for %s", (code) => green(sql(code)));

  it("leaves a template with a plain tag in the SQL folder to LC-060, and judges another tag", () => {
    const code = "const t = made`drop table ${x}`;";
    green(sql(code, EMIT));
    red(sql(code, FILE));
    red(sql("const t = String.raw`drop table ${x}`;", EMIT));
  });
});

describe("LC-056 exec and query are not taken under another name", () => {
  it.each([
    ["const send = db.exec; send(t);", "const send = db.run; send(t);"],
    ["db.exec.call(db, t);", "db.exec('select 1');"],
    ["const { exec: send } = db;", "const { run: send } = db;"],
    ["const { query: send } = db;", "const { query } = db;"],
    ["const { exec, query: q } = db;", "const { exec, query } = db;"],
    ["const o = { run: db.exec };", "const o = { exec: db.exec };"],
  ])("is an error for %s, and its control is not", (taken, control) => {
    red(sql(taken));
    green(sql(control));
  });

  it("names what is taken", () => {
    expect(names(sql("const send = db.exec;"), "db.exec")).toBe(true);
  });

  it("LC-056 control: is silent for a function that is given to a call", () => {
    green(sql("f(db.exec);"));
  });

  it("judges a send of a name taken apart under its own name", () => {
    red(sql("const { exec } = db; exec(t);"));
    green(sql("const { exec } = db; exec('select 1');"));
  });

  it("is silent for exec of a regular expression, literal or const, and not of another receiver", () => {
    green(sql("/y/u.exec(t);"));
    green(sql("const R = /x/u; R.exec(t); const f = R.exec;"));
    red(sql("const f = (R: RegExp) => R.exec(t);"));
    red(sql("let R = /x/u; R.exec(t);"));
  });
});

describe("the words of LC-055, all of them", () => {
  const FIRST = ["select", "insert", "update", "delete", "merge", "values", "create", "alter", "drop", "grant", "revoke", "truncate", "lock", "set", "do", "call", "begin", "comment", "copy", "with"];
  const SECOND = ["from", "into", "function", "table", "set", "on", "database", "role", "schema", "policy", "trigger", "index", "view", "extension"];
  it.each(FIRST)("LC-055 a text that begins with `%s` (control: another word before it)", (word) => {
    red(sql(`const t = \`${word} x table \${y}\`;`));
    green(sql(`const t = \`a ${word} x table \${y}\`;`));
  });
  it.each(SECOND)("LC-055 a text that goes on with `%s` (control: the word in another one)", (word) => {
    red(sql(`const t = \`create ${word} \${y}\`;`));
    green(sql(`const t = \`create x${word} \${y}\`;`));
  });
});

describe("LC-056 other uses of a send", () => {
  it.each(["send = db.exec;", "const x = { send: db.exec };", "const x = db.exec.apply(db, a);", "const x = db.exec.bind(db);", "const send = db?.exec;", "const x = { send: db?.exec };", "const send = db.exec!;", "const send = db.exec as F;", "const send = db.exec ?? run;", "const send = db.query<Row>;", "const x = { send: db.query<Row> };", "const send = ready && db.exec;", "class A { accessor send = db.exec; }", "const send = c ? db.exec : run;", "const x = (db?.exec).call(db, t);", 'const { "exec": send } = db;', "class A { send = db.exec; }", "const f = (send = db.exec) => send(t);"])("LC-056 is an error: %s", (code) => red(sql(code)));
  it.each(["exec = db.exec;", "const has = db.exec ? 1 : 2;", "class A { exec = db.exec; }", "class A { #exec = db.exec; }", "const has = db.exec && db.ready;", "const { id } = request.query;", "const { id } = request.query ?? {};", "const [id] = request.query;", "const f = ({ id } = request.query) => id;", "({ id } = request.query);", "const { query: { id } } = request;", "const { query: { id } = {} } = request;", "const f = (exec = db.exec) => 1;", 'const { "exec": exec } = db;', "const x = { exec: db?.exec };", "o.exec = db.exec;", "o.query = q;", "const x = { exec: db.exec };", "const id = request.query.id;", "const f = () => db.exec;", "const { exec = other } = db;"])("LC-056 control: is silent: %s", (code) => green(sql(code)));
  it("LC-050 a private member and a key that is a number", () => {
    red(sql("class A { #exec; f(t) { return this.#exec(t); } }"));
    green(sql("list[0](t);"));
  });
});

describe("LC-051 the limits", () => {
  const either = (n: number): string => Array.from({ length: n }, (_, at) => `c${String(at)} ? "a${String(at)}" : `).join("");
  it("works 256 different texts out and not 257, in a condition and in a template", () => {
    for (const wrap of [(code: string) => code, (code: string) => `\`x \${${code}}\``]) {
      green(sql(`db.exec(${wrap(`${either(255)}"z"`)});`));
      red(sql(`db.exec(${wrap(`${either(256)}"z"`)});`));
    }
  });
  it("counts the different texts and not the ways to them (control: as many ways to different texts)", () => {
    const gaps = (one: string, other: string): string => `db.exec(\`select ${`\${c ? '${one}' : '${other}'}`.repeat(12)}\`);`;
    green(sql(gaps("1", "11")));
    red(sql(gaps("1", "2")));
  });

  it("ends where joining alone is too much work, also when the texts are few", () => {
    const many = (from: number): string => Array.from({ length: 128 }, (_, at) => `c === ${at} ? '${"1".repeat(at + from)}' : `).join("");
    red(sql(`const a = ${many(1)}'1'; db.exec(a + a);`));
    green(sql(`const a = ${many(1)}'1'; db.exec(a + '1');`));
  }, 5000);

  it("takes a text of any length that is written in one piece (control: the same length put together)", () => {
    const text = `select '${"1".repeat(20_000)}'`;
    green(sql(`db.exec("${text}");`));
    green(sql(`db.exec(\`${text}\`);`));
    red(sql(`db.exec("${text}" + "2");`));
    red(sql(`db.exec(\`${text}\${2}\`);`));
  });

  it("ends for many long texts of the same length", () => {
    const long = (times: number): string => `const d = (x) => x + x; const p = ${"d(".repeat(times)}'x'${")".repeat(times)}; `;
    const ends = Array.from({ length: 94 }, (_, at) => `c === ${at} ? '${100 + at}' : `).join("");
    for (const times of [13, 14, 15]) red(sql(`${long(times)}const a = p + (${ends}'999'); const b = p + (${ends}'999'); db.exec(a + b);`));
    green(sql(`${long(12)}const a = p + (${ends}'999'); db.exec(a + p);`));
  }, 5000);

  it("follows 20 names behind each other and not 21", () => {
    const chain = (n: number): string => `const v0 = "select 1"; ${Array.from({ length: n - 1 }, (_, at) => `const v${String(at + 1)} = v${String(at)};`).join(" ")} db.exec(v${String(n - 1)});`;
    green(sql(chain(20)));
    red(sql(chain(21)));
  });
});

describe("LC-051 forms that are near the list and not on it", () => {
  it.each([
    'db.exec(`select ${names["map"]((name) => "x").join(", ")}`);',
    "db.exec(String());",
    "const f = ({ a }) => `x ${a}`; db.exec(f({ a: \"1\" }));",
    "const f = (a, b) => `${a} ${b}`; db.exec(f(\"1\"));",
    "const t = String.raw`drop table \\u ${x}`;",
    "db.exec(db.exec[key]);",
  ])("is an error: %s", (code) => red(sql(code)));
  it("control: the same with what the list allows", () => {
    green(sql('db.exec(`select ${names.map((name) => "x").join(", ")}`);'));
    green(sql("const f = (a, b) => `${a} ${b}`; db.exec(f(\"1\", \"2\"));"));
  });
});
