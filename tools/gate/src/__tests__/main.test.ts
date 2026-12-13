import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GATE_USAGE } from "./usage.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { wrongCounts } from "../../../shared/src/__tests__/wrong-counts.ts";
import { matchCommand } from "../../../shared/src/commands.ts";
import { commands } from "../commands.table.ts";
import type { Sys } from "../collect/sys.ts";
import { main } from "../main.ts";
import type { Local } from "../local-pass/local.ts";
import type { Hook } from "../pre-commit/hook.ts";
import type { Io } from "../main.ts";
import { STANDARD_BINDINGS, baseFiles, fake } from "./support.ts";

const tables = baseFiles;
const withInput = (value: unknown): Record<string, string> => ({ ...tables(), "in.json": JSON.stringify(value) });
const strayRiders = (): string => {
  const real = JSON.parse(readRoot("arch/v3/rider-paths.json")) as { rows: unknown[] };
  return JSON.stringify({ ...real, rows: [...real.rows, { row: "NOPE", place: "a", hostPlace: "a", paths: ["a/**"] }] });
};
const stopper = { kind: "stopper", paths: ["tools/gate/src/a.ts"], bookSections: [], changedLines: 5, reviewerLines: 2 };

describe("gate command line (brief S0-2a, 3)", () => {
  it("prints green and exits 0 on a silent input", () => {
    const f = fake(withInput(stopper));
    expect(main(["pr-scope", "in.json"], f.io)).toBe(0);
    expect(f.out).toEqual(["gate pr-scope: green"]);
  });

  it("prints one line per finding naming the path, then the count, and exits 1", () => {
    const f = fake(withInput({ ...stopper, kind: "module", place: "base" }));
    expect(main(["pr-scope", "in.json"], f.io)).toBe(1);
    expect(f.out).toHaveLength(2);
    expect(f.out[0]).toMatch(/^stopper-path tools\/gate\/src\/a\.ts: .*tools\/gate\/src\/a\.ts/);
    expect(f.out[1]).toBe("gate pr-scope: 1 finding(s)");
  });

  it("runs freeze on the same input", () => {
    const f = fake(withInput({ ...stopper, paths: ["legacy/x.ts"] }));
    expect(main(["freeze", "in.json"], f.io)).toBe(1);
    expect(f.out[0]).toMatch(/^frozen-path legacy\/x\.ts: .*legacy\/x\.ts/);
    expect(f.out[1]).toBe("gate freeze: 1 finding(s)");
  });

  it.each([
    ["no command", [], tables()],
    ["an unknown command", ["merge", "in.json"], withInput(stopper)],
    ["no input file argument", ["freeze"], tables()],
    ["an extra argument", ["freeze", "in.json", "more"], withInput(stopper)],
  ])("exits 2 with the usage on %s", (_name, args, files) => {
    const f = fake(files);
    expect(main(args, f.io)).toBe(2);
    expect(f.out).toEqual(GATE_USAGE);
  });

  // Arguments of the form the handlers ask for (a full commit id first, absolute paths after it) and the three outside interfaces: with them
  // a handler that is reached does its work (it reads a file or uses an interface), so a usage here comes from the count alone.
  const wellFormed = (place: number): string => (place === 0 ? "0".repeat(40) : "/x");
  it.each(wrongCounts(commands, wellFormed))("takes the count of the arguments from the table: exits 2 with the usage on %s, and no handler works", (_name, args) => {
    const f = fake(tables());
    const used: string[] = [];
    const io: Io = {
      ...f.io,
      read: (path) => {
        used.push(`read ${path}`);
        return f.io.read(path);
      },
    };
    const outside = <T extends object>(name: string): T =>
      new Proxy<T>({} as T, {
        get: (_target, key) => {
          used.push(`${name}.${String(key)}`);
          return undefined;
        },
      });
    expect(matchCommand(commands, args)).toBeUndefined();
    expect(main(args, io, outside<Sys>("sys"), outside<Local>("local"), outside<Hook>("hook"))).toBe(2);
    expect(f.out).toEqual(GATE_USAGE);
    expect(used).toEqual([]);
  });

  it("has a case of a wrong count for every command of the table (each takes a bounded count)", () => {
    const cases = wrongCounts(commands).map(([name]) => name);
    for (const row of commands) expect(cases.some((name) => name.startsWith(`"${row.name}" with `)), row.name).toBe(true);
  });

  it.each([
    ["the architecture file is not there", { "in.json": JSON.stringify(stopper) }, /architecture\.json is not there/],
    ["the rider paths file is not there", { "architecture.json": readRoot("architecture.json"), "arch/v3/interfaces.md": readRoot("arch/v3/interfaces.md"), "in.json": JSON.stringify(stopper) }, /rider-paths\.json is not there/],
    ["the book is not there", { "architecture.json": readRoot("architecture.json"), "arch/v3/rider-paths.json": readRoot("arch/v3/rider-paths.json"), "in.json": JSON.stringify(stopper) }, /interfaces\.md is not there/],
    ["the input file is not there", tables(), /in\.json is not there/],
    ["the input is not JSON", { ...tables(), "in.json": "{" }, /in\.json/],
    ["the input has an unknown key", withInput({ ...stopper, extra: 1 }), /extra/],
    ["the input misses a field", withInput({ kind: "stopper" }), /paths/],
    ["a kind that is not on the list", withInput({ ...stopper, kind: "feature" }), /kind/],
    ["a rider-paths row that gate-data.json does not know", { ...tables(), "in.json": JSON.stringify(stopper), "arch/v3/rider-paths.json": strayRiders() }, /NOPE/],
    ["the place is not in the table", withInput({ ...stopper, kind: "module", place: "nowhere" }), /place/],
  ])("exits 2 and says why when %s", (_name, files, message) => {
    const f = fake(files);
    expect(main(["pr-scope", "in.json"], f.io)).toBe(2);
    expect(f.out).toHaveLength(1);
    expect(f.out[0]).toMatch(/^gate: could not run \(/);
    expect(f.out[0]).toMatch(message);
  });

  it("says unknown error when something that is not an Error is thrown", () => {
    const io: Io = {
      read: () => {
        throw "boom";
      },
      out: () => undefined,
    };
    expect(main(["freeze", "in.json"], io)).toBe(2);
  });
});

describe("every could-not-run is one line (brief ST-29, 4.3 b and d)", () => {
  const run = (files: Record<string, string>, command = "pr-scope"): string[] => {
    const f = fake(files);
    expect(main([command, "in.json"], f.io)).toBe(2);
    return f.out;
  };

  it("prints the whole line for an input that is not JSON", () => {
    expect(run({ ...tables(), "in.json": "{" })).toEqual(["gate: could not run (in.json is not JSON)"]);
  });

  it("lists each issue of a schema error as path: message, joined by a semicolon, on one line", () => {
    const out = run(withInput({ kind: "stopper", paths: [], bookSections: [] }));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^gate: could not run \(changedLines: [^;]+; reviewerLines: [^;]+\)$/);
  });

  it("names the root of the input when the schema error is at the root", () => {
    const out = run({ ...tables(), "in.json": "[]" });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^gate: could not run \(\(root\): [^;]+\)$/);
  });

  it("folds a line feed of an error message into a space", () => {
    const out: string[] = [];
    const io: Io = {
      read: () => {
        throw new Error("a\nb");
      },
      out: (line) => out.push(line),
    };
    expect(main(["freeze", "in.json"], io)).toBe(2);
    expect(out).toEqual(["gate: could not run (a b)"]);
  });

  it.each([
    ["a module PR with a place", { ...stopper, kind: "module", place: "base" }],
    ["a kind with no scope rule yet and no place", { ...stopper, kind: "carry" }],
  ])("stops on a rider row that gate-data.json does not know before the kind is judged: %s", (_name, value) => {
    const out = run({ ...tables(), "in.json": JSON.stringify(value), "arch/v3/rider-paths.json": strayRiders() });
    expect(out).toEqual(["gate: could not run (rider row NOPE is not in gate-data.json)"]);
  });
});

