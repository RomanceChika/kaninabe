import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { disk } from "../io.ts";
import type { Files } from "../io.ts";
import { main } from "../main.ts";
import { fixture, productMd, rootLines, run, temporary, tree } from "./support.ts";

const usage = "usage: product-ci classify <root> [<path>...]\n       product-ci copies <root>\n";

describe("the arguments", () => {
  it.each([[[]], [["nothing"]], [["classify"]], [["copies"]], [["copies", "a", "b"]], [["Classify", "a", "b"]]])("print the usage, and exit 2, for %j", (argv) => {
    expect(run(...argv)).toEqual({ code: 2, out: usage, err: "" });
  });
});

describe("a file that cannot be read stops the classification", () => {
  const files = (read: Files["read"], state: Files["state"] = disk.state): Files => ({ read, state });
  const classify = (io: Files, root: string): { code: number; out: string; err: string } => {
    let out = "";
    let err = "";
    const code = main(["classify", root, "README.md"], { ...io, out: (t) => void (out += t), err: (t) => void (err += t) });
    return { code, out, err };
  };

  it("stops when `product.md` is a plain file but the read fails", () => {
    const root = tree({ "product.md": productMd(...rootLines()) });
    expect(classify(files(() => { throw new Error("denied"); }), root)).toEqual({ code: 2, out: "", err: "product-ci: cannot read product.md\n" });
    expect(classify(files(disk.read), root)).toEqual({ code: 0, out: "", err: "" });
  });

  it("does not read when the file is not a plain file", () => {
    const read = vi.fn(disk.read);
    const result = classify(files(read, () => "other"), fixture("docs-only"));
    expect(result.code).toBe(2);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("the command line", () => {
  const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
  const cases = [
    { name: "a change of the specs", argv: ["classify", fixture("docs-only"), "docs/specs/a.yaml"], code: 0, out: "verify\nfresh\n", err: "" },
    { name: "an unknown path", argv: ["classify", fixture("docs-only"), "scripts/x.sh"], code: 0, out: "verify\nfresh\ntypecheck\nlint\nunit\n", err: "" },
    { name: "an empty list", argv: ["classify", fixture("docs-only")], code: 2, out: "", err: "product-ci: the list of changed paths is empty\n" },
    { name: "the same copy", argv: ["copies", fixture("copy-same")], code: 0, out: "product-ci: every copy is the same as its template (1 checked)\n", err: "" },
    { name: "a product with no copy", argv: ["copies", fixture("docs-only")], code: 2, out: "", err: "product-ci: cannot judge .github/workflows/pr-gate.yml: the template kaninabe/templates/workflows/pr-gate.product.yml is not a plain file that can be read\n" },
    { name: "no arguments", argv: [], code: 2, out: usage, err: "" },
  ];

  it.each(cases)("runs node cli.ts for $name", ({ argv, code, out, err }) => {
    const child = spawnSync(process.execPath, [cli, ...argv], { encoding: "utf8" });
    expect(child.status).toBe(code);
    expect(child.stdout).toBe(out);
    expect(child.stderr).toBe(err);
  });

  // Also exercise the entry point in the Vitest worker, where coverage is collected.
  it.each(cases)("passes the arguments, the streams and the exit code for $name", async ({ argv, code, out, err }) => {
    const { argv: before, exitCode } = process;
    const written: string[] = [];
    const errors: string[] = [];
    let result;
    try {
      process.argv = [process.execPath, cli, ...argv];
      process.exitCode = undefined;
      vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(written.push(String(chunk))));
      vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(errors.push(String(chunk))));
      await import("../cli.ts");
      result = process.exitCode;
    } finally {
      vi.restoreAllMocks();
      vi.resetModules();
      process.argv = before;
      process.exitCode = exitCode;
    }
    expect(result).toBe(code);
    expect(written.join("")).toBe(out);
    expect(errors.join("")).toBe(err);
  });
});

describe("a tree with no `node_modules`", () => {
  it("answers both commands from `tools/product-ci/src` and `tools/shared/src` alone, with Node only", () => {
    const here = fileURLToPath(new URL("../..", import.meta.url));
    const tools = path.dirname(here);
    const bare = temporary();
    for (const part of ["product-ci/src", "shared/src"]) {
      mkdirSync(path.join(bare, "tools", part), { recursive: true });
      // The tests are not part of the program: they import vitest.
      cpSync(path.join(tools, part), path.join(bare, "tools", part), { recursive: true, filter: (source) => !source.split(path.sep).includes("__tests__") });
    }
    const cli = path.join(bare, "tools", "product-ci", "src", "cli.ts");
    const call = (...argv: string[]): { status: number | null; stdout: string; stderr: string } =>
    {
      const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...argv], { encoding: "utf8", cwd: bare, env: { PATH: process.env["PATH"] ?? "" } });
      return { status, stdout, stderr };
    };
    expect(call("classify", fixture("docs-only"), "docs/specs/a.yaml")).toEqual({ status: 0, stdout: "verify\nfresh\n", stderr: "" });
    expect(call("copies", fixture("copy-same"))).toEqual({ status: 0, stdout: "product-ci: every copy is the same as its template (1 checked)\n", stderr: "" });
  });
});
