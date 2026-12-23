// Every `control` line below must fail; the code beside it is the diagnostic it fails with. The line after each `twin` marker is the same shape that compiles.
import { defineSlice } from "./api.ts";
import type { SliceKey, SliceOutcome, SliceProviders } from "./api.ts";
import { sliceRows } from "./rows.ts";

const wide: SliceKey[] = ["a.num"];

// control unknown-key TS2345
// @ts-expect-error
defineSlice({ key: "a.num", needs: ["zzz"], basis: "spec", compute: (): SliceOutcome<number> => ({ state: "ready", value: 1 }) });
// twin unknown-key
defineSlice({ key: "a.num", needs: ["b.str"], basis: "spec", compute: (): SliceOutcome<number> => ({ state: "ready", value: 1 }) });

// control widened-needs TS2345
// @ts-expect-error
defineSlice({ key: "a.num", needs: wide, basis: "spec", compute: (): SliceOutcome<number> => ({ state: "ready", value: 1 }) });
// twin widened-needs
defineSlice({ key: "a.num", needs: ["b.str"], basis: "spec", compute: (): SliceOutcome<number> => ({ state: "ready", value: 1 }) });

// control undeclared-input TS7053
// @ts-expect-error
defineSlice({ key: "a.num", needs: [], basis: "spec", compute: (inputs): SliceOutcome<number> => ({ state: "ready", value: Number(inputs["b.str"]) }) });
// twin undeclared-input
defineSlice({ key: "a.num", needs: ["b.str"], basis: "spec", compute: (inputs): SliceOutcome<number> => ({ state: "ready", value: Number(inputs["b.str"]) }) });

// control wide-provider TS2322
// @ts-expect-error
export const wideProviders: SliceProviders = { ...sliceRows, "a.num": defineSlice({ key: "a.num", needs: [], basis: "spec", compute: (): SliceOutcome<number | string> => ({ state: "ready", value: "x" }) }) };
// control mismatched-provider TS2375
// @ts-expect-error
export const mismatchedProviders: SliceProviders = { ...sliceRows, "a.num": sliceRows["b.str"] };
// twin mismatched-provider
export const matchedProviders: SliceProviders = { ...sliceRows, "a.num": sliceRows["a.num"] };

// twin wide-provider
export const sameProviders: SliceProviders = { ...sliceRows, "a.num": defineSlice({ key: "a.num", needs: [], basis: "spec", compute: (): SliceOutcome<number> => ({ state: "ready", value: 1 }) }) };

// control missing-provider TS2741
// @ts-expect-error
export const missingProviders: SliceProviders = { "a.num": sliceRows["a.num"], "b.str": sliceRows["b.str"] };
// twin missing-provider
export const fullProviders: SliceProviders = { "a.num": sliceRows["a.num"], "b.str": sliceRows["b.str"], "c.flags": sliceRows["c.flags"] };

// twin narrow-provider
export const narrowProviders: SliceProviders = { ...sliceRows, "b.str": defineSlice({ key: "b.str", needs: [], basis: "spec", compute: (): SliceOutcome<string> => ({ state: "ready", value: "s" }) }) };
