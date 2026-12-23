import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { directory, listed, run, temporary, write } from "./support.ts";

const required = listed("required.txt");

describe("a generated list is compared with the required list by whole id", () => {
  it("is red, and names the id, when the generated list lacks one required id", () => {
    expect(run(required, listed("generated-missing-b.txt"))).toEqual({
      code: 1,
      out: "coverage: required ids not in the generated list (1 of 3): case-b\n",
      err: "",
    });
  });

  it("is red, and says why, when the generated list is an empty file", () => {
    const result = run(required, listed("empty.txt"));
    expect(result).toEqual({ code: 2, out: "", err: "coverage: generated list line 1: empty line\n" });
  });

  it("is red when the generated list does not exist", () => {
    const folder = temporary();
    expect(run(required, `${folder}/nothing.txt`)).toEqual({ code: 2, out: "", err: "coverage: cannot read the generated list\n" });
  });

  it("passes the same ids in another order", () => {
    expect(run(required, listed("generated-same.txt"))).toEqual({ code: 0, out: "coverage: all 3 required ids are in the generated list\n", err: "" });
  });

  it("passes, and names an id only the generated list has", () => {
    expect(run(required, listed("generated-extra.txt"))).toEqual({
      code: 0,
      out: "coverage: all 3 required ids are in the generated list\ncoverage: ids only in the generated list (1): case-x\n",
      err: "",
    });
  });

  it("names every missing id, and every extra id, in sorted order, when it is red", () => {
    const folder = temporary();
    const generated = write(folder, "generated.txt", "x-2\ncase-a\nx-1\n");
    expect(run(required, generated)).toEqual({
      code: 1,
      out: "coverage: required ids not in the generated list (2 of 3): case-b case-c\ncoverage: ids only in the generated list (2): x-1 x-2\n",
      err: "",
    });
  });

  it("matches whole ids: a longer or a shorter id is not the required one", () => {
    const folder = temporary();
    const short = write(folder, "required.txt", "case\nCASE-b\n");
    expect(run(short, write(folder, "generated.txt", "case-a\ncase-b\n"))).toEqual({
      code: 1,
      out: "coverage: required ids not in the generated list (2 of 2): CASE-b case\ncoverage: ids only in the generated list (2): case-a case-b\n",
      err: "",
    });
    expect(run(required, write(folder, "longer.txt", "not-case-a\ncase-b\ncase-c\n")).out).toContain("(1 of 3): case-a\n");
  });

  it("accepts a last line without a newline, and ids of letters, digits, - and _", () => {
    const folder = temporary();
    const ids = write(folder, "ids.txt", "A_b-9\nz");
    expect(run(ids, write(folder, "same.txt", "z\nA_b-9"))).toEqual({ code: 0, out: "coverage: all 2 required ids are in the generated list\n", err: "" });
  });
});

describe("a list that breaks the form is never a pass", () => {
  const forms = [
    ["an empty file", "", ["line 1: empty line"]],
    ["one empty line", "\n", ["line 1: empty line"]],
    ["an empty line between ids", "case-a\n\ncase-b\n", ["line 2: empty line"]],
    ["an empty line at the end", "case-a\ncase-b\n\n", ["line 3: empty line"]],
    ["a space before an id", " case-a\ncase-b\n", ["line 1: not an id"]],
    ["a space after an id", "case-a\ncase-b \n", ["line 2: not an id"]],
    ["a space inside an id", "case-a\ncase b\n", ["line 2: not an id"]],
    ["a carriage return", "case-a\r\ncase-b\r\n", ["line 1: not an id", "line 2: not an id"]],
    ["a carriage return on the last line only", "case-a\ncase-b\r", ["line 2: not an id"]],
    ["a character that is not ASCII", "case-a\ncase-é\n", ["line 2: not an id"]],
    ["a character that ends a line differently", "case-a\u2028case-b\n", ["line 1: not an id"]],
    ["an id repeated", "case-a\ncase-b\ncase-a\n", ["line 3: repeats line 1"]],
    ["an id repeated on the last line without a newline", "case-a\ncase-a", ["line 2: repeats line 1"]],
  ] as const;
  const good = "case-a\ncase-b\ncase-c\n";
  const lines = (side: string, messages: readonly string[]): string => messages.map((message) => `coverage: ${side} list ${message}\n`).join("");

  it.each(forms)("is red for %s in the required list", (_name, text, messages) => {
    const folder = temporary();
    expect(run(write(folder, "required.txt", text), write(folder, "generated.txt", good))).toEqual({ code: 2, out: "", err: lines("required", messages) });
  });

  it.each(forms)("is red for %s in the generated list", (_name, text, messages) => {
    const folder = temporary();
    expect(run(write(folder, "required.txt", good), write(folder, "generated.txt", text))).toEqual({ code: 2, out: "", err: lines("generated", messages) });
  });

  it.each(forms)("is red for %s in both lists, and names both", (_name, text, messages) => {
    const folder = temporary();
    expect(run(write(folder, "required.txt", text), write(folder, "generated.txt", text))).toEqual({
      code: 2,
      out: "",
      err: lines("required", messages) + lines("generated", messages),
    });
  });

  it.each(["case-x \n", "case-x\r\n", "case-x\n\n", "case-x\ncase-x\n"])("is red when the line that breaks the form is an id the required list lacks: %j", (extra) => {
    const folder = temporary();
    const generated = write(folder, "generated.txt", `case-a\ncase-b\ncase-c\n${extra}`);
    const result = run(required, generated);
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
  });

  it("names each line that breaks the form, and never writes what the line says", () => {
    const folder = temporary();
    const result = run(write(folder, "required.txt", "case-a\nsecret value\n\ncase-a\n"), required);
    expect(result.err).toBe("coverage: required list line 2: not an id\ncoverage: required list line 3: empty line\ncoverage: required list line 4: repeats line 1\n");
  });

  it("is red for a list that cannot be read: a missing file or a directory, on either side", () => {
    const folder = temporary();
    const gone = `${folder}/gone.txt`;
    const folderAsList = directory(folder, "a-folder");
    expect(run(gone, required)).toEqual({ code: 2, out: "", err: "coverage: cannot read the required list\n" });
    expect(run(folderAsList, required)).toEqual({ code: 2, out: "", err: "coverage: cannot read the required list\n" });
    expect(run(required, folderAsList)).toEqual({ code: 2, out: "", err: "coverage: cannot read the generated list\n" });
    expect(run(gone, folderAsList)).toEqual({
      code: 2,
      out: "",
      err: "coverage: cannot read the required list\ncoverage: cannot read the generated list\n",
    });
  });

  it("is red for a file that is not UTF-8, and for a NUL", () => {
    const folder = temporary();
    expect(run(required, write(folder, "bytes.txt", Buffer.from([0x63, 0xff, 0x0a])))).toEqual({ code: 2, out: "", err: "coverage: generated list line 1: not an id\n" });
    expect(run(required, write(folder, "nul.txt", "case-a\ncase-\u0000b\n"))).toEqual({ code: 2, out: "", err: "coverage: generated list line 2: not an id\n" });
  });
});

