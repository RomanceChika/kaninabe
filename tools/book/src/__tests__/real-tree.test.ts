import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { main } from "../main.ts";
import { nodeIo } from "../node-io.ts";
import { GREEN } from "./support.ts";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const argv = [`${root}arch/v3/interfaces.md`, `${root}arch/v3/module-tree.json`, root];

/** Runs `main` with the real `Io`, and takes what it writes to the two streams. */
const run = (words: readonly string[]) => {
  const written = { out: "", err: "" };
  const spy = (stream: NodeJS.WriteStream, key: "out" | "err") =>
    vi.spyOn(stream, "write").mockImplementation((chunk: string | Uint8Array) => {
      written[key] += String(chunk);
      return true;
    });
  try {
    spy(process.stdout, "out");
    spy(process.stderr, "err");
    return { code: main(words, nodeIo()), ...written };
  } finally {
    vi.restoreAllMocks();
  }
};

describe("the real book and the real tree of this repository", () => {
  // The book marks no entry as landed yet and the entries of the module tree are `export {};`, so nothing is compared
  // and the verdict is green. The comparison starts when a later change adds marks and declarations together.
  it("agree", () => {
    expect(run(argv)).toEqual(GREEN);
  });

  it("gives no verdict through the real Io when the book is not there", () => {
    expect(run([`${root}no-such-book.md`, ...argv.slice(1)])).toEqual({ code: 2, out: "", err: "book: cannot read the book\n" });
  });
});
