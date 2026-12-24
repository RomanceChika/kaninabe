import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readBook } from "../../../shared/src/book-reader.ts";
import { architectureSchema } from "../../../shared/src/schemas.ts";
import { bookFindings, readRoutes } from "../book-routes.ts";
import { book, root, routes } from "./support.ts";

describe("the route table of section 26 of the real book", () => {
  const real = architectureSchema.parse(JSON.parse(readFileSync(root("architecture.json"), "utf8"))).gate.routes;
  const rows = readRoutes(readBook(book));

  it("has the rows of gate.routes of architecture.json, and no other", () => {
    expect(bookFindings(real, rows)).toEqual([]);
  });

  it("is the same list as the routes that the other tests give to the program", () => {
    expect(real).toEqual(routes);
  });
});