describe("an id is made of letters, digits, - and _ and of nothing else", () => {
  const good = "case-a\ncase-b\ncase-c\n";
  // Every ASCII character that is neither a letter, a digit, - nor _ (a newline ends the line instead of being in it).
  const others = Array.from({ length: 128 }, (_, code) => String.fromCharCode(code)).filter((c) => !/[A-Za-z0-9_\n-]/.test(c));
  const shapes = [(c: string) => `a${c}b`, (c: string) => `${c}a`, (c: string) => `a${c}`, (c: string) => c];

  it("has 63 characters to try, among them . : / and tab", () => {
    expect(others).toHaveLength(128 - 64 - 1);
    expect(others).toEqual(expect.arrayContaining([".", ":", "/", "\t", " ", "\u007f", "\u0000"]));
  });

  it.each(["required", "generated"] as const)("is red for an id with such a character, in any place of the id, in the %s list", (side) => {
    const folder = temporary();
    for (const c of others) {
      for (const shape of shapes) {
        const bad = write(folder, "bad.txt", `case-a\n${shape(c)}\n`);
        const files = side === "required" ? [bad, write(folder, "good.txt", good)] : [write(folder, "good.txt", good), bad];
        expect(run(...files), JSON.stringify(shape(c))).toEqual({ code: 2, out: "", err: `coverage: ${side} list line 2: not an id\n` });
      }
    }
  });

  it("is red for such an id even when the other list has the same id", () => {
    const folder = temporary();
    for (const id of ["case.a", "case:a", "case/a", "case\ta", "case,a", "case;a", "case=a", "case+a", "case@a", "case*a"]) {
      const same = write(folder, "same.txt", `${id}\n`);
      expect(run(same, same), JSON.stringify(id)).toEqual({
        code: 2,
        out: "",
        err: "coverage: required list line 1: not an id\ncoverage: generated list line 1: not an id\n",
      });
    }
  });
});

describe("the arguments", () => {
  it.each([[[]], [["one"]], [["one", "two", "three"]]])("print the usage, and exit 2, for %j", (argv) => {
    const result = run(...argv);
    expect(result).toEqual({ code: 2, out: "usage: coverage <required> <generated>\n", err: "" });
  });
});

describe("the command line", () => {
  const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
  const cases = [
    { name: "a missing id", generated: "generated-missing-b.txt", code: 1, out: "coverage: required ids not in the generated list (1 of 3): case-b\n" },
    { name: "an empty list", generated: "empty.txt", code: 2, out: "" },
    { name: "the same list", generated: "generated-same.txt", code: 0, out: "coverage: all 3 required ids are in the generated list\n" },
    { name: "an id only in the generated list", generated: "generated-extra.txt", code: 0, out: "coverage: all 3 required ids are in the generated list\ncoverage: ids only in the generated list (1): case-x\n" },
  ];

  it.each(cases)("runs node cli.ts with $name", ({ generated, code, out }) => {
    const child = spawnSync(process.execPath, [cli, required, listed(generated)], { encoding: "utf8" });
    expect(child.status).toBe(code);
    expect(child.stdout).toBe(out);
  });

  // Also exercise the entry point in the Vitest worker, where coverage is collected.
  it.each(cases)("passes the arguments, the streams and the exit code for $name", async ({ generated, code, out }) => {
    const { argv, exitCode } = process;
    const written: string[] = [];
    const errors: string[] = [];
    let result;
    try {
      process.argv = [process.execPath, cli, required, listed(generated)];
      process.exitCode = undefined;
      vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(written.push(String(chunk))));
      vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(errors.push(String(chunk))));
      await import("../cli.ts");
      result = process.exitCode;
    } finally {
      vi.restoreAllMocks();
      vi.resetModules();
      process.argv = argv;
      process.exitCode = exitCode;
    }
    expect(result).toBe(code);
    expect(written.join("")).toBe(out);
    expect(errors.join("")).toBe(generated === "empty.txt" ? "coverage: generated list line 1: empty line\n" : "");
  });
});
