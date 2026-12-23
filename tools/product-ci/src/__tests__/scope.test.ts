import { mkdirSync, symlinkSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fixture, productMd, rootLines, run, temporary, tree } from "./support.ts";
import type { Run } from "./support.ts";

const ALL = ["verify", "fresh", "typecheck", "lint", "unit"];
const lines = (...checks: string[]): string => checks.map((check) => `${check}\n`).join("");
const answer = (...checks: string[]): Run => ({ code: 0, out: lines(...checks), err: "" });
const stops = (result: Run): void => {
  expect(result.code).toBe(2);
  expect(result.out).toBe("");
  expect(result.err).toMatch(/^product-ci: .+\n$/);
};

/** The product that has the shape of this tree: `generated` is inside `app`. */
const product = fixture("docs-only");
const classify = (...paths: string[]): Run => run("classify", product, ...paths);

describe("a change that needs fewer than all five checks is one of three shapes", () => {
  it("(c) a change of a document outside every root needs no check", () => {
    expect(classify("README.md")).toEqual(answer());
    expect(classify("docs/rules/process/common/development-flow.md", "AGENTS.md", "docs/handoffs/ST-1.md")).toEqual(answer());
    expect(classify("a/b/c.md", ".md")).toEqual(answer());
  });

  it("(c) control: the same words are not a document when the name does not end with .md", () => {
    for (const other of ["notes.md.txt", "docs/a.MD", "docs/readme", "docs/a.md/b.txt", "docs/a.mdx"]) expect(classify(other), other).toEqual(answer(...ALL));
  });

  it("(c) a `product.md` in the product root needs all five, and one that is not in the root needs none", () => {
    expect(classify("product.md")).toEqual(answer(...ALL));
    expect(classify("README.md", "product.md")).toEqual(answer(...ALL));
    expect(classify("docs/product.md", "sub/product.md")).toEqual(answer());
  });

  it("(a) a change of the specs needs verify and the freshness check, whatever the file is", () => {
    expect(classify("docs/specs/actions/a.action_spec.md")).toEqual(answer("verify", "fresh"));
    expect(classify("docs/specs/x.yaml", "docs/specs/deep/er/y.json")).toEqual(answer("verify", "fresh"));
    expect(classify("docs/specs")).toEqual(answer("verify", "fresh"));
  });

  it("(b) a change of the implementation needs the type check, lint and unit test", () => {
    expect(classify("app/src/x.ts")).toEqual(answer("typecheck", "lint", "unit"));
    expect(classify("app/README.md", "app/package.json")).toEqual(answer("typecheck", "lint", "unit"));
    expect(classify("app")).toEqual(answer("typecheck", "lint", "unit"));
  });

  it("is the union of the checks that the paths need, in one order, once each", () => {
    expect(classify("app/src/x.ts", "docs/specs/a.yaml", "README.md")).toEqual(answer("verify", "fresh", "typecheck", "lint", "unit"));
    expect(classify("docs/specs/a.yaml", "docs/specs/a.yaml", "docs/specs/b.yaml")).toEqual(answer("verify", "fresh"));
    expect(classify("docs/specs/a.yaml", "app/x.ts")).toEqual(classify("app/x.ts", "docs/specs/a.yaml"));
  });
});

describe("a path that is in none of the three shapes needs all five", () => {
  it.each([
    ["a script", "scripts/run.sh"],
    ["a file of the root of the product", "package.json"],
    ["a record", "records/ST-1.json"],
    ["a workflow", ".github/workflows/ci.yml"],
    ["the migrations root (a root, but not specs or app)", "supabase/migrations/001.sql"],
    ["the book root, though it is a document", "docs/book/index.md"],
    ["the framework mount", "kaninabe/scripts/x.sh"],
    ["a name that only starts like the specs root", "docs/specsx/a.yaml"],
    ["a name that only starts like the app root", "app2/x.ts"],
    ["a name of another case", "App/x.ts"],
    ["a name that begins with a dash", "-x"],
  ])("%s", (_name, changed) => {
    expect(classify(changed)).toEqual(answer(...ALL));
  });

  it("needs all five when one path of the list is such a path, whatever the others are", () => {
    expect(classify("README.md", "scripts/run.sh")).toEqual(answer(...ALL));
    expect(classify("docs/specs/a.yaml", "scripts/run.sh")).toEqual(answer(...ALL));
    expect(classify("app/x.ts", "scripts/run.sh")).toEqual(answer(...ALL));
    expect(classify("scripts/run.sh", "README.md")).toEqual(answer(...ALL));
  });

  it("needs all five for a path in `generated`, which is inside `app` and so in two roots", () => {
    expect(classify("app/src/domain/generated/plans.ts")).toEqual(answer(...ALL));
    expect(classify("app/src/domain/generated")).toEqual(answer(...ALL));
    expect(classify("app/src/domain/generated/a.ts", "README.md")).toEqual(answer(...ALL));
    expect(classify("app/src/domain/other.ts")).toEqual(answer("typecheck", "lint", "unit"));
  });
});

