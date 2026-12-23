import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BasisListError, basisClass, parseBasisPaths } from "../basis-paths.ts";
import { readRoot } from "./read-root.ts";

const T = "\t";
/** A list text from its lines, ending with a line feed. */
const text = (...lines: string[]): string => `${lines.join("\n")}\n`;
const line = (cls: string, pattern: string, reason = "why"): string => [cls, pattern, reason].join(T);
const classOf = (listText: string, p: string): string => basisClass(parseBasisPaths(listText), p);
const MARKER = "ZZMARKERZZ";

/** What the reader says when it refuses a text: the line it names (or none) and the whole message. */
const refusal = (given: string): { line: number | undefined; message: string } => {
  try {
    parseBasisPaths(given);
  } catch (error) {
    expect(error).toBeInstanceOf(BasisListError);
    if (error instanceof BasisListError) return { line: error.line, message: error.message };
  }
  throw new Error("the list was not refused");
};

describe("basisClass: how a path is classed (brief S0-2b2, 4.2)", () => {
  it("is basis for every path when the text is empty", () => {
    expect(classOf("", "tools/gate/src/a.ts")).toBe("basis");
  });

  it("is basis when no line matches", () => {
    expect(classOf(text(line("implementation", "src/*")), "docs/a.md")).toBe("basis");
  });

  it("gives the class of the line that matches, for each of the three classes", () => {
    const given = text(line("basis", "a/*"), line("generated", "b/*"), line("implementation", "c/*"));
    expect(["a/x", "b/x", "c/x"].map((p) => classOf(given, p))).toEqual(["basis", "generated", "implementation"]);
  });

  it("lets the first line that matches decide", () => {
    const tests = line("basis", "*/__tests__/*");
    const source = line("implementation", "tools/*/src/*");
    expect(classOf(text(tests, source), "tools/gate/src/__tests__/a.ts")).toBe("basis");
    expect(classOf(text(source, tests), "tools/gate/src/__tests__/a.ts")).toBe("implementation");
  });

  it("uses the real list: a path under __tests__ is basis, one under tools/gate/src is implementation", () => {
    const real = readRoot("basis-paths.tsv");
    expect(classOf(real, "tools/gate/src/__tests__/a.test.ts")).toBe("basis");
    expect(classOf(real, "tools/gate/src/a.ts")).toBe("implementation");
    expect(classOf(real, "tools/gate/fixtures/x/input.json")).toBe("basis");
    expect(classOf(real, "docs/handoffs/S0-2b2.md")).toBe("basis");
  });

  it("matches a pattern without * only against the equal path", () => {
    const given = text(line("implementation", "a/b"));
    expect(classOf(given, "a/b")).toBe("implementation");
    expect(classOf(given, "a/b/c")).toBe("basis");
    expect(classOf(given, "a/bc")).toBe("basis");
    expect(classOf(given, "x/a/b")).toBe("basis");
    expect(classOf(given, "a")).toBe("basis");
  });

  it("lets * stand for a run of characters that holds /", () => {
    const given = text(line("implementation", "a/*"));
    expect(classOf(given, "a/b")).toBe("implementation");
    expect(classOf(given, "a/b/c/d")).toBe("implementation");
    expect(classOf(given, "xa/b")).toBe("basis");
    expect(classOf(given, "a")).toBe("basis");
  });

  it("lets * stand for the empty run", () => {
    const given = text(line("implementation", "x*y"));
    expect(classOf(given, "xy")).toBe("implementation");
    expect(classOf(given, "xzy")).toBe("implementation");
    expect(classOf(given, "xz")).toBe("basis");
    expect(classOf(text(line("implementation", "dir/*")), "dir/")).toBe("implementation");
  });

  it("lets * be anywhere in the pattern, also at its start", () => {
    const given = text(line("implementation", "*/src/*.ts"));
    expect(classOf(given, "a/b/src/c/d.ts")).toBe("implementation");
    expect(classOf(given, "src/d.ts")).toBe("basis");
    expect(classOf(given, "a/src/d.tsx")).toBe("basis");
  });

  it("takes a pattern that holds several *", () => {
    const given = text(line("implementation", "a*b*c"));
    expect(["abc", "aXbYc", "abXc", "aXbc", "aXXbYYc"].map((p) => classOf(given, p))).toEqual(Array(5).fill("implementation"));
    expect(["acb", "ab", "bc", "abcX", "Xabc"].map((p) => classOf(given, p))).toEqual(Array(5).fill("basis"));
  });

  it("does not let the parts of a pattern share characters of the path", () => {
    const overlap = text(line("implementation", "ab*ba"));
    expect(classOf(overlap, "abba")).toBe("implementation");
    expect(classOf(overlap, "aba")).toBe("basis");
    expect(classOf(overlap, "ab")).toBe("basis");
    const three = text(line("implementation", "a*a*a"));
    expect(classOf(three, "aaa")).toBe("implementation");
    expect(classOf(three, "aa")).toBe("basis");
    expect(classOf(three, "a")).toBe("basis");
  });

  it.each([["a.b", "axb"], ["a+b", "aab"], ["a(b)c", "abc"], ["a^b$", "ab"], ["a{b}", "ab"], ["a|b", "a"], ["a|b", "b"]] as const)(
    "takes the other characters of a pattern literally: %s does not match %s",
    (pattern, other) => {
      expect(classOf(text(line("implementation", pattern)), other)).toBe("basis");
      expect(classOf(text(line("implementation", pattern)), pattern)).toBe("implementation");
    },
  );

  it("matches a pattern that is only * against any path", () => {
    expect(classOf(text(line("generated", "*")), "any/path")).toBe("generated");
  });

  it("lets a part of a pattern be used once: a*b*b*c needs two b between a and c", () => {
    const given = text(line("implementation", "a*b*b*c"));
    expect(classOf(given, "abc")).toBe("basis");
    expect(classOf(given, "abbc")).toBe("implementation");
  });

  it("takes the parts of a pattern in order, and the first occurrence is enough", () => {
    const given = text(line("implementation", "a*b*c"));
    expect(classOf(given, "abbbc")).toBe("implementation");
    expect(classOf(given, "acbc")).toBe("implementation");
    expect(classOf(given, "ccbaa")).toBe("basis");
  });

  it("reads non-ASCII patterns and reasons", () => {
    const given = text(line("implementation", "dé/*", "理由"));
    expect(classOf(given, "dé/a")).toBe("implementation");
    expect(classOf(given, "de/a")).toBe("basis");
  });

  it("gives the same answer every time the parsed list is used", () => {
    const list = parseBasisPaths(text(line("implementation", "a/*")));
    expect([basisClass(list, "a/x"), basisClass(list, "b/x"), basisClass(list, "a/x")]).toEqual(["implementation", "basis", "implementation"]);
  });
});

