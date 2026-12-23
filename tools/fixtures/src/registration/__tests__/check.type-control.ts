// Every `control` line below must fail; the code beside it is the diagnostic it fails with. The line after each `twin` marker is the same shape that compiles.
import { defineCheck } from "./api.ts";
import type { SliceKey } from "./api.ts";

const wide: SliceKey[] = ["a.num"];

// control unknown-key TS2345
// @ts-expect-error
defineCheck({ id: "x", needs: ["zzz"], run: () => [] });
// twin unknown-key
defineCheck({ id: "x", needs: ["a.num"], run: () => [] });

// control widened-needs TS2345
// @ts-expect-error
defineCheck({ id: "x", needs: wide, run: () => [] });
// twin widened-needs
defineCheck({ id: "x", needs: ["a.num"], run: () => [] });

// control undeclared-input TS7053
// @ts-expect-error
defineCheck({ id: "x", needs: ["a.num"], run: (inputs) => [{ check: "x", reason: String(inputs["b.str"]) }] });
// twin undeclared-input
defineCheck({ id: "x", needs: ["a.num", "b.str"], run: (inputs) => [{ check: "x", reason: String(inputs["b.str"]) }] });
