import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { emptyTotals, env, git, plain, repo, report, run, started, temporary } from "./support.ts";

const single = (time: string) => report(plain("A", time), ...emptyTotals);

describe("lead time from Started to the adding commit", () => {
  it.each([
    ["2026-12-01T11:05:00Z", "2:05"],
    ["2026-12-01T20:05:00+09:00", "2:05"],
    ["2026-12-01T11:15:59Z", "2:15"],
    ["2026-12-01T09:45:00Z", "0:45"],
    ["2026-12-01T09:00:00Z", "0:00"],
    ["2026-12-02T11:30:00Z", "26:30"],
    ["2026-12-01T08:59:59Z", "unknown"],
  ])("uses the committer instant %s and prints %s", (date, time) => {
    const r = repo();
    r.unit("A");
    r.commit(date);
    expect(run(r.cwd)).toEqual(single(time));
  });

  it.each([
    { reason: "missing file", text: null },
    { reason: "no line", text: "" },
    { reason: "seconds", text: "Started: 2026-12-01T09:00:00Z" },
    { reason: "missing Z", text: "Started: 2026-12-01T09:00" },
    { reason: "nonexistent date", text: "Started: 2026-02-30T10:00Z" },
    { reason: "two lines", text: started + "\nStarted: 2026-12-01T10:00Z" },
  ])("reports unknown for $reason", ({ text }) => {
    const r = repo();
    r.unit("A", text);
    r.commit("2026-12-01T11:05:00Z");
    expect(run(r.cwd)).toEqual(single("unknown"));
  });

  it("reads a work tree record with no adding commit alongside a tracked one", () => {
    const r = repo();
    r.unit("A");
    r.commit("2026-12-01T11:05:00Z");
    r.unit("B");
    expect(run(r.cwd)).toEqual(report(plain("A", "2:05"), plain("B", "unknown"), ...emptyTotals));
  });

  it("uses the earliest addition even after removal and re-addition", () => {
    const r = repo();
    r.unit("A");
    r.commit("2026-12-01T09:45:00Z");
    rmSync(path.join(r.cwd, "records/A.json"));
    r.commit("2026-12-01T10:00:00Z");
    r.unit("A");
    r.commit("2026-12-01T11:05:00Z");
    expect(run(r.cwd)).toEqual(single("0:45"));
  });

  it("uses HEAD on a work branch and the first-parent addition after merge on dev", () => {
    const r = repo();
    git(r.cwd, ["switch", "-qc", "work"]);
    r.unit("A");
    r.commit("2026-12-01T09:45:00Z");
    expect(run(r.cwd)).toEqual(single("0:45"));
    git(r.cwd, ["switch", "-q", "dev"]);
    git(r.cwd, ["merge", "--no-ff", "-qm", "merge work", "work"], "2026-12-01T11:05:00Z");
    expect(run(r.cwd)).toEqual(single("2:05"));
  });

  // Only an implementation that reads `-- records/` in one `git log` can fail this without `--no-renames`; the behaviour is the same for both forms.
  it("counts a rename into the record path as an addition", () => {
    const r = repo();
    r.unit("A");
    git(r.cwd, ["add", "-A"]);
    git(r.cwd, ["mv", "records/A.json", "records/old.json"]);
    r.commit("2026-12-01T09:45:00Z");
    git(r.cwd, ["mv", "records/old.json", "records/A.json"]);
    r.commit("2026-12-01T11:05:00Z");
    expect(git(r.cwd, ["diff", "-M", "--name-status", "HEAD^", "HEAD"])).toBe("R100\trecords/old.json\trecords/A.json");
    expect(run(r.cwd)).toEqual(single("2:05"));
  });

  it("does not read the caller's git configuration (`log.follow` would follow a rename)", () => {
    const r = repo();
    r.unit("A");
    git(r.cwd, ["add", "-A"]);
    git(r.cwd, ["mv", "records/A.json", "records/old.json"]);
    r.commit("2026-12-01T09:45:00Z");
    git(r.cwd, ["mv", "records/old.json", "records/A.json"]);
    r.commit("2026-12-01T11:05:00Z");
    const config = path.join(temporary(), "gitconfig");
    writeFileSync(config, "[log]\n\tfollow = true\n");
    vi.stubEnv("GIT_CONFIG_GLOBAL", config);
    vi.stubEnv("GIT_CONFIG_COUNT", "1");
    vi.stubEnv("GIT_CONFIG_KEY_0", "log.follow");
    vi.stubEnv("GIT_CONFIG_VALUE_0", "true");
    expect(run(r.cwd)).toEqual(single("2:05"));
  });

  it("ignores a `log.follow` set in the repository's own configuration", () => {
    const r = repo();
    r.unit("A");
    git(r.cwd, ["add", "-A"]);
    git(r.cwd, ["mv", "records/A.json", "records/old.json"]);
    r.commit("2026-12-01T09:45:00Z");
    git(r.cwd, ["mv", "records/old.json", "records/A.json"]);
    r.commit("2026-12-01T11:05:00Z");
    git(r.cwd, ["config", "log.follow", "true"]);
    expect(run(r.cwd)).toEqual(single("2:05"));
  });

  it("never starts the signature program of the repository's configuration (`log.showSignature`)", () => {
    const r = repo();
    r.unit("A");
    r.commit("2026-12-01T11:05:00Z");
    // Give the adding commit a signature header, so that `git log --show-signature` would verify it with `gpg.program`.
    const text = git(r.cwd, ["cat-file", "commit", "HEAD"]).replace("\n\n", "\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n abc\n -----END PGP SIGNATURE-----\n\n");
    const forged = execFileSync("git", ["hash-object", "-t", "commit", "-w", "--stdin"], { cwd: r.cwd, env, input: text + "\n", encoding: "utf8" }).trim();
    git(r.cwd, ["update-ref", "HEAD", forged]);
    const marker = path.join(temporary(), "ran");
    const program = path.join(temporary(), "gpg");
    writeFileSync(program, `#!/bin/sh\ntouch '${marker}'\nexit 1\n`);
    chmodSync(program, 0o755);
    git(r.cwd, ["config", "log.showSignature", "true"]);
    // Both keys that name the program, so that a git that reads one key or the other starts it.
    git(r.cwd, ["config", "gpg.program", program]);
    git(r.cwd, ["config", "gpg.openpgp.program", program]);
    // The same program is also the `gpg` of the PATH: a `git` that takes no program from a repository's configuration starts that one.
    const searched = `${path.dirname(program)}${path.delimiter}${env.PATH}`;
    vi.stubEnv("PATH", searched);
    // The control call: this `git` (the one the PATH of the run finds), in this repository, must start the program.
    const control = execFileSync("git", ["log", "-1", "--format=%cI", "HEAD"], { cwd: r.cwd, env: { ...env, PATH: searched }, encoding: "utf8", stdio: "pipe" });
    expect(control).toContain("2026-12-01");
    expect(existsSync(marker), "the git of this run did not start the signature program for a signed commit, so this test cannot show that the tool avoids it").toBe(true);
    rmSync(marker);
    expect(run(r.cwd)).toEqual(single("2:05"));
    expect(existsSync(marker)).toBe(false);
  });

  it("reports unknown for every unit in a shallow clone even with both times visible", () => {
    const r = repo();
    r.unit("A");
    r.unit("B");
    r.commit("2026-12-01T11:05:00Z");
    const clone = temporary();
    git(clone, ["clone", "-q", "--depth", "1", pathToFileURL(r.cwd).href, "."]);
    expect(git(clone, ["rev-parse", "--is-shallow-repository"])).toBe("true");
    expect(run(clone)).toEqual(report(plain("A", "unknown"), plain("B", "unknown"), ...emptyTotals));
  });

  it("keeps the report when git log cannot read a parent object", () => {
    const r = repo();
    r.unit("A");
    r.commit("2026-12-01T11:05:00Z");
    const parent = git(r.cwd, ["rev-parse", "HEAD^"]);
    rmSync(path.join(r.cwd, ".git/objects", parent.slice(0, 2), parent.slice(2)));
    expect(() => git(r.cwd, ["log", "--first-parent", "--diff-filter=A", "HEAD", "--", "records/A.json"])).toThrow();
    expect(run(r.cwd)).toEqual(single("unknown"));
  });

  it("ignores the caller's Git directory, work tree and index", () => {
    const r = repo();
    r.unit("A");
    r.commit("2026-12-01T11:05:00Z");
    const other = repo();
    other.unit("B");
    other.commit("2026-12-01T09:45:00Z");
    vi.stubEnv("GIT_DIR", path.join(other.cwd, ".git"));
    vi.stubEnv("GIT_WORK_TREE", other.cwd);
    vi.stubEnv("GIT_INDEX_FILE", path.join(other.cwd, ".git/index"));
    expect(run(r.cwd)).toEqual(single("2:05"));
  });
});