describe("a path that is not a normal relative path is never classified", () => {
  it.each([[""], ["/etc/passwd"], ["/"], ["a//b"], ["./a.md"], ["a/./b.md"], ["../a.md"], ["a/../b.md"], ["a/.."], ["."], [".."], ["docs/specs/"], ["a/"], ["//a"]])("stops for %j", (bad) => {
    stops(classify(bad));
    stops(classify("README.md", bad));
    stops(classify(bad, "scripts/run.sh"));
  });

  it("says which path, by its place in the list, and never what the path is", () => {
    expect(classify("README.md", "../secret.md").err).toBe("product-ci: path 2 is not a normal relative path\n");
  });

  it("stops for an empty list, and does not say that no check is needed", () => {
    expect(run("classify", product)).toEqual({ code: 2, out: "", err: "product-ci: the list of changed paths is empty\n" });
  });
});

describe("the roots of the product decide, not a fixed layout", () => {
  const roots = (changes: Readonly<Record<string, string | undefined>>, ...more: string[]): string =>
    tree({ "product.md": productMd(...rootLines(changes), ...more) });

  it("a product without `app` has no shape (b): a path of `app` needs all five", () => {
    const root = roots({ app: undefined });
    expect(run("classify", root, "app/x.ts")).toEqual(answer(...ALL));
    expect(run("classify", root, "docs/specs/a.yaml")).toEqual(answer("verify", "fresh"));
    expect(run("classify", root, "README.md")).toEqual(answer());
    expect(run("classify", root, "docs/a.md")).toEqual(answer());
  });

  it("a root with other values moves the shapes with it", () => {
    const root = roots({ specs: "spec", app: "src/web", generated: "gen", book: "out/book", migrations: "db/migrations" });
    expect(run("classify", root, "spec/a.yaml")).toEqual(answer("verify", "fresh"));
    expect(run("classify", root, "src/web/a.ts")).toEqual(answer("typecheck", "lint", "unit"));
    expect(run("classify", root, "docs/specs/a.yaml")).toEqual(answer(...ALL));
    expect(run("classify", root, "app/a.ts")).toEqual(answer(...ALL));
    expect(run("classify", root, "docs/a.md")).toEqual(answer());
    expect(run("classify", root, "out/book/a.md")).toEqual(answer(...ALL));
  });

  it("a root whose value is a part of another root's value: a path of the inner root needs all five", () => {
    const root = roots({ specs: "docs", book: "docs/book" });
    expect(run("classify", root, "docs/a.yaml")).toEqual(answer("verify", "fresh"));
    expect(run("classify", root, "docs/book/a.md")).toEqual(answer(...ALL));
    expect(run("classify", root, "docs/booker/a.md")).toEqual(answer("verify", "fresh"));
    const inside = roots({ specs: "app/specs" });
    expect(run("classify", inside, "app/specs/a.yaml")).toEqual(answer(...ALL));
    expect(run("classify", inside, "app/a.ts")).toEqual(answer("typecheck", "lint", "unit"));
  });

  it("a root whose value is `product.md` does not take the `product.md` of the product root out of the five: it needs all five", () => {
    const shapes = { specs: ["verify", "fresh"], app: ["typecheck", "lint", "unit"] } as const;
    for (const name of ["specs", "app"] as const) {
      const root = roots({ [name]: "product.md" });
      expect(run("classify", root, "product.md"), name).toEqual(answer(...ALL));
      expect(run("classify", root, "README.md", "product.md"), name).toEqual(answer(...ALL));
      expect(run("classify", root, "product.md/a.yaml"), name).toEqual(answer(...shapes[name]));
    }
  });

  it("compares the parts by bytes: a composed name and a decomposed name of the same letter are two names", () => {
    const composed = "docs/sp\u00e9cs";
    const decomposed = "docs/spe\u0301cs";
    const root = roots({ specs: composed });
    expect(run("classify", root, `${composed}/a.yaml`)).toEqual(answer("verify", "fresh"));
    expect(run("classify", root, `${decomposed}/a.yaml`)).toEqual(answer(...ALL));
    expect(run("classify", root, `${composed}/a.md`)).toEqual(answer("verify", "fresh"));
    expect(run("classify", root, `${decomposed}/a.md`)).toEqual(answer());
    const other = roots({ specs: decomposed });
    expect(run("classify", other, `${decomposed}/a.yaml`)).toEqual(answer("verify", "fresh"));
    expect(run("classify", other, `${composed}/a.yaml`)).toEqual(answer(...ALL));
  });

  it("two roots with the same value: the path is in both, so it needs all five", () => {
    expect(run("classify", roots({ specs: "tree", app: "tree" }), "tree/a.ts")).toEqual(answer(...ALL));
  });

  it("the optional roots `knowledge` and `previews` are roots: a document inside one needs all five", () => {
    const root = roots({ knowledge: "docs/knowledge", previews: "docs/book/previews" });
    expect(run("classify", root, "docs/knowledge/a.md")).toEqual(answer(...ALL));
    expect(run("classify", root, "docs/book/previews/a.md")).toEqual(answer(...ALL));
    expect(run("classify", root, "docs/a.md")).toEqual(answer());
    expect(run("classify", roots({}), "docs/knowledge/a.md")).toEqual(answer());
  });

  it("a key with a value that ends the front matter, or is followed by another key, ends the roots", () => {
    for (const tail of [["uses: x"], ["uses: x", "other: y"], ["uses: x", "  # c"]]) {
      const root = tree({ "product.md": productMd(...rootLines(), ...tail) });
      expect(run("classify", root, "docs/specs/a.yaml")).toEqual(answer("verify", "fresh"));
    }
  });

  it("a value that starts with a digit is text when it has a `/` in it", () => {
    expect(run("classify", roots({ specs: "1/specs" }), "1/specs/a.yaml")).toEqual(answer("verify", "fresh"));
  });

  it("reads the roots among comments, blank lines and keys that follow, and ignores a `roots:` line after the front matter", () => {
    const root = tree({
      "product.md": ["---", "name: p", "", "roots:", "  # a comment", "", ...rootLines().slice(1), "", "  # last", "uses:", "  - actions", "---", "", "roots:", "  specs: nowhere", ""].join("\n"),
    });
    expect(run("classify", root, "docs/specs/a.yaml")).toEqual(answer("verify", "fresh"));
    expect(run("classify", root, "nowhere/a.yaml")).toEqual(answer(...ALL));
  });
});

