import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkCopies, copyPairs } from "../copies.ts";
import { disk } from "../io.ts";
import { main } from "../main.ts";
import { copyOf, fixture, productMd, rootLines, run, temporary, tree } from "./support.ts";

const COPY = ".github/workflows/pr-gate.yml";
const TEMPLATE = "kaninabe/templates/workflows/pr-gate.product.yml";
const same = "the copied workflow of the fixture product\n";

const stops = (root: string): string => {
  const result = run("copies", root);
  expect(result.code).toBe(2);
  expect(result.out).toBe("");
  expect(result.err).toMatch(/^product-ci: .+\n$/);
  return result.err;
};
const red = (root: string): string => {
  const result = run("copies", root);
  expect(result.code).toBe(1);
  expect(result.err).toBe("");
  return result.out;
};

describe("the pairs that are compared", () => {
  it("are the template of the product gate and its copy, and nothing else yet", () => {
    expect(copyPairs).toEqual([{ template: TEMPLATE, copy: COPY }]);
  });
});

describe("a copy that is the same as its template", () => {
  it("is green, for the fixture itself (which has no `product.md`) and for a copy of it", () => {
    expect(existsSync(path.join(fixture("copy-same"), "product.md"))).toBe(false);
    expect(run("copies", fixture("copy-same"))).toEqual({ code: 0, out: "product-ci: every copy is the same as its template (1 checked)\n", err: "" });
    expect(run("copies", copyOf("copy-same")).code).toBe(0);
  });

  it("is green whatever `product.md` is: a readable one, one whose `roots` cannot be read, and a folder", () => {
    for (const product of [productMd(...rootLines()), productMd("name: p"), "\u0000 not text \xff"]) {
      const root = copyOf("copy-same");
      writeFileSync(path.join(root, "product.md"), product);
      expect(run("copies", root).code, product).toBe(0);
    }
    const root = copyOf("copy-same");
    mkdirSync(path.join(root, "product.md"));
    expect(run("copies", root).code).toBe(0);
  });

  it("is green for bytes that are not text, when they are the same", () => {
    const bytes = Uint8Array.from([0, 255, 13, 10, 0xc3, 0x28]);
    expect(run("copies", tree({ [COPY]: bytes, [TEMPLATE]: bytes })).code).toBe(0);
  });

  it("is green for two empty files", () => {
    expect(run("copies", tree({ [COPY]: "", [TEMPLATE]: "" })).code).toBe(0);
  });
});

describe("a copy that is not the same as its template is red, and named", () => {
  const named = `product-ci: copy differs from its template: ${COPY}\n`;
  it.each([
    ["one byte changed", "the copied workflow of the fixture product!\n"],
    ["one letter changed", "the copied workflow of the fixture produc7\n"],
    ["a missing last newline", "the copied workflow of the fixture product"],
    ["an added last newline", `${same}\n`],
    ["carriage returns", same.replace("\n", "\r\n")],
    ["a trailing space", "the copied workflow of the fixture product \n"],
    ["a different case", same.toUpperCase()],
    ["an empty file", ""],
    ["a prefix of the template", "the copied workflow"],
  ])("%s", (_name, text) => {
    expect(red(tree({ [COPY]: text, [TEMPLATE]: same }))).toBe(named);
  });

  it("a byte that is not text, changed", () => {
    const bytes = Uint8Array.from([1, 2, 3]);
    expect(red(tree({ [COPY]: Uint8Array.from([1, 2, 4]), [TEMPLATE]: bytes }))).toBe(named);
  });

  it("is red when the template is the one that is longer", () => {
    expect(red(tree({ [COPY]: "", [TEMPLATE]: same }))).toBe(named);
  });

  it("is red for a missing copy, and says it is missing", () => {
    const root = copyOf("copy-same");
    rmSync(path.join(root, COPY));
    expect(red(root)).toBe(`product-ci: copy is missing: ${COPY}\n`);
    expect(red(tree({ [TEMPLATE]: same }))).toBe(`product-ci: copy is missing: ${COPY}\n`);
  });

  it("is red for a copy that sits where a file cannot be, as a file in the place of the folder `.github`", () => {
    expect(red(tree({ ".github": "a file", [TEMPLATE]: same }))).toBe(`product-ci: copy is missing: ${COPY}\n`);
  });
});

