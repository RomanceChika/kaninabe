import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readRootJson } from "../shared/src/__tests__/read-root.ts";

const lockedSchema = z.object({
  name: z.string().optional(),
  packages: z.record(z.string(), z.object({ version: z.string().optional(), resolved: z.string().optional(), integrity: z.string().optional(), dependencies: z.unknown().optional() })),
});

const manifest = z.object({ dependencies: z.record(z.string(), z.string()) }).parse(readRootJson("tools/package.json"));
const own = lockedSchema.parse(readRootJson("tools/package-lock.json"));
const root = lockedSchema.parse(readRootJson("package-lock.json"));
const ZOD = "node_modules/zod";

describe("the dependency manifest of the gate (brief S0-2b4a, 4.5)", () => {
  it("names one dependency, zod, with an exact version", () => {
    expect(Object.keys(manifest.dependencies)).toEqual(["zod"]);
    expect(manifest.dependencies.zod).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("has a lockfile named tools that holds exactly the root entry and zod", () => {
    expect(own.name).toBe("tools");
    expect(Object.keys(own.packages).sort()).toEqual(["", ZOD]);
  });

  it("names, in its root entry, exactly the dependencies of the manifest", () => {
    expect(own.packages[""]?.dependencies).toEqual(manifest.dependencies);
  });

  it("locks zod with the version, the address and the integrity of the root lockfile", () => {
    const [a, b] = [own.packages[ZOD], root.packages[ZOD]];
    expect(a?.version).toBeDefined();
    expect(a?.resolved).toBeDefined();
    expect(a?.integrity).toBeDefined();
    expect([a?.version, a?.resolved, a?.integrity]).toEqual([b?.version, b?.resolved, b?.integrity]);
  });

  it("agrees with the exact version of the manifest and of the root lockfile", () => {
    expect(own.packages[ZOD]?.version).toBe(manifest.dependencies.zod);
    expect(root.packages[ZOD]?.version).toBe(manifest.dependencies.zod);
  });
});
