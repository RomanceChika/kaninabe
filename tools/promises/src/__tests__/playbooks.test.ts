import { describe, expect, it } from "vitest";
import { at, expectGreen, expectNoVerdict, expectRed, num, run } from "./support.ts";

const bindings = (...values: readonly (readonly [string, string])[]): string =>
  values.map(([key, value], index) => `actor-n${index}:\n  ${key}: "${value}"\n`).join("");
const playbooks = (words: string, docs: Record<string, string>) =>
  run(["playbooks", "b.yaml", "docs"], { "b.yaml": words, ...Object.fromEntries(Object.entries(docs).map(([path, text]) => [`docs/${path}`, text])) });
const alpha = bindings(["model", "alpha"]);
const one = (text: string, words: string = alpha) => playbooks(words, { "a.md": text });

describe("the words of the playbooks", () => {
  it("is red when a playbook names a model, with the file, the line and the word", () => {
    expectRed(playbooks(alpha, { "a.md": "one\ntwo alpha three\n" }), 1, "a.md", num(2), "alpha");
  });

  it("is green when no playbook names a word", () => {
    expectGreen(playbooks(alpha, { "a.md": "one\ntwo three\n" }));
  });

  it("does not tell upper case from lower case", () => {
    expectRed(playbooks(alpha, { "a.md": "an ALPHA here" }), 1, "a.md", num(1));
  });

  it.each(["model", "guard_read_model", "author_name", "committer_name", "name"])("takes the words from the key %s", (key) => {
    expectRed(playbooks(bindings([key, "alpha"]), { "a.md": "alpha" }), 1, "alpha");
  });

  it("takes an actor id (a top-level key that starts with actor-) as a word, and no other top-level key", () => {
    expectRed(one("see actor-alpha here", "actor-alpha:\n  model: beta\n"), 1, "actor-alpha");
    expectGreen(one("see gamma here", "gamma:\n  model: beta\n"));
    expectGreen(one("see actor-alpha here", "kind-alpha:\n  model: beta\nactor-other:\n  model: beta\n"));
  });

  it("does not take the words from a key that is not one of the sources (service, request)", () => {
    expectGreen(playbooks(bindings(["model", "beta"], ["service", "alpha"], ["request", "alpha"]), { "a.md": "alpha" }));
  });

  it("names a word once for a place when the bindings repeat it, and does not take an empty value for a word", () => {
    expectRed(playbooks(bindings(["model", "alpha"], ["guard_read_model", "alpha"], ["author_name", ""], ["name", "alpha"]), { "a.md": "alpha" }), 1, "alpha");
  });

  it("names two words of one line as two findings, in the order of the text of the findings", () => {
    const result = playbooks(bindings(["model", "beta"], ["model", "alpha"]), { "a.md": "beta and alpha" });
    expectRed(result, 2, "a.md", "alpha");
    expectRed(result, 2, "a.md", "beta");
    expect(at(result, "alpha")).toBeLessThan(at(result, "beta"));
  });

  it("looks in a folder under the folder, and only in the *.md files", () => {
    expectRed(playbooks(alpha, { "deep/er/a.md": "alpha", "a.txt": "alpha" }), 1, "deep/er/a.md", num(1));
    expectGreen(playbooks(alpha, { "a.md": "none", "a.txt": "alpha" }));
  });
});

