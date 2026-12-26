import { describe, expect, it } from "vitest";
import { aggregateOf, subjectOf, tableNameOf } from "@kaninabe/spec/model";
import type { Spec } from "@kaninabe/spec/model";
import { aggregate, book, loan, member, origin, specOf } from "./library.ts";

// A-10a, arch/v3/interfaces.md section 7: the names of a specification.

const library: Spec = specOf([loan, book, member]);
const blocked = { state: "blocked", reason: "invalid" } as const;
const FAR = ["", "Loan", "loan ", " loan", "loan-item", "loan_item", "loans", "loa", "constructor", "__proto__", "a\"b", "a\\b", "a\nb"];

describe("aggregateOf", () => {
  it("SM-007 gives the aggregate itself, wherever it stands in the list", () => {
    expect([aggregateOf(library, "loan") === loan, aggregateOf(library, "book") === book, aggregateOf(library, "member") === member]).toStrictEqual([true, true, true]);
  });

  it("SM-007 control: the name decides, not the table and not the place", () => {
    const swapped = specOf([aggregate("book", "loans", []), aggregate("loan", "books", [])]);
    expect(aggregateOf(swapped, "loan").table).toBe("books");
  });

  it("SM-007 the name of the aggregate decides, not the one of its entity", () => {
    const odd = { ...loan, entity: { ...loan.entity, name: "book" } };
    expect([aggregateOf(specOf([odd, book]), "loan") === odd, aggregateOf(specOf([odd, book]), "book") === book]).toStrictEqual([true, true]);
  });

  it("SM-007 a group that is blocked does not stop it", () => {
    const stopped: Spec = { ...library, actions: blocked, queries: blocked, dataTables: blocked, notifications: blocked, jobs: blocked, config: blocked, auth: blocked, guarantees: blocked, external: blocked, surface: blocked, screens: blocked, usecases: blocked, uxPrinciples: blocked, designTokens: blocked };
    expect(aggregateOf(stopped, "member")).toBe(member);
  });

  it("SM-008 throws for a name that no aggregate has, and names it", () => {
    for (const name of FAR) expect(() => aggregateOf(library, name)).toThrow(`no aggregate is named ${JSON.stringify(name)}`);
    expect(() => aggregateOf(specOf([]), "loan")).toThrow('no aggregate is named "loan"');
  });

  it("SM-008 throws for a name that only the entity, the label or the table of an aggregate has", () => {
    const lending = specOf([{ ...loan, label: "Lending", entity: { ...loan.entity, name: "lending" } }]);
    for (const name of ["lending", "Lending", "loans"]) expect(() => aggregateOf(lending, name)).toThrow(`no aggregate is named ${JSON.stringify(name)}`);
    expect(aggregateOf(lending, "loan").label).toBe("Lending");
  });

  it("SM-008 control: with an aggregate of that name it does not", () => {
    for (const name of FAR) expect(aggregateOf(specOf([loan, aggregate(name, "t", [])]), name).name).toBe(name);
  });
});

describe("tableNameOf", () => {
  it("SM-009 a table that the entity names is taken as it is written", () => {
    const tables = ["people", "", "Loan", "box", " people ", "public.people", "old-people", "person", "p".repeat(100)];
    expect(tables.map((table) => tableNameOf("person", table))).toStrictEqual(tables);
  });

  it("SM-009 control: without one the rule makes it", () => expect(tableNameOf("person", undefined)).toBe("persons"));

  it("SM-010 the plural: `es` after s, x, z, ch and sh; `ies` for a y behind a consonant; `s` otherwise", () => {
    const plurals = {
      bus: "buses", glass: "glasses", box: "boxes", waltz: "waltzes", branch: "branches", dish: "dishes",
      category: "categories", copy: "copies", reply: "replies", y: "ys",
      book: "books", loan: "loans", loan_item: "loan_items", store: "stores", type: "types", month: "months", bach_note: "bach_notes", loan_2: "loan_2s", c: "cs", h: "hs",
      match: "matches", arch: "arches", crash: "crashes", bush: "bushes", photo: "photos", shelf: "shelfs", knife: "knifes", child: "childs", loan_y: "loan_ies", loan_2y: "loan_2ies", BUS: "BUSs", DAy: "DAies", CATEGORY: "CATEGORYs",
    };
    expect(Object.keys(plurals).map((name) => tableNameOf(name, undefined))).toStrictEqual(Object.values(plurals));
  });

  it("SM-010 a long name is not cut", () => expect(tableNameOf("a".repeat(100), undefined)).toBe(`${"a".repeat(100)}s`));

  it("SM-010 control: a y behind a vowel, or behind nothing, stays", () => {
    expect(["day", "key", "toy", "guy", "taxiy"].map((name) => tableNameOf(name, undefined))).toStrictEqual(["days", "keys", "toys", "guys", "taxiys"]);
  });
});

describe("subjectOf", () => {
  it("SM-011 is the kind and the id, and nothing of the node", () => {
    expect(subjectOf(loan, "aggregate", "loan")).toStrictEqual({ kind: "aggregate", id: "loan" });
    expect(subjectOf({ origin }, "field", "loan.book_id")).toStrictEqual({ kind: "field", id: "loan.book_id" });
  });

  it("SM-011 control: another kind or id is another subject, and an id stays as it is written", () => {
    expect(subjectOf(loan, "event", "loan")).toStrictEqual({ kind: "event", id: "loan" });
    expect(subjectOf(loan, "aggregate", "book")).toStrictEqual({ kind: "aggregate", id: "book" });
    expect(subjectOf(loan, "invariant", " INV-LOAN-002 ")).toStrictEqual({ kind: "invariant", id: " INV-LOAN-002 " });
  });
});
