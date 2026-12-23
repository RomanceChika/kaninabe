// Every `control` line below must fail; the code beside it is the diagnostic it fails with. The line after each `twin` marker is the same shape that compiles.
import { defineEmitter } from "./api.ts";
import type { PlanKey } from "./api.ts";

const wide: PlanKey[] = ["a.num"];

// control unknown-key TS2345
// @ts-expect-error
defineEmitter({ id: "x", needs: ["zzz"], emit: () => [] });
// twin unknown-key
defineEmitter({ id: "x", needs: ["a.num"], emit: () => [] });

// control widened-needs TS2345
// @ts-expect-error
defineEmitter({ id: "x", needs: wide, emit: () => [] });
// twin widened-needs
defineEmitter({ id: "x", needs: ["a.num"], emit: () => [] });

// control undeclared-input TS7053
// @ts-expect-error
defineEmitter({ id: "x", needs: ["a.num"], emit: (inputs) => [{ path: "p", text: String(inputs["b.str"]) }] });
// twin undeclared-input
defineEmitter({ id: "x", needs: ["a.num", "b.str"], emit: (inputs) => [{ path: "p", text: String(inputs["b.str"]) }] });
