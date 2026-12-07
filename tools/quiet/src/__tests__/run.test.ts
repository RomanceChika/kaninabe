import { describe, expect, it } from "vitest";
import { exits, fixture, logOf, LOGS, NAMES, runMain } from "./support.ts";
import type { Script } from "./support.ts";

describe("a run that exits 0 (row 1)", () => {
  it("prints exactly one line: the row, ok, the wall time and the log path", async () => {
    const script: Script = { chunks: ["arch check: green\n"], outcome: { kind: "exit", code: 0 }, ms: 1234 };
    const { code, fake } = await runMain(["v3:arch"], { script });
    expect(code).toBe(0);
    expect(fake.stdout()).toBe("v3:arch: ok, 1.2s, log .build/logs/v3-arch.log\n");
  });

  it("puts the summary fields of the parser between the row and the wall time", async () => {
    const script: Script = {
      chunks: [fixture("vitest-green.txt")],
      outcome: { kind: "exit", code: 0 },
      ms: 12_300,
      writes: { ".build/logs/v3-test.json": fixture("vitest-green.json") },
    };
    const { code, fake } = await runMain(["v3:test"], { script });
    expect(code).toBe(0);
    expect(fake.stdout()).toBe("v3:test: ok, 3 passed, 0 failed, 12.3s, log .build/logs/v3-test.log\n");
  });

  it.each([
    [0, "0.0s"],
    [59, "0.1s"],
    [940, "0.9s"],
    [12_340, "12.3s"],
    [125_000, "125.0s"],
  ])("writes a wall time of %i ms as %s", async (ms: number, shown: string) => {
    const { fake } = await runMain(["install"], { script: { chunks: [], outcome: { kind: "exit", code: 0 }, ms } });
    expect(fake.stdout()).toBe(`install: ok, ${shown}, log .build/logs/install.log\n`);
  });

  it.each(NAMES)("names the log of %s with `-` for `:`", async (name: string) => {
    const { fake } = await runMain([name], { script: exits(0, ["x"]), files: {} });
    const log = `${LOGS}/${name.replace(":", "-")}.log`;
    expect(fake.lines().at(-1)).toContain(`log ${log}`);
    expect(fake.files.get(log)).toBe("x");
  });
});

describe("a run that exits non-zero (rows 2 and 3)", () => {
  it.each([[1], [7]])("exits with %i, the code of the command, and says so in the head line", async (n: number) => {
    const { code, fake } = await runMain(["legacy:verify"], { script: exits(n, ["boom\n"]) });
    expect(code).toBe(n);
    expect(fake.lines()[0]).toBe(`legacy:verify: failed (exit ${n})`);
  });

  it("prints the head line, the head and lines of the item, and a last line with the log path, and nothing else", async () => {
    const { fake } = await runMain(["install"], { script: exits(7, ["alpha\nbeta\n", "gamma\n"]) });
    const lines = fake.lines();
    expect(lines.slice(0, -1).map((l: string) => l.trim())).toEqual(["install: failed (exit 7)", "last lines", "alpha", "beta", "gamma"]);
    expect(lines.at(-1)).toContain(".build/logs/install.log");
  });

  it("exits 0 for a command that exits 0", async () => {
    expect((await runMain(["install"], { script: exits(0) })).code).toBe(0);
  });

  it("counts a command ended by a signal as exit 1 and says the signal in the head line, with the item and the log path after it", async () => {
    const script: Script = { chunks: ["partial\n"], outcome: { kind: "signal", name: "SIGTERM" } };
    const { code, fake } = await runMain(["legacy:lint"], { script });
    const lines = fake.lines();
    expect(code).toBe(1);
    expect(lines[0]).toBe("legacy:lint: failed (signal SIGTERM)");
    expect(lines.slice(1, -1).map((l: string) => l.trim())).toEqual(["last lines", "partial"]);
    expect(lines.at(-1)).toContain(".build/logs/legacy-lint.log");
    expect(fake.files.get(logOf("legacy:lint"))).toBe("partial\n");
  });

  it("hands the parser the exit code 1 for a signal: the tsc parser then gives its `output` item", async () => {
    const script: Script = { chunks: ["no errors here\n"], outcome: { kind: "signal", name: "SIGKILL" } };
    const { fake } = await runMain(["v3:typecheck"], { script });
    expect(fake.lines().slice(0, 3).map((l: string) => l.trim())).toEqual(["v3:typecheck: failed (signal SIGKILL)", "output", "no errors here"]);
  });

  it("exits 2 and prints one line when the command could not be started, with no log and no item", async () => {
    const script: Script = { chunks: [], outcome: { kind: "not-started" } };
    const { code, fake } = await runMain(["v3:arch"], { script });
    expect(code).toBe(2);
    expect(fake.stdout()).toBe("quiet: could not start node\n");
    expect(fake.calls.filter((c: string) => c.startsWith("write "))).toEqual([]);
    expect([...fake.files.keys()]).toEqual([]);
  });

  it("makes the items of the parser of the row: a recorded tsc run prints one head per file", async () => {
    const script: Script = { chunks: [fixture("tsc-red.txt")], outcome: { kind: "exit", code: 1 } };
    const { fake } = await runMain(["v3:typecheck"], { script });
    const lines = fake.lines();
    expect(lines[0]).toBe("v3:typecheck: failed (exit 1)");
    for (const file of ["src/alpha.ts", "src/main.ts", "src/zeta.ts"]) {
      expect(lines.filter((l: string) => l.includes(file) && !l.includes("error TS")).length).toBe(1);
    }
  });

  it("makes the paths of a recorded vitest run relative to the root of the Io", async () => {
    const script: Script = {
      chunks: [fixture("vitest-red.txt")],
      outcome: { kind: "exit", code: 1 },
      writes: { ".build/logs/v3-test.json": fixture("vitest-red.json") },
    };
    const { fake } = await runMain(["v3:test"], { script });
    const text = fake.stdout();
    expect(fake.lines()[0]).toBe("v3:test: failed (exit 1)");
    expect(text).toContain("reads a file inside the root");
    expect(text).toContain("Error: cannot read data/in.txt");
    expect(text).toContain("/opt/elsewhere/out.txt");
    expect(text).not.toContain("/repo/");
  });
});

