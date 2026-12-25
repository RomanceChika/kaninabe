import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { main } from "../main.ts";
import type { Io } from "../main.ts";

const root = fileURLToPath(new URL("../../../../", import.meta.url)).replace(/\/$/, "");

/** The real files of the repository (those that git knows, tracked or not), and what `main` writes. */
const verdict = (argv: readonly string[]) => {
  const seen = { out: "" };
  const io: Io = {
    read: (path) => readFileSync(path, "utf8"),
    files: (dir) => execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: dir, encoding: "utf8" }).split("\n").filter((path) => path !== ""),
    has: (tree, relative) => existsSync(`${tree}/${relative}`),
    out: (text) => void (seen.out += text),
    err: () => undefined,
  };
  return { code: main(argv, io), last: seen.out.split("\n").filter((line) => line !== "").at(-1) };
};

describe("the real tree of this repository", () => {
  it("has a test and a control for each promise of each module", () => {
    expect(verdict([`${root}/arch/v3/module-tree.json`, root])).toEqual({ code: 0, last: "promises: green" });
  });

  it("has no note of the legacy kind that points to a file that is not there", () => {
    expect(verdict(["notes", root])).toEqual({ code: 0, last: "promises: green" });
  });

  it("reads the real bindings.yaml (it may be red for the playbooks, but it is not a case of no verdict)", () => {
    expect(verdict(["playbooks", `${root}/bindings.yaml`, `${root}/docs/rules/process/common/playbooks`]).code).not.toBe(2);
  });
});
