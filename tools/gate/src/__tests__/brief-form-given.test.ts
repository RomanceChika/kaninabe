import { describe, expect, it } from "vitest";
import { readDates } from "../../../shared/src/dates.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { briefForm } from "../brief-form.ts";
import { KINDS } from "../input.ts";
import { BRIEF, briefText } from "./judge-repo.ts";
import { input } from "./support.ts";

// ST-86: a brief first written at or after the start of the limit may carry a `given` only when its Kind is `contract`. The start is a data of the table plan/dates.json.
const TABLE = readRoot("plan/dates.json");
const read = readDates(TABLE);
if (read.kind === "refused") throw new Error("plan/dates.json is not readable");
const FROM = read.dates.givenRestrictedFrom;
const minute = (t: string, by: number): string => new Date(Date.parse(t) + by * 60_000).toISOString().replace(/:\d{2}\.\d{3}Z$/, "Z");

// The new form of a brief has no item 5 and no item 9 (brief-writing.md, "形"); the helper of judge-repo.ts has the old form.
const NEW_FORM = (): string => briefText().replace(/^## 5\. Commits\n\n- .*\n/m, "").replace(/^## 9\. Review points\n- none\n/m, "");
const brief = (started: string, given: string, kind = "stopper"): string =>
  NEW_FORM().replace(/^Started: .*$/m, `Started: ${started}`).replace("Kind: stopper\n", `Kind: ${kind}\n`).replace("## 3. Read\n- none\n", `## 3. Read\n- none\n${given}`);
const oldForm = (started: string, given: string): string =>
  briefText().replace(/^Started: .*$/m, `Started: ${started}`).replace("## 3. Read\n- none\n", `## 3. Read\n- none\n${given}`);
const scope = (text: string) => input({
  kind: (KINDS.find((k) => text.includes(`\nKind: ${k}\n`)) ?? "stopper"), unit: "ST-99", paths: [BRIEF],
  briefScope: { text, changes: [{ path: BRIEF, status: "A" as const }] },
});
const rules = (text: string, table?: () => string | undefined) =>
  briefForm(scope(text), table).map((f) => f.rule);
const lineOf = (text: string, part: string): number => text.split("\n").findIndex((l) => l.includes(part)) + 1;

describe("a given in a brief at or after the start of the limit", () => {
  it("is not flagged when the value is none, and is flagged when it is anything else", () => {
    expect(rules(brief(FROM, "- given: none\n"))).toEqual([]);
    expect(rules(brief(FROM, "- given: a patch\n"))).toEqual(["brief-form-given"]);
  });

  it("is flagged from the minute of the start, and not the minute before", () => {
    expect(rules(brief(minute(FROM, -1), "- given: a patch\n"))).toEqual([]);
    expect(rules(brief(FROM, "- given: a patch\n"))).toEqual(["brief-form-given"]);
    expect(rules(brief(minute(FROM, 1), "- given: a patch\n"))).toEqual(["brief-form-given"]);
  });

  it("is flagged for every kind but the one that puts in a type or an interface for another unit", () => {
    const flagged = KINDS.filter((kind) => rules(brief(FROM, "- given: a patch\n", kind)).includes("brief-form-given"));
    expect(flagged).toEqual(KINDS.filter((kind) => kind !== "contract"));
  });

  it("is not flagged in a brief of the old form that started before the start of the limit", () => {
    expect(rules(oldForm(minute(FROM, -1), "- given: a patch\n"))).toEqual([]);
  });

  it("names the line of the given", () => {
    const text = brief(FROM, "- given: a patch\n");
    expect(briefForm(scope(text)).map((f) => f.message)).toEqual([`line ${lineOf(text, "- given: a patch")}`]);
  });

  it("is not looked at when the Started line or the Kind line is missing or broken", () => {
    const text = brief(FROM, "- given: a patch\n");
    expect(rules(text.replace(/^Started: .*\n/m, "")).includes("brief-form-given")).toBe(false);
    expect(rules(text.replace(/^Started: .*$/m, "Started: soon")).includes("brief-form-given")).toBe(false);
    expect(rules(text.replace("Kind: stopper\n", "Kind: none\n")).includes("brief-form-given")).toBe(false);
  });
});

describe("a table that cannot be read is not a pass", () => {
  const given = brief(FROM, "- given: a patch\n");
  it.each([
    ["not readable (no text)", undefined],
    ["not JSON", "{"],
    ["refused by the schema", TABLE.replace(FROM, "2026-02-30T00:00Z")],
    ["without the key", TABLE.replace(/,\s*"givenRestrictedFrom": "[^"]*"/, "")],
    ["with a day where a time is", TABLE.replace(FROM, FROM.slice(0, 10))],
  ])("is stopped when the table is %s", (_label, text) => {
    expect(rules(given, () => text)).toEqual(["brief-form-dates"]);
  });

  it("is not a pass when reading the table throws: the check stops with the error", () => {
    const boom = new Error("ENOENT");
    expect(() => rules(given, () => { throw boom; })).toThrow(boom);
  });

  it("is read for the brief that needs the comparison only", () => {
    expect(rules(brief(FROM, "- given: none\n"), () => undefined)).toEqual([]);
    expect(rules(brief(FROM, "- given: a patch\n", "contract"), () => undefined)).toEqual([]);
  });

  it("is judged by the table that is handed over", () => {
    const later = TABLE.replace(FROM, "2999-01-01T00:00Z");
    expect(rules(given, () => later)).toEqual([]);
  });
});
