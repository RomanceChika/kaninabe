import { describe, expect, it } from "vitest";
import { syntaxOf } from "../../../shared/src/commands.ts";
import type { CommandRow, OutsideRow } from "../../../shared/src/commands.ts";
import { commands as bookCommands } from "../../../book/src/commands.table.ts";
import { commands as contractMinimalCommands } from "../../../contract-minimal/src/commands.table.ts";
import { commands as coverageCommands } from "../../../coverage/src/commands.table.ts";
import { commands as distCheckCommands } from "../../../dist-check/src/commands.table.ts";
import { commands as gateCommands } from "../../../gate/src/commands.table.ts";
import { commands as metricsCommands } from "../../../metrics/src/commands.table.ts";
import { commands as mutationCommands } from "../../../mutation/src/commands.table.ts";
import { outside } from "../../../outside.table.ts";
import { commands as productCiCommands } from "../../../product-ci/src/commands.table.ts";
import { commands as promisesCommands } from "../../../promises/src/commands.table.ts";
import { commands as quietCommands } from "../../../quiet/src/commands.table.ts";
import { commands as archCommands } from "../commands.table.ts";
import { readme } from "../readme.ts";
import type { Tables } from "../tables.ts";
import { tables } from "../tables.ts";
import { commandsImpl, outsideTable, programsOf, readmeDrift, tableMissing, toolFindings } from "../tool-checks.ts";
import { parsePackage } from "../../../shared/src/__tests__/read-root.ts";
import { greenSnapshot, withFile, withoutFile } from "./fixtures.ts";

const one: CommandRow = { name: "go", summary: "Goes.", args: [], when: ["hand"] };
const small = (programs: Tables["programs"], outside: readonly OutsideRow[] = []): Tables => ({ programs, outside });
const pathsOf = (files: Record<string, string>): string[] => Object.keys(files);

describe("the tables of the tools: the values and the files agree", () => {
  it("lists exactly the programs that have a cli.ts in the snapshot of a correct tree", () => {
    expect(programsOf(pathsOf(greenSnapshot())).sort()).toEqual(Object.keys(tables.programs).sort());
  });

  it("is silent on a correct tree", () => {
    const s = greenSnapshot();
    expect(toolFindings(s, pathsOf(s), tables)).toEqual([]);
  });

  it("lists every program under its own name with its own table, and the table of the tools outside", () => {
    expect(tables.programs).toEqual({ arch: archCommands, book: bookCommands, "contract-minimal": contractMinimalCommands, coverage: coverageCommands, "dist-check": distCheckCommands, gate: gateCommands, metrics: metricsCommands, mutation: mutationCommands, "product-ci": productCiCommands, promises: promisesCommands, quiet: quietCommands });
    expect(tables.programs["arch"]).toBe(archCommands);
    expect(tables.programs["book"]).toBe(bookCommands);
    expect(tables.programs["contract-minimal"]).toBe(contractMinimalCommands);
    expect(tables.programs["coverage"]).toBe(coverageCommands);
    expect(tables.programs["dist-check"]).toBe(distCheckCommands);
    expect(tables.programs["gate"]).toBe(gateCommands);
    expect(tables.programs["metrics"]).toBe(metricsCommands);
    expect(tables.programs["mutation"]).toBe(mutationCommands);
    expect(tables.programs["product-ci"]).toBe(productCiCommands);
    expect(tables.programs["promises"]).toBe(promisesCommands);
    expect(tables.programs["quiet"]).toBe(quietCommands);
    expect(tables.outside).toBe(outside);
  });

  it("names, in the tool list, every command of every program and every row of `outside`", () => {
    const lines = readme(tables).split("\n");
    const lineOf = (label: string): string[] => lines.filter((l) => l.startsWith(`| \`${label.replaceAll("|", "\\|")}\` | `));
    for (const [program, rows] of Object.entries(tables.programs)) {
      for (const row of rows) {
        const found = lineOf(`${program} ${syntaxOf(row)}`);
        expect(found.length, `${program} ${row.name}`).toBe(1);
        expect(syntaxOf(row).startsWith(row.name), `${program} ${row.name}`).toBe(true);
        expect(found[0], `${program} ${row.name}`).toContain(`| ${row.summary.replaceAll("|", "\\|")} |`);
        expect(found[0]?.endsWith(` | ${row.when.join(", ")} |`), `${program} ${row.name}`).toBe(true);
      }
    }
    for (const row of tables.outside) {
      const found = lineOf(row.name);
      expect(found.length, row.name).toBe(1);
      expect(found[0]?.endsWith(` | ${row.when.join(", ")} |`), row.name).toBe(true);
    }
  });

  it("gives every row a summary (a wrap has none), a non-empty `when` and, for a row that is no key of the root scripts, a path that is not under legacy/ or framework/", () => {
    const keys = Object.keys(parsePackage(greenSnapshot()["package.json"] ?? "{}").scripts);
    for (const rows of Object.values(tables.programs)) {
      for (const row of rows) {
        expect(row.summary.length).toBeGreaterThan(0);
        expect(row.when.length).toBeGreaterThan(0);
      }
    }
    for (const row of tables.outside) {
      expect(row.when.length).toBeGreaterThan(0);
      if (!keys.includes(row.name)) expect(row.name.startsWith("legacy/") || row.name.startsWith("framework/"), row.name).toBe(false);
    }
  });
});

