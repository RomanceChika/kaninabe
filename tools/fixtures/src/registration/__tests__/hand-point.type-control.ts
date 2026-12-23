// Every `control` line below must fail; the code beside it is the diagnostic it fails with. The line after each `twin` marker is the same shape that compiles.
import { defineHandPoint } from "./api.ts";
import type { PlanKey } from "./api.ts";

const wide: PlanKey[] = ["a.num"];

// control unknown-key TS2345
// @ts-expect-error
defineHandPoint({ ep: "x", needs: ["zzz"], points: () => [] });
// twin unknown-key
defineHandPoint({ ep: "x", needs: ["a.num"], points: () => [] });

// control widened-needs TS2345
// @ts-expect-error
defineHandPoint({ ep: "x", needs: wide, points: () => [] });
// twin widened-needs
defineHandPoint({ ep: "x", needs: ["a.num"], points: () => [] });

// control undeclared-input TS7053
// @ts-expect-error
defineHandPoint({ ep: "x", needs: ["a.num"], points: (inputs) => [{ path: String(inputs["b.str"]) }] });
// twin undeclared-input
defineHandPoint({ ep: "x", needs: ["a.num", "b.str"], points: (inputs) => [{ path: String(inputs["b.str"]) }] });