describe("parseBasisPaths: the lists it accepts", () => {
  it.each([
    ["the empty text", ""],
    ["one line", text(line("basis", "a"))],
    ["a pattern that is only *", text(line("basis", "*"))],
    ["a pattern with two *", text(line("implementation", "a/*/b/*"))],
    ["the class generated", text(line("generated", "out/*"))],
    ["non-ASCII characters in a pattern and a reason", text(line("basis", "ä/ö", "理由 ü"))],
    ["U+0085 and U+00A0 in a reason", text(line("basis", "a", "x\u0085y\u00a0z"))],
    ["a reason that holds spaces and a #", text(line("basis", "a", "# a reason  with spaces "))],
    ["a segment that holds dots", text(line("basis", "a/.../b", "x"), line("basis", ".hidden/a.b", "x"), line("basis", "a/..b/c", "x"))],
    ["the real list", readRoot("basis-paths.tsv")],
  ])("accepts %s", (_name, given) => {
    expect(() => parseBasisPaths(given)).not.toThrow();
  });
});

const ok = line("basis", "ok/*");
const at = (n: number, bad: string): string => text(...Array.from({ length: n - 1 }, (_, i) => line("basis", `ok${i}/*`)), bad);

/** Every list that the reader refuses, with the line it names (none for a check of the whole text); the differential test runs the script over the same texts. */
const refusedLists: readonly (readonly [string, string, number | undefined])[] = [
    ["a blank line", at(3, ""), 3],
    ["a comment line with three fields", at(2, `#x${T}a${T}b`), 2],
    ["a comment line with one field", at(2, "# a comment"), 2],
    ["a carriage return at the end of a line", at(2, `basis${T}a${T}b\r`), 2],
    ["a carriage return inside a field", at(2, `basis${T}a${T}b\rc`), 2],
    ["a control character in the class", at(2, `ba\u0001sis${T}a${T}b`), 2],
    ["a control character in the pattern", at(2, `basis${T}a\u0002b${T}b`), 2],
    ["a control character in the reason", at(2, `basis${T}a${T}b\u001fc`), 2],
    ["U+007F in the reason", at(2, `basis${T}a${T}b\u007fc`), 2],
    ["two fields", at(2, `basis${T}a`), 2],
    ["four fields", at(2, `basis${T}a${T}b${T}c`), 2],
    ["one field", at(2, "basis"), 2],
    ["a class that is not one of the three", at(2, `other${T}a${T}b`), 2],
    ["an empty class", at(2, `${T}a${T}b`), 2],
    ["an empty pattern", at(2, `basis${T}${T}b`), 2],
    ["an empty reason", at(2, `basis${T}a${T}`), 2],
    ["a ? in the pattern", at(2, line("basis", "a?b")), 2],
    ["a [ in the pattern", at(2, line("basis", "a[b")), 2],
    ["a ] in the pattern", at(2, line("basis", "a]b")), 2],
    ["a backslash in the pattern", at(2, line("basis", "a\\b")), 2],
    ["a pattern that starts with /", at(2, line("basis", "/a/b")), 2],
    ["a pattern that ends with /", at(2, line("basis", "a/b/")), 2],
    ["a pattern that is only /", at(2, line("basis", "/")), 2],
    ["an empty segment", at(2, line("basis", "a//b")), 2],
    ["a . segment alone", at(2, line("basis", ".")), 2],
    ["a . segment at the start", at(2, line("basis", "./a")), 2],
    ["a . segment inside", at(2, line("basis", "a/./b")), 2],
    ["a . segment at the end", at(2, line("basis", "a/.")), 2],
    ["a .. segment alone", at(2, line("basis", "..")), 2],
    ["a .. segment at the start", at(2, line("basis", "../a")), 2],
    ["a .. segment inside", at(2, line("basis", "a/../b")), 2],
    ["a .. segment at the end", at(2, line("basis", "a/..")), 2],
    ["a pattern that appears twice (the line of the second)", text(ok, line("basis", "b/*"), line("generated", "ok/*", "other reason")), 3],
    ["a pattern that appears twice in a row", text(ok, ok), 2],
  ["a NUL byte", `basis${T}a\u0000${T}b\n`, undefined],
  ["a missing final line feed", `basis${T}a${T}b`, undefined],
];

