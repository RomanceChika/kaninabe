import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A toy project of two modules, made from strings in a directory of its own (brief S0-2b-R1, item 10): module `m` is the place of the contract, module `d` depends on it.
// It is a git repository with two commits, `base` and `head`; the head is made by the files that a case changes.

export type Files = Readonly<Record<string, string>>;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", ["-c", "user.name=toy", "-c", "user.email=toy", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const compilerOptions = {
  module: "NodeNext",
  moduleResolution: "NodeNext",
  target: "ES2023",
  strict: true,
  allowImportingTsExtensions: true,
  skipLibCheck: true,
  composite: true,
  emitDeclarationOnly: true,
};

const projectOf = (name: string, references: readonly string[]): string =>
  JSON.stringify({
    compilerOptions: { ...compilerOptions, outDir: `../.build/${name}`, tsBuildInfoFile: `../.build/${name}/tsconfig.tsbuildinfo` },
    include: ["src"],
    references: references.map((p) => ({ path: `../${p}` })),
  });

/** The architecture of the toy: the table that tells which modules depend on `m` (the same shape as the first fields of `architecture.json`). */
export const ARCHITECTURE = JSON.stringify({
  tree: {
    modules: [
      { name: "m", dir: "m", imports: [] },
      { name: "d", dir: "d", imports: ["m"] },
      { name: "z", dir: "z", imports: [] },
    ],
  },
});

/** The files of the toy at the base: `d/src/use.ts` calls `size` of `m` with one argument; `d/src/other.ts` and `z/src/free.ts` call nothing. */
export const BASE: Files = {
  "architecture.json": ARCHITECTURE,
  "tsconfig.json": JSON.stringify({ files: [], references: [{ path: "m" }, { path: "d" }, { path: "z" }] }),
  "m/tsconfig.json": projectOf("m", []),
  "d/tsconfig.json": projectOf("d", ["m"]),
  "z/tsconfig.json": projectOf("z", []),
  "m/src/index.ts": "export const size = (text: string): number => text.length;\n",
  "d/src/use.ts": 'import { size } from "../../m/src/index.ts";\nexport const used: number = size("abc");\n',
  "d/src/other.ts": "export const other = 1;\n",
  "d/README.md": "d\n",
  "z/src/free.ts": "export const free = 1;\n",
};

/** The change of `m` that breaks the callers of `size`: a second argument that is required. */
export const M_CHANGE: Files = { "m/src/index.ts": "export const size = (text: string, pad: number): number => text.length + pad;\n" };
/** The change of `d/src/use.ts` that follows `M_CHANGE`: it compiles against the changed `m`. */
export const USE_FOLLOWS: Files = { "d/src/use.ts": 'import { size } from "../../m/src/index.ts";\nexport const used: number = size("abc", 0);\n' };
/** A change of a file of `d` that compiles with or without `M_CHANGE`. */
export const OTHER_EDIT: Files = { "d/src/other.ts": "export const other = 2;\n" };

/**
 * The same toy with the module `i` inside the directory of its dependent `d` (`d/i`, as a module can sit in the directory of another in `architecture.json`):
 * the files of `d/i` belong to `i`, not to `d`. `d` imports `i`.
 */
export const NESTED: Files = {
  "architecture.json": JSON.stringify({
    tree: {
      modules: [
        { name: "m", dir: "m", imports: [] },
        { name: "d", dir: "d", imports: ["i"] },
        { name: "i", dir: "d/i", imports: [] },
        { name: "z", dir: "z", imports: [] },
      ],
    },
  }),
  "tsconfig.json": JSON.stringify({ files: [], references: [{ path: "m" }, { path: "d/i" }, { path: "d" }, { path: "z" }] }),
  "d/tsconfig.json": projectOf("d", ["d/i"]),
  "d/i/tsconfig.json": JSON.stringify({
    compilerOptions: { ...compilerOptions, outDir: "../../.build/i", tsBuildInfoFile: "../../.build/i/tsconfig.tsbuildinfo" },
    include: ["src"],
  }),
  "d/i/src/index.ts": "export const inner = 1;\n",
  "d/src/use.ts": 'import { inner } from "../i/src/index.ts";\nexport const used: number = inner;\n',
};

/**
 * The same toy with the dependent `e` inside the directory of the module `m` itself (`m/e`): the files of `m/e` belong to `e`, not to `m`, and `e` imports `m`.
 * `m/e/src/use.ts` calls `size` of `m` with one argument; `m/e/src/free.ts` calls nothing.
 */
export const INNER: Files = {
  "architecture.json": JSON.stringify({
    tree: {
      modules: [
        { name: "m", dir: "m", imports: [] },
        { name: "e", dir: "m/e", imports: ["m"] },
        { name: "z", dir: "z", imports: [] },
      ],
    },
  }),
  "tsconfig.json": JSON.stringify({ files: [], references: [{ path: "m" }, { path: "m/e" }, { path: "z" }] }),
  "m/e/tsconfig.json": JSON.stringify({
    compilerOptions: { ...compilerOptions, outDir: "../../.build/e", tsBuildInfoFile: "../../.build/e/tsconfig.tsbuildinfo" },
    include: ["src"],
    references: [{ path: ".." }],
  }),
  "m/e/src/use.ts": 'import { size } from "../../src/index.ts";\nexport const used: number = size("abc");\n',
  "m/e/src/free.ts": "export const free = 1;\n",
};

export interface Toy {
  readonly root: string;
  readonly base: string;
  readonly head: string;
}

const write = (root: string, files: Files): void => {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
};

/** A toy repository: the base commit holds `BASE` (with `baseOver` on top), the head commit adds the files of `change` and deletes the files of `deleted`. The root is a new directory under the temporary directory. */
export const makeToy = (change: Files, baseOver: Files = {}, deleted: readonly string[] = []): Toy => {
  const root = mkdtempSync(path.join(tmpdir(), "contract-minimal-"));
  git(root, "init", "-q", "-b", "main");
  write(root, { ...BASE, ...baseOver });
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "base");
  const base = git(root, "rev-parse", "HEAD").trim();
  write(root, change);
  for (const file of deleted) rmSync(path.join(root, file));
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "head", "--allow-empty");
  return { root, base, head: git(root, "rev-parse", "HEAD").trim() };
};

export const remove = (toy: Toy): void => {
  rmSync(toy.root, { recursive: true, force: true });
};

/** Puts a typed stub package `name` (one exported number `z`) into the `node_modules` of the head checkout: an untracked directory, as a real checkout has after `npm ci`. */
export const withPackage = (toy: Toy, name: string): Toy => {
  const dir = path.join(toy.root, "node_modules", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name, version: "1.0.0", types: "index.d.ts" }));
  writeFileSync(path.join(dir, "index.d.ts"), "export declare const z: number;\n");
  return toy;
};

/** The source of a file of a dependent that imports the stub package `zod`. */
export const USES_ZOD = 'import { z } from "zod";\nexport const other: number = z;\n';
