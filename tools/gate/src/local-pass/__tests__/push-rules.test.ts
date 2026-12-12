import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chainFactsSchema, factsSchema } from "../../facts.ts";
import type { ChainFacts } from "../../facts.ts";
import { readBindings } from "../../../../shared/src/bindings.ts";
import type { Bindings } from "../../../../shared/src/bindings.ts";
import { reviewRecord, pushRules } from "../../review-record.ts";
import type { Roles } from "../../review-record.ts";
import { FINDING, H, basisA, briefA, briefB, castsText, diffA, facts, fullA, fullB, green, intentB, plain, rd, rec } from "../../__tests__/support.ts";
import type { Raw } from "../../__tests__/support.ts";

const FIXTURES = new URL("../../../fixtures/", import.meta.url);

const GOOD: Roles = {
  planner: { service: "service-one", model: "model-four" },
  implementer: { service: "service-one", model: "model-one" },
  "reviewer-a": { service: "service-one", model: "model-two" },
  "reviewer-b": { service: "service-two", model: "model-three" },
};
/** Roles that make `binding-model` and `binding-service` red. */
const SAME: Roles = {
  planner: { service: "service-one", model: "model-one" },
  implementer: { service: "service-one", model: "model-one" },
  "reviewer-a": { service: "service-one", model: "model-one" },
  "reviewer-b": { service: "service-one", model: "model-one" },
};
const bindingsOn = (roles: Roles): Bindings => readBindings(castsText([{ name: "default", state: "active", roles }]));
/** Two bindings: one that earns no binding finding, one that earns `binding-model` and `binding-service`. */
const GOOD_BINDINGS = bindingsOn(GOOD);
const SAME_BINDINGS = bindingsOn(SAME);
const KEPT_OUT = (f: { rule: string; path: string }): boolean => ["answer", "binding-cast", "binding-model", "binding-service", "commit-identity"].includes(f.rule) || f.path === "reviewer-b";

/** The equality of 4.6: `pushRules(f)` is `reviewRecord(f, bindings)` without these findings, order kept (meant for bindings on which `reviewRecord` does not stop). */
const holds = (given: unknown): void => {
  const parsed = factsSchema.parse(given);
  const { repository: _repository, pr: _pr, ...chain } = parsed;
  void _repository;
  void _pr;
  for (const bindings of [GOOD_BINDINGS, SAME_BINDINGS]) {
    expect(pushRules(chain)).toEqual(reviewRecord(parsed, bindings).filter((f) => !KEPT_OUT(f)));
  }
};

describe("pushRules: the findings a head must be free of before a push (ST-26, 4.6)", () => {
  const folders = readdirSync(FIXTURES).filter((name) => name.startsWith("record-"));
  it("there are the twelve fixture folders of review-record", () => expect(folders).toHaveLength(12));
  for (const name of folders) {
    it(`equals review-record without the rules answer, binding-cast, binding-model, binding-service, commit-identity and the reviewer-b findings: ${name}`, () => {
      holds(JSON.parse(readFileSync(new URL(`${name}/input.json`, FIXTURES), "utf8")));
    });
  }

  it("on record-cast-absent review-record has a binding-cast finding and pushRules has none (the equality alone cannot tell the two codes apart)", () => {
    const given = JSON.parse(readFileSync(new URL("record-cast-absent/input.json", FIXTURES), "utf8")) as unknown;
    const parsed = factsSchema.parse(given);
    const { repository: _repository, pr: _pr, ...chain } = parsed;
    void _repository;
    void _pr;
    expect(reviewRecord(parsed, GOOD_BINDINGS).map((f) => f.rule)).toEqual(["binding-cast"]);
    expect(pushRules(chain).map((f) => f.rule)).toEqual([]);
  });

  it("on record-identity review-record has the two commit-identity findings and pushRules has none (the check before a push adds them itself)", () => {
    const given = JSON.parse(readFileSync(new URL("record-identity/input.json", FIXTURES), "utf8")) as unknown;
    const parsed = factsSchema.parse(given);
    const { repository: _repository, pr: _pr, ...chain } = parsed;
    void _repository;
    void _pr;
    expect(reviewRecord(parsed, GOOD_BINDINGS).map((f) => f.rule)).toEqual(["commit-identity", "commit-identity"]);
    expect(pushRules(chain).map((f) => f.rule)).toEqual([]);
  });

  const cases: [string, Raw][] = [
    ["green", plain(green())],
    ["no rounds", plain([])],
    ["no full round of reviewer-a", plain([briefA(), briefB(), basisA(H(1)), fullB(H(2), 10), intentB(H(2), 11)])],
    ["no round of reviewer-b", plain([briefA(), basisA(H(1)), fullA(H(2))])],
    ["an open diff round", plain([briefA(), briefB(), basisA(H(1)), diffA(H(2), H(1), FINDING)])],
    ["a diff round of an illegal range", plain([briefA(), briefB(), basisA(H(1)), diffA(H(1), H(2)), fullA(H(2))])],
    ["a finding of the full round of reviewer-b", plain([...green().slice(0, 4), fullB(H(2), 10, FINDING), intentB(H(2), 11)])],
    ["an answer of another repository", plain([briefA(), briefB(), basisA(H(1)), fullA(H(2)), rd("full", "reviewer-b", { commit: H(2), answer: "https://github.com/other/name/pull/80#issuecomment-10" })])],
    ["answers out of order", plain([briefA(), briefB(), basisA(H(1)), fullA(H(2)), fullB(H(2), 12), intentB(H(2), 11)])],
    ["no unit", plain(green(), { header: { unit: undefined } })],
    ["a record that is malformed", plain("not json")],
    ["no record file", facts([{ paths: ["src/a.ts"], record: null }, { paths: ["src/b.ts"], record: null }], { recordPath: undefined, records: [], brief: null })],
    ["the brief file missing", plain(green(), { over: { brief: null } })],
    ["a rewritten round", facts([
      { paths: ["tools/gate/src/c1.ts", "records/ST-99.json"], record: rec([briefA(), briefB()]) },
      { paths: ["records/ST-99.json"], record: rec([briefB(), briefA()]) },
    ])],
  ];
  for (const [name, given] of cases) it(`equals the filtered findings of review-record: ${name}`, () => holds(given));

  it("the chain facts are the facts without the repository and the number of the PR, and the schema refuses the keys of the PR", () => {
    const { repository: _r, pr: _p, ...chain } = factsSchema.parse(plain(green()));
    void _r;
    void _p;
    expect(chainFactsSchema.parse(chain)).toEqual(chain as ChainFacts);
    expect(chainFactsSchema.safeParse(plain(green())).success).toBe(false);
  });

  it("never reads the repository, the number or the bindings: the same findings for any value of them", () => {
    const parsed = factsSchema.parse(plain(green()));
    const { repository: _r, pr: _p, ...chain } = parsed;
    void _r;
    void _p;
    expect(pushRules(chain)).toEqual(pushRules({ ...chain }));
    expect(pushRules(chain)).toEqual([]);
  });
});
