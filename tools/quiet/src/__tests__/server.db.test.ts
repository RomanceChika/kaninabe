import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const client = new pg.Client({ connectionString: process.env["V3_DB_URL"] });
beforeAll(async () => { await client.connect(); });
afterAll(async () => { await client.end(); });

const one = async (text: string): Promise<unknown> => Object.values((await client.query<Record<string, unknown>>(text)).rows[0] ?? {})[0];

describe("the server of v3:db (ST-195)", () => {
  it("is the major version that V3_DB_MAJOR names", async () => {
    expect(String(Math.trunc(Number(await one("select current_setting('server_version_num')")) / 10_000))).toBe(process.env["V3_DB_MAJOR"]);
  });

  it("gives a superuser, who can make databases and roles", async () => {
    expect(await one("select rolsuper from pg_roles where rolname = current_user")).toBe(true);
  });

  it("control: the same reading says false for a role that is none", async () => {
    expect(await one("select rolsuper from pg_roles where rolname = 'pg_read_all_data'")).toBe(false);
  });
});
