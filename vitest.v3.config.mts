import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import aliases from "./vitest.v3.aliases.json" with { type: "json" };

// The v3 tests (brief S0-1a, section 3). The names of the new tree are resolved by the alias map that `arch sync` writes,
// each by exact match, so that `@kaninabe/spec` never swallows `@kaninabe/spec/syntax`. The existing vitest.config.mts is
// not touched and never sees these names.
const exact = (name: string): RegExp => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

export default defineConfig({
  resolve: {
    alias: Object.entries(aliases).map(([name, entry]) => ({
      find: exact(name),
      replacement: fileURLToPath(new URL(entry, import.meta.url)),
    })),
  },
  test: {
    include: ["tools/**/__tests__/**/*.test.ts", "{compiler,packages,conformance}/**/__tests__/**/*.test.ts"],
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
});
