import { describe, expect, it } from "vitest";
import { usageLines } from "../../../shared/src/commands.ts";
import { wrongCounts } from "../../../shared/src/__tests__/wrong-counts.ts";
import { commands } from "../commands.table.ts";
import type { Env } from "../main.ts";
import { main } from "../main.ts";
import { BASE, fake, issue, listed, treeOf, unit } from "./support.ts";
import type { Options } from "./support.ts";

const usage = usageLines("tickets", commands);
const rows = [unit("A"), unit("L", { stage: 1 })];
const sync = (...rest: string[]): string[] => ["sync", "--repo", "owner/name", "--base", BASE, ...rest];

/** `main` over the fake ports; `wired` gives it the issues and the scan, as a real entry point with a service would. */
const go = async (argv: string[], wired: "wired" | "alone", rest: Partial<Options> = {}) => {
  const f = fake({ files: treeOf(rows, ["A", "L"]), ...rest });
  const env: Env = wired === "wired" ? { files: f.ports.files, issues: f.ports.issues, scan: f.ports.scan, out: f.ports.out, err: f.ports.err } : { files: f.ports.files, out: f.ports.out, err: f.ports.err };
  return { code: await main(argv, env), f };
};

describe("tickets: the arguments", () => {
  it("prints the usage made from the table, and exits 2, for no command, an unknown command, or an unknown option", async () => {
    for (const argv of [[], ["nothing"], ["check", "--stage", "0", "--nope"], sync("--stage", "0", "--nope")]) {
      const r = await go(argv, "wired");
      expect(r.code, argv.join(" ")).toBe(2);
      expect(r.f.err).toEqual(usage);
    }
  });

  it.each(["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"])("answers the name %s of an object as an unknown command: the usage only, exit 2, no exception", async (name) => {
    const r = await go([name, "--stage", "0"], "wired");
    expect(r.code).toBe(2);
    expect(r.f.err).toEqual(usage);
    expect(r.f.out).toEqual([]);
  });

  it.each(["--constructor", "--__proto__", "--toString"])("answers the unknown option %s of check and sync with the usage only, exit 2", async (option) => {
    for (const argv of [["check", "--stage", "0", option], sync("--stage", "0", option)]) {
      const r = await go(argv, "wired");
      expect(r.code, argv.join(" ")).toBe(2);
      expect(r.f.err).toEqual(usage);
    }
  });

  it.each(wrongCounts(commands))("answers %s with a line that names --stage (it is not given), and the usage", async (_name, argv) => {
    const r = await go(argv, "wired");
    expect(r.code).toBe(2);
    expect(r.f.err[0]).toContain("--stage");
    expect(r.f.err.slice(1)).toEqual(usage);
  });

  it.each([{ command: "check" }, { command: "sync" }])("names --stage and prints the usage for $command with --stage as the last word (no value)", async ({ command }) => {
    const r = await go([command, "--stage"], "wired");
    expect(r.code).toBe(2);
    expect(r.f.err[0]).toContain("--stage");
    expect(r.f.err.slice(1)).toEqual(usage);
    expect(r.f.out).toEqual([]);
  });

  it.each([{ command: "check" }, { command: "sync" }])("exits 2 for $command without --stage, names --stage, and prints the usage", async ({ command }) => {
    const argv = command === "sync" ? sync() : ["check"];
    const r = await go(argv, "wired");
    expect(r.code).toBe(2);
    expect(r.f.err[0]).toContain("--stage");
    expect(r.f.err.slice(1)).toEqual(usage);
    expect(r.f.out).toEqual([]);
  });

  it("gives a different answer for the same arguments with and without --stage", async () => {
    const without = await go(sync(), "alone");
    const withStage = await go(sync("--stage", "0"), "alone");
    expect(without.code).toBe(2);
    expect(withStage.code).toBe(0);
    expect(withStage.f.out.some((l) => l.startsWith("plan create A"))).toBe(true);
  });

  it("names every missing argument of sync, and only those", async () => {
    const r = await go(["sync", "--stage", "0"], "alone");
    expect(r.code).toBe(2);
    expect(r.f.err[0]).toBe("tickets sync: missing argument: --repo, --base");
  });

  it.each([
    { name: "--repo as the last word", argv: ["sync", "--stage", "0", "--base", BASE, "--repo"], named: "--repo" },
    { name: "--base as the last word", argv: ["sync", "--stage", "0", "--repo", "owner/name", "--base"], named: "--base" },
    { name: "--base as the last word and no --repo", argv: ["sync", "--stage", "0", "--base"], named: "--repo, --base" },
    { name: "--repo as the last word and no --base", argv: ["sync", "--stage", "0", "--repo"], named: "--repo, --base" },
  ])("names the argument that has no value for sync with $name, and prints the usage", async ({ argv, named }) => {
    const r = await go(argv, "wired");
    expect(r.code).toBe(2);
    expect(r.f.err[0]).toBe(`tickets sync: missing argument: ${named}`);
    expect(r.f.err.slice(1)).toEqual(usage);
    expect(r.f.out).toEqual([]);
  });

  it.each(["-1", "x", "01", "1.5", "", "1e1", " 1", "9007199254740993", "9".repeat(400)])("exits 2 for the stage %j, and plans nothing", async (stage) => {
    for (const argv of [sync("--stage", stage), ["check", "--stage", stage]]) {
      const r = await go(argv, "wired");
      expect(r.code).toBe(2);
      expect(r.f.err[0]).toContain("--stage");
      expect(r.f.out).toEqual([]);
    }
  });

  it("exits 2 for an option that is given twice", async () => {
    const r = await go(["check", "--stage", "0", "--stage", "1"], "wired");
    expect(r.code).toBe(2);
    expect(r.f.err[0]).toBe("tickets check: given more than once: --stage");
  });

  it.each([
    { name: "a repository that is not owner/name", argv: ["sync", "--stage", "0", "--repo", "owner", "--base", BASE], word: "--repo" },
    { name: "a base that is not a full commit id", argv: ["sync", "--stage", "0", "--repo", "owner/name", "--base", BASE.slice(1)], word: "--base" },
    { name: "a base with a branch name", argv: ["sync", "--stage", "0", "--repo", "owner/name", "--base", "dev"], word: "--base" },
  ])("exits 2 for $name", async ({ argv, word }) => {
    const r = await go(argv, "alone");
    expect(r.code).toBe(2);
    expect(r.f.err[0]).toContain(word);
  });
});

