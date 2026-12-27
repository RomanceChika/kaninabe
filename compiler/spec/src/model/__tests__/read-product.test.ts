import { describe, expect, it } from "vitest";
import { keysOfSchema, parseWith } from "@kaninabe/spec/syntax";
import { ACCESS_KINDS } from "@kaninabe/spec/access";
import { DATA_KINDS } from "@kaninabe/spec/data";
import { DOMAIN_KINDS } from "@kaninabe/spec/domain";
import { KINDS, keysOf, parseDoc, PLACEMENTS, readProduct, wantedGlobs } from "@kaninabe/spec/model";
import { OPS_KINDS } from "@kaninabe/spec/ops";
import { PRODUCT_KINDS } from "@kaninabe/spec/product";
import { UI_KINDS } from "@kaninabe/spec/ui";
import { changed, charactersOutside, LOAN, placeOf, PRODUCT_FILE, productOf, textOf, type Change } from "./staffed.ts";

// A-11c, arch/v3/interfaces.md sections 5.3 and 7: the table of the kinds, their places, and `product.md`.

const text = (...changes: readonly Change[]): string => changed(changes)[PRODUCT_FILE] ?? "";
const product = (from: string, to: string): string => text([PRODUCT_FILE, from, to]);
/** What reading the product answers: `ok`, or its findings as `check pointer`. */
const answer = (source: string): readonly string[] | "ok" => {
  const result = readProduct(source);
  return result.ok ? "ok" : result.findings.map((finding) => placeOf(finding).replace(` ${PRODUCT_FILE}`, ""));
};

describe("the table of the kinds", () => {
  const layers = [PRODUCT_KINDS, DOMAIN_KINDS, ACCESS_KINDS, DATA_KINDS, OPS_KINDS, UI_KINDS];
  it("SM-012 holds the kinds of every layer unit under their ids, and cannot be written to", () => {
    expect(Object.entries(KINDS)).toStrictEqual(layers.flatMap((kinds) => Object.entries(kinds)));
    expect(Object.entries(KINDS).filter(([id, kind]) => kind.id !== id)).toStrictEqual([]);
    expect(Object.isFrozen(KINDS)).toBe(true);
  });
  it("SM-012 control: a kind without a schema is not in it", () => expect(Object.keys(KINDS)).not.toContain("invariant_spec"));

  it("SM-013 parseDoc and keysOf read the schema of the kind", () => {
    expect(parseDoc("entity_spec", textOf(LOAN), LOAN)).toStrictEqual(parseWith(KINDS.entity_spec.body, textOf(LOAN), LOAN));
    expect(keysOf("entity_spec")).toStrictEqual(keysOfSchema(KINDS.entity_spec.body));
    expect(keysOf("entity_spec").length).toBeGreaterThan(0);
  });
  it("SM-013 control: another kind has other keys, and does not read the document", () => {
    expect(keysOf("role_spec")).not.toStrictEqual(keysOf("entity_spec"));
    expect(parseDoc("role_spec", textOf(LOAN), LOAN).ok).toBe(false);
  });
});