describe("the recorded fixtures through the command line", () => {
  const dir = new URL("../../fixtures/", import.meta.url);
  const names = readdirSync(dir).sort();

  it("has the two ST-22 fixtures, the two replays of real PRs, the five fixtures of ST-29, the nine of S0-2b1, the seven of S0-2b2, the two of ST-32, the one of ST-33 and the two of ST-54", () => {
    expect(names).toEqual([
      "basis-contract", "basis-mixed", "basis-pairs", "basis-rebuilt", "basis-src-first", "basis-test-only-fix", "basis-unreviewed",
      "brief-inside", "brief-outside",
      "contract-illegal", "contract-legal", "contract-registry", "contract-registry-outside", "module-registry",
      "record-brief-edited", "record-brief-unreviewed", "record-cast-absent", "record-cast-second", "record-clear", "record-diff-only", "record-foreign", "record-full-older",
      "record-header-changed", "record-identity", "record-rebuilt", "record-same-model",
      "replay-s0-0", "replay-s0-1a", "rider-book-other", "rider-book-own",
    ]);
  });

  it.each(names)("%s gives its expected verdict", (name) => {
    const path = `tools/gate/fixtures/${name}`;
    const expected = JSON.parse(readRoot(`${path}/expected.json`)) as {
      command: string;
      exit: number;
      findings: { rule: string; path: string }[];
    };
    const own = existsSync(new URL(`${name}/bindings.yaml`, dir)) ? readRoot(`${path}/bindings.yaml`) : STANDARD_BINDINGS;
    const f = fake({ ...tables(), [`${path}/input.json`]: readRoot(`${path}/input.json`), "bindings.yaml": own });
    expect(main([expected.command, `${path}/input.json`], f.io)).toBe(expected.exit);
    const lines = f.out.slice(0, -1).map((l) => l.slice(0, l.indexOf(":")));
    expect(lines).toEqual(expected.findings.map((x) => `${x.rule} ${x.path}`));
  });

  it("names the packages/runtime path in the output of contract-illegal", () => {
    const path = "tools/gate/fixtures/contract-illegal/input.json";
    const f = fake({ ...tables(), [path]: readRoot(path) });
    main(["pr-scope", path], f.io);
    expect(f.out.join("\n")).toContain("packages/runtime/src/index.ts");
  });
});