describe("the log (row 4)", () => {
  const CAPTURE = ["first é\r\n", "no line feed at the end \u0000 ", "last"];

  it.each([[0], [1]])("holds the whole capture, byte for byte, for a run with exit %i, and the folder is made first", async (n: number) => {
    const { fake } = await runMain(["v3:arch"], { script: exits(n, CAPTURE) });
    expect(fake.files.get(logOf("v3:arch"))).toBe(CAPTURE.join(""));
    expect(fake.calls).toContain(`mkdirp ${LOGS}`);
  });

  it("writes an empty log for a command that printed nothing", async () => {
    const { fake } = await runMain(["install"], { script: exits(0) });
    expect(fake.files.get(logOf("install"))).toBe("");
  });

  it("replaces the log of an earlier run of the row and leaves the log of another row alone", async () => {
    const files = { [logOf("install")]: "old install", [logOf("v3:arch")]: "old arch" };
    const { fake } = await runMain(["install"], { script: exits(0, ["new"]), files });
    expect(fake.files.get(logOf("install"))).toBe("new");
    expect(fake.files.get(logOf("v3:arch"))).toBe("old arch");
  });

  it("runs the command once, with the command and arguments of the row", async () => {
    const { fake } = await runMain(["legacy:verify"], { script: exits(0) });
    expect(fake.ran).toEqual([{ command: "npm", args: ["run", "verify"] }]);
  });
});

describe("the live output under CI (row 5)", () => {
  const chunks = ["one\n", "two\n", "three"];

  it("writes each chunk through when it arrives, before the summary, when CI is exactly `true`", async () => {
    const { fake } = await runMain(["install"], { script: exits(0, chunks), env: { CI: "true" } });
    expect(fake.seen).toEqual(["one\n", "one\ntwo\n", "one\ntwo\nthree"]);
    expect(fake.stdout()).toBe("one\ntwo\nthree\ninstall: ok, 0.0s, log .build/logs/install.log\n");
  });

  it("writes no extra line feed before the summary when the last chunk already ends with one", async () => {
    const { fake } = await runMain(["install"], { script: exits(0, ["one\n", "two\n"]), env: { CI: "true" } });
    expect(fake.stdout()).toBe("one\ntwo\ninstall: ok, 0.0s, log .build/logs/install.log\n");
  });

  it("writes no line feed before the summary when the command wrote nothing", async () => {
    const { fake } = await runMain(["install"], { script: exits(0), env: { CI: "true" } });
    expect(fake.stdout()).toBe("install: ok, 0.0s, log .build/logs/install.log\n");
  });

  it("starts the failure line on a line of its own when the passed-through output does not end with a line feed", async () => {
    const { fake } = await runMain(["install"], { script: exits(3, chunks), env: { CI: "true" } });
    expect(fake.stdout().startsWith("one\ntwo\nthree\ninstall: failed (exit 3)")).toBe(true);
  });

  it("writes the chunks and then the failure of a red run when CI is `true`", async () => {
    const { code, fake } = await runMain(["install"], { script: exits(3, chunks), env: { CI: "true" } });
    expect(code).toBe(3);
    expect(fake.seen.at(-1)).toBe("one\ntwo\nthree");
    expect(fake.stdout().startsWith("one\ntwo\nthree")).toBe(true);
    expect(fake.stdout()).toContain("install: failed (exit 3)");
  });

  it.each([["unset", undefined], ["empty", ""], ["1", "1"], ["TRUE", "TRUE"], ["True", "True"], ["true with a space", "true "], ["false", "false"]])(
    "prints nothing while the command runs when CI is %s",
    async (_name: string, value: string | undefined) => {
      const env = value === undefined ? {} : { CI: value };
      const { fake } = await runMain(["install"], { script: exits(0, chunks), env });
      expect(fake.seen).toEqual(["", "", ""]);
      expect(fake.stdout()).toBe("install: ok, 0.0s, log .build/logs/install.log\n");
    },
  );
});