describe("readme", () => {
  it("writes a row with a summary, arguments of every shape, options with and without a value, and a wrap", () => {
    const text = readme(
      small(
        {
          p: [
            { name: "a|b", summary: "Has a | in it.", args: [{ name: "x", summary: "one" }, { name: "y", summary: "many", optional: true, repeat: true }], options: [{ name: "--k", summary: "k", value: "v" }, { name: "--f", summary: "f" }], when: ["ci", "hand"] },
          ],
        },
        [{ name: "arch", wraps: "arch", when: ["hand"] }, { name: "scripts/a.sh", summary: "A script.", args: [], when: ["part"] }],
      ),
    );
    expect(text).toContain("| `p a|b <x> [<y>...] [--k <v>] [--f]` |".replace("a|b", "a\\|b"));
    expect(text).toContain("`y` (optional) (repeats): many<br>`--k <v>`: k<br>`--f`: f");
    expect(text).toContain("| `arch` | Starts `arch` with the arguments it is given. | those of the program | hand |");
    expect(text).toContain("| `scripts/a.sh` | A script. |  | part |");
  });

  it("is the same text when it is made twice, and ends with a line feed", () => {
    expect(readme(tables)).toBe(readme(tables));
    expect(readme(tables).endsWith("\n")).toBe(true);
  });
});

describe("check commands-impl", () => {
  it("is red for a program that the tables do not list", () => {
    const s = withFile(withFile(greenSnapshot(), "tools/extra/src/cli.ts", "x\n"), "tools/extra/src/main.ts", 'import { commands } from "./commands.table.ts";\n');
    const found = commandsImpl(s, pathsOf(s), tables);
    expect(found.map((f) => f.path)).toEqual(["tools/extra/src/cli.ts"]);
  });

  it("is red for an unlisted program whose name every object inherits", () => {
    for (const name of ["constructor", "toString", "__proto__"]) {
      const s = withFile(withFile(greenSnapshot(), `tools/${name}/src/cli.ts`, "x\n"), `tools/${name}/src/main.ts`, 'import { commands } from "./commands.table.ts";\n');
      expect(commandsImpl(s, pathsOf(s), tables).map((f) => f.path), name).toEqual([`tools/${name}/src/cli.ts`]);
    }
  });

  it("is red for a listed program with no cli.ts in the paths", () => {
    const s = withoutFile(greenSnapshot(), "tools/quiet/src/cli.ts");
    expect(commandsImpl(s, pathsOf(s), tables).map((f) => f.path)).toEqual(["tools/quiet/src/commands.table.ts"]);
  });

  it("is red for a program none of whose sources imports its table, and silent for one whose import is in a sibling source", () => {
    const bare = withFile(greenSnapshot(), "tools/gate/src/main.ts", "export {};\n");
    expect(commandsImpl(bare, pathsOf(bare), tables).map((f) => f.path)).toEqual(["tools/gate/src"]);
    const moved = withFile(withFile(greenSnapshot(), "tools/gate/src/main.ts", "export {};\n"), "tools/gate/src/other.ts", 'import { commands } from "./commands.table.ts";\n');
    expect(commandsImpl(moved, pathsOf(moved), tables)).toEqual([]);
  });

  it.each([
    ["a type import", 'import type { commands } from "./commands.table.ts";\n'],
    ["an export from the table", 'export { commands } from "./commands.table.ts";\n'],
    ["a type export from the table", 'export type { commands } from "./commands.table.ts";\n'],
    ["a dynamic import", 'export const load = () => import("./commands.table.ts");\n'],
    ["an import for its effects", 'import "./commands.table.ts";\n'],
    ["an import of no name", 'import {} from "./commands.table.ts";\n'],
    ["an import of the name as a type", 'import { type commands } from "./commands.table.ts";\n'],
    ["an import of another name", 'import { other } from "./commands.table.ts";\n'],
    ["a namespace import", 'import * as table from "./commands.table.ts";\n'],
    ["a default import", 'import table from "./commands.table.ts";\n'],
    ["an import of the name from another file", 'import { commands } from "./other.table.ts";\n'],
  ])("is red for a program whose only reference to its table is %s", (_name, text) => {
    const s = withFile(greenSnapshot(), "tools/gate/src/main.ts", text);
    expect(commandsImpl(s, pathsOf(s), tables).map((f) => f.path)).toEqual(["tools/gate/src"]);
  });

  it("is silent for a program that imports the value under another local name, beside a type of the same table", () => {
    const s = withFile(greenSnapshot(), "tools/gate/src/main.ts", 'import { type Other, commands as rows } from "./commands.table.ts";\nexport const n = rows.length;\n');
    expect(commandsImpl(s, pathsOf(s), tables)).toEqual([]);
  });

  it.each([
    ["the table itself", "tools/gate/src/commands.table.ts"],
    ["a declaration file", "tools/gate/src/types.d.ts"],
  ])("does not take an import that only %s holds for the program's own", (_name, path) => {
    const s = withFile(withFile(greenSnapshot(), "tools/gate/src/main.ts", "export {};\n"), path, 'import { commands as own } from "./commands.table.ts";\n');
    expect(commandsImpl(s, pathsOf(s), tables).map((f) => f.path)).toEqual(["tools/gate/src"]);
  });

  it("does not take the import of a test file, or of a file in a folder of the program, for the program's own", () => {
    const s = withFile(withFile(greenSnapshot(), "tools/gate/src/main.ts", "export {};\n"), "tools/gate/src/__tests__/t.ts", 'import { commands } from "./commands.table.ts";\n');
    expect(commandsImpl(s, pathsOf(s), tables).map((f) => f.path)).toEqual(["tools/gate/src"]);
  });

  it("is red for a command that the table names twice", () => {
    const s = greenSnapshot();
    const found = commandsImpl(s, pathsOf(s), small({ ...tables.programs, gate: [one, one] }));
    expect(found.map((f) => f.path)).toEqual(["tools/gate/src/commands.table.ts"]);
    expect(found[0]?.message).toContain('"go"');
  });
});

