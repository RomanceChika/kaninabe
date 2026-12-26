import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { carriedFiles, literal } from "../carried.ts";

type Part = { from: string; to: string };
let root = "";

const put = (file: string, text: string, mode = 0o644): void => {
  const full = path.join(root, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, text);
  chmodSync(full, mode);
};
const table = (moves: { id: string; parts: Part[] }[]): void => put("tools/gate/fixtures/carry-moves.json", JSON.stringify({ rule: "r", moves }));
const one = (parts: Part[]): void => table([{ id: "KR-T", parts }]);
const tree: Part = { from: "framework/x", to: "packages/x" };
const BODY = "export const a = 1 as number;\n";

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "arch-carried-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("carriedFiles: the destination files that the lint does not read (ST-144)", () => {
  it("names a destination file that is byte-equal to its source, with the same mode, under a part that is a tree", () => {
    one([tree]);
    put("framework/x/src/a.ts", BODY);
    put("packages/x/src/a.ts", BODY);
    expect(carriedFiles(root)).toEqual(["packages/x/src/a.ts"]);
  });

  it("names the file of a part whose `to` and `from` are files", () => {
    one([{ from: "framework/f.mts", to: "tools/f/f.mts" }]);
    put("framework/f.mts", BODY);
    put("tools/f/f.mts", BODY);
    expect(carriedFiles(root)).toEqual(["tools/f/f.mts"]);
  });

  it("keeps the equal files and drops the others of the same tree (control)", () => {
    one([tree]);
    put("framework/x/a.ts", BODY);
    put("packages/x/a.ts", BODY);
    put("framework/x/b.ts", BODY);
    put("packages/x/b.ts", `${BODY}// one more\n`);
    expect(carriedFiles(root)).toEqual(["packages/x/a.ts"]);
  });

  it("does not name a file that differs by one byte", () => {
    one([tree]);
    put("framework/x/a.ts", BODY);
    put("packages/x/a.ts", BODY.replace("1", "2"));
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name a file whose mode differs only in the executable bit", () => {
    one([tree]);
    put("framework/x/a.ts", BODY, 0o755);
    put("packages/x/a.ts", BODY, 0o644);
    expect(carriedFiles(root)).toEqual([]);
    put("packages/x/a.ts", BODY, 0o755);
    expect(carriedFiles(root)).toEqual(["packages/x/a.ts"]);
  });

  it("does not name a file that has no source (a destination file with no counterpart, or a missing source)", () => {
    one([tree]);
    put("framework/x/a.ts", BODY);
    put("packages/x/extra.ts", BODY);
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name a file when the source tree is not there at all", () => {
    one([tree]);
    put("packages/x/a.ts", BODY);
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name a symlink at the destination, or a file whose source is a symlink", () => {
    one([tree]);
    put("framework/x/a.ts", BODY);
    put("framework/x/b.ts", BODY);
    put("framework/real.ts", BODY);
    mkdirSync(path.join(root, "packages/x"), { recursive: true });
    symlinkSync(path.join(root, "framework/x/a.ts"), path.join(root, "packages/x/a.ts"));
    symlinkSync(path.join(root, "framework/real.ts"), path.join(root, "framework/x/c.ts"));
    put("packages/x/c.ts", BODY);
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name a file under a symlinked destination directory", () => {
    one([tree]);
    put("framework/x/a.ts", BODY);
    put("elsewhere/a.ts", BODY);
    mkdirSync(path.join(root, "packages"), { recursive: true });
    symlinkSync(path.join(root, "elsewhere"), path.join(root, "packages/x"));
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name a file that two parts reach (the correspondence is not one)", () => {
    table([
      { id: "KR-A", parts: [{ from: "framework/x", to: "packages/x" }] },
      { id: "KR-B", parts: [{ from: "framework/y", to: "packages/x/sub" }] },
    ]);
    put("framework/x/sub/a.ts", BODY);
    put("packages/x/sub/a.ts", BODY);
    put("framework/y/a.ts", BODY);
    put("packages/x/ok.ts", BODY);
    put("framework/x/ok.ts", BODY);
    expect(carriedFiles(root)).toEqual(["packages/x/ok.ts"]);
  });

  it("does not name a file that two parts with the same `to` reach", () => {
    table([
      { id: "KR-A", parts: [{ from: "framework/x", to: "packages/x" }] },
      { id: "KR-B", parts: [{ from: "framework/y", to: "packages/x" }] },
    ]);
    put("framework/x/a.ts", BODY);
    put("framework/y/a.ts", BODY);
    put("packages/x/a.ts", BODY);
    expect(carriedFiles(root)).toEqual([]);
  });

  it("names nothing for a path that is not in the table, and nothing once the row is gone", () => {
    one([tree]);
    put("framework/x/a.ts", BODY);
    put("packages/x/a.ts", BODY);
    put("packages/other/a.ts", BODY);
    put("framework/other/a.ts", BODY);
    expect(carriedFiles(root)).toEqual(["packages/x/a.ts"]);
    one([{ from: "framework/other", to: "packages/other" }]);
    expect(carriedFiles(root)).toEqual(["packages/other/a.ts"]);
  });

  it("reads nothing when the table cannot be read: absent, not JSON, or of another shape", () => {
    put("framework/x/a.ts", BODY);
    put("packages/x/a.ts", BODY);
    expect(carriedFiles(root)).toEqual([]);
    put("tools/gate/fixtures/carry-moves.json", "{ not json");
    expect(carriedFiles(root)).toEqual([]);
    put("tools/gate/fixtures/carry-moves.json", JSON.stringify({ rule: "r", moves: [{ id: "K", parts: [{ from: "framework/x" }] }] }));
    expect(carriedFiles(root)).toEqual([]);
    put("tools/gate/fixtures/carry-moves.json", JSON.stringify({ rule: "r", moves: [{ id: "K", parts: [{ from: "framework/x", to: "packages/x", extra: 1 }] }] }));
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name the skeleton files of a destination whose content differs from the source (the tree as it is, built in a temporary directory)", () => {
    one([{ from: "framework/adapters/postgrest", to: "packages/adapters/postgrest" }]);
    put("framework/adapters/postgrest/src/index.ts", BODY);
    put("packages/adapters/postgrest/src/index.ts", "export {};\n");
    put("framework/adapters/postgrest/tsconfig.json", '{ "extends": "../../tsconfig.json" }\n');
    put("packages/adapters/postgrest/tsconfig.json", "{}\n");
    const named = carriedFiles(root);
    expect(named).not.toContain("packages/adapters/postgrest/src/index.ts");
    expect(named).not.toContain("packages/adapters/postgrest/tsconfig.json");
  });

  it("does not name a file that two parts with the same `to` reach when one source is equal and the other differs", () => {
    table([
      { id: "KR-A", parts: [{ from: "framework/x", to: "packages/x" }] },
      { id: "KR-B", parts: [{ from: "framework/y", to: "packages/x" }] },
    ]);
    put("framework/x/a.ts", BODY);
    put("framework/y/a.ts", `${BODY}// other\n`);
    put("packages/x/a.ts", BODY);
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name a file that two parts with the same `to` reach when the other source is missing", () => {
    table([
      { id: "KR-A", parts: [{ from: "framework/x", to: "packages/x" }] },
      { id: "KR-B", parts: [{ from: "framework/y", to: "packages/x" }] },
    ]);
    put("framework/x/a.ts", BODY);
    put("packages/x/a.ts", BODY);
    expect(carriedFiles(root)).toEqual([]);
  });

  it("reads nothing when a correct part is listed beside a part of another shape (no `to`): the whole table is unreadable", () => {
    put(
      "tools/gate/fixtures/carry-moves.json",
      JSON.stringify({ rule: "r", moves: [{ id: "KR-A", parts: [tree] }, { id: "KR-B", parts: [{ from: "framework/y" }] }] }),
    );
    put("framework/x/a.ts", BODY);
    put("packages/x/a.ts", BODY);
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name files that differ only in bytes that are not valid UTF-8", () => {
    one([tree]);
    put("framework/x/a.bin", "");
    put("packages/x/a.bin", "");
    writeFileSync(path.join(root, "framework/x/a.bin"), Buffer.from([0xff]));
    writeFileSync(path.join(root, "packages/x/a.bin"), Buffer.from([0xfe]));
    expect(carriedFiles(root)).toEqual([]);
  });

  it("does not name, and does not throw for, a part whose source is a directory and whose destination is a file", () => {
    one([{ from: "framework/d", to: "tools/f.mts" }]);
    put("framework/d/f.mts", BODY);
    put("tools/f.mts", BODY);
    expect(carriedFiles(root)).toEqual([]);
  });
});

describe("a carried file as a glob", () => {
  it("names only itself: a plain path stays, and every other character is escaped", () => {
    expect(literal("packages/a-b/src/c_1.ts")).toBe("packages/a-b/src/c_1.ts");
    expect(literal("packages/[id]/a (*).ts")).toBe("packages/\\[id\\]/a\\ \\(\\*\\).ts");
  });
});