describe("the form of a value of the bindings", () => {
  const withValue = (value: string) => `x:\n  model: ${value}\n`;

  it.each([
    ["double quotes", '"alpha"'],
    ["single quotes", "'alpha'"],
    ["no quotes", "alpha"],
    ["no quotes and a comment", "alpha # the model"],
    ["double quotes and a comment", '"alpha" # the model'],
    ["single quotes and a comment", "'alpha'   # the model"],
    ["no quotes and spaces after it", "alpha   "],
  ])("takes the word without the quotes and the comment: %s", (_name, value) => {
    expectRed(one("the alpha here", withValue(value)), 1, "a.md", "alpha");
    expectGreen(one("the beta here, # the model", withValue(value)));
  });

  it("does not take the comment for a part of the word (near-miss), and takes a quoted value with a space as it is", () => {
    expectGreen(one("# the model", withValue("alpha # the model")));
    expectRed(one("the model", withValue("'the model'")), 1, "the model");
  });

  it("takes a # inside of a quoted value, and a # that is not after a space, as a part of the value", () => {
    expectRed(one("a alpha#b here", withValue("'alpha#b'")), 1, "alpha#b");
    expectRed(one("a alpha#b here", withValue("alpha#b")), 1, "alpha#b");
  });

  it("takes a key with nothing but a comment as having no value", () => {
    expectNoVerdict(playbooks("x:\n  model: # c\n", { "a.md": "x" }));
    expectRed(playbooks("actor-n0: # c\n  model: # c\n", { "a.md": "see actor-n0" }), 1, "actor-n0");
  });

  it.each([
    ["an unterminated double quote", '"alpha'],
    ["an unterminated single quote", "'alpha"],
    ["a double quote that has text after it", '"alpha" beta'],
    ["a single quote that has text after it", "'alpha' beta"],
    ["a block scalar", "|"],
    ["a folded block scalar", ">"],
    ["a flow list", "[alpha, beta]"],
    ["a flow mapping", "{ a: b }"],
    ["a value with a colon and a space", "alpha: beta"],
    ["a backslash in double quotes", '"al\\pha"'],
    ["an anchor", "&a alpha"],
    ["an alias", "*a"],
    ["a tag", "!!str alpha"],
  ])("gives no verdict for %s", (_name, value) => {
    expectNoVerdict(playbooks(withValue(value), { "a.md": "alpha" }));
  });

  it("does not look at the form of a value of a key that is not read (a flow value, an odd form)", () => {
    const text = "x:\n  model: alpha\n  refused_keys: [ a, b ]\n  other: { a: b }\n  more: &a beta\n  last: \"c\" d\n";
    expectRed(playbooks(text, { "a.md": "alpha" }), 1, "alpha");
    expectGreen(playbooks(text, { "a.md": "none" }));
  });

  it("gives no verdict for a line that goes on under a key that is not read (a block list), as under a key that is read", () => {
    expectNoVerdict(playbooks("x:\n  model: alpha\n  other:\n    - a\n", { "a.md": "none" }));
  });

  it("gives no verdict for a block scalar whose text is on the next lines", () => {
    expectNoVerdict(playbooks("x:\n  model: |\n    alpha\n    beta\n", { "a.md": "alpha" }));
  });
});

describe("the word unit", () => {
  it("matches where the characters before and after are not ASCII letters or digits", () => {
    for (const text of ["alpha", "(alpha)", "x-alpha-y", "x_alpha_y", "alpha.", "`alpha`", "アルファalpha日本"]) expectRed(one(text), 1, "alpha");
  });

  it("does not match inside a longer run of letters or digits (near-miss)", () => {
    for (const text of ["alphas", "xalpha", "alpha2", "2alpha", "Alphabet", "betaalpha"]) expectGreen(one(text));
  });

  it("matches opus with Opus and not with opuses", () => {
    const opus = bindings(["model", "opus"]);
    expectRed(one("the Opus model", opus), 1, "opus");
    expectGreen(one("many opuses", opus));
  });

  it("looks at each place of a line, not at the first one only", () => {
    expectRed(one("alphas then alpha"), 1, "a.md", num(1));
  });
});

describe("the words that cannot be had", () => {
  it("gives no verdict when the bindings hold no word, and does not take an empty list for green", () => {
    expectNoVerdict(playbooks("service: x\n", { "a.md": "x" }));
    expectNoVerdict(playbooks('svc:\n  model: ""\n', { "a.md": "x" }));
  });

  it("takes an actor- key alone as a word, so that there is a verdict (control of the case above)", () => {
    expectGreen(playbooks("actor-n0:\n  service: x\n", { "a.md": "none" }));
    expectRed(playbooks("actor-n0:\n  service: x\n", { "a.md": "see actor-n0" }), 1, "a.md", "actor-n0");
  });

  it("gives no verdict when the bindings or the folder are not there", () => {
    expectNoVerdict(run(["playbooks", "b.yaml", "docs"], { "docs/a.md": "x" }));
    expectNoVerdict(run(["playbooks", "b.yaml", "docs"], { "b.yaml": alpha }));
  });

  it("gives no verdict when the folder has no *.md at all, and does not take it for green (control: one *.md is green)", () => {
    expectNoVerdict(playbooks(alpha, { "a.txt": "none", "deep/b.json": "none" }));
    expectNoVerdict(playbooks(alpha, { "deep/a.txt": "alpha" }));
    expectGreen(playbooks(alpha, { "deep/a.md": "none", "b.txt": "alpha" }));
  });

  it("gives no verdict when the bindings are malformed", () => {
    expectNoVerdict(playbooks("model: alpha: beta: [\n", { "a.md": "x" }));
  });
});
