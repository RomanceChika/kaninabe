import { toCanonicalJson } from "@kaninabe/base/findings";
import { describe, expect, it, vi } from "vitest";

/** A passing input with one place (`at.here`) that a test replaces. */
const holding = (here: unknown) => ({ name: "loan", at: { here } });

const refused = (value: unknown) => {
  expect(typeof toCanonicalJson).toBe("function");
  expect(() => toCanonicalJson(value)).toThrow();
};
const oneChange = (here: unknown) => {
  expect(toCanonicalJson(holding("x"))).toBe('{"at":{"here":"x"},"name":"loan"}');
  expect(() => toCanonicalJson(holding(here))).toThrow();
};

describe("toCanonicalJson", () => {
  it("DG-016 prints keys in sorted order at every depth, whatever order they were set in", () => {
    const one = { b: "2", a: [{ d: "4", c: "3" }] };
    const other = { a: [{ c: "3", d: "4" }], b: "2" };
    expect(toCanonicalJson(one)).toBe('{"a":[{"c":"3","d":"4"}],"b":"2"}');
    expect(toCanonicalJson(other)).toBe('{"a":[{"c":"3","d":"4"}],"b":"2"}');
  });

  it("DG-016 control: another value under one key gives another text", () => {
    expect(toCanonicalJson({ b: "2", a: "1" })).toBe(toCanonicalJson({ a: "1", b: "2" }));
    expect(toCanonicalJson({ b: "2", a: "1" })).not.toBe(toCanonicalJson({ a: "1", b: "3" }));
  });

  it("DG-016 puts keys of digits only in code unit order, not in the order of their numbers", () => {
    expect(toCanonicalJson({ "2": 2, "10": 1 })).toBe('{"10":1,"2":2}');
    expect(toCanonicalJson({ b: 0, "2": 2, "10": 1, A: 3, "-1": 4 })).toBe('{"-1":4,"10":1,"2":2,"A":3,"b":0}');
  });

  it("DG-017 prints array items in the given order", () => {
    expect(toCanonicalJson(["b", "c", "a"])).toBe('["b","c","a"]');
  });

  it("DG-017 control: swapping two items gives another text", () => {
    expect(toCanonicalJson(["b", "c", "a"])).not.toBe(toCanonicalJson(["c", "b", "a"]));
  });

  it("DG-018 throws on a function", () => {
    refused(() => "x");
    refused(holding(() => "x"));
    refused(["x", () => "x"]);
  });

  it("DG-018 control: a function in place of a text makes it throw", () => {
    oneChange(() => "x");
  });

  it("DG-019 throws on a Map", () => {
    refused(new Map());
    refused(holding(new Map([["a", "1"]])));
  });

  it("DG-019 control: a Map in place of a text makes it throw", () => {
    oneChange(new Map());
  });

  it("DG-020 throws on a Set", () => {
    refused(new Set());
    refused(holding(new Set(["a"])));
  });

  it("DG-020 control: a Set in place of a text makes it throw", () => {
    oneChange(new Set());
  });

  it("DG-021 throws on undefined", () => {
    refused(undefined);
    refused(holding(undefined));
    refused(["x", undefined]);
  });

  it("DG-021 control: undefined in place of a text makes it throw", () => {
    oneChange(undefined);
  });

  it("DG-022 throws on a cycle", () => {
    const itself: Record<string, unknown> = {};
    itself["self"] = itself;
    refused(itself);
    const list: unknown[] = [];
    list.push({ back: list });
    refused(list);
  });

  it("DG-022 control: one value used twice prints, and pointing it back to its holder throws", () => {
    const child: Record<string, unknown> = { a: "1" };
    const holder = { first: child, second: child };
    expect(toCanonicalJson(holder)).toBe('{"first":{"a":"1"},"second":{"a":"1"}}');
    child["a"] = holder;
    expect(() => toCanonicalJson(holder)).toThrow();
  });

  it("DG-030 prints no white space and no trailing newline", () => {
    expect(toCanonicalJson({ b: ["x", { c: "y" }], a: {}, d: [] })).toBe('{"a":{},"b":["x",{"c":"y"}],"d":[]}');
  });

  it("DG-030 control: a space inside a text is kept, and a newline inside a text adds no line to the output", () => {
    expect(toCanonicalJson({ a: "xy" })).toBe('{"a":"xy"}');
    expect(toCanonicalJson({ a: "x y" })).toBe('{"a":"x y"}');
    expect(toCanonicalJson({ a: "x\ny" })).toBe('{"a":"x\\ny"}');
  });

  it("DG-031 prints null, true, false and finite numbers", () => {
    expect(toCanonicalJson(null)).toBe("null");
    expect(toCanonicalJson({ a: [true, false] })).toBe('{"a":[true,false]}');
    expect(toCanonicalJson({ a: null, b: [0, 1, -2, 0.5] })).toBe('{"a":null,"b":[0,1,-2,0.5]}');
  });

  it("DG-031 control: null, a boolean or a number in place of a text prints without quotes", () => {
    expect(toCanonicalJson(holding(true))).toBe('{"at":{"here":true},"name":"loan"}');
    expect(toCanonicalJson(holding("1"))).toBe('{"at":{"here":"1"},"name":"loan"}');
    expect(toCanonicalJson(holding(1))).toBe('{"at":{"here":1},"name":"loan"}');
    expect(toCanonicalJson(holding(null))).toBe('{"at":{"here":null},"name":"loan"}');
  });

  it("DG-031 prints a number in the form of JSON.stringify, with its exponent and all its digits", () => {
    expect(toCanonicalJson([1e21, 1e20, 1e-7, 1e-6, 0.1 + 0.2])).toBe("[1e+21,100000000000000000000,1e-7,0.000001,0.30000000000000004]");
  });

  it("DG-032 throws on NaN, Infinity and -Infinity", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      refused(value);
      refused(holding(value));
      refused(["x", value]);
    }
  });

  it("DG-032 control: NaN in place of a text makes it throw", () => {
    oneChange(Number.NaN);
  });

  it("DG-033 throws on a bigint", () => {
    refused(1n);
    refused(holding(1n));
  });

  it("DG-033 control: a bigint in place of a text makes it throw", () => {
    oneChange(1n);
  });

  it("DG-034 throws on a symbol", () => {
    refused(Symbol("a"));
    refused(holding(Symbol("a")));
    refused(["x", Symbol("a")]);
  });

  it("DG-034 control: a symbol in place of a text makes it throw", () => {
    oneChange(Symbol("a"));
  });

  it("DG-035 throws on a class instance", () => {
    class Loan {
      id = "1";
    }
    refused(new Loan());
    refused(holding(new Loan()));
    refused(holding(/x/));
    refused([new Date(0)]);
  });

  it("DG-035 control: a class instance in place of a text makes it throw", () => {
    class Loan {
      id = "1";
    }
    expect(toCanonicalJson(holding({ id: "1" }))).toBe('{"at":{"here":{"id":"1"}},"name":"loan"}');
    oneChange(new Loan());
  });

  it("DG-036 prints non-ASCII keys sorted by code unit, not by code point or by a locale", () => {
    // U+1F600 starts with the code unit D83D, so it comes before U+FF21.
    const value = { "\uFF21": 4, "\u{1F600}": 3, "\u00E9": 2, z: 1 };
    expect(toCanonicalJson(value)).toBe('{"z":1,"\u00E9":2,"\u{1F600}":3,"\uFF21":4}');
  });

  it("DG-036 control: an ASCII letter in place of a non-ASCII one moves the key", () => {
    expect(toCanonicalJson({ "\u00E9": 1, z: 2 })).toBe('{"z":2,"\u00E9":1}');
    expect(toCanonicalJson({ e: 1, z: 2 })).toBe('{"e":1,"z":2}');
  });

  // An array with a hole at index 1, without a literal that lint refuses.
  const holed = () => {
    const list = ["a", "b", "c"];
    delete list[1];
    return list;
  };

  it("DG-042 throws on an array with a hole", () => {
    refused(holed());
    refused(holding(holed()));
    refused(new Array<string>(1));
  });

  it("DG-042 control: the same array with null in the hole prints, and without it throws", () => {
    expect(toCanonicalJson(["a", null, "c"])).toBe('["a",null,"c"]');
    expect(() => toCanonicalJson(holed())).toThrow();
  });

  it("DG-043 throws on an object or array with a symbol key", () => {
    refused({ a: "1", [Symbol("s")]: "2" });
    refused(holding({ [Symbol("s")]: "2" }));
    refused(Object.assign(["a"], { [Symbol("s")]: "2" }));
  });

  it("DG-043 control: a text key in place of the symbol key prints", () => {
    expect(toCanonicalJson({ a: "1", s: "2" })).toBe('{"a":"1","s":"2"}');
    refused({ a: "1", [Symbol("s")]: "2" });
  });

  it("DG-044 throws on an array with a key that is not an index", () => {
    refused(Object.assign(["a"], { name: "x" }));
    refused(holding(Object.assign([], { length2: 0 })));
    refused(Object.assign(["a"], { "01": "x" }));
    refused(Object.assign(["a"], { "-1": "x" }));
    // As many keys as the length says, one of them a name in the place of the hole.
    refused(Object.assign(holed(), { name: "x" }));
  });

  it("DG-044 control: an index in place of the name prints", () => {
    expect(toCanonicalJson(Object.assign(["a"], { "1": "x" }))).toBe('["a","x"]');
    refused(Object.assign(["a"], { name: "x" }));
  });

  it("DG-045 prints strings and keys as JSON.stringify does", () => {
    const text = 'q" b\\ s/ \b\f\n\r\t \u0000\u001F\u007F\u2028\u00E9\u{1F600} \uD800 \uDC00';
    const escaped = '"q\\" b\\\\ s/ \\b\\f\\n\\r\\t \\u0000\\u001f\u007F\u2028\u00E9\u{1F600} \\ud800 \\udc00"';
    expect(toCanonicalJson(text)).toBe(escaped);
    expect(toCanonicalJson({ [text]: [text] })).toBe(`{${escaped}:[${escaped}]}`);
  });

  it("DG-045 control: a lone surrogate is escaped, and the two halves of a pair are not", () => {
    expect(toCanonicalJson("\uD83D")).toBe('"\\ud83d"');
    expect(toCanonicalJson("\uD83D\uDE00")).toBe('"\u{1F600}"');
  });

  it("DG-046 prints -0 as 0", () => {
    expect(toCanonicalJson(-0)).toBe("0");
    expect(toCanonicalJson({ a: [-0] })).toBe('{"a":[0]}');
  });

  it("DG-046 control: -1 in place of -0 keeps its sign", () => {
    expect(toCanonicalJson(-0)).toBe("0");
    expect(toCanonicalJson(-1)).toBe("-1");
  });

  it("DG-047 throws on a toJSON function and does not call it", () => {
    const toJSON = vi.fn(() => "x");
    refused({ a: "1", toJSON });
    refused(holding({ toJSON }));
    refused(Object.assign(["a"], { toJSON }));
    refused(new Date(0));
    expect(toJSON).not.toHaveBeenCalled();
  });

  it("DG-047 throws on an array that inherits a toJSON function and does not call it", () => {
    const toJSON = vi.fn(() => "x");
    class Shelf extends Array<string> {
      toJSON = toJSON;
    }
    class Row extends Array<string> {}
    Object.defineProperty(Row.prototype, "toJSON", { value: toJSON });
    refused(Row.from(["a"]));
    refused(holding(Row.from(["a"])));
    refused(Shelf.from(["a"]));
    expect(toJSON).not.toHaveBeenCalled();
  });

  it("DG-047 control: a toJSON that is a text prints like any key", () => {
    expect(toCanonicalJson({ toJSON: "x" })).toBe('{"toJSON":"x"}');
    refused({ toJSON: () => "x" });
  });

  const bare = (entries: Readonly<Record<string, unknown>>) => Object.assign(Object.create(null), entries);

  it("DG-048 prints an object with a null prototype as a plain object", () => {
    expect(toCanonicalJson(bare({ b: "2", a: "1" }))).toBe('{"a":"1","b":"2"}');
    expect(toCanonicalJson(holding(bare({})))).toBe('{"at":{"here":{}},"name":"loan"}');
  });

  it("DG-048 control: a prototype that is neither null nor that of a plain object throws", () => {
    expect(toCanonicalJson(bare({ a: "1" }))).toBe('{"a":"1"}');
    refused(Object.create({ a: "1" }));
  });

  it("DG-049 prints an own key __proto__ like any other key", () => {
    const value: unknown = JSON.parse('{"b":1,"__proto__":{"c":2}}');
    expect(toCanonicalJson(value)).toBe('{"__proto__":{"c":2},"b":1}');
  });

  it("DG-049 control: without the own key, nothing is printed for it", () => {
    expect(toCanonicalJson(JSON.parse('{"__proto__":1}'))).toBe('{"__proto__":1}');
    expect(toCanonicalJson({ b: 1 })).toBe('{"b":1}');
  });

  it("DG-050 prints keys and strings without normalising them", () => {
    for (const text of ["a\r\nb", "\uFEFFa", "e\u0301", "\u00E9", "\u212B"]) {
      expect(toCanonicalJson({ [text]: text })).toBe(`{${JSON.stringify(text)}:${JSON.stringify(text)}}`);
    }
  });

  it("DG-050 control: the other spelling of the same look gives another text", () => {
    expect(toCanonicalJson("e\u0301")).toBe('"e\u0301"');
    expect(toCanonicalJson("\u00E9")).toBe('"\u00E9"');
  });
});
