import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { main } from "../main.ts";
import { realSys } from "../node-io.ts";
import { fakeSys, fakeSysAfterChange } from "./fake-sys.ts";
import { ARCHITECTURE, BASE, M_CHANGE, OTHER_EDIT, USES_ZOD, USE_FOLLOWS, makeToy, remove, withPackage } from "./toy.ts";
import type { Files, Toy } from "./toy.ts";

// The holes that the first full review of S0-2b-R1 found in `contract-minimal` (brief S0-2b-R1, item 1 and 8.3). Every expectation is written by hand from the
// brief: the tool judges the head checkout, packages come from the node_modules of that checkout, a tree whose base already fails cannot be judged, and
// whatever it cannot read is exit 2, never a red.

const toys: Toy[] = [];
afterAll(() => {
  for (const toy of toys) remove(toy);
});

const toy = (change: Files, baseOver: Files = {}): Toy => {
  const made = makeToy(change, baseOver);
  toys.push(made);
  return made;
};

const run = (t: Toy, args: readonly string[] = ["m", t.base, t.head]): { code: number; out: string[]; found: string[] } => {
  const out: string[] = [];
  const code = main(args, realSys(t.root), (line) => {
    out.push(line);
  });
  return { code, out, found: out.filter((l) => !l.startsWith("contract-minimal:")).map((l) => l.slice(0, l.indexOf(":"))) };
};

const stops = (res: { code: number; out: string[] }): void => {
  expect(res.code).toBe(2);
  expect(res.out.at(-1)).toMatch(/^contract-minimal: could not run \(/);
};

const git = (t: Toy, ...args: string[]): string => execFileSync("git", args, { cwd: t.root, encoding: "utf8" });

describe("contract-minimal: packages come from the node_modules of the head checkout", () => {
  it("a dependent file that imports a package and whose change has nothing to do with the module is red", () => {
    const t = withPackage(toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/src/other.ts": `${USES_ZOD}export const n = 1;\n` }, { "d/src/other.ts": USES_ZOD }), "zod");
    const res = run(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/other.ts"]);
  });

  it("the same change with no module change at all is red too", () => {
    const t = withPackage(toy({ "d/src/other.ts": `${USES_ZOD}export const n = 1;\n` }, { "d/src/other.ts": USES_ZOD }), "zod");
    expect(run(t).found).toEqual(["dependent-compiles d/src/other.ts"]);
  });

  it("is green when the changed dependent file that imports the package is the one that the change of the module breaks", () => {
    const base = `import { z } from "zod";\nimport { size } from "../../m/src/index.ts";\nexport const used: number = size("abc") + z;\n`;
    const head = `import { z } from "zod";\nimport { size } from "../../m/src/index.ts";\nexport const used: number = size("abc", 0) + z;\n`;
    const t = withPackage(toy({ ...M_CHANGE, "d/src/use.ts": head }, { "d/src/use.ts": base }), "zod");
    expect(run(t).code).toBe(0);
  });

  it("leaves the head checkout as it was (the link into the base tree is made elsewhere)", () => {
    const t = withPackage(toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/src/other.ts": `${USES_ZOD}export const n = 1;\n` }, { "d/src/other.ts": USES_ZOD }), "zod");
    run(t);
    expect(git(t, "status", "--porcelain")).toBe("?? node_modules/\n");
    expect(git(t, "rev-parse", "HEAD").trim()).toBe(t.head);
  });
});

describe("contract-minimal: a base that already has a diagnostic cannot be judged", () => {
  it("is exit 2 when a file of a dependent already fails at the base, whatever the PR changes", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS }, { "d/src/broken.ts": 'export const broken: number = "x";\n' });
    stops(run(t));
  });

  it("is exit 2 when a file of a module that does not depend on m already fails at the base", () => {
    const t = toy({ ...OTHER_EDIT }, { "z/src/broken.ts": 'export const broken: number = "x";\n' });
    stops(run(t));
  });

  it("is exit 2 for a package that the head checkout does not have (the import fails at the base)", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/src/other.ts": `${USES_ZOD}export const n = 1;\n` }, { "d/src/other.ts": USES_ZOD });
    stops(run(t));
  });
});

