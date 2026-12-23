import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { designHashFindings } from "../design-hash.ts";

const LIST = "arch/v3/design-files.sha256";
const sha = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");
const files = { "arch/v3/a.json": '{"a":1}\n', "arch/v3/b.md": "# b ひとつ\n" };
const paths = Object.keys(files);
const line = (name: string, text: string): string => `${sha(text)}  ${name}`;
const right = `${line("a.json", files["arch/v3/a.json"])}\n${line("b.md", files["arch/v3/b.md"])}\n`;
const run = (list: string | undefined, tracked: readonly string[] = paths, base: Record<string, string> = files) =>
  designHashFindings(list === undefined ? base : { ...base, [LIST]: list }, [...tracked, ...(list === undefined ? [] : [LIST])]);
/** The messages of the findings; every finding is of the check `design-hash` and names the list. */
const messages = (list: string, tracked?: readonly string[], base?: Record<string, string>): string[] => {
  const found = run(list, tracked, base);
  expect(found.map((f) => [f.check, f.path])).toEqual(found.map(() => ["design-hash", LIST]));
  return found.map((f) => f.message);
};

describe("design hash", () => {
  it("says nothing when every line is the sha256 of its file", () => {
    expect(run(right)).toEqual([]);
  });

  it("says nothing when the list is not in the snapshot", () => {
    expect(run(undefined)).toEqual([]);
  });

  it("reads a list without a final line feed", () => {
    expect(run(right.trimEnd())).toEqual([]);
  });

  it("names the list and the file when a hash is not the sha256 of the file", () => {
    const found = run(`${line("a.json", "other")}\n${line("b.md", files["arch/v3/b.md"])}\n`);
    expect(found).toEqual([{ check: "design-hash", path: LIST, message: "a.json has another sha256 than the list says" }]);
  });

  it("is red on each line that is wrong, not on the first or the last only", () => {
    const found = run(`${line("a.json", "other")}\n${line("b.md", "other")}\n`);
    expect(found.map((f) => f.message)).toEqual(["a.json has another sha256 than the list says", "b.md has another sha256 than the list says"]);
  });

  it("is red on a line that is not a hash, two spaces and a file name", () => {
    for (const bad of ["", "abc  a.json", `${sha("x")} a.json`, `${sha("x").toUpperCase()}  a.json`, `${sha("x")}  `, `${sha("x")}  a.json `, `0${sha("x")}  a.json`, `${sha("x")} *a.json`]) {
      expect(messages(`${right}${bad}\n`)).toEqual([`line 3 is not "<64 hex digits>  <file name>"`]);
    }
  });

  it("is red on a file name that is a path or goes up", () => {
    const base = { ...files, "arch/v3/sub/x.json": "{}\n", "arch/v3/a..b": "x\n" };
    const tracked = Object.keys(base);
    expect(messages(`${line("sub/x.json", "{}\n")}\n`, tracked, base)).toEqual(["sub/x.json is a path, not a file name of arch/v3"]);
    expect(messages(`${line("../x", "x")}\n`, tracked, base)).toEqual(["../x is a path, not a file name of arch/v3"]);
    expect(messages(`${line("a..b", "x\n")}\n`, tracked, base)).toEqual(["a..b is a path, not a file name of arch/v3"]);
  });

  it("is red on a file that is not tracked, whatever its hash", () => {
    expect(messages(`${right}${line("c.json", "c")}\n`)).toEqual(["c.json is not a tracked file of arch/v3"]);
    expect(messages(right, ["arch/v3/a.json"])).toEqual(["b.md is not a tracked file of arch/v3"]);
    expect(messages(right, paths, { "arch/v3/a.json": files["arch/v3/a.json"] })).toEqual(["b.md is not a tracked file of arch/v3"]);
  });

  it("is red on a file whose text holds U+FFFD, whatever the list says, and says so before it judges the hash", () => {
    const broken = { "arch/v3/a.json": '{"a":"\uFFFD"}\n', "arch/v3/b.md": "# \uFFFD\n" };
    const red = (name: string): string => `${name} holds U+FFFD or bytes that are not UTF-8, so its sha256 cannot be checked from the snapshot`;
    const lists = [`${line("a.json", broken["arch/v3/a.json"])}\n${line("b.md", broken["arch/v3/b.md"])}\n`, `${line("a.json", "other")}\n${line("b.md", "other")}\n`];
    for (const list of lists) expect(messages(list, paths, broken)).toEqual([red("a.json"), red("b.md")]);
  });

  it("is red on a file that is named twice, once", () => {
    expect(messages(`${right}${line("a.json", files["arch/v3/a.json"])}\n`)).toEqual(["a.json is named twice"]);
  });

  it("is red on a list that has no line", () => {
    expect(messages("")).toEqual(['line 1 is not "<64 hex digits>  <file name>"']);
  });
});