describe("a copy or a template that cannot be judged is never a pass", () => {
  it("stops when the mount is not there: the template is missing", () => {
    const root = copyOf("copy-same");
    rmSync(path.join(root, "kaninabe"), { recursive: true });
    expect(stops(root)).toContain(TEMPLATE);
    expect(stops(tree({}))).toContain(TEMPLATE);
  });

  it("stops for a missing template even when the copy is missing too (it is not red for the copy)", () => {
    expect(stops(tree({ "unrelated.txt": "x" }))).toContain(TEMPLATE);
  });

  it("stops, and not red, for a template that is missing when the copy differs", () => {
    expect(stops(tree({ [COPY]: "other\n" }))).toContain(TEMPLATE);
  });

  it("stops for a template that is a folder", () => {
    const root = copyOf("copy-same");
    rmSync(path.join(root, TEMPLATE));
    mkdirSync(path.join(root, TEMPLATE));
    expect(stops(root)).toContain(TEMPLATE);
  });

  it("stops for a copy that is a folder", () => {
    const root = copyOf("copy-same");
    rmSync(path.join(root, COPY));
    mkdirSync(path.join(root, COPY));
    expect(stops(root)).toContain(COPY);
  });

  it("stops for a copy that is a link to a file with the same bytes", () => {
    const root = copyOf("copy-same");
    rmSync(path.join(root, COPY));
    symlinkSync(path.join(root, TEMPLATE), path.join(root, COPY));
    expect(stops(root)).toContain(COPY);
  });

  it("stops for a template that is a link to a file with the same bytes", () => {
    const root = copyOf("copy-same");
    const elsewhere = path.join(temporary(), "template.yml");
    writeFileSync(elsewhere, same);
    rmSync(path.join(root, TEMPLATE));
    symlinkSync(elsewhere, path.join(root, TEMPLATE));
    expect(stops(root)).toContain(TEMPLATE);
  });

  it("stops for a link that does not lead anywhere", () => {
    const root = copyOf("copy-same");
    rmSync(path.join(root, COPY));
    symlinkSync(path.join(root, "nothing"), path.join(root, COPY));
    expect(stops(root)).toContain(COPY);
  });

  it("stops when a folder on the way is a link, for the copy and for the template", () => {
    const outside = tree({ "workflows/pr-gate.yml": same });
    const viaCopy = tree({ [TEMPLATE]: same });
    symlinkSync(outside, path.join(viaCopy, ".github"));
    expect(stops(viaCopy)).toContain(COPY);
    const viaMount = tree({ [COPY]: same });
    symlinkSync(tree({ "templates/workflows/pr-gate.product.yml": same }), path.join(viaMount, "kaninabe"));
    expect(stops(viaMount)).toContain(TEMPLATE);
  });

  it("stops when only a second folder on the way is a link that leads nowhere", () => {
    const viaCopy = tree({ [TEMPLATE]: same, ".github/keep": "x" });
    symlinkSync(path.join(viaCopy, "nothing"), path.join(viaCopy, ".github/workflows"));
    expect(stops(viaCopy)).toContain(COPY);
    const viaMount = tree({ [COPY]: same, "kaninabe/keep": "x" });
    symlinkSync(path.join(viaMount, "nothing"), path.join(viaMount, "kaninabe/templates"));
    expect(stops(viaMount)).toContain(TEMPLATE);
  });

  it("stops for a folder that leads to itself (a loop)", () => {
    const root = copyOf("copy-same");
    rmSync(path.join(root, ".github"), { recursive: true });
    symlinkSync(path.join(root, ".github"), path.join(root, ".github"));
    expect(stops(root)).toContain(COPY);
  });

  it("stops for a folder that is a link that does not lead anywhere, for the copy and for the template", () => {
    const viaCopy = tree({ [TEMPLATE]: same });
    symlinkSync(path.join(viaCopy, "nothing"), path.join(viaCopy, ".github"));
    expect(stops(viaCopy)).toContain(COPY);
    const viaMount = tree({ [COPY]: same });
    symlinkSync(path.join(viaMount, "nothing"), path.join(viaMount, "kaninabe"));
    expect(stops(viaMount)).toContain(TEMPLATE);
  });

  it("stops when the product root is not there or is not a folder", () => {
    const folder = temporary();
    stops(path.join(folder, "nothing"));
    writeFileSync(path.join(folder, "a-file"), same);
    stops(path.join(folder, "a-file"));
  });

  it("stops, naming each file, when both cannot be judged", () => {
    const root = copyOf("copy-same");
    rmSync(path.join(root, COPY));
    mkdirSync(path.join(root, COPY));
    rmSync(path.join(root, TEMPLATE));
    const message = stops(root);
    expect(message).toContain(COPY);
    expect(message).toContain(TEMPLATE);
  });
});