describe("contract-minimal: the build that did not finish, or whose output is large", () => {
  const diagnostic = "m/src/index.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'.\n";

  it("a build ended by a signal (status null) is exit 2 even when it printed a located diagnostic", () => {
    const out: string[] = [];
    expect(main(["m", "a".repeat(40), "b".repeat(40)], fakeSys({ status: null, output: diagnostic }), (l) => out.push(l))).toBe(2);
    expect(out.at(-1)).toMatch(/^contract-minimal: could not run \(/);
  });

  it("a build that could not be started (the process runner throws) is exit 2", () => {
    const out: string[] = [];
    const sys = fakeSys(() => {
      throw new Error("spawn tsc ENOENT");
    });
    expect(main(["m", "a".repeat(40), "b".repeat(40)], sys, (l) => out.push(l))).toBe(2);
    expect(out.at(-1)).toMatch(/^contract-minimal: could not run \(/);
  });

  it("output of more than 1 MiB is read whole: the dependent that the change breaks is still found, so the answer is green", () => {
    const noise = `${diagnostic}`.repeat(Math.ceil((1024 * 1024 * 2) / diagnostic.length));
    const out: string[] = [];
    const build = { status: 2, output: `${noise}d/src/use.ts(2,28): error TS2554: Expected 2 arguments, but got 1.\n` };
    expect(main(["m", "a".repeat(40), "b".repeat(40)], fakeSysAfterChange(build), (l) => out.push(l))).toBe(0);
  });
});

describe("contract-minimal: output that cannot be read as files of modules (clean base build, bad build after the change)", () => {
  const ids = ["m", "a".repeat(40), "b".repeat(40)];
  const located = "d/src/use.ts(2,28): error TS2554: Expected 2 arguments, but got 1.\n";
  const exitOf = (after: { status: number | null; output: string }): { code: number; last: string | undefined } => {
    const out: string[] = [];
    const code = main(ids, fakeSysAfterChange(after), (l) => out.push(l));
    return { code, last: out.at(-1) };
  };

  it("an unlocated `error TS6053` line together with located diagnostics is exit 2", () => {
    const res = exitOf({ status: 2, output: `error TS6053: File '/nowhere/tsconfig.json' not found.\n${located}` });
    expect(res.code).toBe(2);
    expect(res.last).toMatch(/^contract-minimal: could not run \(/);
  });

  it("a diagnostic located in tsconfig.json (no source file of a module) is exit 2", () => {
    const res = exitOf({ status: 2, output: `tsconfig.json(1,1): error TS5083: Cannot read file.\n${located}` });
    expect(res.code).toBe(2);
    expect(res.last).toMatch(/^contract-minimal: could not run \(/);
  });

  it("status 1 with no output at all (non-zero without any located diagnostic) is exit 2", () => {
    const res = exitOf({ status: 1, output: "" });
    expect(res.code).toBe(2);
    expect(res.last).toMatch(/^contract-minimal: could not run \(/);
  });

  it("a tsc ended by a signal (status null) with partial located output is exit 2, not a red", () => {
    const res = exitOf({ status: null, output: "m/src/index.ts(1,1): error TS2322: x\n" });
    expect(res.code).toBe(2);
    expect(res.last).toMatch(/^contract-minimal: could not run \(/);
  });
});

describe("contract-minimal: an unplaced tsc error line", () => {
  it("together with placed diagnostics is exit 2 (tsconfig references m, nowhere and z, and the change of m has a type error)", () => {
    const t = toy(
      { "m/src/index.ts": `${M_CHANGE["m/src/index.ts"] ?? ""}export const q: number = "x";\n`, ...USE_FOLLOWS },
      { "tsconfig.json": JSON.stringify({ files: [], references: [{ path: "m" }, { path: "nowhere" }, { path: "z" }] }) },
    );
    stops(run(t));
  });
});

describe("contract-minimal: the dependents are those of the base table and the head table together", () => {
  const without: { tree: { modules: { name: string; imports: string[] }[] } } = JSON.parse(ARCHITECTURE);
  const dropped = JSON.stringify({ tree: { modules: without.tree.modules.map((m) => (m.name === "d" ? { ...m, imports: [] } : m)) } });

  it("a head that removes m from the imports of d is red for a changed file of d, as without the removal", () => {
    const t = toy({ ...OTHER_EDIT, "architecture.json": dropped });
    const res = run(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/other.ts"]);
  });

  it("a head that adds m to the imports of d is red for a changed file of d too", () => {
    const t = toy({ ...OTHER_EDIT, "architecture.json": ARCHITECTURE }, { "architecture.json": dropped });
    expect(run(t).found).toEqual(["dependent-compiles d/src/other.ts"]);
  });
});

describe("contract-minimal: a row that the head adds to the table does not take a file away from the dependent of the base table", () => {
  const withRow = (row: { name: string; dir: string; imports: string[] }): string => {
    const table: { tree: { modules: { name: string; dir: string; imports: string[] }[] } } = JSON.parse(ARCHITECTURE);
    return JSON.stringify({ tree: { modules: [...table.tree.modules, row] } });
  };
  const inner = { "d/src/c/x.ts": "export const x = 1;\n" };
  const edit = { "d/src/c/x.ts": "export const x = 2;\n" };

  it("a module that the head adds inside the directory of the dependent: its changed file is still red as a file of the dependent", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, ...edit, "architecture.json": withRow({ name: "c", dir: "d/src/c", imports: [] }) }, inner);
    const res = run(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/c/x.ts"]);
  });

  it("a second row of the module itself that the head adds inside the directory of the dependent: its changed file is still red", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, ...edit, "architecture.json": withRow({ name: "m", dir: "d/src/c", imports: [] }) }, inner);
    const res = run(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/c/x.ts"]);
  });
});

describe("contract-minimal: a row that the head adds to the table does not make a file of the dependent a file of the module", () => {
  it("a file of the dependent that is no TypeScript file stays the dependent's: a row of m over the directory of d does not apply it to the base", () => {
    const table: { tree: { modules: { name: string; dir: string; imports: string[] }[] } } = JSON.parse(ARCHITECTURE);
    const rowed = JSON.stringify({ tree: { modules: [...table.tree.modules, { name: "m", dir: "d", imports: [] }] } });
    const config: { compilerOptions: Record<string, unknown> } = JSON.parse(BASE["d/tsconfig.json"] ?? "");
    const strict = JSON.stringify({ ...config, compilerOptions: { ...config.compilerOptions, noUnusedLocals: true } });
    const t = toy({ "d/tsconfig.json": strict, "d/src/other.ts": "export const other = 1;\n", "architecture.json": rowed }, { "d/src/other.ts": "const unused = 1;\nexport const other = 1;\n" });
    const res = run(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/other.ts"]);
  });
});

describe("contract-minimal: which table decides what is applied to the base", () => {
  const table = (rows: readonly { name: string; dir: string; imports: string[] }[]): string => JSON.stringify({ tree: { modules: rows } });
  const rows = (extra: readonly { name: string; dir: string; imports: string[] }[]): { name: string; dir: string; imports: string[] }[] => {
    const base: { tree: { modules: { name: string; dir: string; imports: string[] }[] } } = JSON.parse(ARCHITECTURE);
    return [...base.tree.modules, ...extra];
  };

  it("a row of m that the head adds over a module that is no dependent does not apply that module's file to the base", () => {
    const withZ = (BASE["d/tsconfig.json"] ?? "").replace('"references":[', '"references":[{"path":"../z"},');
    const t = toy(
      {
        "z/src/free.ts": "export const free = (n: number): number => n;\n",
        "d/src/other.ts": 'import { free } from "../../z/src/free.ts";\nexport const other = free(1);\n',
        "architecture.json": table(rows([{ name: "m", dir: "z", imports: [] }])),
      },
      {
        "d/tsconfig.json": withZ,
        "z/src/free.ts": "export const free = (): number => 1;\n",
        "d/src/other.ts": 'import { free } from "../../z/src/free.ts";\nexport const other = free();\n',
      },
    );
    const res = run(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/other.ts"]);
  });

  it("a row of m that the base has and the head removes does not stop the file from being a file of the dependent of the head table", () => {
    const base = table(rows([{ name: "m", dir: "d/src/c", imports: [] }]));
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/src/c/x.ts": "export const x = 2;\n", "architecture.json": ARCHITECTURE }, { "architecture.json": base, "d/src/c/x.ts": "export const x = 1;\n" });
    const res = run(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/c/x.ts"]);
  });
});

describe("contract-minimal: head is the commit that is checked out", () => {
  it("is exit 2 when the checkout is at the base and not at the head", () => {
    const t = toy({ ...OTHER_EDIT });
    git(t, "checkout", "-q", t.base);
    stops(run(t));
  });

  it("is exit 2 when the head named is not the checked-out commit", () => {
    const t = toy({ ...OTHER_EDIT });
    stops(run(t, ["m", t.base, t.base]));
  });

  it("reads architecture.json from the commit: an edit of the work tree is not the table", () => {
    const t = toy({ ...OTHER_EDIT });
    const edited = JSON.stringify({ tree: { modules: [{ name: "m", dir: "m", imports: [] }, { name: "d", dir: "d", imports: [] }] } });
    writeFileSync(path.join(t.root, "architecture.json"), edited);
    expect(run(t).found).toEqual(["dependent-compiles d/src/other.ts"]);
  });
});
