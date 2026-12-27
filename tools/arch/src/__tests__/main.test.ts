import { describe, expect, it } from "vitest";
import { matchCommand, usageLines } from "../../../shared/src/commands.ts";
import { wrongCounts } from "../../../shared/src/__tests__/wrong-counts.ts";
import { commands } from "../commands.table.ts";
import { main } from "../main.ts";
import type { Io } from "../main.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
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

  it("judges the tools outside tools/ over all the tracked paths, the frozen ones too, though it reads none of them", () => {
    const files = greenSnapshot();
    const f = fake(files, [...Object.keys(files), "scripts/frozen-tool.sh"]);
    expect(main(["check"], f.io)).toBe(1);
    expect(f.out).toEqual(["outside-table scripts/frozen-tool.sh: scripts/frozen-tool.sh is a tool with no row in tools/outside.table.ts", "arch check: 1 finding(s)"]);
    expect(f.reads).not.toContain("scripts/frozen-tool.sh");
  });

  it("stops with exit 2 when a design file is not there", () => {
    const f = fake(withoutFile(greenSnapshot(), "arch/v3/gate-data.json"));
    expect(main(["check"], f.io)).toBe(2);
    expect(f.out).toEqual(["arch: could not run (arch/v3/gate-data.json is not there)"]);
  });

  it.each(["arch/v3/rider-paths.json", "arch/v3/work-units.json"])("stops with exit 2 when %s is not there, is not JSON or has the wrong shape", (path) => {
    const run = (files: Record<string, string>) => {
      const f = fake(files);
      return { code: main(["check"], f.io), out: f.out };
    };
    expect(run(withoutFile(greenSnapshot(), path))).toEqual({ code: 2, out: [`arch: could not run (the snapshot has no ${path})`] });
    expect(run(withFile(greenSnapshot(), path, "not json")).code).toBe(2);
    expect(run(withFile(greenSnapshot(), path, "{}")).code).toBe(2);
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
    expect(Object.keys(f.written)).toHaveLength(30);
    expect(f.written["architecture.json"]).toBe(greenSnapshot()["architecture.json"]);
    expect(f.written["tools/README.md"]).toBe(greenSnapshot()["tools/README.md"]);
    expect(f.out).toEqual(["arch sync: wrote 30 file(s)"]);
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

const TABLE = "arch/v3/work-units.json";

const workUnitsRun = (text: string | undefined) => {
  const files = text === undefined ? withoutFile(greenSnapshot(), TABLE) : withFile(greenSnapshot(), TABLE, text);
  const f = fake(files);
  return { code: main(["work-units"], f.io), out: f.out, reads: f.reads };
};

describe("arch work-units", () => {
  const real = readRoot(TABLE);

  it("is green (exit 0) on the table of the repository, which it reads through Io", () => {
    const r = workUnitsRun(real);
    expect(r.code).toBe(0);
    expect(r.out).toEqual(["arch work-units: green"]);
    expect(r.reads).toContain(TABLE);
  });

  it("prints one line per finding, `<id> <unit>: <message>`, a summary last, and exits 1", () => {
    const r = workUnitsRun(real.replace('{"id":"S0-1b-A","release":"3.0","stage":0,"kind":"stopper","place":"root"', '{"id":"S0-1b-A","release":"3.0","stage":0,"kind":"stopper","place":"tools/none"'));
    expect(r.code).toBe(1);
    expect(r.out).toEqual(["unit-place-missing S0-1b-A: tools/none", "arch work-units: 1 finding(s)"]);
  });

  it("reads the riders of the gate data, so that a host that differs is red", () => {
    const r = workUnitsRun(real.replace('"id":"ST-17","release":"3.0","stage":0,"kind":"stopper","place":"tools/arch","code":0,"tests":0,"carried":0,"docs":0,"deps":[],"sizeClass":"normal","host":"S0-1b-A"', '"id":"ST-17","release":"3.0","stage":0,"kind":"stopper","place":"tools/arch","code":0,"tests":0,"carried":0,"docs":0,"deps":[],"sizeClass":"normal","host":"S0-1b-B0"'));
    expect(r.out[0]).toBe("rider-host ST-17: the gate data says S0-1b-A, the table says S0-1b-B0");
    expect(r.code).toBe(1);
  });

  it("stops with exit 2 when the table is not there, is not JSON or has the wrong shape", () => {
    expect(workUnitsRun(undefined)).toMatchObject({ code: 2, out: ["arch: could not run (arch/v3/work-units.json is not there)"] });
    expect(workUnitsRun("not json").code).toBe(2);
    expect(workUnitsRun('{"rule":"r","otherPlaces":[],"units":[{"id":"A"}]}').code).toBe(2);
    expect(workUnitsRun('{"rule":"r","otherPlaces":[],"units":[],"extra":1}').code).toBe(2);
  });

  it("stops with exit 2 when a design file is not there", () => {
    const f = fake(withoutFile(withFile(greenSnapshot(), TABLE, real), "arch/v3/module-tree.json"));
    expect(main(["work-units"], f.io)).toBe(2);
  });

  it("takes no argument: with one it prints the usage and reads nothing", () => {
    const f = fake(withFile(greenSnapshot(), TABLE, real));
    expect(main(["work-units", "x"], f.io)).toBe(2);
    expect(f.reads).toEqual([]);
    expect(f.out).toEqual(usageLines("arch", commands));
  });
});

describe("arch reaches the handler of a row for a count its row allows, and not for another (ST-44, 4.6)", () => {
  it("sync writes for no argument, and nothing is read or written for one", () => {
    const none = fake(greenSnapshot());
    expect(main(["sync"], none.io)).toBe(0);
    expect(Object.keys(none.written)).not.toEqual([]);
    const one = fake(greenSnapshot());
    expect(main(["sync", "x"], one.io)).toBe(2);
    expect(one.written).toEqual({});
    expect(one.reads).toEqual([]);
    expect(one.out).toEqual(usageLines("arch", commands));
  });

  it("check reads for no argument, and nothing is read for one", () => {
    const none = fake(greenSnapshot());
    main(["check"], none.io);
    expect(none.reads).not.toEqual([]);
    expect(none.out).not.toEqual(usageLines("arch", commands));
    const one = fake(greenSnapshot());
    expect(main(["check", "x"], one.io)).toBe(2);
    expect(one.reads).toEqual([]);
    expect(one.out).toEqual(usageLines("arch", commands));
  });

  it("frozen takes any count of paths and reaches its handler with two", () => {
    const two = fake(greenSnapshot());
    main(["frozen", "a", "b"], two.io);
    expect(two.reads).not.toEqual([]);
    expect(two.out).not.toEqual(usageLines("arch", commands));
  });
});

describe("arch with another command", () => {
  it("prints the usage that the table of its commands makes", () => {
    const f = fake({});
    expect(main([], f.io)).toBe(2);
    expect(f.out).toEqual(usageLines("arch", commands));
  });

  it.each(wrongCounts(commands))("takes the count of the arguments from the table: prints the usage and exits 2 for %s", (_name, args) => {
    const f = fake({});
    expect(matchCommand(commands, args)).toBeUndefined();
    expect(main(args, f.io)).toBe(2);
    expect(f.out).toEqual(usageLines("arch", commands));
  });

  it.each([[[]], [["verify"]]])("prints the usage and exits 2 for %j", (args) => {
    const f = fake({});
    expect(main(args, f.io)).toBe(2);
    expect(f.out).toEqual(usageLines("arch", commands));
  });
});
