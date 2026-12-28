import { expect, it } from "vitest";
import { scopeInputSchema } from "../../input.ts";
import { BRIEF_FILE, unitBrief } from "../../__tests__/judge-repo.ts";
import { RECORD, attempt, recordFile, recordPr, repos, scopeOf } from "./repo.ts";

const make = repos();

it("scope input accepts the optional record cast (ST-55)", () => {
  const data = { kind: "stopper", unit: "ST-99", paths: [], bookSections: [], changedLines: 0, reviewerLines: 0 };
  expect(scopeInputSchema.parse(data)).not.toHaveProperty("cast");
  expect(scopeInputSchema.parse({ ...data, cast: "astraimpl" })).toHaveProperty("cast", "astraimpl");
});

it("collect takes cast from the head record even when the earlier record differs (ST-55)", () => {
  const repo = make();
  const [base] = recordPr(repo, { [BRIEF_FILE]: unitBrief() }, {}, { unit: "ST-99", cast: "astraimpl" });
  const head = repo.commit({ [RECORD]: recordFile({ unit: "ST-99", cast: "astrareview" }) });
  const a = attempt(repo, base, head);
  expect(a.code).toBe(0);
  expect(scopeOf(a)).toMatchObject({ unit: "ST-99", cast: "astrareview", briefScope: { text: unitBrief() } });
});