describe("the places", () => {
  it("SM-014 the product is one file, and the five kinds of the domain stand below one directory", () => {
    expect(PLACEMENTS).toStrictEqual([
      { group: "product", kinds: ["product_roots"], shape: "file", paths: ["product.md"], guide: "none", resolveAfter: [] },
      { group: "domain", kinds: ["role_spec", "entity_spec", "state_spec", "access_spec", "invariant_spec"], shape: "dir", paths: ["domain"], guide: "prose", resolveAfter: [] },
    ]);
  });
  it("SM-014 control: no kind has two places", () => {
    const kinds = PLACEMENTS.flatMap((placement) => placement.kinds);
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it("SM-015 the shell reads the whole tree of the specs, not the known places alone", () => expect(wantedGlobs(productOf(text()))).toStrictEqual(["docs/specs/**/*"]));
  it("SM-015 control: the root comes from the product, and without a root nothing is asked for", () => {
    const decl = productOf(product("specs: docs/specs", "specs: specs"));
    expect(wantedGlobs(decl)).toStrictEqual(["specs/**/*"]);
    expect([null, "../specs", "docs/{a,b}"].map((specs) => wantedGlobs({ ...decl, roots: { ...decl.roots, specs } }))).toStrictEqual([[], [], []]);
  });
});

describe("product.md", () => {
  it("SM-016 gives what the file says, where it says it, and null for what this version has no key for", () => {
    expect(productOf(product("  - data_tables", "  - queries\n  - data_tables"))).toStrictEqual({
      id: "product-roots", name: null, summary: null, implemented: null, targets: [], uses: ["queries", "data_tables"],
      roots: { specs: "docs/specs", generated: null, migrations: null, app: null, tests: null },
      migrations: { opening: { file: "001_schemas.sql", origin: { file: PRODUCT_FILE, pointer: "migrations.opening" } }, closing: { file: "090_privileges.sql", origin: { file: PRODUCT_FILE, pointer: "migrations.closing" } } },
      $at: "", at: { id: "id", implemented: "implemented", uses: ["uses[0]", "uses[1]"] },
    });
  });
  it("SM-016 control: without `migrations` it is null", () => expect(productOf(product("migrations:\n  opening: 001_schemas.sql\n  closing: 090_privileges.sql\n", "")).migrations).toBeNull());

  it.each<readonly [string, string, readonly string[]]>([
    ["prose", "# Library\n", ["P0 doc_type"]], ["an empty file", "", ["P0 doc_type"]], ["an unknown kind, whatever follows", `${product("product_roots", "fee_spec")}---\n`, ["SYN2 doc_type"]], ["another kind", textOf(LOAN), ["P0 doc_type"]],
    ["a second block", `${text()}---\ndoc_type: role_spec\n---\n`, ["P0 ", "P0 "]], ["a block behind two U+FEFF", `\u{FEFF}\u{FEFF}${text()}`, ["P0 ", "P0 ", "P0 doc_type"]], ["a line of dashes in prose", `${text()}---\n`, ["P0 "]], ["a block behind prose", `# Library\n${text()}`, ["P0 ", "P0 ", "P0 doc_type"]],
    ["a key that is not there", product("scope: common\n", ""), ["SYN4 scope"]], ["a key that is unknown", product("scope: common\n", "scope: common\nowner: me\n"), ["SYN3 owner"]],
    ["two keys that are wrong", product("scope: common\n", "owner: me\n"), ["SYN3 owner", "SYN4 scope"]], ["a wrong key and a second block", `${product("scope: common\n", "")}---\n`, ["P0 "]],
    ["a group that is written twice", product("  - data_tables", "  - data_tables\n  - data_tables"), ["P6 uses[1]"]],
    ["an id in capitals", product("id: product-roots", "id: Product"), ["P4 id"]],
  ])("SM-017 refuses %s", (_title, source, findings) => expect(answer(source)).toStrictEqual(findings));
  it.each(["/docs/specs", "docs/specs/", "docs/../specs", "./docs", ".", "..", "docs//specs", "docs\\\\specs", "{..,docs}/specs", "docs/*", "docs/spec[s]", "docs/spec?", "!docs/specs", "docs/my specs", "docs/spécs"])("SM-017 refuses the path %j, which is no directory and no file of the product", (path) => {
    expect([answer(product("specs: docs/specs", `specs: "${path}"`)), answer(product("closing: 090_privileges.sql", `closing: "${path}"`))]).toStrictEqual([["P4 roots.specs"], ["P4 migrations.closing"]]);
  });
  it.each<readonly [string, string, readonly string[]]>([
    ["opening: 001_schemas.sql", "opening: ../001_schemas.sql", ["P4 migrations.opening"]], ["closing: 090_privileges.sql", "closing: /090_privileges.sql", ["P4 migrations.closing"]], ["closing: 090_privileges.sql", "closing: 001_schemas.sql", ["P6 migrations.closing"]], ["opening: 001_schemas.sql\n  closing: 090_privileges.sql", "opening: \"*.sql\"\n  closing: \"{a,b}.sql\"", ["P4 migrations.closing", "P4 migrations.opening"]],
  ])("SM-017 refuses, in place of `%s`, `%s`", (from, to, findings) => expect(answer(product(from, to))).toStrictEqual(findings));
  it.each<readonly [string, string]>([["as it is", text()], ["behind one U+FEFF", `\u{FEFF}${text()}`], ["with a line of stars in prose", `${text()}***\n`], ["with CRLF", text().replaceAll("\n", "\r\n")], ["with migrations in a directory", product("opening: 001_schemas.sql", "opening: first/001_schemas.sql")], ["with a root of digits and signs", product("specs: docs/specs", "specs: Docs-2/my_specs.v1")], ["with a root of one part", product("specs: docs/specs", "specs: s")]])("SM-017 control: reads the file %s", (_title, source) => expect(answer(source)).toBe("ok"));
  it("SM-017 refuses every character of ASCII that a path is not made of, wherever the shell might read it in its own way", () => {
    const paths = charactersOutside(/[\w./-]/u).flatMap((one) => [`docs/a${one}b`, `${one}a`, `a${one}`]);
    expect(paths.length).toBeGreaterThan(80);
    for (const path of paths) expect([path, answer(product("specs: docs/specs", `specs: ${JSON.stringify(path)}`)), answer(product("closing: 090_privileges.sql", `closing: ${JSON.stringify(path)}`))]).toStrictEqual([path, ["P4 roots.specs"], ["P4 migrations.closing"]]);
  });
  it("SM-017 refuses a part that is empty, `.` or `..`, wherever it stands", () => {
    const paths = ["", ".", ".."].flatMap((part) => [part, `${part}/a`, `a/${part}`, `a/${part}/b`, `${part}/${part}`, `a/b/${part}`]).filter((path) => path !== "");
    for (const path of paths) expect([path, answer(product("specs: docs/specs", `specs: "${path}"`)), answer(product("closing: 090_privileges.sql", `closing: "${path}"`))]).toStrictEqual([path, ["P4 roots.specs"], ["P4 migrations.closing"]]);
  });
  it("SM-017 and SM-026 refuse a letter outside of ASCII, also one that folds to a letter of ASCII", () => {
    for (const one of ["\u017f", "é", "の", "٣"]) expect([one, answer(product("specs: docs/specs", `specs: "docs/${one}"`)), answer(product("closing: 090_privileges.sql", `closing: "a${one}"`)), answer(product("id: product-roots", `id: "a${one}"`))]).toStrictEqual([one, ["P4 roots.specs"], ["P4 migrations.closing"], ["P4 id"]]);
  });
  it("SM-017 control: a part may begin and end with a dot, and hold several", () => {
    for (const path of [".docs", "docs.", "a..b", "...", "a/.b/c."]) expect([path, answer(product("specs: docs/specs", `specs: "${path}"`)), answer(product("closing: 090_privileges.sql", `closing: "${path}"`))]).toStrictEqual([path, "ok", "ok"]);
  });
  it.each<readonly [string, readonly string[]]>([["jobs queries queries jobs", ["P6 uses[2] uses[1]", "P6 uses[3] uses[0]"]], ["jobs jobs queries", ["P6 uses[1] uses[0]"]], ["queries jobs jobs", ["P6 uses[2] uses[1]"]], ["jobs queries jobs jobs config", ["P6 uses[2] uses[0]", "P6 uses[3] uses[0]"]]])("SM-017 refuses every group of `%s` that is there again, at its own place, and names the first one", (groups, places) => {
    const { findings } = readProduct(product("  - data_tables", groups.split(" ").map((group) => `  - ${group}`).join("\n")));
    expect(findings.map(({ check, at, message }) => `${check} ${at.pointer ?? "?"} ${/at `([^`]*)`/u.exec(message)?.[1] ?? "?"}`)).toStrictEqual(places);
  });
  it("SM-017 control: two files of one name in two directories are two", () => expect(answer(text([PRODUCT_FILE, "opening: 001_schemas.sql", "opening: first/001.sql"], [PRODUCT_FILE, "closing: 090_privileges.sql", "closing: last/001.sql"]))).toBe("ok"));

  it("SM-026 refuses an id that is spelled in another way", () => {
    for (const id of ["Library", "my library", "library--one", "library-_one", "-library", "library-", "1library", "library.one", "bücher"]) expect([id, answer(product("id: product-roots", `id: "${id}"`))]).toStrictEqual([id, ["P4 id"]]);
  });
  it("SM-026 refuses every other character of ASCII in an id", () => {
    for (const one of charactersOutside(/[a-z0-9_-]/u)) expect([one, answer(product("id: product-roots", `id: ${JSON.stringify(`a${one}b`)}`))]).toStrictEqual([one, ["P4 id"]]);
  });
  it("SM-026 refuses a joint at an end, two joints in a row and a digit in front, whichever they are", () => {
    const [joints, digits] = [["-", "_"], [..."0123456789"]];
    const pairs = joints.flatMap((one) => joints.map((other) => `a${one}${other}b`));
    for (const id of [...joints.flatMap((one) => [`${one}a`, `a${one}`, `a${one}b${one}`]), ...pairs, ...digits.flatMap((digit) => [`${digit}a`, `${digit}-a`])]) expect([id, answer(product("id: product-roots", `id: "${id}"`))]).toStrictEqual([id, ["P4 id"]]);
  });
  it("SM-026 control: takes an id of one letter, of parts and of a word of the expressions", () => {
    for (const id of ["library", "l", "my_library", "my-library-2", "constructor", "now"]) expect([id, answer(product("id: product-roots", `id: ${id}`))]).toStrictEqual([id, "ok"]);
  });
});
