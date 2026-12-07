import { mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GIT_OUTPUT_LIMIT, pathOf, realSys } from "../sys.ts";
import { repos } from "./repo.ts";

const make = repos();
const PATH = process.env.PATH ?? "";
const text = (out: { kind: string; stdout?: Buffer }): string => (out.stdout ?? Buffer.alloc(0)).toString();

describe("the real interface (brief S0-2b3a, 4.2)", () => {
  it("runs git in its root and gives the status and the bytes", () => {
    const repo = make();
    const sys = realSys(repo.dir, GIT_OUTPUT_LIMIT, PATH);
    expect(sys.root).toBe(repo.dir);
    const top = sys.git(["rev-parse", "--show-toplevel"]);
    expect(top).toEqual({ kind: "done", status: 0, stdout: Buffer.from(`${repo.dir}\n`) });
    expect(sys.git(["rev-parse", "--verify", "--end-of-options", `${"0".repeat(40)}^{commit}`])).toMatchObject({ kind: "done", status: 128 });
  });

  it("starts git with the fixed options, which the configuration cannot change", () => {
    const repo = make();
    repo.git("config", "core.bigFileThreshold", "1");
    repo.git("config", "diff.default.binary", "true");
    const config = text(realSys(repo.dir, GIT_OUTPUT_LIMIT, PATH).git(["config", "--list"])).split("\n");
    expect(config.filter((l) => /^(core\.bigfilethreshold|core\.attributesfile|diff\.default\.binary)=/.test(l))).toEqual([
      "core.bigfilethreshold=1",
      "diff.default.binary=true",
      "core.bigfilethreshold=512m",
      "core.attributesfile=/dev/null",
      "diff.default.binary=auto",
    ]);
  });

  it("starts git with this environment and nothing else", () => {
    const repo = make();
    const keys = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.bigFileThreshold", GIT_CONFIG_VALUE_0: "1" };
    const before = Object.fromEntries(Object.keys(keys).map((key) => [key, process.env[key]]));
    Object.assign(process.env, keys);
    try {
      const config = text(realSys(repo.dir, GIT_OUTPUT_LIMIT, PATH).git(["config", "--list"]));
      expect(config).not.toContain("core.bigfilethreshold=1\n");
    } finally {
      for (const [key, value] of Object.entries(before)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("takes the PATH of an environment object that it is given, the empty text when there is none", () => {
    expect(pathOf({ PATH: "/a:/b" })).toBe("/a:/b");
    expect(pathOf({})).toBe("");
  });

  it("says that git could not be started, and that its output passed the limit", () => {
    const repo = make();
    expect(realSys(repo.dir, GIT_OUTPUT_LIMIT, "").git(["--version"])).toEqual({ kind: "not-started" });
    expect(realSys(repo.dir, 5, PATH).git(["rev-parse", "--show-toplevel"])).toEqual({ kind: "over-limit" });
  });

  it("gives the real path of a directory, and nothing for a file or a missing path", () => {
    const repo = make();
    const sys = realSys(repo.dir, GIT_OUTPUT_LIMIT, PATH);
    symlinkSync(repo.dir, path.join(repo.outs, "link"));
    writeFileSync(path.join(repo.outs, "file"), "");
    expect(sys.realDir(path.join(repo.outs, "link"))).toBe(repo.dir);
    expect(sys.realDir(path.join(repo.outs, "file"))).toBeUndefined();
    expect(sys.realDir(path.join(repo.outs, "missing"))).toBeUndefined();
  });

  it("tells an absent entry, an empty file (a link is followed) and anything else", () => {
    const repo = make();
    const sys = realSys(repo.dir, GIT_OUTPUT_LIMIT, PATH);
    const at = (name: string): string => path.join(repo.outs, name);
    writeFileSync(at("empty"), "");
    writeFileSync(at("full"), "x");
    mkdirSync(at("dir"));
    symlinkSync(at("empty"), at("to-empty"));
    symlinkSync(at("nowhere"), at("dangling"));
    const kinds = ["missing", "empty", "to-empty", "full", "dir", "dangling"].map((name) => sys.entry(at(name)));
    expect(kinds).toEqual(["none", "empty-file", "empty-file", "other", "other", "other"]);
    expect(sys.entry(`${at("full")}/inside`)).toBe("other"); // a path through a file is not an absent entry
  });

  it("makes a private temporary directory, writes, renames and removes", () => {
    const repo = make();
    const sys = realSys(repo.dir, GIT_OUTPUT_LIMIT, PATH);
    const temp = sys.makeTemp(repo.outs);
    expect(path.dirname(temp)).toBe(repo.outs);
    expect(path.basename(temp)).toMatch(/^gate-collect-/);
    expect(statSync(temp).mode & 0o777).toBe(0o700);
    sys.write(path.join(temp, "facts.json"), "{}\n");
    const dest = path.join(repo.outs, "out");
    sys.rename(temp, dest);
    expect(readFileSync(path.join(dest, "facts.json"), "utf8")).toBe("{}\n");
    sys.remove(dest);
    expect(readdirSync(repo.outs)).toEqual([]);
    expect(() => sys.write(path.join(repo.outs, "no", "such", "f"), "")).toThrow();
  });
});
