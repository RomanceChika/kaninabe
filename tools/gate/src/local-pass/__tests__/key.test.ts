import { chmodSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { keyOf, keyOfListing } from "../key.ts";
import { REASONS } from "../../collect/reasons.ts";
import { BASE_FILES, expectedKey, localOf, repos } from "./support.ts";
import type { Repo } from "./support.ts";

const make = repos();
const keyAt = (repo: Repo, sha: string): string => keyOf(localOf(repo).sys, sha);
const start = (): { repo: Repo; first: string } => {
  const repo = make();
  return { repo, first: repo.commit({ ...BASE_FILES, "records/one.json": "{}\n", "recordsX": "a\n", "docs/records/k": "a\n", "src/a.ts": "a\n" }, "first") };
};

describe("the key of a tree (ST-26, 4.5)", () => {
  it("is the sha256 of the recursive listing with the object ids under records/ zeroed", () => {
    const { repo, first } = start();
    expect(keyAt(repo, first)).toBe(expectedKey(repo, first));
    expect(keyAt(repo, first)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("a commit that changes only the content of a file under records/ keeps the key", () => {
    const { repo, first } = start();
    const next = repo.commit({ "records/one.json": '{"a":1}\n' }, "content");
    expect(keyAt(repo, next)).toBe(keyAt(repo, first));
  });
  it("adding a file under records/ changes it", () => {
    const { repo, first } = start();
    expect(keyAt(repo, repo.commit({ "records/two.json": "{}\n" }, "add"))).not.toBe(keyAt(repo, first));
  });
  it("removing a file under records/ changes it", () => {
    const { repo, first } = start();
    expect(keyAt(repo, repo.commit({ "records/one.json": null }, "remove"))).not.toBe(keyAt(repo, first));
  });
  it("renaming a file under records/ changes it", () => {
    const { repo, first } = start();
    repo.git("mv", "records/one.json", "records/two.json");
    repo.git("commit", "-q", "-m", "rename");
    expect(keyAt(repo, repo.git("rev-parse", "HEAD"))).not.toBe(keyAt(repo, first));
  });
  it("changing the mode of a file under records/ changes it", () => {
    const { repo, first } = start();
    chmodSync(path.join(repo.dir, "records/one.json"), 0o755);
    repo.git("update-index", "--chmod=+x", "records/one.json");
    repo.git("commit", "-q", "-m", "mode");
    expect(keyAt(repo, repo.git("rev-parse", "HEAD"))).not.toBe(keyAt(repo, first));
  });
  it("changing any other path changes it", () => {
    const { repo, first } = start();
    expect(keyAt(repo, repo.commit({ "src/a.ts": "b\n" }, "other"))).not.toBe(keyAt(repo, first));
  });
  it("a file recordsX and a file docs/records/k change it when their content changes", () => {
    const { repo, first } = start();
    const second = repo.commit({ recordsX: "b\n" }, "x");
    expect(keyAt(repo, second)).not.toBe(keyAt(repo, first));
    expect(keyAt(repo, repo.commit({ "docs/records/k": "b\n" }, "k"))).not.toBe(keyAt(repo, second));
  });
  it("a listing that is not in the form stops, git could not be read", () => {
    for (const bad of ["garbage", "100644 blob abc\tx\0", "100644 blob " + "a".repeat(40) + "\tx", "100644 blob " + "a".repeat(40) + " x\0"]) {
      expect(() => keyOfListing(Buffer.from(bad))).toThrow(REASONS.gitRead);
    }
  });
  it("an empty listing is the key of the empty text", () => {
    expect(keyOfListing(Buffer.alloc(0))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
});
