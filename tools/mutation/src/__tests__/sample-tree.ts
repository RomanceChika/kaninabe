import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The folder of the made trees: inside this repository, so that they find its packages, and in a place that git ignores. */
const HOLDER = fileURLToPath(new URL("../../../../.build/mutation-samples/", import.meta.url));

const fixture = (name: string): string => readFileSync(new URL(`../../fixtures/sample/${name}.txt`, import.meta.url), "utf8");

export const SOURCE = "packages/sample/src/decide.ts";
export const SECOND = "packages/sample/src/is-long.ts";
export const TEST = "packages/sample/src/__tests__/decide.test.ts";

/** A repository of its own with the sample: the sample, its test and a table that lists it. */
export class SampleTree {
  readonly root: string;

  constructor() {
    mkdirSync(HOLDER, { recursive: true });
    this.root = mkdtempSync(path.join(HOLDER, "tree-"));
    this.git("init", "-q");
    this.write("package.json", '{ "type": "module" }\n');
    this.write(".gitignore", ".build/\n");
    this.write("vitest.v3.config.mts", fixture("vitest.v3.config"));
    this.write("vitest.config.mts", 'export default { test: { include: ["none/**"] } };\n'); // the settings that vitest takes when nobody names a file
    this.write("tools/gate/security-paths.tsv", "packages/sample/src/**\tthe sample\n");
    this.write(SOURCE, "export {};\n");
    this.write(SECOND, "export {};\n");
    this.write(TEST, fixture("decide.test"));
  }

  git(...args: readonly string[]): string {
    const run = spawnSync("git", ["-c", "user.name=sample", "-c", "user.email=sample", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: this.root, encoding: "utf8" });
    if (run.status !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr}`);
    return run.stdout.trim();
  }

  write(file: string, text: string): void {
    const target = path.join(this.root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  }

  commit(): string {
    this.git("add", "-A");
    this.git("commit", "-q", "--allow-empty", "-m", "sample");
    return this.git("rev-parse", "HEAD");
  }

  /** The base (a sample without code), then the sample itself: the two files are the change. */
  withChange(): string {
    const base = this.commit();
    this.write(SOURCE, fixture("decide"));
    this.write(SECOND, fixture("is-long"));
    this.commit();
    return base;
  }
}
