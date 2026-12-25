import { describe, expect, it } from "vitest";
import { SILENT, lint, names } from "./support.ts";

const name = (file: string): string[] => lint("file-name", "export const a = 1;\n", file);

describe("LC-001 the file name is lowercase kebab-case", () => {
  it.each(["src/foo-bar.ts", "src/index.ts", "src/commands.table.ts", "tools/arch/src/eslint.cautions.config.mjs", "src/foo.test.ts", "src/foo.type-control.ts", "src/st114-record-rounds.test.ts", "src/x.mts", "src/foo.bar-baz.ts"])("is silent for %s (control)", (file) => {
    expect(name(file)).toEqual(SILENT);
  });

  it.each(["src/FooBar.ts", "src/fooBar.ts", "src/foo_bar.ts", "src/Foo.ts", "src/foo bar.ts", "src/foo.Bar.ts", "src/foo.bar_baz.ts", "src/foo.TS", "src/foo.bar.tS", "src/foo.m_ts"])("is an error for %s, and names the file", (file) => {
    expect(names(name(file), file.slice(file.lastIndexOf("/") + 1))).toBe(true);
  });

  it("does not judge the folders of the path (control)", () => {
    expect(name("src/Some_Folder/foo-bar.ts")).toEqual(SILENT);
  });
});

describe("LC-002 a name that ends in a word that only splits", () => {
  it.each(["parts", "rest", "misc", "utils", "helpers", "common"])("is an error for foo-%s.ts, and also with a test part", (word) => {
    expect(names(name(`src/foo-${word}.ts`), `foo-${word}.ts`)).toBe(true);
    expect(names(name(`src/foo-${word}.test.ts`), `foo-${word}.test.ts`)).toBe(true);
  });

  it("is silent when the word is in the middle of the name (control)", () => {
    expect(name("src/foo-rest-api.ts")).toEqual(SILENT);
  });
});

describe("LC-003 a name that ends in a number", () => {
  it.each(["src/foo2.ts", "src/foo-2.ts", "src/foo-12.test.ts", "src/404.ts"])("is an error for %s", (file) => {
    expect(names(name(file), file.slice(file.lastIndexOf("/") + 1))).toBe(true);
  });

  it.each(["src/st114-record.ts", "src/s0-1b.ts", "src/sha1.ts", "src/sha256.ts", "src/sha512.ts", "src/hash-sha256.test.ts", "src/utf8.ts", "src/base64.ts"])("is silent for %s (control: a digit inside, a segment that ends in a letter, a word of the closed list)", (file) => {
    expect(name(file)).toEqual(SILENT);
  });

  it("is an error for a letter followed by a digit that is not a word of the list", () => {
    expect(names(name("src/x64a2.ts"), "x64a2.ts")).toBe(true);
  });
});

describe("LC-004 no exemption for the kind of file", () => {
  it.each(["src/foo_bar.schema.ts", "src/Foo.config.mjs", "src/foo2.table.ts", "src/utils.test.ts"])("is an error for %s", (file) => {
    expect(names(name(file), file.slice(file.lastIndexOf("/") + 1))).toBe(true);
  });

  it.each(["src/foo-bar.schema.ts", "src/foo-bar.config.mjs", "src/index.ts"])("is silent for %s (control)", (file) => {
    expect(name(file)).toEqual(SILENT);
  });
});

describe("LC-005 a name that is only a word that gathers leftovers", () => {
  it("is silent when the word is only a part of a longer name (control)", () => {
    expect(name("src/common-name.ts")).toEqual(SILENT);
    expect(name("src/utils-for-tests.ts")).toEqual(SILENT);
  });

  it.each(["utils", "helpers", "common", "misc"])("is an error for %s.ts, with or without a test part", (word) => {
    expect(names(name(`src/${word}.ts`), `${word}.ts`)).toBe(true);
    expect(names(name(`src/${word}.test.ts`), `${word}.test.ts`)).toBe(true);
  });
});
