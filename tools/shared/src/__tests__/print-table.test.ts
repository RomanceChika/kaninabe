import { describe, expect, it } from "vitest";
import { generatedBlock, readBook } from "../book-reader.ts";
import { printModuleTable } from "../print-table.ts";
import { treeSchema } from "../schemas.ts";
import { readRoot as root, readRootJson } from "./read-root.ts";

const tree = treeSchema.parse(readRootJson("arch/v3/module-tree.json"));

describe("printModuleTable (brief S0-1a, 4.5 and 12.6)", () => {
  const lines = printModuleTable(tree);

  it("reproduces the block of the book exactly", () => {
    expect(lines).toEqual(generatedBlock(readBook(root("arch/v3/interfaces.md")), "module-table"));
  });

  it("starts with the header and the separator line", () => {
    expect(lines[0]).toBe("| module | division | kind | directory | visibility | may import | units |");
    expect(lines[1]).toBe("|---|---|---|---|---|---|---|");
  });

  it("writes `nothing` and `—` for empty lists, and group and side after the tier", () => {
    expect(lines[2]).toBe("| `contract` | contract | shared | `packages/contract` | public | nothing | — |");
    expect(lines.find((l) => l.startsWith("| `adapter-postgrest`"))).toContain("| shared · adapter (driven) |");
  });

  it("keeps the order of the file and one row per module", () => {
    expect(lines).toHaveLength(2 + tree.modules.length);
    expect(lines[2 + tree.modules.length - 1]?.startsWith("| `conformance`")).toBe(true);
  });
});

describe("printModuleTable, a module with a group and no side", () => {
  it("writes the group alone after the tier", () => {
    const [first] = tree.modules;
    if (first === undefined) throw new Error("no module");
    const line = printModuleTable({ ...tree, modules: [{ ...first, name: "x", dir: "packages/x", group: "adapter" }] })[2];
    expect(line).toContain("| shared · adapter |");
  });
});
