import { describe, expect, it, vi } from "vitest";
import { readBindings } from "../../../shared/src/bindings.ts";
import type { Bindings } from "../../../shared/src/bindings.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { identityOf } from "../identity.ts";

type Value = string | boolean | readonly string[] | undefined;
/** The bindings with an `identity` block made as data (the file's reader cannot write a tab, a quote or a backslash in a string); a key given as `undefined` is left out. */
const blockOf = (over: Record<string, Value> = {}): Record<string, Value> => ({
  author_name: "A",
  author_email: "a@example.com",
  committer_name: "C",
  committer_email: "c@example.com",
  refused_keys: ["first-key", "second-key"],
  ...over,
});
const bindingsOf = (over?: Record<string, Value>): Bindings => {
  const identity: Record<string, string | boolean | readonly string[]> = {};
  for (const [key, value] of Object.entries(blockOf(over))) if (value !== undefined) identity[key] = value;
  return { identity };
};
const of = (over?: Record<string, Value>) => identityOf(bindingsOf(over));

describe("identityOf (ST-33, 4.2)", () => {
  it("gives the values of a well-formed block", () => {
    expect(of()).toEqual({ author: { name: "A", email: "a@example.com" }, committer: { name: "C", email: "c@example.com" }, refusedKeys: ["first-key", "second-key"] });
  });

  it("reads the real file of the repository", () => {
    const real = identityOf(readBindings(readRoot("bindings.yaml")));
    expect(real).not.toBe("absent");
    expect(real).not.toBe("malformed");
    expect(real).toMatchObject({ refusedKeys: ["co-authored-by", "claude-session"] });
  });

  it("is absent when the bindings have no key identity", () => {
    expect(identityOf(readBindings('other: "x"\n'))).toBe("absent");
    expect(identityOf({})).toBe("absent");
  });

  it("is malformed when the key is bound to a string", () => {
    expect(identityOf(readBindings('identity: "x"\n'))).toBe("malformed");
  });

  it.each(["author_name", "author_email", "committer_name", "committer_email", "refused_keys"])("is malformed when %s is missing", (key) => {
    expect(of({ [key]: undefined })).toBe("malformed");
  });

  it("is malformed with a sixth key", () => {
    expect(of({ extra: "x" })).toBe("malformed");
  });

  it("is malformed with a string where the list belongs and a list where a string belongs", () => {
    expect(of({ refused_keys: "first-key" })).toBe("malformed");
    expect(of({ author_name: ["a"] })).toBe("malformed");
    expect(of({ author_name: true })).toBe("malformed");
  });

  describe.each(["author_name", "author_email", "committer_name", "committer_email"])("the string %s", (key) => {
    const bad = (value: string): void => expect(of({ [key]: value })).toBe("malformed");
    const good = (value: string): void => expect(of({ [key]: value })).not.toBe("malformed");
    it("(a) is not empty", () => bad(""));
    it("(b) is at most 256 bytes in UTF-8: 256 passes, 257 fails, with a non-ASCII letter too", () => {
      good("x".repeat(256));
      bad("x".repeat(257));
      good("é".repeat(128));
      bad("é".repeat(128) + "x");
      bad("é".repeat(129));
    });
    it("(c) holds no control character, no U+007F, no U+FFFD, no < and no >", () => {
      for (const c of ["\u0001", "\u001f", "\t", "\u007f", "�", "<", ">"]) bad(`a${c}b`);
    });
    it("(d) neither starts nor ends with a space or one of , : ; \" ' \\", () => {
      for (const c of [" ", ",", ":", ";", '"', "'", "\\"]) {
        bad(`${c}a`);
        bad(`a${c}`);
        good(`a${c}b`);
      }
    });
  });

  it("reads a block that the reader of the file gives, as the real file does", () => {
    const given = readBindings('identity:\n  author_name: "A"\n  author_email: "a@example.com"\n  committer_name: "C"\n  committer_email: "c@example.com"\n  refused_keys: [first-key]\n');
    expect(identityOf(given)).toEqual({ author: { name: "A", email: "a@example.com" }, committer: { name: "C", email: "c@example.com" }, refusedKeys: ["first-key"] });
  });

  describe("refused_keys", () => {
    const list = (...items: string[]): string[] => items;
    it("is malformed when empty, with a duplicate, with an item that starts with a digit, with an item of 65 characters", () => {
      expect(of({ refused_keys: [] })).toBe("malformed");
      expect(of({ refused_keys: list("a", "a") })).toBe("malformed");
      expect(of({ refused_keys: list("1a") })).toBe("malformed");
      expect(of({ refused_keys: list("a".repeat(65)) })).toBe("malformed");
      expect(of({ refused_keys: list("Upper") })).toBe("malformed");
      expect(of({ refused_keys: JSON.parse("[5]") })).toBe("malformed");
    });
    it("holds an item of 64 characters and a hyphen inside", () => {
      expect(of({ refused_keys: list("a".repeat(64)) })).not.toBe("malformed");
      expect(of({ refused_keys: list("a-b-1") })).not.toBe("malformed");
    });
  });

  it("is malformed, and throws and prints nothing, for a block of another shape", () => {
    const print = vi.spyOn(process.stdout, "write");
    for (const given of [{ identity: true }, { identity: ["x"] }, { identity: {} }]) expect(identityOf(given)).toBe("malformed");
    expect(print).not.toHaveBeenCalled();
    print.mockRestore();
  });
});
