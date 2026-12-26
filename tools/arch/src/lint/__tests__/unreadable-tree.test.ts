import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** The configuration, loaded anew with `GIT_DIR` as it is given. */
const load = (gitDir: string | undefined): Promise<object> => {
  vi.stubEnv("GIT_DIR", gitDir);
  vi.resetModules();
  return import("../config.ts");
};

describe("the list of tracked files that the lint takes when it loads", () => {
  it("stops the lint when git cannot read the tree, and does not go on with an empty list", async () => {
    await expect(load("/nonexistent")).rejects.toThrow(/git ls-files/);
  });

  it("control: loads when git can read the tree", async () => {
    await expect(load(undefined)).resolves.toHaveProperty("failing");
  });
});
