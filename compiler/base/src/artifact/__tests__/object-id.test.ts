import { objectId, type ObjectId, type SchemaObjectKind } from "@kaninabe/base/artifact";
import { describe, expect, it } from "vitest";

const KINDS: Record<SchemaObjectKind, true> = {
  schema: true, table: true, constraint: true, index: true, sequence: true, trigger: true, function: true, policy_set: true, view: true, acl: true, acl_sweep: true, exposure: true,
};
const ALLOWED = "(),.0123456789[]_abcdefghijklmnopqrstuvwxyz";
const ALL = Object.keys(KINDS).filter((kind): kind is SchemaObjectKind => kind in KINDS);
const made = (kind: SchemaObjectKind, key: string): string | undefined => {
  try {
    return objectId(kind, key);
  } catch {
    return undefined;
  }
};
/** False only when every kind throws. A key that is taken comes back as it was given. */
const accepts = (key: string): boolean => {
  const ids = ALL.map((kind) => made(kind, key));
  if (ids.every((id) => id === undefined)) return false;
  expect(ids).toEqual(ALL.map((kind) => `${kind}:${key}`));
  return true;
};

describe("objectId", () => {
  it("AR-034: is the kind, a colon and the key, for every kind", () => {
    expect(ALL.map((kind) => objectId(kind, "library.loans"))).toEqual(ALL.map((kind) => `${kind}:library.loans`));
    const types = ["uuid", "text", "boolean", "integer", "bigint", "numeric", "timestamp with time zone", "date", "jsonb", "tstzrange", "daterange", "base.loans"];
    const lend = `library.lend(${types.flatMap((type) => [type, `${type}[]`]).join(",")})`;
    const ids: ObjectId[] = [objectId("function", lend), objectId("trigger", "library.loans.closed"), objectId("acl", "closing"), objectId("table", "a")];
    expect(ids).toEqual([`function:${lend}`, "trigger:library.loans.closed", "acl:closing", "table:a"]);
  });

  it("AR-035: takes lower-case letters, digits and _ . , ( ) [ ] at every place of the key, a space between two words, and no other character", () => {
    const chars = Array.from({ length: 256 }, (_, code) => String.fromCharCode(code));
    const taken = (place: (char: string) => string): string => chars.filter((char) => accepts(place(char))).join("");
    for (const place of [(char: string) => `${char}a`, (char: string) => `a${char}`, (char: string) => char]) expect(taken(place)).toBe(ALLOWED);
    expect(taken((char) => `a${char}a`)).toBe(` ${ALLOWED}`);
    expect(["\u2028", "\uff41", "\uff11", "\ud800", "\u{1f4d6}"].filter((char) => accepts(`a${char}a`) || accepts(char))).toEqual([]);
    expect(accepts("a".repeat(100_000))).toBe(true);
  });

  it.each(["", " ", " a", "a ", "a  b", "library.loans\n-- x", "a\n"])("AR-035: throws on the key %j", (key) => {
    for (const kind of ALL) expect(() => objectId(kind, key)).toThrow();
  });
});
