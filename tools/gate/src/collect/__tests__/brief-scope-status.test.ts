import { expect, it } from "vitest";
import { pathTableOf } from "../../../../shared/src/path-class.ts";
import { architecture, H, plain, rec, RECORD_PATH } from "../../__tests__/support.ts";
import { factsSchema } from "../../facts.ts";
import { recordSchema } from "../../record.ts";
import { pathReader } from "../facts.ts";
import { REASONS } from "../reasons.ts";
import { scopeOf } from "../scope.ts";
import { GIT_OUTPUT_LIMIT, realSys } from "../sys.ts";
import { done } from "./repo.ts";

// ST-54: all three other listings agree on one added path. Vary only --name-status.
const collect = (listing: string) => {
  const sys = {
    ...realSys(".", GIT_OUTPUT_LIMIT, ""),
    git(args: readonly string[]) {
      if (args.includes("--name-only")) return done(`${RECORD_PATH}\0`);
      if (args.includes("--raw")) return done(`:000000 100644 ${H(0)} ${H(1)} A\0${RECORD_PATH}\0`);
      if (args.includes("--numstat")) return done(`1\t0\t${RECORD_PATH}\0`);
      if (args.includes("--name-status")) return done(listing);
      throw new Error("no other git call is planned");
    },
  };
  return scopeOf(sys, {
    facts: factsSchema.parse(plain([], { over: { netDiff: [{ path: RECORD_PATH, mode: "100644" }] } })),
    record: recordSchema.parse(rec([], { unit: undefined })),
    briefText: "## 4. Scope\n",
    read: pathReader(),
    table: pathTableOf(architecture),
  });
};

it("collect pairs the status with the path of the diff", () => {
  expect(collect(`A\0${RECORD_PATH}\0`).papers?.changes).toEqual([{ path: RECORD_PATH, status: "A" }]);
});

it.each([
  ["missing path", "A\0"],
  ["unknown status", `X\0${RECORD_PATH}\0`],
  ["mismatched path", "A\0other.ts\0"],
  ["extra entry", `A\0${RECORD_PATH}\0M\0other.ts\0`],
])("collect rejects a %s in the diff", (_name, listing) => {
  expect(() => collect(listing)).toThrow(REASONS.gitRead);
});
