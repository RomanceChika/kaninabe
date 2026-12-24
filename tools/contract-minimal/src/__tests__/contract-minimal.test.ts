import { execFileSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { main } from "../main.ts";
import { realSys } from "../node-io.ts";
import { BASE, INNER, M_CHANGE, NESTED, OTHER_EDIT, USE_FOLLOWS, makeToy, remove } from "./toy.ts";
import type { Files, Toy } from "./toy.ts";

// `contract-minimal <module> <base> <head>` on a toy project of two modules (brief S0-2b-R1, items 1, 8.3 and 10). The tree is judged at the head: the base gets only the
// change of the module `m`, `tsc -b` says which files fail to compile, and a changed file of a dependent of `m` that is not among them is red (it compiles without the change of `m`).

const toys: Toy[] = [];
afterAll(() => {
  for (const toy of toys) remove(toy);
});

const toy = (change: Files, baseOver: Files = {}, deleted: readonly string[] = []): Toy => {
  const made = makeToy(change, baseOver, deleted);
  toys.push(made);
  return made;
};

const run = (t: Toy, args: readonly string[]): { code: number; out: string[]; found: string[] } => {
  const out: string[] = [];
  const code = main(args, realSys(t.root), (line) => {
    out.push(line);
  });
  return { code, out, found: out.filter((l) => !l.startsWith("contract-minimal:")).map((l) => l.slice(0, l.indexOf(":"))) };
};

const check = (t: Toy, module = "m"): ReturnType<typeof run> => run(t, [module, t.base, t.head]);

describe("contract-minimal: a change of a dependent that the change of the module breaks", () => {
  it("is green when the dependent file that the change of m breaks is the one that changed", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS });
    expect(check(t)).toMatchObject({ code: 0, found: [] });
  });

  it("is green when the changed files of d are only those that the change breaks, and files outside the dependents also changed", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, "z/src/free.ts": "export const free = 2;\n", "d/README.md": "dd\n" });
    expect(check(t).code).toBe(0);
  });
});

describe("contract-minimal: a change of a dependent that compiles without the change of the module", () => {
  it("is red and names the file", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, ...OTHER_EDIT });
    const res = check(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/other.ts"]);
  });

  it("names every such file, and only those", () => {
    const t = toy({ ...M_CHANGE, ...OTHER_EDIT, "d/src/third.ts": "export const third = 3;\n" }, { "d/src/third.ts": "export const third = 1;\n" });
    const res = check(t);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/other.ts", "dependent-compiles d/src/third.ts"]);
  });

  it("is red when the dependent changes and the module does not", () => {
    const t = toy({ ...OTHER_EDIT });
    expect(check(t).found).toEqual(["dependent-compiles d/src/other.ts"]);
  });

  it("is red for a dependent file that the change does not break even if the dependent that it breaks is left alone", () => {
    const t = toy({ ...M_CHANGE, ...OTHER_EDIT });
    expect(check(t).found).toEqual(["dependent-compiles d/src/other.ts"]);
  });
});

describe("contract-minimal: a file of the module that the head deletes", () => {
  it("is deleted in the base tree too: the dependent that re-exported it fails there, so its change is green", () => {
    const t = toy({ ...OTHER_EDIT }, { "m/src/extra.ts": "export const extra = 1;\n", "d/src/other.ts": 'export { extra } from "../../m/src/extra.ts";\n' }, ["m/src/extra.ts"]);
    expect(check(t)).toMatchObject({ code: 0, found: [] });
  });
});

describe("contract-minimal: what is not a changed dependent", () => {
  it("does not look at a changed file that is not a TypeScript file", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/README.md": "changed\n" });
    expect(check(t).code).toBe(0);
  });

  it("does not look at a file of a module that does not depend on m", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, "z/src/free.ts": "export const free = 3;\n" });
    expect(check(t).code).toBe(0);
  });

  it("does not look at a dependent file that the head deletes", () => {
    const gone = toy({ ...M_CHANGE, ...USE_FOLLOWS }, { "d/src/old.ts": "export const old = 1;\n" }, ["d/src/old.ts"]);
    expect(check(gone).code).toBe(0);
  });
});

describe("contract-minimal: a module whose directory is inside the directory of its dependent", () => {
  it("does not take the files of the module itself for files of the dependent: a file that the head adds to the module is not a dependent file", () => {
    expect(check(toy({ "d/i/src/added.ts": "export const added = 1;\n" }, NESTED), "i").code).toBe(0);
  });

  it("does not take a change of a file of the module itself for a changed dependent file that compiles without the change", () => {
    const t = toy({ "d/i/src/index.ts": "export const inner = 2;\n" }, NESTED);
    expect(check(t, "i").code).toBe(0);
  });

  it("still names a changed file of the dependent outside the directory of the module", () => {
    const t = toy({ "d/i/src/index.ts": "export const inner = 2;\n", "d/src/other.ts": "export const other = 2;\n" }, NESTED);
    const res = check(t, "i");
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles d/src/other.ts"]);
  });
});