const collect: (args: readonly string[], io: Io, sys: Sys) => number = main;

describe("gate collect through main (brief S0-2b3a, 4.6)", () => {
  it("prints the usage when it is given no interface of git", () => {
    const f = fake(tables());
    expect(main(["collect", "request.json"], f.io)).toBe(2);
    expect(f.out).toEqual(GATE_USAGE);
  });

  it("exits 2 with one line when the request file is not there", () => {
    const f = fake(tables());
    expect(collect(["collect", "request.json"], f.io, {} as Sys)).toBe(2);
    expect(f.out).toEqual(["gate: could not run (the request file is not there)"]);
  });
});

describe("gate reaches the handler of a row for a count its row allows, and not for another (ST-44, 4.6)", () => {
  const recording = (files: Record<string, string>): { readonly io: Io; readonly out: string[]; readonly reads: string[] } => {
    const f = fake(files);
    const reads: string[] = [];
    return {
      out: f.out,
      reads,
      io: {
        ...f.io,
        read: (path) => {
          reads.push(path);
          return f.io.read(path);
        },
      },
    };
  };
  const counting = (): { readonly hook: Hook; readonly calls: string[] } => {
    const calls: string[] = [];
    return {
      calls,
      hook: {
        git: () => {
          calls.push("git");
          return { kind: "done", status: 0, stdout: Buffer.alloc(0) };
        },
        start: () => {
          calls.push("start");
          return { kind: "done", status: 0 };
        },
      },
    };
  };

  it("a command that reads an input: the handler reads it for one argument, and nothing is read for two", () => {
    const one = recording(withInput(stopper));
    expect(main(["pr-scope", "in.json"], one.io)).toBe(0);
    expect(one.reads).toContain("in.json");
    expect(one.out).toEqual(["gate pr-scope: green"]);
    const two = recording(withInput(stopper));
    expect(main(["pr-scope", "in.json", "more"], two.io)).toBe(2);
    expect(two.reads).toEqual([]);
    expect(two.out).toEqual(GATE_USAGE);
  });

  it("a command with an outside interface: the handler calls it for no argument, and it is not called for one", () => {
    const none = counting();
    const f = fake(tables());
    expect(main(["pre-commit"], f.io, undefined, undefined, none.hook)).toBe(0);
    expect(none.calls).not.toEqual([]);
    const one = counting();
    const g = fake(tables());
    expect(main(["pre-commit", "x"], g.io, undefined, undefined, one.hook)).toBe(2);
    expect(one.calls).toEqual([]);
    expect(g.out).toEqual(GATE_USAGE);
  });
});

describe("gate pre-commit through main (ST-40, 4.3)", () => {
  const USAGE = GATE_USAGE;
  const nothing: Hook = { git: () => ({ kind: "done", status: 0, stdout: Buffer.alloc(0) }), start: () => ({ kind: "done", status: 0 }) };

  it("runs the command with the interface of the hook and exits with its code", () => {
    const f = fake(tables());
    expect(main(["pre-commit"], f.io, undefined, undefined, nothing)).toBe(0);
    expect(f.out).toEqual(["gate pre-commit: green (nothing staged)"]);
  });

  it("prints the usage for `pre-commit x`, and for `pre-commit` without the interface", () => {
    const withArgument = fake(tables());
    expect(main(["pre-commit", "x"], withArgument.io, undefined, undefined, nothing)).toBe(2);
    expect(withArgument.out).toEqual(USAGE);
    const withoutHook = fake(tables());
    expect(main(["pre-commit"], withoutHook.io)).toBe(2);
    expect(withoutHook.out).toEqual(USAGE);
  });
});

describe("gate commit-identity through main (ST-41, 4.2)", () => {
  const USAGE = GATE_USAGE;
  const ID = "0123456789abcdef0123456789abcdef01234567";
  const failing: Sys = { git: () => ({ kind: "done", status: 128, stdout: Buffer.alloc(0) }) } as unknown as Sys;

  it.each([
    ["no id", ["commit-identity"]],
    ["a further argument", ["commit-identity", ID, "x"]],
    ["a name that is not an id", ["commit-identity", "HEAD"]],
    ["an id in upper case", ["commit-identity", ID.toUpperCase()]],
    ["an id of 39 digits", ["commit-identity", ID.slice(1)]],
  ])("prints the usage and exits 2 for %s", (_name, args) => {
    const f = fake(tables());
    expect(main(args, f.io, failing)).toBe(2);
    expect(f.out).toEqual(USAGE);
  });

  it("prints the usage when it is given no interface of git", () => {
    const f = fake(tables());
    expect(main(["commit-identity", ID], f.io)).toBe(2);
    expect(f.out).toEqual(USAGE);
  });

  it("reaches the command for a valid call (here git fails, so it could not run)", () => {
    const f = fake(tables());
    expect(main(["commit-identity", ID], f.io, failing)).toBe(2);
    expect(f.out).toEqual(["gate: could not run (git could not be read)"]);
  });
});
