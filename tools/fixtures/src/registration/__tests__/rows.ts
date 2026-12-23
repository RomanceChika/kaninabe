import { defineCheck, defineEmitter, defineHandPoint, defineSlice } from "./api.ts";
import type { Artifact, Finding, HandPoint, Registry, SliceKey, SliceOutcome, SliceProviders, Slices } from "./api.ts";

export const checkRow = defineCheck({
  id: "num-even",
  needs: ["a.num"],
  run: (inputs): Finding[] => (inputs["a.num"] % 2 === 0 ? [] : [{ check: "num-even", reason: "odd" }]),
});

export const sliceRows: SliceProviders = {
  "a.num": defineSlice({ key: "a.num", needs: [], basis: "spec", compute: (): SliceOutcome<number> => ({ state: "ready", value: 3 }) }),
  "b.str": defineSlice({ key: "b.str", needs: [], basis: "spec", compute: (): SliceOutcome<string> => ({ state: "ready", value: "three" }) }),
  "c.flags": defineSlice({
    key: "c.flags",
    needs: ["a.num"],
    basis: "lowering",
    compute: (inputs) => ({ state: "ready", value: Array.from({ length: inputs["a.num"] }, (_, i) => i % 2 === 0) }),
  }),
};

export const emitterRow = defineEmitter({
  id: "doc",
  needs: ["a.num", "b.str"],
  emit: (inputs): Artifact[] => [{ path: "out.txt", text: `${inputs["a.num"]}:${inputs["b.str"]}` }],
});

export const handPointRow = defineHandPoint({
  ep: "hand",
  needs: ["a.num"],
  points: (inputs, layout) => [{ path: `${layout.root}/${inputs["a.num"]}` }],
});

export const registry: Registry = { slices: sliceRows, checks: [checkRow], emitters: [emitterRow], handPoints: [handPointRow] };

/** Resolves one slice key from the providers into the store (the loop passes the Partial store, as the book's engine does). */
const resolve = <K extends SliceKey>(providers: SliceProviders, key: K, store: Partial<Slices>): boolean => {
  const outcome = providers[key].compute(store);
  if (outcome.state !== "ready") return false;
  store[key] = outcome.value;
  return true;
};

export interface Outputs { check: Finding[]; slice: { key: SliceKey; value: Slices[SliceKey] }[]; emitter: Artifact[]; "hand-point": HandPoint[] }

/** The run loop: resolves the slices in the order of their needs, then runs the four rows. */
export const runRegistry = (reg: Registry): Outputs => {
  const store: Partial<Slices> = {};
  const order: SliceKey[] = ["a.num", "b.str", "c.flags"];
  for (const key of order) resolve(reg.slices, key, store);
  const slice = order.flatMap((key) => (store[key] === undefined ? [] : [{ key, value: store[key] }]));
  return {
    check: reg.checks.flatMap((row) => row.run(store, { answered: [] })),
    slice,
    emitter: reg.emitters.flatMap((row) => row.emit(store)),
    "hand-point": reg.handPoints.flatMap((row) => row.points(store, { root: "root" })),
  };
};
