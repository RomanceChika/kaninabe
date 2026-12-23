import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { readBindings } from "../../../shared/src/bindings.ts";
import { main } from "../main.ts";
import { STANDARD_BINDINGS, baseFiles, fake } from "./support.ts";

type Expected = { command: string; exit: number; findings: { rule: string; path: string }[] };
const hasString = (value: object, key: string): boolean => key in value && typeof Reflect.get(value, key) === "string";
const isFinding = (value: unknown): boolean => typeof value === "object" && value !== null && hasString(value, "rule") && hasString(value, "path");
const isExpected = (value: unknown): value is Expected =>
  typeof value === "object" && value !== null && hasString(value, "command") && typeof Reflect.get(value, "exit") === "number"
  && Array.isArray(Reflect.get(value, "findings")) && Reflect.get(value, "findings").every(isFinding);

describe("the recorded fixtures through the command line", () => {
  const dir = new URL("../../fixtures/", import.meta.url);
  const names = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

  it("has the two ST-22 fixtures, the two replays of real PRs, the five fixtures of ST-29, the nine of S0-2b1, the seven of S0-2b2, the two of ST-32, the one of ST-33, the two of ST-54, the two of ST-55, the one of ST-108, the four of GT-1 (two carry, two wiring) and the three of ST-107", () => {
    expect(names).toEqual([
      "basis-contract", "basis-mixed", "basis-pairs", "basis-rebuilt", "basis-src-first", "basis-test-only-fix", "basis-unreviewed",
      "brief-form-cast", "brief-form-new", "brief-form-valid", "brief-inside", "brief-outside", "carry-edited", "carry-legal",
      "contract-illegal", "contract-legal", "contract-registry", "contract-registry-outside", "module-registry",
      "record-brief-edited", "record-brief-unreviewed", "record-cast-absent", "record-cast-second", "record-clear", "record-diff-only", "record-foreign", "record-full-older",
      "record-header-changed", "record-identity", "record-rebuilt", "record-roles-actor-absent", "record-roles-direct", "record-roles-unfit", "record-same-model",
      "replay-s0-0", "replay-s0-1a", "rider-book-other", "rider-book-own", "wiring-registry", "wiring-step-row",
    ]);
  });

  it.each(names)("%s gives its expected verdict", (name) => {
    const path = `tools/gate/fixtures/${name}`;
    const expected: unknown = JSON.parse(readRoot(`${path}/expected.json`));
    if (!isExpected(expected)) throw new Error(`${path}/expected.json does not fit`);
    const own = existsSync(new URL(`${name}/bindings.yaml`, dir)) ? readRoot(`${path}/bindings.yaml`) : STANDARD_BINDINGS;
    if (name === "record-same-model") {
      expect(readBindings(own)).toMatchObject({
        "cast-default": { implementer: "one" },
        "actor-one": { service: "service-one", model: "model-one" },
        "service-service-one": { guard_read_model: "model-one" },
      });
      expect(expected).toEqual({ command: "review-record", exit: 0, findings: [] });
    }
    const f = fake({ ...baseFiles(), [`${path}/input.json`]: readRoot(`${path}/input.json`), "bindings.yaml": own });
    expect(main([expected.command, `${path}/input.json`], f.io)).toBe(expected.exit);
    const lines = f.out.slice(0, -1).map((l) => l.slice(0, l.indexOf(":")));
    expect(lines).toEqual(expected.findings.map((x) => `${x.rule} ${x.path}`));
  });

  it("names the packages/runtime path in the output of contract-illegal", () => {
    const path = "tools/gate/fixtures/contract-illegal/input.json";
    const f = fake({ ...baseFiles(), [path]: readRoot(path) });
    main(["pr-scope", path], f.io);
    expect(f.out.join("\n")).toContain("packages/runtime/src/index.ts");
  });
});