describe("parseBasisPaths: what it refuses, with the line", () => {
  it.each(refusedLists)("refuses %s and names line %s", (_name, given, n) => {
    expect(refusal(given).line).toBe(n);
  });

  it("names the first line that is broken", () => {
    expect(refusal(text(ok, line("basis", "a?"), `bad${T}x`)).line).toBe(2);
  });

  it("names a line only for the checks of one line", () => {
    expect(refusal(`basis${T}a${T}b${T}\n`).line).toBe(1);
    expect(refusal(`basis${T}a\u0000${T}b\n`).line).toBeUndefined();
    expect(refusal(`basis${T}a${T}b`).line).toBeUndefined();
    expect(refusal(`basis${T}a�${T}b\n`).line).toBeUndefined();
  });

  it("refuses a NUL byte anywhere, also in a text that has another fault", () => {
    expect(refusal(text(ok, `basis${T}a\u0000${T}b`))).toEqual({ line: undefined, message: "contains a NUL byte" });
    expect(refusal(`${text(ok)}\u0000`).line).toBeUndefined();
    expect(refusal(text(ok, `bad${T}x\u0000`)).message).toBe("contains a NUL byte");
  });

  it("reports one fault, in the order: NUL byte, replacement character, the first bad line, the missing final line feed", () => {
    expect(refusal(`basis${T}a\u0000\ufffd${T}b\nbad`).message).toBe("contains a NUL byte");
    expect(refusal(`bad${T}a\ufffd${T}b\n`).message).toBe("not UTF-8");
    expect(refusal(`bad${T}a${T}b\nother${T}a?${T}b`)).toEqual({ line: 1, message: "line 1: unknown class" });
    expect(refusal(`bad${T}a${T}b\nbasis${T}c${T}d\r\n`)).toEqual({ line: 1, message: "line 1: unknown class" });
    expect(refusal(`basis${T}a${T}b\r`).line).toBe(1);
  });

  it("refuses a text that is not empty and does not end with a line feed", () => {
    expect(refusal(`basis${T}a${T}b`)).toEqual({ line: undefined, message: "no line feed at the end" });
    expect(refusal(`${text(ok)}${line("basis", "other/*")}`).message).toBe("no line feed at the end");
  });

  it("judges the lines before the missing final line feed", () => {
    expect(refusal(`basis${T}a?${T}b`)).toEqual({ line: 1, message: "line 1: pattern has a ?, [, ] or backslash" });
  });

  it("refuses a text that holds the replacement character, saying that it is not UTF-8", () => {
    expect(refusal(text(line("basis", "a�b")))).toEqual({ line: undefined, message: "not UTF-8" });
    expect(refusal(text(line("basis", "a", "r�"))).message).toBe("not UTF-8");
  });

  it("takes a text of one line feed for a blank line", () => {
    expect(refusal("\n")).toEqual({ line: 1, message: "line 1: blank line" });
  });

  it("gives each kind of refusal its own fixed text, and never the content of the line", () => {
    const kinds: readonly string[] = [
      at(2, ""),
      at(2, `#${MARKER}`),
      at(2, `basis${T}${MARKER}${T}x\r`),
      at(2, `basis${T}${MARKER}\u0001${T}x`),
      at(2, `basis${T}${MARKER}`),
      at(2, `${MARKER}${T}a${T}b`),
      at(2, `basis${T}${T}${MARKER}`),
      at(2, `basis${T}${MARKER}${T}`),
      at(2, line("basis", `${MARKER}?`)),
      at(2, line("basis", `/${MARKER}`)),
      at(2, line("basis", `${MARKER}//a`)),
      text(ok, line("basis", MARKER), line("basis", MARKER)),
      `${MARKER}\u0000\n`,
      `basis${T}${MARKER}${T}x`,
      text(line("basis", `${MARKER}�`)),
    ];
    const messages = kinds.map((k) => refusal(k).message);
    expect(new Set(messages).size).toBe(kinds.length);
    expect(messages.filter((m) => m.includes(MARKER))).toEqual([]);
  });

  it("prints the line number in the message of a check of one line, and the rule text alone otherwise", () => {
    expect(refusal(at(4, "")).message).toBe("line 4: blank line");
    expect(refusal(at(2, line("basis", "a?"))).message).toBe("line 2: pattern has a ?, [, ] or backslash");
    expect(refusal(at(3, `${T}a${T}b`)).message).toBe("line 3: unknown class");
  });

  it("gives these fixed texts, the ones of the shell script", () => {
    const messages = [
      at(2, ""), at(2, "#c"), at(2, `basis${T}a${T}b\r`), at(2, `basis${T}a\u0001${T}b`), at(2, "basis"), at(2, `x${T}a${T}b`),
      at(2, `basis${T}${T}b`), at(2, `basis${T}a${T}`), at(2, line("basis", "a?")), at(2, line("basis", "/a")), at(2, line("basis", "a//b")),
      text(ok, ok),
    ].map((k) => refusal(k).message);
    expect(messages).toEqual([
      "line 2: blank line", "line 2: comment line", "line 2: carriage return", "line 2: control character",
      "line 2: not three tab-separated fields", "line 2: unknown class", "line 2: empty pattern", "line 2: empty reason",
      "line 2: pattern has a ?, [, ] or backslash", "line 2: pattern starts or ends with /",
      "line 2: pattern has an empty, . or .. segment", "line 2: duplicate pattern",
    ]);
  });
});

