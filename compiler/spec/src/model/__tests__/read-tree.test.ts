import { describe, expect, it } from "vitest";
import { sortFindings, type Finding } from "@kaninabe/base/findings";
import { relPath, treeOf, type FileTree } from "@kaninabe/base/artifact";
import { parseDoc, readProduct, readSpec, type KindGroup } from "@kaninabe/spec/model";
import { sniffKind, type KindId } from "@kaninabe/spec/syntax";
import { ALWAYS, charactersOutside, document, FILES, found, foundIn, LOAN, LOAN_ACCESS, LOAN_STATES, placeOf, PRODUCT_FILE, productOf, read, readFiles, ROLES, STAFF, STAFF_ACCESS, TABLES_UNREAD, textOf, type Change } from "./staffed.ts";

// A-11c, arch/v3/interfaces.md section 7: which documents are read, and what happens to everything else.

const GROUPS: readonly KindGroup[] = ["actions", "queries", "data_tables", "notifications", "jobs", "config", "auth", "guarantees", "external", "surface", "screens", "usecases", "ux_principles", "design_tokens"];
const uses = (...groups: readonly KindGroup[]): Change => [PRODUCT_FILE, "uses:\n  - data_tables", groups.length === 0 ? "uses: []" : `uses:\n${groups.map((group) => `  - ${group}`).join("\n")}`];
const JOB = document("doc_type: job_spec", "scope: backend", "id: nightly");
/** What is said of a document of each kind that there is, in the directory of the domain and beside it. */
const SAID: Readonly<Record<KindId, readonly [inside: string, beside: string]>> = {
  product_roots: ["P0", "P0"], role_spec: ["P5", "P0"], entity_spec: ["P5", "P0"], state_spec: ["P5", "P0"], access_spec: ["P5", "P0"], invariant_spec: ["P5", "P0"],
  action_spec: ["P5", "P5"], query_spec: ["P5", "P5"], data_table: ["P5", "P5"], notification_spec: ["P5", "P5"], job_spec: ["P5", "P5"], config_spec: ["P5", "P5"], auth_spec: ["P5", "P5"], guarantee_spec: ["P5", "P5"], external_spec: ["P5", "P5"],
  surface_spec: ["P5", "P5"], screen_spec: ["P5", "P5"], chrome_spec: ["P5", "P5"], usecase_spec: ["P5", "P5"], ux_principles_spec: ["P5", "P5"], design_token_spec: ["P5", "P5"], directory_guide: ["P5", "P5"],
};
/** Names that a reader might take for something that is no spec. */
const NAMES = ["README", "template.loan", ".loan", "_loan", "chair", "loan.old", "LOAN", "loan~", "index", "loan spec"];
/** A block that is no YAML of this language: `yes` could be a text or a boolean. */
const UNREADABLE = document("doc_type: entity_spec", "scope: yes");
const PROSE = "# About the library\n\nNothing to read here.\n";
/** What a finding says of whom: `check owner pointer`, and whether its message has the word. */
const saysOf = (findings: readonly Finding[], words: readonly string[]): readonly (readonly [string, boolean])[] => findings.map(({ check, at, subject, message }, index) => [`${check} ${subject.kind} ${subject.id} ${at.pointer ?? "?"}`, message.includes(words[index] ?? message)]);
const said = (rows: readonly (readonly [string, string])[]): readonly (readonly [string, boolean])[] => rows.map(([place]) => [place, true]);
/** The tree with paths that the shell could not read. */
const withUnreadable = (...paths: readonly string[]) => (files: Readonly<Record<string, string>>): FileTree => ({ ...treeOf(files), unreadable: paths.flatMap((text) => { const path = relPath(text); return path === null ? [] : [{ path, reason: "no permission" }]; }) });

/** The findings about one file beside the domain, as `check pointer`. */
const sightOf = (text: string): readonly string[] => readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE), "docs/specs/a.md": text }).findings.filter(({ at }) => at.file === "docs/specs/a.md").map(({ check, at }) => `${check} ${at.pointer ?? "?"}`);

