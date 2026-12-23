import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { filesUnder } from "../files.ts";

const made: string[] = [];
const folder = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "tickets-"));
  made.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("the files under a folder", () => {
  it("tells a file that is there, a file that is absent, and a file that is there but cannot be read", () => {
    const dir = folder();
    writeFileSync(path.join(dir, "a.md"), "text\n");
    mkdirSync(path.join(dir, "folder.md"));
    const files = filesUnder(dir);
    expect(files.read("a.md")).toEqual({ status: "found", text: "text\n" });
    expect(files.read("absent.md")).toEqual({ status: "missing" });
    expect(files.read("folder.md")).toEqual({ status: "failed" });
  });

  it("calls a path through a folder that is not there absent", () => {
    expect(filesUnder(folder()).read("no/such/file.md")).toEqual({ status: "missing" });
  });

  it("does not call a path through a file absent: the file is there, and it cannot be read as a folder", () => {
    const dir = folder();
    writeFileSync(path.join(dir, "a.md"), "text\n");
    expect(filesUnder(dir).read("a.md/b.md")).toEqual({ status: "failed" });
  });
});
