import { describe, expect, it } from "vitest";
import { exits, numbered, runMain } from "./support.ts";

const HEAD = "v3:typecheck: failed (exit 1)";
const LOG = ".build/logs/v3-typecheck.log";

const errorOf = (file: string, extra = 0): string[] => [
  `src/${file}.ts(1,1): error TS2322: bad ${file}`,
  ...numbered(`  continuation of ${file}`, extra),
];

const capture = (files: number, extra = 0): string => {
  const names = Array.from({ length: files }, (_unused: unknown, i: number) => `f${String(i + 1).padStart(2, "0")}`);
  return `${names.flatMap((n: string) => errorOf(n, extra)).join("\n")}\n`;
};

const print = async (chunk: string): Promise<string[]> => {
  const { fake } = await runMain(["v3:typecheck"], { script: exits(1, [chunk]) });
  return fake.lines().map((l: string) => l.trim());
};

describe("what a red run prints (row 2)", () => {
  it("prints, for one item, the head line, the item and the log path line", async () => {
    const lines = await print(capture(1));
    expect(lines.length).toBe(4);
    expect(lines[0]).toBe(HEAD);
    expect(lines[1]).toContain("src/f01.ts");
    expect(lines[2]).toBe("src/f01.ts(1,1): error TS2322: bad f01");
    expect(lines[3]).toContain(LOG);
  });

  it("prints all 20 items of a run with 20, and no `more` line", async () => {
    const lines = await print(capture(20));
    expect(lines.length).toBe(1 + 20 * 2 + 1);
    expect(lines.some((l: string) => l.startsWith("…"))).toBe(false);
    expect(lines.at(-1)).toContain(LOG);
  });

  it("prints the first 20 items of a run with 21, then `… and 1 more`, then the log path line", async () => {
    const lines = await print(capture(21));
    expect(lines.length).toBe(1 + 20 * 2 + 1 + 1);
    expect(lines.at(-2)).toBe("… and 1 more");
    expect(lines.at(-1)).toContain(LOG);
    const errors = lines.filter((l: string) => l.includes("error TS"));
    expect(errors.length).toBe(20);
    expect(errors.at(-1)).toContain("bad f20");
    expect(lines.some((l: string) => l.includes("f21"))).toBe(false);
  });

  it("counts every item that was cut in the `more` line", async () => {
    const lines = await print(capture(27));
    expect(lines.at(-2)).toBe("… and 7 more");
  });

  it("prints at most 8 further lines of an item of 30 lines, the first 8, and nothing for the rest", async () => {
    const { fake } = await runMain(["v3:arch"], { script: exits(1, [`${numbered("line", 30).join("\n")}\n`]) });
    const lines = fake.lines().map((l: string) => l.trim());
    expect(lines.slice(0, -1)).toEqual(["v3:arch: failed (exit 1)", "output", ...numbered("line", 8)]);
    expect(lines.at(-1)).toContain(".build/logs/v3-arch.log");
  });

  it("prints all 8 further lines of an item of 8 lines, and 8 of an item of 9", async () => {
    const eight = await runMain(["v3:arch"], { script: exits(1, [`${numbered("line", 8).join("\n")}\n`]) });
    const nine = await runMain(["v3:arch"], { script: exits(1, [`${numbered("line", 9).join("\n")}\n`]) });
    expect(eight.fake.lines().length).toBe(1 + 1 + 8 + 1);
    expect(nine.fake.lines().length).toBe(1 + 1 + 8 + 1);
  });

  it("applies both limits together: 21 items of 11 lines print 20 items of 9 lines", async () => {
    const lines = await print(capture(21, 10));
    expect(lines.length).toBe(1 + 20 * 9 + 1 + 1);
    expect(lines.at(-2)).toBe("… and 1 more");
  });

  it("prints an item with no further line as its head alone", async () => {
    const { fake } = await runMain(["v3:arch"], { script: exits(1) });
    expect(fake.lines().map((l: string) => l.trim()).slice(0, -1)).toEqual(["v3:arch: failed (exit 1)", "output"]);
  });
});