// ---- the two differential tests against scripts/classify-paths.sh ----

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
/** Folders with that name are skipped anywhere; the output of coverage is skipped only at the root (`/coverage/` in .gitignore), so `tools/coverage/` is compared. */
const SKIPPED_DIRS = new Set([".git", "node_modules"]);
const ROOT_SKIPPED = "coverage";
const CONTROL = /[\u0000-\u001f\u007f]/;

interface Walked {
  paths: string[];
  skipped: number;
}

/** Every file under the root, `/`-separated and relative to it; links are not followed or compared; a name with a control character is skipped and counted. */
const walk = (dir: string, prefix: string, found: Walked): void => {
  for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isSymbolicLink()) continue;
    if (CONTROL.test(entry.name)) {
      found.skipped += 1;
    } else if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name) && relative !== ROOT_SKIPPED) walk(relative, relative, found);
    } else if (entry.isFile()) {
      found.paths.push(relative);
    }
  }
};

const handWritten: readonly string[] = [
  // a near miss of each `implementation` pattern of the real list, and a path that matches it
  "legacy/spec-tools/lib", "legacy/spec-tools/lib/a.js", "legacy/spec-tools/libx/a.js",
  "legacy/spec-tools/clix/a.js", "legacy/spec-tools/cli/main.js",
  "framework/runtime/srcx/a.ts", "framework/runtime/src/a/b.ts",
  "framework/runtime/scripts/a.mjsx", "scripts/a_mjs", "framework/runtime/scripts/a.dXmts", "framework/runtime/scripts/a.mjs", "framework/runtime/scripts/data.json",
  "framework/runtime/scripts/a.d.mtsx", "framework/runtime/scripts/a.d.mts",
  "framework/adapters/src/a.ts", "framework/adapters/x/src/a.ts", "framework/adapters/x/y/src/a.ts",
  "framework/lint-config/sr/a.ts", "framework/lint-config/src/a.ts",
  "scripts/a.shx", "scripts/a.sh", "scripts/sub/a.sh",
  "scripts/a.mjs.txt", "scripts/a.mjs",
  "bin", "binx/a", "bin/kaninabe",
  ".githooks", ".githooks/pre-push", ".githook/pre-push",
  ".github/workflow/a.yml", ".github/workflows/ci.yml", ".github/pull_request_template.md",
  "templates/workflows/a.yaml", "templates/workflows/a.yml", "templates/workflow/a.yml",
  "tools/gate/sr/a.ts", "tools/gate/src/a.ts", "tools/gate/src/__tests__/a.test.ts", "tools/src/a.ts",
  "compiler/src/a.ts", "compiler/spec/src/a.ts", "compiler/spec/syntax/src/a.ts",
  "packages/src/a.ts", "packages/contract/src/a.ts", "packages/adapters/postgrest/src/a.ts",
  "conformance/sr/a.ts", "conformance/src/a.ts", "conformance/reference/sr/a.ts", "conformance/reference/src/a.ts",
  "x/__tests__/a.ts", "x/testing/a.ts", "a/b", "README.md", "a//b", "tools//gate/src/a.ts",
];

