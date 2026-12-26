import { defineKind, s } from "@kaninabe/spec/syntax";

export const productRoots = defineKind({
  id: "product_roots",
  docType: "product_roots",
  standard: "docs/rules/meta/standards/doc_types.md",
  body: s.object({
    scope: s.oneOf(["common"], "area of the document"),
    id: s.text("id of the document"),
    roots: s.object({ specs: s.text("directory of the specs") }),
    migrations: s.opt(s.object({
      opening: s.text("migration that makes the schemas; the first one"),
      closing: s.text("migration that settles the privileges; the last one"),
    }), "neutral"),
    uses: s.list(s.oneOf([
      "actions", "queries", "data_tables", "notifications", "jobs", "config", "auth", "guarantees", "external", "surface", "screens", "usecases",
      "ux_principles", "design_tokens",
    ], "group of kinds in use")),
  }),
});