describe("contract-minimal: the module that owns a path is the one with the longest directory", () => {
  // `d` imports both `m` and `i`, and `i` (inside `d`) imports neither the module `m` nor anything else: its files are not files of a dependent of `m`.
  const BOTH: Files = {
    ...NESTED,
    "architecture.json": (NESTED["architecture.json"] ?? "").replace('"imports":["i"]', '"imports":["i","m"]'),
    "d/tsconfig.json": BASE["d/tsconfig.json"] ?? "",
    "d/src/use.ts": BASE["d/src/use.ts"] ?? "",
  };

  it("a changed file of a module inside a dependent that does not depend on the module is not looked at", () => {
    expect(check(toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/i/src/index.ts": "export const inner = 2;\n" }, BOTH)).code).toBe(0);
  });

  it("a file that the head adds to a module inside a dependent that does not depend on the module does not stop it", () => {
    expect(check(toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/i/src/added.ts": "export const added = 1;\n" }, BOTH)).code).toBe(0);
  });

  it("a dependent inside the directory of the module is judged as a dependent: its change that follows the change of the module is green", () => {
    const t = toy({ ...M_CHANGE, "m/e/src/use.ts": 'import { size } from "../../src/index.ts";\nexport const used: number = size("abc", 0);\n' }, INNER);
    expect(check(t).code).toBe(0);
  });

  it("a dependent inside the directory of the module is judged as a dependent: its change that the change of the module does not need is red", () => {
    const res = check(toy({ ...M_CHANGE, "m/e/src/free.ts": "export const free = 2;\n" }, INNER));
    expect(res.code).toBe(1);
    expect(res.found).toEqual(["dependent-compiles m/e/src/free.ts"]);
  });
});

describe("contract-minimal: what it could not judge is exit 2, not red", () => {
  const stops = (res: ReturnType<typeof run>): void => {
    expect(res.code).toBe(2);
    expect(res.out.at(-1)).toMatch(/^contract-minimal: could not run \(/);
  };

  it("a dependent file that the head adds: the base tree has no such file, so nothing measures it and it is not reported as compiling", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/src/added.ts": "export const added = 1;\n" });
    const res = check(t);
    stops(res);
    expect(res.found).toEqual([]);
    expect(res.out.at(-1)).toContain("d/src/added.ts");
  });

  it("a dependent file that the head adds with no change of the module", () => {
    stops(check(toy({ "d/src/added.ts": "export const added = 1;\n" })));
  });

  it("a dependent file that the head adds stops it even when another changed dependent file is red", () => {
    const res = check(toy({ ...M_CHANGE, ...OTHER_EDIT, "d/src/added.ts": "export const added = 1;\n" }));
    stops(res);
    expect(res.found).toEqual([]);
  });

  it("a renamed dependent file is an addition at the new path", () => {
    const res = check(toy({ "d/src/moved.ts": "export const old = 1;\n" }, { "d/src/old.ts": "export const old = 1;\n" }, ["d/src/old.ts"]));
    stops(res);
    expect(res.out.at(-1)).toContain("d/src/moved.ts");
  });

  it("a file that is no TypeScript file and that the head adds to a dependent does not stop it", () => {
    expect(check(toy({ ...M_CHANGE, ...USE_FOLLOWS, "d/NOTES.md": "notes\n" })).code).toBe(0);
  });

  it("a file that the head adds outside the dependents does not stop it", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, "z/src/added.ts": "export const added = 1;\n" });
    expect(check(t).code).toBe(0);
  });

  it("a module that the architecture does not name", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS });
    stops(check(t, "nothing"));
  });

  it("a base that is no commit", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS });
    stops(run(t, ["m", "0".repeat(40), t.head]));
  });

  it("a head that is no commit", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS });
    stops(run(t, ["m", t.base, "not-a-commit"]));
  });

  it("an architecture that is not JSON", () => {
    const t = toy({ "architecture.json": "{" });
    stops(check(t));
  });

  it("a project whose diagnostic is in a file that is no source file of a module (a tsconfig.json that is not JSON)", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS }, { "tsconfig.json": "{ not json" });
    stops(check(t));
  });

  it("a project that tsc cannot build and says so with no diagnostic in a file (a reference to a project that is not there)", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS }, { "tsconfig.json": JSON.stringify({ files: [], references: [{ path: "nowhere" }] }) });
    stops(check(t));
  });

  it.each([[[]], [["m"]], [["m", "only-two"]], [["m", "a", "b", "c"]]])("arguments that do not fit the usage (%j)", (args) => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS });
    const res = run(t, args);
    expect(res.code).toBe(2);
    expect(res.out[0]).toMatch(/^usage: contract-minimal <module> <base> <head>/);
  });
});

describe("contract-minimal: the checkout that it judges", () => {
  it("is left as it was: the base tree is made elsewhere", () => {
    const t = toy({ ...M_CHANGE, ...USE_FOLLOWS, ...OTHER_EDIT });
    expect(check(t).code).toBe(1);
    expect(execFileSync("git", ["status", "--porcelain", "--ignored"], { cwd: t.root, encoding: "utf8" })).toBe("");
    expect(execFileSync("git", ["rev-parse", "HEAD"], { cwd: t.root, encoding: "utf8" }).trim()).toBe(t.head);
  });
});