describe("the groups", () => {
  it.each(GROUPS)("SM-018 `%s` in `uses` is not supported yet: it is blocked and the finding names it", (group) => {
    const { groups, findings } = read(uses(...new Set<KindGroup>([group, "data_tables"])));
    expect(groups[group]).toStrictEqual({ state: "blocked", reason: "missing" });
    expect(findings.map(placeOf).filter((place) => place.includes(PRODUCT_FILE))).toStrictEqual(group === "data_tables" ? [TABLES_UNREAD] : [`P5 ${PRODUCT_FILE} uses[0]`, `P5 ${PRODUCT_FILE} uses[1]`]);
  });
  it("SM-018 says it of every group in `uses`, each at its own place", () => {
    const { groups, findings } = read(uses("jobs", "data_tables", "queries"));
    expect([groups.jobs.state, groups.data_tables.state, groups.queries.state, groups.actions.state]).toStrictEqual(["blocked", "blocked", "blocked", "unselected"]);
    expect(findings.filter(({ at }) => at.file === PRODUCT_FILE).map(({ at, message, fix }) => [at.pointer, message.split("`")[1], fix.includes("out of `uses`")])).toStrictEqual([["uses[0]", "jobs", true], ["uses[1]", "data_tables", false], ["uses[2]", "queries", true]]);
  });
  it.each<readonly [string, KindGroup]>([
    ["action_spec", "actions"], ["query_spec", "queries"], ["data_table", "data_tables"], ["notification_spec", "notifications"], ["job_spec", "jobs"], ["config_spec", "config"], ["auth_spec", "auth"], ["guarantee_spec", "guarantees"], ["external_spec", "external"], ["surface_spec", "surface"],
    ["screen_spec", "screens"], ["chrome_spec", "screens"], ["usecase_spec", "usecases"], ["ux_principles_spec", "ux_principles"], ["design_token_spec", "design_tokens"],
  ])("SM-018 a document of the kind `%s` makes the group `%s` invalid, and no other one", (kind, group) => {
    const invalid = (file: string): readonly KindGroup[] => { const { groups } = read(uses(...GROUPS), [file, document(`doc_type: ${kind}`)]); return GROUPS.filter((one) => { const status = groups[one]; return status.state === "blocked" && status.reason === "invalid"; }); };
    expect([invalid("docs/specs/backend/one.md"), invalid("docs/specs/domain/one.md")]).toStrictEqual([[group], [group]]);
  });
  it("SM-018 says it of every group with documents, and the finding at `uses` stays", () => {
    const { groups, findings } = read(uses("jobs", "queries", "config"), ["docs/specs/a.md", JOB], ["docs/specs/b.md", JOB], ["docs/specs/c.md", document("doc_type: config_spec")]);
    expect([groups.jobs, groups.queries, groups.config]).toStrictEqual(["invalid", "missing", "invalid"].map((reason) => ({ state: "blocked", reason })));
    expect(findings.map(placeOf).filter((place) => place.includes("uses["))).toStrictEqual([0, 1, 2].map((index) => `P5 ${PRODUCT_FILE} uses[${String(index)}]`));
  });
  it("SM-018 looks at every document for it, wherever it stands in the list", () => {
    const kinds: readonly KindId[] = ["action_spec", "query_spec", "data_table", "notification_spec", "job_spec", "config_spec", "auth_spec", "guarantee_spec", "external_spec", "surface_spec", "screen_spec", "usecase_spec", "ux_principles_spec", "design_token_spec"];
    for (const [shift] of kinds.entries()) {
      const files = [...kinds.slice(shift), ...kinds.slice(0, shift)].map((kind, index): Change => [`docs/specs/${String.fromCharCode(97 + index)}.md`, document(`doc_type: ${kind}`)]);
      const { groups } = read(uses(...GROUPS), ...files);
      expect(GROUPS.map((group) => groups[group])).toStrictEqual(GROUPS.map(() => ({ state: "blocked", reason: "invalid" })));
    }
  });
  it("SM-018 control: a document of a group that is not in `uses` does not ask for it, and prose is no document", () => expect([read(["docs/specs/one.md", JOB]).groups.jobs, read(uses("jobs"), ["docs/specs/jobs.md", PROSE]).groups.jobs]).toStrictEqual([{ state: "unselected" }, { state: "blocked", reason: "missing" }]));
  it("SM-018 control: a group that is not in `uses` is not asked for", () => expect(GROUPS.filter((group) => read().groups[group].state !== "unselected")).toStrictEqual(["data_tables"]));

  it.each<readonly [string, readonly Change[]]>([["as it is", []], ["with every group in use", [uses(...GROUPS)]], ["with no group in use", [uses()]], ["without a domain", Object.keys(FILES).filter((file) => file !== PRODUCT_FILE).map((file): Change => [file, null])]])("SM-019 a product %s is never complete, and an error says why", (_title, changes) => {
    const { complete, findings } = read(...changes);
    expect(complete).toBeNull();
    expect(findings.some(({ severity }) => severity === "error")).toBe(true);
  });
  it("SM-019 a product without tables is told so", () => expect(found(uses())).toStrictEqual([`P7 ${PRODUCT_FILE} `, `no ${TABLES_UNREAD}`]));
  it("SM-019 control: with tables that is not said", () => expect(found()).toStrictEqual([]));

  it("SM-019 control: the tables may stand anywhere in `uses`, and each group is named at its own place", () => {
    for (const [shift] of GROUPS.entries()) {
      const groups = [...GROUPS.slice(shift), ...GROUPS.slice(0, shift)];
      const ofProduct = read(uses(...groups)).findings.filter(({ at }) => at.file === PRODUCT_FILE);
      expect(ofProduct.map(({ check, at, message }) => `${check} ${at.pointer ?? "?"} ${message.split("`")[1] ?? "?"}`).toSorted()).toStrictEqual(groups.map((group, index) => `P5 uses[${String(index)}] ${group}`).toSorted());
    }
  });
  it("SM-019 without tables that is said, whatever else is in use", () => expect(found(uses(...GROUPS.filter((group) => group !== "data_tables")))).toContain(`P7 ${PRODUCT_FILE} `));

  it("SM-020 every document of the domain is an error in this version, and there is no specification", () => {
    const { spec, groups, findings } = read();
    expect(findings.map(placeOf)).toStrictEqual([LOAN_ACCESS, LOAN_STATES, LOAN, ROLES, STAFF_ACCESS, STAFF].map((file) => `P5 ${file} doc_type`).concat(TABLES_UNREAD));
    expect([spec, groups.domain, findings.filter(({ severity }) => severity !== "error")]).toStrictEqual([null, { state: "blocked", reason: "invalid" }, []]);
  });
  it.each([ROLES, STAFF, LOAN, LOAN_STATES, LOAN_ACCESS])("SM-020 one document of the domain is enough (%s), and nothing asks for the others", (file) => {
    const { spec, groups, findings } = readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE), [file]: textOf(file) });
    expect([spec, groups.domain, findings.map(placeOf)]).toStrictEqual([null, { state: "blocked", reason: "invalid" }, [`P5 ${file} doc_type`, TABLES_UNREAD]]);
  });
  it.each(Object.entries(SAID))("SM-020 a document of the kind `%s` that is alone makes the domain invalid in its directory, and beside it when it is of the domain", (kind, [inside, beside]) => {
    const alone = (file: string) => { const { groups, findings } = readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE), [file]: document(`doc_type: ${kind}`) }); return [groups.domain, findings.map(placeOf)]; };
    const [invalid, missing] = [{ state: "blocked", reason: "invalid" }, { state: "blocked", reason: "missing" }];
    const isOfDomain = inside === "P5" && beside === "P0";
    expect(alone("docs/specs/domain/one.md")).toStrictEqual([invalid, [`${inside} docs/specs/domain/one.md doc_type`, TABLES_UNREAD]]);
    expect(alone("docs/specs/one.md")).toStrictEqual([isOfDomain ? invalid : missing, [`${beside} docs/specs/one.md doc_type`, ...(isOfDomain ? [] : [`P7 ${PRODUCT_FILE} `]), TABLES_UNREAD]]);
  });
  it.each<readonly [string, string, string]>([["of the domain beside it", "docs/specs/moved.md", textOf(LOAN)], ["of the domain without a schema", "docs/specs/rules.md", document("doc_type: invariant_spec")], ["of another group in it", "docs/specs/domain/nightly.md", JOB], ["with another ending in it", "docs/specs/domain/loan.yaml", ""], ["with the path of the directory", "docs/specs/domain", ""], ["of a kind that nobody knows in it", "docs/specs/domain/fee.md", document("doc_type: fee_spec")], ["that cannot be read as YAML in it", "docs/specs/domain/fee.md", UNREADABLE], ["of prose with a line of dashes in it", "docs/specs/domain/fee.md", "# Fees\n\n---\n"]])("SM-020 a file %s makes the domain invalid too, and no document is asked for", (_title, file, text) => {
    const { groups, findings } = readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE), [file]: text });
    expect([groups.domain, findings.map(({ at }) => at.file)]).toStrictEqual([{ state: "blocked", reason: "invalid" }, [file, PRODUCT_FILE]]);
  });
  it.each<readonly [string, Record<string, string>]>([["no file at all", {}], ["prose alone", { "docs/specs/domain/README.md": PROSE }], ["prose without a name before the ending", { "docs/specs/domain/.md": PROSE }], ["an empty file", { "docs/specs/domain/a.md": "", "docs/specs/a.md": "" }], ["a document of another group beside it", { "docs/specs/nightly.md": JOB }], ["files that are refused beside it", { "docs/specs/a.txt": "", "docs/specs/a.md": "Notes\n\n----\n", "docs/specs/b.md": document("doc_type: fee_spec"), "docs/specs/c.md": UNREADABLE }]])("SM-020 a domain with %s is missing, and the product is told so", (_title, files) => {
    const { spec, groups, findings } = readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE), ...files });
    expect([spec, groups.domain, findings.map(placeOf).filter((place) => place.includes(PRODUCT_FILE))]).toStrictEqual([null, { state: "blocked", reason: "missing" }, [`P7 ${PRODUCT_FILE} `, TABLES_UNREAD]]);
  });
  it.each(["docs/specs/Domain/x.txt", "docs/specs/DOMAIN/x.txt", "docs/specs/backend/domain/x.txt"])("SM-020 a file that is refused in a directory of nearly the same name or place (%s) leaves the domain missing", (file) => {
    const { groups, findings } = readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE), [file]: "" });
    expect([groups.domain, findings.map(placeOf)]).toStrictEqual([{ state: "blocked", reason: "missing" }, [`P0 ${file} `, `P7 ${PRODUCT_FILE} `, TABLES_UNREAD]]);
  });
  it("SM-020 control: prose in the domain is no document", () => expect(read(["docs/specs/domain/README.md", PROSE]).findings.map(placeOf)).toStrictEqual(ALWAYS));

  it("SM-021 a declaration made by hand is held to the same rules", () => {
    const decl = productOf(textOf(PRODUCT_FILE));
    const read_ = (changes: Partial<typeof decl>): readonly string[] => readSpec({ ...decl, ...changes }, treeOf(FILES)).findings.map(placeOf);
    for (const implemented of [["loan"], []]) expect(read_({ implemented })).toStrictEqual([...ALWAYS.slice(0, -1), `P5 ${PRODUCT_FILE} implemented`, TABLES_UNREAD]);
    for (const specs of [null, "../specs", "docs/*"]) expect(read_({ roots: { ...decl.roots, specs } })).toStrictEqual([`P7 ${PRODUCT_FILE} `, `P7 ${PRODUCT_FILE} `, TABLES_UNREAD]);
  });
  it("SM-021 names the places that the declaration gives", () => {
    const decl = productOf(textOf(PRODUCT_FILE));
    const { findings } = readSpec({ ...decl, implemented: [], uses: ["jobs"], $at: "all", at: { id: "a", implemented: "b", uses: ["c"] } }, treeOf({}));
    expect(findings.map(placeOf)).toStrictEqual([`P7 ${PRODUCT_FILE} all`, `P7 ${PRODUCT_FILE} all`, `P5 ${PRODUCT_FILE} b`, `P5 ${PRODUCT_FILE} c`]);
    expect(readSpec({ ...decl, $at: "all", roots: { ...decl.roots, specs: null } }, treeOf({})).findings.map(placeOf)).toStrictEqual([`P7 ${PRODUCT_FILE} all`, `P7 ${PRODUCT_FILE} all`, TABLES_UNREAD]);
  });
  it("SM-021 a group without a place of its own is named at the product", () => {
    const decl = productOf(textOf(PRODUCT_FILE));
    expect(readSpec({ ...decl, $at: "all", at: { ...decl.at, uses: [] } }, treeOf(FILES)).findings.map(placeOf)).toStrictEqual([...ALWAYS.slice(0, -1), `P5 ${PRODUCT_FILE} all`]);
  });
  it("SM-021 control: a declaration that names a root is read below it", () => {
    const decl = productOf(textOf(PRODUCT_FILE));
    expect(readSpec({ ...decl, roots: { ...decl.roots, specs: "docs" } }, treeOf({ "docs/domain/loan.md": textOf(LOAN) })).findings.map(placeOf)).toStrictEqual(["P5 docs/domain/loan.md doc_type", TABLES_UNREAD]);
  });
});