/** Runs the script from the root over a list of paths (NUL-terminated records) and returns its class per path. */
const scriptClasses = (dir: string, paths: readonly string[]): string[] => {
  const pathsFile = path.join(dir, "paths");
  const outFile = path.join(dir, "out");
  writeFileSync(pathsFile, paths.map((p) => `${p}\0`).join(""));
  const run = spawnSync("sh", ["scripts/classify-paths.sh", "--list", "basis-paths.tsv", "--paths", pathsFile, "--out", outFile, "--quiet"], { cwd: ROOT, encoding: "utf8" });
  expect(run.status).toBe(0);
  const rows = readFileSync(outFile, "utf8").split("\n").slice(0, -1);
  expect(rows).toHaveLength(paths.length);
  return rows.map((row, i) => {
    const [cls, ...rest] = row.split(T);
    expect(rest.join(T)).toBe(paths[i]);
    return String(cls);
  });
};

const withTemp = <R>(use: (dir: string) => R): R => {
  const dir = mkdtempSync(path.join(tmpdir(), "basis-paths-"));
  try {
    return use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe("the reader and scripts/classify-paths.sh agree on every path (brief S0-2b2, 4.5)", () => {
  it("gives the class of the script, path by path, for the working tree and for the hand-written paths", { timeout: 300_000 }, () => {
    const found: Walked = { paths: [], skipped: 0 };
    walk("", "", found);
    const compared = [...found.paths, ...handWritten];
    const list = parseBasisPaths(readRoot("basis-paths.tsv"));
    const expected = withTemp((dir) => scriptClasses(dir, compared));
    const given = compared.map((p) => basisClass(list, p));
    const differ = compared.flatMap((p, i) => (given[i] === expected[i] ? [] : [`${p}: ${String(given[i])} / ${String(expected[i])}`]));
    expect(differ).toEqual([]);
    expect(handWritten.length).toBeGreaterThanOrEqual(20);
    expect(compared.length).toBeGreaterThanOrEqual(1000);
    expect(expected).toContain("implementation");
    process.stdout.write(`basis-paths differential: ${compared.length} paths compared (${found.paths.length} walked, ${handWritten.length} written, ${found.skipped} skipped for a control character)\n`);
  });
});

interface Broken {
  readonly name: string;
  readonly text: string;
}

const refused: readonly Broken[] = refusedLists.map(([name, given]) => ({ name, text: given }));

const accepted: readonly Broken[] = [
  { name: "the empty list", text: "" },
  { name: "one line", text: `${line("basis", "a")}\n` },
  { name: "a pattern that is only *", text: `${line("implementation", "*")}\n` },
  { name: "a pattern with two *", text: `${line("implementation", "a/*/b/*")}\n` },
  { name: "the class generated", text: `${line("generated", "out/*")}\n` },
  { name: "non-ASCII characters in a pattern and a reason", text: `${line("basis", "dé/ö", "理由")}\n` },
  { name: "a reason that starts with #", text: `${line("basis", "a", "#why")}\n` },
  { name: "U+0085 and U+00A0 in a reason (not control characters here)", text: `${line("basis", "a", "x\u0085y\u00a0z")}\n` },
  { name: "a segment of dots that is not . or ..", text: `${line("basis", "a/.../b")}\n` },
];

describe("the reader refuses the lists that the script refuses (brief S0-2b2, 4.5)", () => {
  const scriptOn = (dir: string, given: string): { status: number | null; out: string } => {
    const listFile = path.join(dir, "list");
    const pathsFile = path.join(dir, "paths");
    writeFileSync(listFile, given);
    writeFileSync(pathsFile, "a/b\0");
    const run = spawnSync("sh", ["scripts/classify-paths.sh", "--list", listFile, "--paths", pathsFile, "--quiet"], { cwd: ROOT, encoding: "utf8" });
    return { status: run.status, out: run.stdout };
  };

  it.each(refused.map((b) => [b.name, b.text] as const))("refuses %s as the script does", (_name, given) => {
    const mine = refusal(given);
    const script = withTemp((dir) => scriptOn(dir, given));
    expect(script.status).toBe(2);
    const lines = script.out.split("\n").filter((l) => l !== "");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^classify-paths: could not run \(list: /);
    if (mine.line !== undefined) expect(lines[0]).toContain(`list: line ${mine.line}: `);
  });

  it.each(accepted.map((b) => [b.name, b.text] as const))("accepts %s as the script does", (_name, given) => {
    expect(() => parseBasisPaths(given)).not.toThrow();
    expect(withTemp((dir) => scriptOn(dir, given)).status).toBe(0);
  });

  it("has a refused list for every kind of refusal of 4.2 and at least five accepted ones", () => {
    expect(refused.length).toBeGreaterThanOrEqual(30);
    expect(accepted.length).toBeGreaterThanOrEqual(5);
    // each list of the table is refused by the reader too
    expect(refused.filter((b) => { try { parseBasisPaths(b.text); return true; } catch { return false; } }).map((b) => b.name)).toEqual([]);
  });
});
