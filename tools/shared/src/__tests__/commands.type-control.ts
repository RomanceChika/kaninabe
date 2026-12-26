// What the types of the tables of the tools refuse. The line after each `control` marker must fail; the line after each `twin` marker is the nearest one that compiles.
import type { CommandRow, Handlers, OutsideRow } from "../commands.ts";

// A row is a wrap or has a summary and arguments of its own, never both.
// twin wrap
export const wrap: OutsideRow = { name: "arch", wraps: "arch", when: ["hand"] };
// twin own-row
export const own: OutsideRow = { name: "arch", summary: "Another summary.", args: [], options: [], when: ["hand"] };

// control wrap-with-summary
// @ts-expect-error a wrap has no summary
export const withSummary: OutsideRow = { name: "arch", wraps: "arch", summary: "Another summary.", when: ["hand"] };
// control wrap-with-args
// @ts-expect-error a wrap has no arguments
export const withArgs: OutsideRow = { name: "arch", wraps: "arch", args: [], when: ["hand"] };
// control wrap-with-options
// @ts-expect-error a wrap has no options
export const withOptions: OutsideRow = { name: "arch", wraps: "arch", options: [], when: ["hand"] };
// control wrap-with-both
// @ts-expect-error a wrap has neither
export const withBoth: OutsideRow = { name: "arch", wraps: "arch", summary: "Another summary.", args: [], when: ["hand"] };

const mixed = { name: "arch", wraps: "arch", summary: "Another summary.", args: [], when: ["hand"] } as const;
// control mix-through-variable
// @ts-expect-error the mix is refused through a variable too, where no excess key is looked for
export const throughVariable: OutsideRow = mixed;
// control mix-through-spread
// @ts-expect-error and through a spread
export const throughSpread: OutsideRow = { ...mixed };

type Two = readonly [CommandRow & { readonly name: "a" }, CommandRow & { readonly name: "b" }];

// Exactly one handler per row.
// twin exact-handlers
export const exact: Handlers<Two> = { a: () => 0, b: () => 1 };
// control missing-handler
// @ts-expect-error a row without a handler
export const missing: Handlers<Two> = { a: () => 0 };
// control extra-handler
// @ts-expect-error a handler without a row
export const extra: Handlers<Two> = { a: () => 0, b: () => 1, c: () => 2 };