describe("what stands below the root of the specs", () => {
  it.each<readonly [string, string, string, string]>([
    ["a file with another ending", "docs/specs/domain/loan.yaml", "", "P0 "], ["a file with a longer ending", "docs/specs/loan.mdx", textOf(LOAN), "P0 "], ["a file with an ending that ends so", "docs/specs/notes.rmd", PROSE, "P0 "], ["a document in a file for prose", "docs/specs/domain/README.md", textOf(LOAN_ACCESS), "P5 doc_type"],
    ["a document in a file for a template", "docs/specs/domain/template.access_spec.md", textOf(LOAN_ACCESS), "P5 doc_type"], ["a document in a hidden file", "docs/specs/domain/.loan.md", textOf(LOAN), "P5 doc_type"], ["a document in a hidden directory", "docs/specs/.old/loan.md", textOf(LOAN), "P0 doc_type"], ["a file with an ending in capitals", "docs/specs/domain/fine.MD", textOf(LOAN), "P0 "], ["a file beside the domain with another ending", "docs/specs/notes.txt", "", "P0 "],
    ["a document in no place", "docs/specs/loan.md", textOf(LOAN), "P0 doc_type"], ["a document of a group that is not read yet", "docs/specs/backend/jobs.md", JOB, "P5 doc_type"], ["a directory that only begins like the domain", "docs/specs/domains/loan.md", textOf(LOAN), "P0 doc_type"],
    ["a directory of the name in other letters", "docs/specs/Domain/loan.md", textOf(LOAN), "P0 doc_type"], ["a directory of the name in capitals", "docs/specs/DOMAIN/loan.md", textOf(LOAN), "P0 doc_type"],
    ["one in the domain", "docs/specs/domain/nightly.md", JOB, "P5 doc_type"], ["the product a second time", "docs/specs/domain/product.md", textOf(PRODUCT_FILE), "P0 doc_type"],
    ["a kind that has no schema yet", "docs/specs/domain/rules.md", document("doc_type: invariant_spec", "scope: common", "id: rules"), "P5 doc_type"],
    ["the same kind beside the domain", "docs/specs/rules.md", document("doc_type: invariant_spec", "scope: common", "id: rules"), "P0 doc_type"],
    ["the product in a directory of its name", "docs/specs/product.md/one.md", textOf(PRODUCT_FILE), "P0 doc_type"], ["a guide to a directory", "docs/specs/guide.md", document("doc_type: directory_guide"), "P5 doc_type"], ["a block that cannot be read, whatever follows,", "docs/specs/fee.md", `${UNREADABLE}---\ndoc_type: job_spec\n---\n`, "SYN1 ?"], ["an unknown kind, whatever follows,", "docs/specs/fee.md", `${document("doc_type: fee_spec")}---\ndoc_type: job_spec\n---\n`, "SYN2 doc_type"], ["an unknown kind", "docs/specs/domain/fee.md", document("doc_type: fee_spec"), "SYN2 doc_type"],
  ])("SM-022 names %s", (_title, file, text, finding) => {
    expect(found([file, text])).toStrictEqual([finding.replace(" ", ` ${file} `)]);
  });
  it.each(Object.entries(SAID))("SM-022 names a document of the kind `%s` in the domain and beside it", (kind, [inside, beside]) => {
    const text = document(`doc_type: ${kind}`);
    expect(found(["docs/specs/domain/one.md", text], ["docs/specs/one.md", text])).toStrictEqual([`${inside} docs/specs/domain/one.md doc_type`, `${beside} docs/specs/one.md doc_type`]);
  });
  it.each(NAMES)("SM-022 looks at a file whatever its name, as at `%s`", (name) => {
    for (const path of [`docs/specs/domain/${name}`, `docs/specs/${name}/${name}`]) {
      for (const ending of ["", ".yaml", ".txt"]) expect(found([`${path}${ending}`, textOf(LOAN)])).toStrictEqual([`P0 ${path}${ending} `]);
      expect(foundIn(`${path}.md`, [`${path}.md`, textOf(LOAN_ACCESS)])).toStrictEqual([path.includes("domain") ? "P5 doc_type" : "P0 doc_type"]);
      expect(foundIn(`${path}.md`, [`${path}.md`, "# Rules\n\ndoc_type: access_spec\n"])).toStrictEqual(["P0 "]);
      expect(readFiles(FILES, withUnreadable(path, `${path}.txt`)).findings.map(placeOf).filter((place) => place.startsWith("P7"))).toStrictEqual([`P7 ${path} `, `P7 ${path}.txt `]);
    }
  });
  it("SM-022 the domain is the one right below the root: a directory of that name further down is another place", () => expect(found([LOAN, null], ["docs/specs/backend/domain/loan.md", textOf(LOAN)])).toStrictEqual(["P0 docs/specs/backend/domain/loan.md doc_type", `no P5 ${LOAN} doc_type`]));
  it("SM-022 control: prose and a file outside of the root are fine, and a directory of the domain is the domain", () => {
    expect(found(["docs/specs/README.md", PROSE], ["docs/specs/domain/README.md", PROSE], ["docs/notes.txt", ""], ["docs/specs2/loan.md", textOf(LOAN)], ["docs/specs/domain/desk/chair.md", textOf(LOAN)])).toStrictEqual(["P5 docs/specs/domain/desk/chair.md doc_type"]);
  });

  it.each<readonly [string, string, readonly string[]]>([
    ["a second block", "---\ndoc_type: entity_spec\n---\n", ["P0 ", "P0 "]], ["a second block without a kind", "---\nentity: fine\n---\n", ["P0 "]], ["one line of dashes", "text\n\n----\n", ["P0 "]], ["a line of dashes with spaces", "  ---  \n", ["P0 "]], ["a long line of dashes between tabs", "\t--------\tend\n", ["P0 "]], ["a line of dashes with a separator of lines that is no end of one", "--- a\u2028b\n", ["P0 "]],
    ["a second block whose dashes have a comment", "--- # second\nentity: fee\n--- # end\n", ["P0 "]], ["two kinds", "doc_type: entity_spec\n\ndoc_type: role_spec\n", ["P0 "]], ["a kind without the line in its name", "doctype: entity_spec\n", ["P0 "]], ["a kind with a hyphen in its name", "doc-type: entity_spec\n", ["P0 "]],
    ["a second block after line ends of an old kind", "text\r---\rdoc_type: access_spec\r---\r", ["P0 ", "P0 "]], ["a kind with a blank in its name", "Doc type: entity_spec\n", ["P0 "]], ["a kind in a code block", "```\ndoc_type: entity_spec\n```\n", ["P0 "]], ["a kind with quotes in capitals", "\"DOC_TYPE\": entity_spec\n", ["P0 "]],
  ])("SM-023 names %s behind the block of a document", (_title, tail, findings) => expect(foundIn(LOAN, [LOAN, `${textOf(LOAN)}${tail}`])).toStrictEqual(findings));
  it.each(["  doc_type: entity_spec", "- doc_type: entity_spec", "**doc_type**: entity_spec", "_doc_type_: entity_spec", "> `doc_type` : entity_spec", "# doc_type: entity_spec"])("SM-023 names a kind behind blanks and signs, as in %j", (line) => expect(foundIn(LOAN, [LOAN, `${textOf(LOAN)}${line}\n`])).toStrictEqual(["P0 "]));
  it.each(["\"doc\\u005ftype\": entity_spec", "? doc_type\n: entity_spec"])("SM-023 names a kind behind a block that writes its own as %j", (key) => expect(foundIn(LOAN, [LOAN, `${textOf(LOAN).replace("doc_type: entity_spec", key)}doc_type: access_spec\n`])).toStrictEqual(["P0 "]));
  it.each([ROLES, STAFF, LOAN_STATES, LOAN_ACCESS])("SM-023 looks behind the block of every document of the domain (%s), which stays one", (file) => expect(foundIn(file, [file, `${textOf(file)}---\n`])).toStrictEqual(["P0 "]));
  it("SM-023 looks behind the block of a document of another kind and of one in another place too, and says both", () => {
    expect(found(["docs/specs/a.md", `${JOB}---\n`], ["docs/specs/b.md", `${textOf(LOAN)}---\n`])).toStrictEqual(["P0 docs/specs/a.md ", "P5 docs/specs/a.md doc_type", "P0 docs/specs/b.md ", "P0 docs/specs/b.md doc_type"]);
  });
  it("SM-023 takes every white space for a blank, every sign for a sign, and three dashes or more for a line of them", () => {
    const ends = (line: string): readonly string[] => foundIn(LOAN, [LOAN, `${textOf(LOAN)}Text.\n${line}\n`]);
    const blanks = Array.from({ length: 0x10000 }, (_, code) => String.fromCodePoint(code)).filter((one) => /\s/u.test(one) && one !== "\n" && one !== "\r");
    expect(blanks.length).toBe(23);
    for (const blank of blanks) expect([blank, ends(`${blank}---`), ends(`---${blank}`), ends(`---${blank}end`), ends(`${blank}doc_type${blank}: x`)]).toStrictEqual([blank, ["P0 "], ["P0 "], ["P0 "], ["P0 "]]);
    for (const sign of charactersOutside(/[A-Za-z0-9]/u)) expect([sign, ends(`${sign}doc_type${sign}: x`)]).toStrictEqual([sign, ["P0 "]]);
    for (const count of [3, 4, 5, 6, 40, 100]) expect([count, ends("-".repeat(count))]).toStrictEqual([count, ["P0 "]]);
  });
  it("SM-023 takes everything for a sign that is neither a letter nor a number, and only that", () => {
    // Every character of Unicode without the two ends of a line and the halves of a pair, and above U+FFFF only some of those that are private or not assigned: they are a million, and each is read alone.
    const characters = Array.from({ length: 0x110000 }, (_, code) => String.fromCodePoint(code)).filter((one) => !/[\n\r\p{Cs}]/u.test(one) && (one.length === 1 || !/[\p{Cn}\p{Co}]/u.test(one) || (one.codePointAt(0) ?? 0) % 0x3ff === 0));
    const [others, signs] = [characters.filter((one) => /[\p{L}\p{N}]/u.test(one)), characters.filter((one) => !/[\p{L}\p{N}]/u.test(one))];
    expect([others.length > 100_000, signs.length > 15_000]).toStrictEqual([true, true]);
    expect(signs.filter((sign) => sightOf(`${sign}doc_type: x\n`).length !== 1 || sightOf(`doc_type${sign}: x\n`).length !== 1)).toStrictEqual([]);
    // Nothing is found, so all of them may stand in one file.
    expect(sightOf(others.flatMap((one) => [`${one}doc_type: x`, `doc_type${one}: x`]).join("\n"))).toStrictEqual([]);
  });
  it("SM-023 sees a kind and a line of dashes behind any number of blanks and signs, in every spelling and with every end of a line", () => {
    for (const count of [0, 1, 2, 3, 4, 5, 7, 8, 40]) for (const blank of [" ", "\t"]) for (const line of ["---", "doc_type: x", "- > doc_type : x"]) expect([count, line, sightOf(`Text.\n${blank.repeat(count)}${line}\n`)]).toStrictEqual([count, line, ["P0 "]]);
    for (const end of ["\n", "\r\n", "\r"]) for (const key of ["doc_type", "doctype", "doc-type", "doc type"]) for (const spelled of [key, key.toUpperCase(), key.replace("d", "D").replace("t", "T")]) expect([end, spelled, sightOf(`Text.${end}${spelled}: x${end}Text.${end}---${end}`)]).toStrictEqual([end, spelled, ["P0 ", "P0 "]]);
  });
  it("SM-023 control: a letter or a digit in front makes a sentence, and a block may close with blanks behind its dashes", () => {
    for (const front of ["a", "Z", "1", "é", "の", "٣", "字 ", "1. "]) expect([front, sightOf(`${front}doc_type: x\n`)]).toStrictEqual([front, []]);
    expect(found([LOAN, "---\n\n# Library", "--- \t \n\n# Library"])).toStrictEqual([]);
  });
  it("SM-023 control: one dash or two, and dashes behind a separator that ends no line, are fine", () => expect(found([LOAN, `${textOf(LOAN)}-\n--\n-- end\na\u2028---\n`])).toStrictEqual([]));
  it("SM-023 names a block that stands behind prose, where it would be taken for prose itself", () => expect(foundIn("docs/specs/domain/fine.md", ["docs/specs/domain/fine.md", `# Fines\n\n${textOf(LOAN)}`])).toStrictEqual(["P0 ", "P0 "]));
  it.each(["---", "doc_type: access_spec"])("SM-023 looks at the last line too (%s), which nothing ends, behind a block and in prose", (line) => {
    expect([foundIn(LOAN, [LOAN, `${textOf(LOAN)}${line}`]), sightOf(`# Fines\n\n${line}`), sightOf(line === "---" ? "# Fines\n---" : line)]).toStrictEqual([["P0 "], ["P0 "], ["P0 "]]);
  });
  it("SM-023 begins to look right behind the block", () => expect(foundIn(LOAN, [LOAN, "---\n\n# Library", "---\ndoc_type: access_spec"])).toStrictEqual(["P0 "]));
  it("SM-023 control: a blank behind the closing line, and a sentence that begins with the word, are fine", () => expect(found([LOAN, "---\n\n# Library", "---  \n\ndoc_type names the kind."])).toStrictEqual([]));
  it("SM-023 control: the block may close with the last line, which nothing ends", () => {
    const [, block = ""] = textOf(LOAN).split(/^---$/mu);
    expect(block).toContain("doc_type: entity_spec");
    expect(foundIn(LOAN, [LOAN, `---${block}---`])).toStrictEqual([]);
  });
  it("SM-023 reads a document behind one U+FEFF, and takes one behind two for a block that stands elsewhere", () => {
    expect([1, 2].map((count) => foundIn(LOAN, [LOAN, `${"\u{FEFF}".repeat(count)}${textOf(LOAN)}`]))).toStrictEqual([[], ["P0 ", "P0 ", "no P5 doc_type"]]);
  });
  it("SM-023 control: dashes that are a part of a line do not end the block, nor do they begin another", () => expect(found([LOAN, "id: loan-entity", "id: loan-entity\n# ---"], ["docs/specs/README.md", "# Notes\n\nA text ---\n---more\n"])).toStrictEqual([]));
  it("SM-023 names one line of dashes in prose, whatever follows", () => expect(foundIn("docs/specs/domain/fine.md", ["docs/specs/domain/fine.md", "# Fines\n\nentity: fine\n---\nMore.\n"])).toStrictEqual(["P0 "]));
  it("SM-023 control: a line of stars, a table and the word in a sentence are prose", () => expect(found([LOAN, `${textOf(LOAN)}***\n\n| a |\n|---|\n| b |\n\nThe key \`doc_type\` names the kind.\nThe block says doc_type: entity_spec here.\nこの文書の doc_type: は種類を示す。\ndoc_type は種類: の名前。\n1. doc_type: names the kind.\ndoc_type 2: a name.\n`])).toStrictEqual([]));

  it.each(["docs/specs/domain", "docs/specs/domain/loan.md", "docs/specs", "docs"])("SM-024 a path of the domain that cannot be read (%s) is named, and a domain without a document is invalid then", (path) => {
    const { groups, findings } = readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE) }, withUnreadable(path));
    expect([groups.domain, findings.map(placeOf)]).toStrictEqual([{ state: "blocked", reason: "invalid" }, [`P7 ${path} `, TABLES_UNREAD]]);
  });
  it("SM-024 the message has the reason that the shell gives, whatever it is", () => {
    const unreadable = ["no permission", "is a link"].map((reason) => ({ ...treeOf(FILES), unreadable: withUnreadable("docs/specs/x")({}).unreadable.map((row) => ({ ...row, reason })) }));
    expect(unreadable.map((tree) => readSpec(productOf(textOf(PRODUCT_FILE)), tree).findings.filter(({ check }) => check === "P7").map(({ message }) => message.replace(/.*: /u, "")))).toStrictEqual([["no permission"], ["is a link"]]);
  });
  it("SM-024 the documents that can be read are named beside the path that cannot", () => {
    const { findings } = readFiles(FILES, withUnreadable("docs/specs/domain/x"));
    expect(findings.map(placeOf)).toStrictEqual([...ALWAYS.slice(0, -1), "P7 docs/specs/domain/x ", TABLES_UNREAD]);
  });
  it("SM-024 every listed file that gives no text is named, and makes the domain invalid when it stands there", () => {
    const silent = (...paths: readonly string[]) => readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE), ...Object.fromEntries(paths.map((path) => [path, ""])) }, (files) => ({ ...treeOf(files), read: () => null }));
    expect([silent(LOAN, STAFF), silent("docs/specs/a.md")].map(({ groups, findings }) => [groups.domain, findings.map(placeOf)])).toStrictEqual([
      [{ state: "blocked", reason: "invalid" }, [`P7 ${LOAN} `, `P7 ${STAFF} `, TABLES_UNREAD]], [{ state: "blocked", reason: "missing" }, ["P7 docs/specs/a.md ", `P7 ${PRODUCT_FILE} `, TABLES_UNREAD]],
    ]);
  });
  it("SM-024 control: a file with another ending is refused for that alone, also when it gives no text", () => {
    const { findings } = readFiles({ ...FILES, "docs/specs/a.png": "" }, (files) => ({ ...treeOf(files), read: (path) => (path === "docs/specs/a.png" ? null : (files[path] ?? null)) }));
    expect(findings.map(placeOf).filter((place) => !ALWAYS.includes(place))).toStrictEqual(["P0 docs/specs/a.png "]);
  });
  it("SM-024 control: a path beside the domain is named and is not of the domain, and one outside of the root is not named", () => {
    const { groups, findings } = readFiles({ [PRODUCT_FILE]: textOf(PRODUCT_FILE) }, withUnreadable("docs/specs/backend", "docs/spec", "docs/specs2", "docs/specs/dom", "docs/specs/domains", "docs/specs/product.md", "app"));
    expect([groups.domain, findings.map(placeOf)]).toStrictEqual([{ state: "blocked", reason: "missing" }, ["P7 docs/specs/backend ", "P7 docs/specs/dom ", "P7 docs/specs/domains ", "P7 docs/specs/product.md ", `P7 ${PRODUCT_FILE} `, TABLES_UNREAD]]);
  });

  const BROKEN: readonly Change[] = [uses("jobs"), ["docs/specs/x.txt", ""], ["docs/specs/a.md", JOB], ["docs/specs/domain/z.txt", ""]];
  it("SM-025 the findings are sorted, wherever they were found", () => {
    const { findings } = read(...BROKEN);
    expect(findings).toStrictEqual(sortFindings(findings));
    const product = readProduct(textOf(PRODUCT_FILE).replace("id: product-roots", "id: Product").replace("specs: docs/specs", "specs: /").replace("closing: 090_privileges.sql", "closing: /"));
    expect(product.findings.map(({ at }) => at.pointer)).toStrictEqual(["id", "migrations.closing", "roots.specs"]);
  });
  it("SM-025 control: there are some of the product, of the domain and of files beside it", () => expect(new Set(found(...BROKEN))).toStrictEqual(new Set([`P7 ${PRODUCT_FILE} `, "P0 docs/specs/x.txt ", "P5 docs/specs/a.md doc_type", "P0 docs/specs/domain/z.txt "])));

  it("SM-027 every finding names its owner, the product or a file, and the word that it is about, and says what to do", () => {
    const decl = productOf(textOf(PRODUCT_FILE));
    const tree = { ...treeOf({ "docs/specs/a.txt": "", "docs/specs/b.md": JOB, "docs/specs/c.md": textOf(LOAN), "docs/specs/d.md": "----\ndoc_type: x\n", "docs/specs/domain/e.md": textOf(LOAN), "docs/specs/f.md": "" }), unreadable: withUnreadable("docs/specs/g")({}).unreadable };
    const { findings } = readSpec({ ...decl, uses: ["jobs"], implemented: ["loan"] }, { ...tree, read: (path) => (path === "docs/specs/f.md" ? null : tree.read(path)) });
    const empty = readSpec({ ...decl, roots: { ...decl.roots, specs: null } }, treeOf({})).findings;
    const rows: readonly (readonly [string, string])[] = [
      ["P0 file docs/specs/a.txt ", "`.md`"], ["P5 file docs/specs/b.md doc_type", "`job_spec`"], ["P0 file docs/specs/c.md doc_type", "`entity_spec`"], ["P0 file docs/specs/d.md ", "`doc_type`"], ["P0 file docs/specs/d.md ", "line of dashes"], ["P5 file docs/specs/domain/e.md doc_type", "`entity_spec`"],
      ["P7 file docs/specs/f.md ", "`docs/specs/f.md`"], ["P7 file docs/specs/g ", "`docs/specs/g` cannot be read: no permission"], ["P7 product product ", "`data_tables`"], ["P5 product product implemented", "`implemented`"], ["P5 product product uses[0]", "`jobs`"],
      ["P7 product product ", "document of the domain"], ["P7 product product ", "`roots.specs`"], ["P5 product product uses[0]", "`data_tables`"],
    ];
    expect(saysOf([...findings, ...empty], rows.map(([, word]) => word))).toStrictEqual(said(rows));
    expect([...findings, ...empty].filter(({ fix }) => fix === "")).toStrictEqual([]);
  });
  it("SM-027 the findings of `readProduct` do so too", () => {
    const text = document("doc_type: product_roots", "scope: common", "id: Product", "roots:", "  specs: /", "migrations:", "  opening: /", "  closing: /", "uses: [jobs, jobs]");
    const rows: readonly (readonly [string, string])[] = [["P4 product product id", "The id `Product` is not made of"], ["P4 product product migrations.closing", "`/`"], ["P6 product product migrations.closing", "The migration `/`"], ["P4 product product migrations.opening", "`/`"], ["P4 product product roots.specs", "`/`"], ["P6 product product uses[1]", "The group of `uses` `jobs`"]];
    expect(saysOf(readProduct(text).findings, rows.map(([, word]) => word))).toStrictEqual(said(rows));
    expect(saysOf(readProduct(JOB).findings, ["`product_roots`"])).toStrictEqual([[`P0 file ${PRODUCT_FILE} doc_type`, true]]);
  });
  it("SM-027 control: a finding of the module `syntax` is passed on as it is", () => {
    const text = textOf(PRODUCT_FILE).replace("scope: common\n", "");
    expect(readProduct(text).findings).toStrictEqual(parseDoc("product_roots", text, PRODUCT_FILE).findings);
    const bare = document("doc_type: product_roots");
    expect(parseDoc("product_roots", bare, PRODUCT_FILE).findings.length).toBeGreaterThan(2);
    expect(readProduct(bare).findings).toStrictEqual(sortFindings(parseDoc("product_roots", bare, PRODUCT_FILE).findings));
    expect(read(["docs/specs/fee.md", UNREADABLE]).findings.filter(({ check }) => check === "SYN1")).toStrictEqual(sniffKind(UNREADABLE, "docs/specs/fee.md").findings);
  });
  it("SM-027 control: without the change there is no such finding", () => expect([found(), readProduct(textOf(PRODUCT_FILE)).findings]).toStrictEqual([[], []]));
});
