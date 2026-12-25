import { describe, expect, it } from "vitest";
import { SILENT, lint, names } from "./support.ts";

const comment = (text: string, file?: string): string[] => lint("no-history-comment", `// ${text}\nexport const a = 1;\n`, file);
const block = (text: string): string[] => lint("no-history-comment", `/* ${text} */\nexport const a = 1;\n`);

describe("LC-010 a history marker in a comment", () => {
  it.each(["added on 2026-12-24", "at 2026-12-24T23:40Z", "see PR 12", "see #34", "TODO later", "FIXME now", "HACK here", "previously a list", "formerly a list", "it used to be a list", "no longer a list", "todo lower case", "Fixme upper case"])("is an error for: %s", (text) => {
    expect(comment(text).length).toBe(1);
    expect(block(text).length).toBe(1);
  });

  it("names the marker in the message", () => {
    expect(names(comment("added on 2026-12-24"), "2026-12-24")).toBe(true);
    expect(names(comment("see PR 12"), "PR 12")).toBe(true);
  });

  it.each(["a list around the record", "the background", "the ground of the row", "the reviewer", "a sort of order", "after review", "in round 2", "the review record", "a round trip"])("is silent for: %s (control: whole words only, and `review` and `round` are not markers)", (text) => {
    expect(comment(text)).toEqual(SILENT);
  });
});

describe("LC-010 the form of the comment", () => {
  it.each(["added on 2026-12-24", "see PR 12", "see #34", "TODO later", "no longer a list"])("is an error in a block comment and in a JSDoc comment for: %s", (text) => {
    expect(block(text).length).toBe(1);
    expect(lint("no-history-comment", `/**\n * ${text}\n */\nexport const a = 1;\n`).length).toBe(1);
  });

  it("names the other marks too", () => {
    expect(names(comment("see #34"), "#34")).toBe(true);
    expect(names(comment("no longer a list"), "no longer")).toBe(true);
    expect(names(comment("TODO later"), "TODO")).toBe(true);
  });
});

describe("LC-011 only comments are judged", () => {
  it("is silent for the markers in a string, a template and an identifier (control)", () => {
    expect(lint("no-history-comment", 'export const a = "TODO 2026-12-24 PR 12";\nexport const b = `review round #3`;\nexport const todo = 1;\n')).toEqual(SILENT);
  });
});

describe("LC-012 an ignore directive of a tool", () => {
  it("is silent for a comment that only names the tool (control)", () => {
    expect(comment("the eslint configuration is generated")).toEqual(SILENT);
  });

  it.each(["eslint-disable-next-line no-console", "@ts-ignore", "@ts-nocheck", "istanbul ignore next", "c8 ignore next", "v8 ignore next", "prettier-ignore", "biome-ignore lint: x", "jscpd:ignore-start", "node:coverage ignore next", "c8  ignore next", "v8   ignore next", "istanbul  ignore next", "@TS-NOCHECK"])("is an error for: %s, also in a block comment and in a JSDoc comment", (text) => {
    expect(comment(text).length).toBe(1);
    expect(block(text).length).toBe(1);
    expect(lint("no-history-comment", `/**\n * ${text}\n */\nexport const a = 1;\n`).length).toBe(1);
  });
});

describe("LC-013 @ts-expect-error", () => {
  it("is an error in a block comment, and silent in one of a .type-control file (control)", () => {
    expect(lint("no-history-comment", "/* @ts-expect-error x */\nexport const a = 1;\n").length).toBe(1);
    expect(lint("no-history-comment", "/* @ts-expect-error x */\nexport const a = 1;\n", "src/a.type-control.ts")).toEqual(SILENT);
  });

  it("is an error in an ordinary file", () => {
    expect(comment("@ts-expect-error the type is wrong", "src/foo.ts").length).toBe(1);
  });

  it("is judged by the name of the file and not by a folder of its path", () => {
    expect(comment("@ts-expect-error the type is wrong", "src/a.type-control.d/foo.ts").length).toBe(1);
  });

  it("is silent in a file with the part .type-control (control)", () => {
    expect(comment("@ts-expect-error the type is wrong", "src/foo.type-control.ts")).toEqual(SILENT);
  });
});

describe("LC-014 a block of comment lines above 10 lines", () => {
  const lines = (count: number): string => Array.from({ length: count }, (_, index) => `// line ${index}`).join("\n");
  const blockOf = (count: number): string => `/*\n${Array.from({ length: count - 2 }, (_, index) => ` * line ${index}`).join("\n")}\n */`;

  it("is an error for 11 consecutive // lines and for a /* */ comment of 11 lines", () => {
    expect(lint("no-history-comment", `${lines(11)}\nexport const a = 1;\n`).length).toBe(1);
    expect(lint("no-history-comment", `${blockOf(11)}\nexport const a = 1;\n`).length).toBe(1);
  });

  it("is silent for 10 lines of either form (control)", () => {
    expect(lint("no-history-comment", `${lines(10)}\nexport const a = 1;\n`)).toEqual(SILENT);
    expect(lint("no-history-comment", `${blockOf(10)}\nexport const a = 1;\n`)).toEqual(SILENT);
  });

  it("is silent for 11 comments that trail code on their own lines (control)", () => {
    const trailing = Array.from({ length: 11 }, (_, index) => `export const a${index} = ${index}; // note`).join("\n");
    expect(lint("no-history-comment", `${trailing}\n`)).toEqual(SILENT);
  });

  it("is silent for two runs of 6 lines that a blank line separates (control)", () => {
    expect(lint("no-history-comment", `${lines(6)}\n\n${lines(6)}\nexport const a = 1;\n`)).toEqual(SILENT);
  });

  it("is silent for two blocks of 6 lines that code separates (control)", () => {
    expect(lint("no-history-comment", `${lines(6)}\nexport const a = 1;\n${lines(6)}\nexport const b = 2;\n`)).toEqual(SILENT);
  });
});
