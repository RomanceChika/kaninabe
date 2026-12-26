import { randomBytes } from "node:crypto";
import pg from "pg";

export interface DisposableDb {
  readonly url: string;
  exec(sql: string, params?: readonly unknown[]): Promise<{ readonly rows: readonly Record<string, unknown>[] }>;
  as(role: string, claims: Record<string, unknown>): Promise<DbSession>;
  drop(): Promise<void>;
}
export interface DbSession {
  readonly exec: DisposableDb["exec"];
  close(): Promise<void>;
}

/** Roles belong to the whole server and an advisory lock to one database, so callers wait for each other only when their `adminUrl` names the same database. */
const BOOTSTRAP_LOCK = 727401;
const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;

async function connect(url: string): Promise<DbSession> {
  const client = new pg.Client({ connectionString: url });
  // `drop` ends the sessions that are still open. Without a listener that would end the process; the next `exec` of such a session is refused.
  client.on("error", () => undefined);
  await client.connect();
  return {
    exec: async (sql, params) => {
      // For a text of more than one statement the driver answers with a list; the last one is the answer.
      const answers = [await client.query<Record<string, unknown>>(sql, params === undefined ? undefined : [...params])].flat();
      return { rows: answers.at(-1)?.rows ?? [] };
    },
    close: () => client.end(),
  };
}

/** Runs `work` and, when it fails, `undo` before the failure goes on. When `undo` fails too, both are told. */
async function orElse<T>(work: () => Promise<T>, undo: () => Promise<void>): Promise<T> {
  try {
    return await work();
  } catch (cause) {
    await undo().catch((left: unknown) => {
      throw new AggregateError([cause, left], `${String(cause)}; and what it made is still there: ${String(left)}`);
    });
    throw cause;
  }
}

/** Runs `work` in a session of its own. */
async function inSession<T>(url: string, work: (db: DbSession) => Promise<T>): Promise<T> {
  const db = await connect(url);
  return work(db).finally(db.close);
}

const transactionOf = async (db: DbSession): Promise<unknown> => (await db.exec("select pg_catalog.pg_current_xact_id()::text as id")).rows[0]?.["id"];

/** One file in one transaction, and nothing that it set for the session is left for the next. */
async function inOneTransaction(db: DbSession, name: string, send: () => Promise<unknown>): Promise<void> {
  await db.exec("begin");
  const before = await transactionOf(db);
  await send();
  if ((await transactionOf(db)) !== before) throw new Error(`${name} ends the transaction that it runs in`);
  await db.exec("commit");
  await db.exec("discard all");
}

/** Takes the role and the claims. `none` is no role: PostgreSQL reads it as "back to the user of the address". */
async function become(session: DbSession, role: string, claims: Record<string, unknown>): Promise<void> {
  await session.exec("select pg_catalog.set_config('request.jwt.claims', $1, false), pg_catalog.set_config('role', $2, false)", [JSON.stringify(claims), role]);
  if ((await session.exec("select current_user::text as role")).rows[0]?.["role"] !== role) throw new Error(`"${role}" is not a role`);
}

/** An empty database on a stock PostgreSQL: the bootstrap, then the migrations in the order of their names. */
export async function createDisposableDb(d: { readonly adminUrl: string; readonly bootstrapSql: string; readonly migrations: readonly { readonly name: string; readonly sql: string }[] }): Promise<DisposableDb> {
  const names = d.migrations.map((file) => file.name).sort();
  const twice = names.find((file, index) => names[index - 1] === file);
  if (twice !== undefined) throw new Error(`two migrations have the name ${twice}`);

  const name = `testkit_${randomBytes(8).toString("hex")}`;
  const url = Object.assign(new URL(d.adminUrl), { pathname: `/${name}` }).href;
  const drop = (): Promise<void> => inSession(d.adminUrl, async (admin) => { await admin.exec(`drop database if exists ${quoted(name)} with (force)`); });
  await inSession(d.adminUrl, (admin) => admin.exec(`create database ${quoted(name)} template template0`));
  return orElse(async () => {
    const owner = await connect(url);
    return orElse(async () => {
      await inSession(d.adminUrl, async (admin) => {
        await admin.exec("select pg_catalog.pg_advisory_lock($1)", [BOOTSTRAP_LOCK]);
        await inOneTransaction(owner, "the bootstrap", () => owner.exec(d.bootstrapSql));
      });
      for (const { name: file, sql } of [...d.migrations].sort((a, b) => (a.name < b.name ? -1 : 1))) await inOneTransaction(owner, `the migration ${file}`, () => owner.exec(sql));
      return {
        url,
        exec: owner.exec,
        as: async (role, claims) => {
          const session = await connect(url);
          return orElse(async () => {
            await become(session, role, claims);
            return session;
          }, session.close);
        },
        drop,
      };
    }, owner.close);
  }, drop);
}
