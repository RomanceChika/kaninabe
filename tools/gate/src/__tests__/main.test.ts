import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { main } from "../main.ts";
import type { Io } from "../main.ts";

interface Fake {
  readonly io: Io;
  readonly out: string[];
}

const fake = (files: Record<string, string>): Fake => {
  const out: string[] = [];
  return {
    out,
    io: {
      read: (path) => files[path],
      out: (line) => {
        out.push(line);
      },
    },
  };
};

const tables = (): Record<string, string> => ({
  "architecture.json": readRoot("architecture.json"),
  "arch/v3/interfaces.md": readRoot("arch/v3/interfaces.md"),
  "arch/v3/rider-paths.json": readRoot("arch/v3/rider-paths.json"),
});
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
    expect(f.out).toEqual(["usage: gate freeze <input.json> | gate pr-scope <input.json>"]);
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

describe("the recorded fixtures through the command line", () => {
  const dir = new URL("../../fixtures/", import.meta.url);
  const names = readdirSync(dir).sort();

  it("has the two ST-22 fixtures and the two replays of real PRs", () => {
    expect(names).toEqual(["contract-illegal", "contract-legal", "replay-s0-0", "replay-s0-1a"]);
  });

  it.each(names)("%s gives its expected verdict", (name) => {
    const path = `tools/gate/fixtures/${name}`;
    const expected = JSON.parse(readRoot(`${path}/expected.json`)) as {
      command: string;
      exit: number;
      findings: { rule: string; path: string }[];
    };
    const f = fake({ ...tables(), [`${path}/input.json`]: readRoot(`${path}/input.json`) });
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
