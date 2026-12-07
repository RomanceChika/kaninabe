import { describe, expect, it } from "vitest";
import { readBook } from "../../../shared/src/book-reader.ts";
import { headingsOf } from "../headings.ts";

describe("headingsOf", () => {
  it("maps each section number of the book to its heading text", () => {
    const book = readBook("# Title\n\n## 0. How to read\n\ntext\n\n## 1. `base`, unit `findings`\n");
    expect([...headingsOf(book)]).toEqual([
      [0, "How to read"],
      [1, "`base`, unit `findings`"],
    ]);
  });
});
