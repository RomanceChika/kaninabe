import { describe, expect, it } from "vitest";
import { offline } from "../offline.ts";

describe("the issues of a run that was given none", () => {
  it("lists none, and answers every creation and update with a failure", async () => {
    expect(await offline.list()).toEqual({ status: "ok", issues: [] });
    const draft = { title: "t", body: "b", labels: [], milestone: "stage 0" };
    expect(await offline.create(draft)).toBe("failed");
    expect(await offline.update(1, draft)).toBe("failed");
  });
});