describe("check tools-readme-drift", () => {
  it("is red when the README is missing, and silent when it is what the tables make", () => {
    expect(readmeDrift(withoutFile(greenSnapshot(), "tools/README.md"), tables).map((f) => f.path)).toEqual(["tools/README.md"]);
    expect(readmeDrift(greenSnapshot(), tables)).toEqual([]);
  });

  it("is red when a table changes and the README stays (the snapshot is judged against the imported values)", () => {
    const changed = small({ ...tables.programs, arch: [one] }, tables.outside);
    expect(readmeDrift(greenSnapshot(), changed).map((f) => f.path)).toEqual(["tools/README.md"]);
  });
});

describe("check outside-table", () => {
  const judge = (files: Record<string, string>, t: Tables = tables, paths: readonly string[] = pathsOf(files)) => outsideTable(files, paths, t);

  it("is silent on a correct tree", () => {
    expect(judge(greenSnapshot())).toEqual([]);
  });

  it.each([
    ["a script", "scripts/new.sh"],
    ["a node script", "scripts/new.mjs"],
    ["a hook", ".githooks/post-merge"],
    ["a file of bin/", "bin/other"],
  ])("is red for %s with no row", (_name, path) => {
    expect(judge(withFile(greenSnapshot(), path, "x\n")).map((f) => f.path)).toEqual([path]);
  });

  it.each(["scripts/data.tsv", "scripts/sub/x.txt", "tools/gate/src/other.sh", "docs/x.sh", "binary/x"])("is silent for %s, which is no tool of the four places", (path) => {
    expect(judge(withFile(greenSnapshot(), path, "x\n"))).toEqual([]);
  });

  it("sees a tracked path that the snapshot does not hold (a frozen script is in the paths only)", () => {
    const s = greenSnapshot();
    expect(judge(s, tables, [...pathsOf(s), "scripts/frozen-tool.sh"]).map((f) => f.path)).toEqual(["scripts/frozen-tool.sh"]);
  });

  it("is red for a row whose file is not tracked, in each of the three places of files and for a program elsewhere", () => {
    const s = greenSnapshot();
    for (const path of ["scripts/push-gate.sh", ".githooks/pre-push", "bin/kaninabe.mjs", "arch/v3/module-tree-check.py"]) {
      const found = judge(s, tables, pathsOf(s).filter((p) => p !== path));
      expect([...new Set(found.map((f) => f.path))]).toEqual(["tools/outside.table.ts"]);
      expect(found.map((f) => f.message)).toEqual([`the row ${path} names no tracked path and no script of package.json`]);
    }
  });

  it("is red for a script key that is also a tracked path, with or without a row of that name, and silent for a key with a slash that has a row and no file", () => {
    const s = greenSnapshot();
    const text = parsePackage(s["package.json"] ?? "{}");
    const withKey = (key: string): Record<string, string> => withFile(s, "package.json", JSON.stringify({ scripts: { ...text.scripts, [key]: "x" } }));
    expect(judge(withKey("scripts/push-range.sh")).map((f) => f.path)).toEqual(["package.json"]);
    expect(judge(withKey("tools/README.md")).map((f) => f.path)).toEqual(["package.json", "package.json"]);
    expect(judge(withKey("scripts/push-range.sh")).map((f) => f.message)).toEqual(["the script scripts/push-range.sh has the name of a tracked path: a row of tools/outside.table.ts could not say which of the two it defines"]);
    expect(judge(withKey("tools/README.md")).map((f) => f.message)).toEqual([
      "the script tools/README.md has no row in tools/outside.table.ts",
      "the script tools/README.md has the name of a tracked path: a row of tools/outside.table.ts could not say which of the two it defines",
    ]);
    const slashed = small(tables.programs, [...tables.outside, { name: "docs/build", summary: "Builds.", args: [], when: ["hand"] }]);
    expect(judge(withKey("docs/build"), slashed)).toEqual([]);
  });

  it("is red for a script key with no row, and for a row whose key the package.json lacks", () => {
    const s = greenSnapshot();
    const text = parsePackage(s["package.json"] ?? "{}");
    const extra = withFile(s, "package.json", JSON.stringify({ scripts: { ...text.scripts, stray: "x" } }));
    expect(judge(extra).map((f) => f.message)).toEqual(["the script stray has no row in tools/outside.table.ts"]);
    expect(judge(extra).map((f) => f.path)).toEqual(["package.json"]);
    const { verify: _gone, ...rest } = text.scripts;
    const missing = withFile(s, "package.json", JSON.stringify({ scripts: rest }));
    expect(judge(missing).map((f) => f.message)).toEqual(["the row verify names no tracked path and no script of package.json"]);
    expect(judge(missing).map((f) => f.path)).toEqual(["tools/outside.table.ts"]);
  });

  it("sees a script key that every object inherits, written in package.json (a key of the file's own)", () => {
    const text = '{"scripts":{"__proto__":"x","constructor":"y","toString":"z"}}';
    const found = judge(withFile(greenSnapshot(), "package.json", text)).filter((f) => f.message.startsWith("the script "));
    expect(found.map((f) => f.message)).toEqual([
      "the script __proto__ has no row in tools/outside.table.ts",
      "the script constructor has no row in tools/outside.table.ts",
      "the script toString has no row in tools/outside.table.ts",
    ]);
  });

  it("reads a package.json without scripts, or none, as holding no script", () => {
    const keys = Object.keys(parsePackage(greenSnapshot()["package.json"] ?? "{}").scripts).length;
    expect(judge(withFile(greenSnapshot(), "package.json", "{}")).length).toBe(keys);
    expect(judge(withoutFile(greenSnapshot(), "package.json"), tables, pathsOf(greenSnapshot())).length).toBe(keys);
  });

  it("is red for a wrap of a program that is not in tools/, and for a row named twice", () => {
    const s = greenSnapshot();
    const bad = small(tables.programs, [...tables.outside, { name: "other", wraps: "nope", when: ["hand"] }]);
    const found = judge(s, bad);
    expect(found.map((f) => f.message)).toContain("the row other wraps nope, which is no program of tools/");
    expect([...new Set(found.map((f) => f.path))]).toEqual(["tools/outside.table.ts"]);
    const twice = small(tables.programs, [...tables.outside, ...tables.outside.slice(0, 1)]);
    expect(judge(s, twice).map((f) => f.message)).toEqual([`the row ${tables.outside[0]?.name ?? ""} is in the table twice`]);
    expect(judge(s, twice).map((f) => f.path)).toEqual(["tools/outside.table.ts"]);
  });
});

describe("check commands-table-missing", () => {
  it("is red for a directory with a cli.ts and no table, and silent when the table is there", () => {
    expect(tableMissing(["tools/x/src/cli.ts"]).map((f) => f.path)).toEqual(["tools/x/src/commands.table.ts"]);
    expect(tableMissing(["tools/x/src/cli.ts", "tools/x/src/commands.table.ts"])).toEqual([]);
  });

  it("does not take a deeper cli.ts, or a cli.ts outside tools/, for a program", () => {
    expect(tableMissing(["tools/x/src/y/cli.ts", "other/x/src/cli.ts", "tools/x/cli.ts"])).toEqual([]);
  });
});
