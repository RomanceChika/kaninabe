import { describe, expect, it } from "vitest";
import { readRootJson } from "../shared/src/__tests__/read-root.ts";

interface Locked {
  readonly name?: string;
  readonly packages: Readonly<Record<string, { readonly version?: string; readonly resolved?: string; readonly integrity?: string }>>;
}

const manifest = readRootJson("tools/package.json") as { readonly dependencies: Readonly<Record<string, string>> };
const own = readRootJson("tools/package-lock.json") as Locked;
const root = readRootJson("package-lock.json") as Locked;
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
    expect((own.packages[""] as { dependencies?: unknown }).dependencies).toEqual(manifest.dependencies);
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