describe("tickets sync from the command line (no issues, no scan given)", () => {
  it("plans only, says what it does not read, and sends nothing", async () => {
    const r = await go(sync("--stage", "0"), "alone");
    expect(r.code).toBe(0);
    expect(r.f.out[0]).toBe("dry-run: the issues already there and the scan of words are not read (no way to read them is given); every row is planned as a creation");
    expect(r.f.out).toContain("plan create A title: A: the sentence of A");
    expect(r.f.out).toContain("対象外(後の stage) 1");
    expect(r.f.created).toEqual([]);
    expect(r.f.updated).toEqual([]);
    expect(r.f.scanned).toEqual([]);
  });

  it("plans more rows for a larger --stage", async () => {
    const r = await go(sync("--stage", "1"), "alone");
    expect(r.f.out.filter((l) => l.startsWith("plan create"))).toHaveLength(2);
  });

  it("with only the issues given, does not say that the issues are not read, and plans the update", async () => {
    const f = fake({ files: treeOf(rows, ["A", "L"]), listing: listed(issue(4, "open", "unit:A")) });
    const env: Env = { files: f.ports.files, issues: f.ports.issues, out: f.ports.out, err: f.ports.err };
    expect(await main(sync("--stage", "0"), env)).toBe(0);
    expect(f.out[0]).toBe("dry-run: the scan of words is not read (no way to read it is given)");
    expect(f.out).toContain("plan update A #4 title: A: the sentence of A");
    expect(f.out.some((l) => l.includes("every row is planned as a creation"))).toBe(false);
  });

  it("with only the scan given, says that the issues are not read and plans a creation, and scans", async () => {
    const f = fake({ files: treeOf(rows, ["A", "L"]), listing: listed(issue(4, "open", "unit:A")) });
    const env: Env = { files: f.ports.files, scan: f.ports.scan, out: f.ports.out, err: f.ports.err };
    expect(await main(sync("--stage", "0"), env)).toBe(0);
    expect(f.out[0]).toBe("dry-run: the issues already there are not read (no way to read them is given); every row is planned as a creation");
    expect(f.out).toContain("plan create A title: A: the sentence of A");
    expect(f.scanned).toHaveLength(2);
  });

  it.each([{ given: "issues" as const }, { given: "scan" as const }])("does not send with only the $given given, exits 2, and creates and updates nothing", async ({ given }) => {
    const f = fake({ files: treeOf(rows, ["A", "L"]), listing: listed(issue(4, "open", "unit:A")) });
    const wired = given === "issues" ? { issues: f.ports.issues } : { scan: f.ports.scan };
    const env: Env = { files: f.ports.files, ...wired, out: f.ports.out, err: f.ports.err };
    expect(await main(sync("--stage", "0", "--send"), env)).toBe(2);
    expect(f.err.join("\n")).toContain("not implemented");
    expect(f.created).toEqual([]);
    expect(f.updated).toEqual([]);
  });

  it("says it is not implemented for the mode that sends, exits 2, and reads and sends nothing", async () => {
    const r = await go(sync("--stage", "0", "--send"), "alone");
    expect(r.code).toBe(2);
    expect(r.f.err.join("\n")).toContain("not implemented");
    expect(r.f.out).toEqual([]);
    expect(r.f.reads).toEqual([]);
    expect(r.f.created).toEqual([]);
  });
});

describe("tickets check from the command line (no issues given)", () => {
  it("stops before judging, with --stage given: neither green nor red", async () => {
    const r = await go(["check", "--stage", "0"], "alone");
    expect(r.code).toBe(2);
    expect(r.f.err.join("\n")).toContain("not implemented");
    expect(r.f.out).toEqual([]);
    expect(r.f.reads).toEqual([]);
  });
});

describe("tickets with the issues and the scan given", () => {
  it("judges check by the issues given", async () => {
    const green = await go(["check", "--stage", "0"], "wired", { listing: listed(issue(1, "open", "unit:A")) });
    expect(green.code).toBe(0);
    const red = await go(["check", "--stage", "0"], "wired", { listing: listed() });
    expect(red.code).toBe(1);
  });

  it("reads the issues and scans in a dry run, and still sends nothing", async () => {
    const r = await go(sync("--stage", "0"), "wired", { listing: listed(issue(4, "open", "unit:A")) });
    expect(r.code).toBe(0);
    expect(r.f.out).toContain("dry-run: nothing is sent");
    expect(r.f.out).toContain("plan update A #4 title: A: the sentence of A");
    expect(r.f.scanned).toHaveLength(2);
    expect(r.f.created).toEqual([]);
    expect(r.f.updated).toEqual([]);
  });

  it("sends with --send", async () => {
    const r = await go(sync("--stage", "1", "--send"), "wired");
    expect(r.code).toBe(0);
    expect(r.f.created).toHaveLength(2);
  });
});
