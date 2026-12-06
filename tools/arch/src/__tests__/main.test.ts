import { describe, expect, it } from "vitest";
import { main } from "../main.ts";
import type { Io } from "../main.ts";
import { greenSnapshot, withFile, withoutFile } from "./fixtures.ts";

interface Fake {
  readonly io: Io;
  readonly out: string[];
  readonly written: Record<string, string>;
  readonly reads: string[];
}

const fake = (files: Record<string, string>, tracked: string[] = Object.keys(files)): Fake => {
  const out: string[] = [];
  const written: Record<string, string> = {};
  const reads: string[] = [];
  const io: Io = {
    tracked: () => tracked,
    read: (path) => {
      reads.push(path);
      return files[path];
    },
    write: (path, text) => {
      written[path] = text;
    },
    out: (line) => {
      out.push(line);
    },
  };
  return { io, out, written, reads };
};

describe("arch check", () => {
  it("is green (exit 0) on a correct tree", () => {
    const f = fake(greenSnapshot());
    expect(main(["check"], f.io)).toBe(0);
    expect(f.out).toEqual(["arch check: green"]);
  });

  it("prints one line per finding and exits 1", () => {
    const f = fake(withFile(greenSnapshot(), "compiler/base/src/findings/leak.ts", 'import "@kaninabe/spec";\n'));
    expect(main(["check"], f.io)).toBe(1);
    expect(f.out).toEqual([
      "import-not-in-table compiler/base/src/findings/leak.ts: base does not import spec",
      "arch check: 1 finding(s)",
    ]);
  });

  it("reads no file of a frozen tree and skips a tracked file that is not on disk", () => {
    const files = withFile(greenSnapshot(), "legacy/spec-tools/lib/old.ts", "export {};\n");
    const tracked = [...Object.keys(files), "compiler/base/src/gone.ts"];
    const f = fake(files, tracked);
    expect(main(["check"], f.io)).toBe(0);
    expect(f.reads).not.toContain("legacy/spec-tools/lib/old.ts");
    expect(f.reads).toContain("compiler/base/src/gone.ts");
  });

  it("stops with exit 2 when a design file is not there", () => {
    const f = fake(withoutFile(greenSnapshot(), "arch/v3/gate-data.json"));
    expect(main(["check"], f.io)).toBe(2);
    expect(f.out).toEqual(["arch: could not run (arch/v3/gate-data.json is not there)"]);
  });

  it("stops with exit 2 on something that is not an error object", () => {
    const f = fake({});
    const io: Io = {
      ...f.io,
      read: () => {
        throw "not an error";
      },
    };
    expect(main(["check"], io)).toBe(2);
    expect(f.out).toEqual(["arch: could not run (unknown error)"]);
  });
});

describe("arch sync", () => {
  it("writes every generated file and says how many", () => {
    const f = fake(greenSnapshot());
    expect(main(["sync"], f.io)).toBe(0);
    expect(Object.keys(f.written)).toHaveLength(29);
    expect(f.written["architecture.json"]).toBe(greenSnapshot()["architecture.json"]);
    expect(f.out).toEqual(["arch sync: wrote 29 file(s)"]);
  });
});

describe("arch frozen", () => {
  const frozenRun = (paths: string[], files: Record<string, string> = greenSnapshot()): { code: number; out: string[] } => {
    const f = fake(files);
    return { code: main(["frozen", ...paths], f.io), out: f.out };
  };

  it("is red (exit 1) on a changed path of a frozen tree and names it", () => {
    const r = frozenRun(["compiler/base/src/a.ts", "legacy/x", "framework/runtime/src/y.ts"]);
    expect(r.code).toBe(1);
    expect(r.out).toEqual(["frozen legacy/x", "frozen framework/runtime/src/y.ts", "arch frozen: 2 frozen path(s)"]);
  });

  it("is green (exit 0) on the gate files of today that the allowlist names, and on every other tree that may change", () => {
    const r = frozenRun(["basis-paths.tsv", "tests/basis-paths/x", "docs/handoffs/x", "tools/arch/src/main.ts", ".github/workflows/ci.yml", "package.json"]);
    expect(r.code).toBe(0);
    expect(r.out).toEqual(["arch frozen: 0 frozen path(s)"]);
  });

  it("is red on a path of tests/ that is not on the allowlist", () => {
    expect(frozenRun(["tests/other/x.mjs"]).code).toBe(1);
  });

  it("is green when no path changed", () => {
    expect(frozenRun([]).code).toBe(0);
  });

  it("stops with exit 2 when a design file is not there", () => {
    const r = frozenRun(["legacy/x"], withoutFile(greenSnapshot(), "arch/v3/gate-data.json"));
    expect(r.code).toBe(2);
    expect(r.out).toEqual(["arch: could not run (arch/v3/gate-data.json is not there)"]);
  });
});

describe("arch with another command", () => {
  it.each([[[]], [["verify"]]])("prints the usage and exits 2 for %j", (args) => {
    const f = fake({});
    expect(main(args, f.io)).toBe(2);
    expect(f.out).toEqual(["usage: arch check | arch sync | arch frozen <path>..."]);
  });
});
