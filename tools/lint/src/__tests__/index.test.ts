import { describe, expect, it } from "vitest";
import plugin from "../index.ts";

describe("LC-040 the package", () => {
  it("exports only `rules`", () => {
    expect(Object.keys(plugin)).toEqual(["rules"]);
  });

  it("has exactly the four rules", () => {
    expect(Object.keys(plugin.rules).sort()).toEqual(["doc-path-exists", "file-class", "file-name", "no-history-comment"]);
  });
});