describe("every pair is compared, and every one that is wrong is named", () => {
  const pairs = [
    { template: "t/one.yml", copy: "c/one.yml" },
    { template: "t/two.yml", copy: "c/two.yml" },
    { template: "t/three.yml", copy: "c/three.yml" },
  ];
  const files = (changes: Readonly<Record<string, string>> = {}): string =>
    tree({ "t/one.yml": "1", "t/two.yml": "2", "t/three.yml": "3", "c/one.yml": "1", "c/two.yml": "2", "c/three.yml": "3", ...changes });

  it("finds nothing wrong when all are the same", () => {
    expect(checkCopies(disk, files(), pairs)).toEqual({ stops: [], red: [] });
  });

  it("names every pair that is not the same, the first, the last and the middle alike", () => {
    expect(checkCopies(disk, files({ "c/one.yml": "x", "c/three.yml": "x" }), pairs).red).toEqual([
      "copy differs from its template: c/one.yml",
      "copy differs from its template: c/three.yml",
    ]);
    expect(checkCopies(disk, files({ "c/two.yml": "x" }), pairs).red).toEqual(["copy differs from its template: c/two.yml"]);
    const root = files({ "c/one.yml": "x" });
    rmSync(path.join(root, "c/two.yml"));
    expect(checkCopies(disk, root, pairs).red).toEqual(["copy differs from its template: c/one.yml", "copy is missing: c/two.yml"]);
  });

  it("names every pair that cannot be judged, and does not call a pair red while another cannot be judged", () => {
    const root = files({ "c/one.yml": "x" });
    rmSync(path.join(root, "t/three.yml"));
    const result = checkCopies(disk, root, pairs);
    expect(result.stops).toHaveLength(1);
    expect(result.stops[0]).toContain("t/three.yml");
    expect(result.red).toEqual(["copy differs from its template: c/one.yml"]);
  });

  it("has no pair to check: nothing is wrong (a table that is empty is a table's own fault, not a pass of a copy)", () => {
    expect(checkCopies(disk, files(), [])).toEqual({ stops: [], red: [] });
  });
});

describe("a copy that differs is named even when another cannot be judged", () => {
  it("prints the red line on the output and the stop on the error, and exits 2", () => {
    const root = tree({ "t/one.yml": "1", "c/one.yml": "x", "c/two.yml": "2" });
    let out = "";
    let err = "";
    const pairs = [
      { template: "t/one.yml", copy: "c/one.yml" },
      { template: "t/two.yml", copy: "c/two.yml" },
    ];
    const code = main(["copies", root], { ...disk, out: (t) => void (out += t), err: (t) => void (err += t) }, pairs);
    expect(code).toBe(2);
    expect(out).toBe("product-ci: copy differs from its template: c/one.yml\n");
    expect(err).toContain("t/two.yml");
  });
});

describe("a file that cannot be read is never the same", () => {
  it("stops for a template that is a plain file but cannot be read, and for a copy that cannot", () => {
    const root = copyOf("copy-same");
    const unreadable = (target: string) => ({
      state: disk.state,
      read: (where: string, relative: string): Uint8Array => {
        if (relative === target) throw new Error("denied");
        return disk.read(where, relative);
      },
    });
    expect(checkCopies(unreadable(TEMPLATE), root, copyPairs).stops).toEqual([`cannot judge ${COPY}: cannot read the template ${TEMPLATE}`]);
    expect(checkCopies(unreadable(COPY), root, copyPairs).stops).toEqual([`cannot judge ${COPY}: cannot read the copy`]);
    expect(checkCopies(unreadable("nothing"), root, copyPairs)).toEqual({ stops: [], red: [] });
  });
});