describe("roots that cannot be read are never a pass", () => {
  const bad = (name: string, product: string | Uint8Array | undefined, reason: RegExp): void => {
    it(`stops: ${name}`, () => {
      const root = tree(product === undefined ? { "other.md": "x" } : { "product.md": product });
      const result = run("classify", root, "README.md");
      stops(result);
      expect(result.err).toMatch(reason);
      stops(run("classify", root, "docs/specs/a.yaml"));
      stops(run("classify", root, "app/x.ts"));
    });
  };
  const readable = rootLines();
  const without = (name: string): string[] => readable.filter((line) => !line.startsWith(`  ${name}:`));

  bad("no `product.md`", undefined, /product\.md/);
  bad("no front matter", "roots:\n  specs: docs/specs\n", /front matter/);
  bad("a front matter that is not closed", ["---", ...readable, ""].join("\n"), /front matter/);
  bad("no `roots`", productMd("name: p"), /roots/);
  bad("`roots` in the flow style", productMd("roots: { specs: docs/specs }"), /roots/);
  bad("`roots` with nothing in it", productMd("roots:", "uses:"), /roots/);
  bad("two `roots` blocks", productMd(...readable, ...readable), /roots/);
  for (const name of ["specs", "book", "generated", "migrations"]) bad(`no \`${name}\``, productMd(...without(name)), new RegExp(name));
  bad("a name that is not one of the seven", productMd(...readable, "  docs: docs"), /docs/);
  bad("a name in capitals", productMd(...without("specs"), "  Specs: docs/specs"), /Specs/);
  bad("a name given twice", productMd(...readable, "  app: app"), /app/);
  bad("an empty value", productMd(...rootLines({ app: "" })), /app/);
  bad("a value with a comment after it", productMd(...rootLines({ app: "app # the app" })), /app/);
  bad("a quoted value", productMd(...rootLines({ specs: "'docs/specs'" })), /specs/);
  bad("a double quoted value", productMd(...rootLines({ specs: '"docs/specs"' })), /specs/);
  bad("a value with a space", productMd(...rootLines({ specs: "docs specs" })), /specs/);
  bad("a value that is an absolute path", productMd(...rootLines({ specs: "/docs/specs" })), /specs/);
  bad("a value with an empty part", productMd(...rootLines({ specs: "docs//specs" })), /specs/);
  bad("a value with a trailing slash", productMd(...rootLines({ specs: "docs/specs/" })), /specs/);
  bad("a value with a `.` part", productMd(...rootLines({ specs: "./docs" })), /specs/);
  bad("a value with a `..` part", productMd(...rootLines({ specs: "docs/../specs" })), /specs/);
  bad("a value that is `.`", productMd(...rootLines({ app: "." })), /app/);
  bad("an indented line that is not a name and a value", productMd(...readable, "    nested: x"), /roots/);
  bad("a line with a tab", productMd(...readable, "\tknowledge: docs/knowledge"), /roots/);
  bad("a line of a list", productMd(...readable, "  - docs"), /roots/);
  bad("carriage returns", productMd(...readable).replaceAll("\n", "\r\n"), /./);
  bad("a file that is not UTF-8", Buffer.concat([Buffer.from(productMd(...readable)), Buffer.from([0xff])]), /UTF-8/);
  bad("a NUL in the file", `${productMd(...readable)}\u0000`, /NUL/);
  for (const word of ["null", "true", "No", "123", "1.5", "-1", ".inf", "-.inf", "+.inf", "-.5", ".nan", "~", "[app]", "{a}", "*x", "&x", "!x", "|", ">", "0x10", "1e3"]) bad(`a value that YAML does not read as text: ${word}`, productMd(...rootLines({ app: word })), /app/);
  bad("an empty file", "", /front matter/);
  bad("a first line that is not `---`, with a `---` later", `name: p\n${productMd(...readable)}`, /front matter/);
  bad("a byte order mark before the front matter", `\uFEFF${productMd(...readable)}`, /front matter/);
  bad("a line at the left edge that is not a key, and roots after it", productMd(...readable.slice(0, 5), "garbage", "  knowledge: docs/knowledge"), /roots/);
  bad("a line `...` at the left edge, and roots after it", productMd(...readable.slice(0, 5), "...", "  knowledge: docs/knowledge"), /roots/);
  bad("a key with a value and an indented line under it, and roots after it", productMd(...readable, "uses: x", "  knowledge: docs/knowledge"), /roots/);
  bad("a key with a value, a comment and an indented line under it", productMd(...readable, "uses: x", "", "  # c", "  knowledge: docs/knowledge"), /roots/);
  bad("a key with no space after the colon, and roots after it", productMd(...readable, "uses:x", "  knowledge: docs/knowledge"), /roots/);
  bad("a quoted key at the left edge, and roots after it", productMd(...readable.slice(0, 5), '"uses": x', "  knowledge: docs/knowledge"), /roots/);
  bad("a value that is only `-`", productMd(...rootLines({ app: "-" })), /app/);
  bad("a second `roots` that is quoted", productMd(...readable, '"roots":'), /roots/);
  bad("a second `roots` in the flow style", productMd(...readable, "roots: {specs: x}"), /roots/);
  bad("a second `roots` with a space after it", productMd(...readable, "roots: "), /roots/);
  bad("the only `roots` with a space after it", productMd(...readable.map((line) => (line === "roots:" ? "roots: " : line))), /roots/);

  it("stops when `product.md` is a folder, a link, or the product root is not there", () => {
    const folder = temporary();
    mkdirSync(path.join(folder, "product.md"));
    stops(run("classify", folder, "README.md"));
    const linked = tree({ "real.md": productMd(...readable) });
    symlinkSync(path.join(linked, "real.md"), path.join(linked, "product.md"));
    stops(run("classify", linked, "README.md"));
    stops(run("classify", path.join(folder, "nothing"), "README.md"));
    stops(run("classify", path.join(linked, "real.md"), "README.md"));
  });

  it("stops, and never answers a smaller set, when the roots cannot be read and a path is a document", () => {
    stops(run("classify", tree({ "product.md": productMd("name: p") }), "README.md"));
  });

  it("control: the same file is read when one line is fixed", () => {
    expect(run("classify", tree({ "product.md": productMd(...readable) }), "README.md")).toEqual(answer());
  });
});
