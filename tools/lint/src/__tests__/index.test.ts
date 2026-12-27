import { describe, expect, it } from "vitest";
import plugin from "../index.ts";

describe("LC-040 the package", () => {
  it("exports only `rules`", () => {
    expect(Object.keys(plugin)).toEqual(["rules"]);
  });

  it("has exactly the nine rules", () => {
    expect(Object.keys(plugin.rules).sort()).toEqual(["doc-path-exists", "dynamic-sql", "file-class", "file-name", "import-only", "made-sql", "no-history-comment", "sql-outside", "value-in-sql"]);
  });
});
