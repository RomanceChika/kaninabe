import type { SpawnSyncOptions } from "node:child_process";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../main.ts";
import { realSys } from "../node-io.ts";
import { M_CHANGE, USE_FOLLOWS, makeToy, remove } from "./toy.ts";

// The process that `realSys` starts for `tsc -b` (brief S0-2b-R1, item 1 and 8.3): a runner that gives a large output must not lose it, and a run that did not end by itself
// (a signal, or an error of the runner such as a full output buffer) is exit 2, never a red from a half-read output. The runner is replaced here for the `tsc` call only; git runs as it is.

type Seen = { tsc: { options: SpawnSyncOptions }[]; replace: undefined | (() => Record<string, unknown>) };
const seen = vi.hoisted((): Seen => ({ tsc: [], replace: undefined }));

vi.mock("node:child_process", async (original) => {
  const real = await original<typeof import("node:child_process")>();
  return {
    ...real,
    spawnSync: (command: string, args: readonly string[], options: SpawnSyncOptions) => {
      if (args.some((a) => a.endsWith("tsc"))) {
        seen.tsc.push({ options });
        if (seen.replace !== undefined) return seen.replace();
      }
      return real.spawnSync(command, [...args], options);
    },
  };
});

const t = makeToy({ ...M_CHANGE, ...USE_FOLLOWS });
afterAll(() => {
  remove(t);
});
beforeEach(() => {
  seen.tsc = [];
  seen.replace = undefined;
});

const run = (): { code: number; out: string[] } => {
  const out: string[] = [];
  return { code: main(["m", t.base, t.head], realSys(t.root), (line) => out.push(line)), out };
};

describe("contract-minimal: the process of tsc", () => {
  it("is started with a buffer far larger than the 1 MiB default (at least 64 MiB)", () => {
    expect(run().code).toBe(0);
    expect(seen.tsc.length).toBeGreaterThan(0);
    for (const call of seen.tsc) expect(call.options.maxBuffer ?? 0).toBeGreaterThanOrEqual(64 * 1024 * 1024);
  });

  it("an error of the runner (the output buffer is full) with a part of the output is exit 2, not a red", () => {
    seen.replace = () => ({ status: null, signal: "SIGTERM", error: Object.assign(new Error("spawnSync tsc ENOBUFS"), { code: "ENOBUFS" }), stdout: "m/src/index.ts(1,1): error TS2322: x\n", stderr: "" });
    const res = run();
    expect(res.code).toBe(2);
    expect(res.out.at(-1)).toMatch(/^contract-minimal: could not run \(/);
  });

  it("an error of the runner on a run that says status 0 is exit 2 too", () => {
    seen.replace = () => ({ status: 0, signal: null, error: new Error("spawnSync tsc EPERM"), stdout: "", stderr: "" });
    expect(run().code).toBe(2);
  });
});
