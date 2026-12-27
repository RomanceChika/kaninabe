import { describe, expect, it } from "vitest";
import { SILENT, lint, names } from "./support.ts";

const TREE = ["docs/rules/process/standard.md", "compiler/spec/src/index.ts", "tools/gate/src/main.ts", "arch/v3/interfaces.md"];
const doc = (text: string): string[] => lint("doc-path-exists", `// ${text}\nexport const a = 1;\n`, "src/example.ts", [{ tree: TREE }]);

describe("LC-021 a path of a comment must exist", () => {
  it.each(["docs/rules/process/standard.md", "compiler/spec/src/index.ts", "arch/v3/interfaces.md"])("is silent for the file %s (control)", (path) => {
    expect(doc(`see ${path}`)).toEqual(SILENT);
  });

  it("is silent for a folder that holds a file, with or without the last / (control)", () => {
    expect(doc("see tools/gate/")).toEqual(SILENT);
    expect(doc("see tools/gate")).toEqual(SILENT);
  });

  it.each(["docs/rules/process/missing.md", "compiler/nothing/src/index.ts", "tools/gat", "packages/contract/src/index.ts", "conformance/x.ts"])("is an error for %s, and names it", (path) => {
    expect(names(doc(`see ${path}`), path)).toBe(true);
  });

  it("gives one finding for each missing path of a comment", () => {
    expect(doc("see docs/a.md and docs/b.md").length).toBe(2);
  });
});

describe("LC-021 only a token that starts as a path is judged", () => {
  const inside = (text: string): string[] => lint("doc-path-exists", `// ${text}\nexport const a = 1;\n`, "src/example.ts", [{ tree: [...TREE, "legacy/spec-tools/x.md", "legacy/docs/y.md"] }]);

  it("is silent for a path that is cut out of the middle of a longer path that exists (control)", () => {
    expect(inside("see legacy/spec-tools/x.md and legacy/docs/y.md")).toEqual(SILENT);
  });

  it("is silent for the name of a package (control)", () => {
    expect(inside("see @tools/lint and @arch/x")).toEqual(SILENT);
  });

  it("is silent for a token that starts with ./ or ../ (control)", () => {
    expect(inside("see ./docs/missing.md and ../docs/missing.md")).toEqual(SILENT);
  });
});

describe("LC-021 a character outside ASCII is part of the path", () => {
  const LETTERS = ["docs/rules/名前.md", "docs/é.md", "docs/a/😀.md"];
  const wide = (text: string): string[] => lint("doc-path-exists", `// ${text}\nexport const a = 1;\n`, "src/example.ts", [{ tree: [...TREE, ...LETTERS] }]);

  it.each(["docs/rules/無い.md", "docs/rules/process/ö.md", "docs/😁.md", "docs/rules/process/standard.mdの", "docs/rules/\u200b", "docs/a「b」c.md"])("names the whole of %s, whose start is a folder of the tree", (path) => {
    expect(names(wide(`see ${path} here`), `${path}: `)).toBe(true);
  });
  it.each(LETTERS)("LC-021 control: is silent for %s, which the tree has", (path) => {
    expect(wide(`see ${path} here`)).toEqual(SILENT);
  });
  it.each(["“", "「", "は", "é", "—"])("judges a path right after %s, which does not make it the middle of a longer one", (before) => {
    expect(names(wide(`see ${before}docs/missing.md`), "docs/missing.md: ")).toBe(true);
    expect(wide(`see ${before}docs/rules/名前.md`)).toEqual(SILENT);
  });
  it.each(["\u3000", "\u00a0"])("LC-021 control: a space outside ASCII ends the path (%j)", (space) => {
    expect(wide(`see docs/rules/名前.md${space}here`)).toEqual(SILENT);
    expect(names(wide(`see docs/rules/無い.md${space}here`), "docs/rules/無い.md: ")).toBe(true);
  });
  it.each([..."。、」”…）—–’»！？：；・‥『』〉】〜", "。」", ".”", "”."])("LC-022 does not take the mark %s that ends a sentence as part of the path", (mark) => {
    expect(wide(`see docs/rules/名前.md${mark}`)).toEqual(SILENT);
    expect(names(wide(`see docs/rules/無い.md${mark}`), "docs/rules/無い.md: ")).toBe(true);
  });
});

describe("LC-022 and LC-023 the end of the token", () => {
  it.each([".", ",", ";", ":", ")"])("does not take the mark %s that ends a sentence as part of the path", (mark) => {
    expect(doc(`(see tools/gate/src/main.ts${mark}`)).toEqual(SILENT);
  });

  it("does not judge a token inside a URL (control)", () => {
    expect(doc("see https://example.com/docs/missing.md")).toEqual(SILENT);
  });
});

describe("LC-021 the form of the comment", () => {
  it("judges a path in a block comment and in a JSDoc comment", () => {
    expect(names(lint("doc-path-exists", "/* see docs/missing.md */\nexport const a = 1;\n", "src/example.ts", [{ tree: TREE }]), "docs/missing.md")).toBe(true);
    expect(names(lint("doc-path-exists", "/**\n * see docs/missing.md\n */\nexport const a = 1;\n", "src/example.ts", [{ tree: TREE }]), "docs/missing.md")).toBe(true);
  });
});

describe("LC-023 a URL and a path in one comment", () => {
  it("judges the path and not the URL", () => {
    expect(doc("see https://example.com/docs/a.md and docs/b.md")).toHaveLength(1);
    expect(names(doc("see https://example.com/docs/a.md and docs/b.md"), "docs/b.md")).toBe(true);
  });
});

describe("LC-020 the option", () => {
  const source = "// see docs/rules/process/standard.md\nexport const a = 1;\n";

  it("refuses to run without the option, with a list that is not strings, and with an unknown key", () => {
    expect(() => lint("doc-path-exists", source)).toThrow();
    expect(() => lint("doc-path-exists", source, "src/example.ts", [{ tree: [1] }])).toThrow();
    expect(() => lint("doc-path-exists", source, "src/example.ts", [{}])).toThrow();
    expect(() => lint("doc-path-exists", source, "src/example.ts", [{ tree: TREE, extra: true }])).toThrow();
  });

  it("runs with an empty tree and then names the path (control)", () => {
    expect(names(lint("doc-path-exists", source, "src/example.ts", [{ tree: [] }]), "docs/rules/process/standard.md")).toBe(true);
  });
});
