import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";
import aliases from "./vitest.v3.aliases.json" with { type: "json" };

// The v3 tests (brief S0-1a, section 3). The names of the new tree are resolved by the alias map that `arch sync` writes,
// each by exact match, so that `@kaninabe/spec` never swallows `@kaninabe/spec/syntax`. The existing vitest.config.mts is
// not touched and never sees these names.
const exact = (name: string): RegExp => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

// The tests that need a PostgreSQL server (ST-195). Only `npm run v3:db` runs them (`--mode db`), and it stops when nobody
// says where the server is and which major version it has: a skipped test would read as a passed one.
const DB_TESTS = "**/*.db.test.ts";
const readDatabase = (): void => {
  if (!process.env["V3_DB_URL"]) throw new Error("v3:db needs V3_DB_URL, the address of a PostgreSQL server with a superuser");
  if (!["17", "16"].includes(process.env["V3_DB_MAJOR"] ?? "")) throw new Error("v3:db needs V3_DB_MAJOR, the major version of that server: 17 or 16");
};

export default defineConfig(({ mode }) => {
  const isDb = mode === "db";
  if (isDb) readDatabase();
  return {
    resolve: {
      alias: Object.entries(aliases).map(([name, entry]) => ({
        find: exact(name),
        replacement: fileURLToPath(new URL(entry, import.meta.url)),
      })),
    },
    test: {
      include: isDb ? ["{tools,compiler,packages,conformance}/**/__tests__/**/*.db.test.ts"] : ["tools/**/__tests__/**/*.test.ts", "{compiler,packages,conformance}/**/__tests__/**/*.test.ts"],
      exclude: isDb ? configDefaults.exclude : [...configDefaults.exclude, DB_TESTS],
      // Tests that run git many times (a repository made per test) exceed the default 5 s where git is slow, whatever they check. Only the limit is widened (what a test checks is not weakened), here once for every test and hook, as framework/runtime/vitest.config.mts does. The tests of tools/gate/src/local-pass write no limit of their own.
      testTimeout: 30_000,
      hookTimeout: 30_000,
      coverage: {
        provider: "v8",
        include: ["tools/**/*.ts"],
        exclude: ["**/__tests__/**"],
        thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
      },
    },
  };
});
