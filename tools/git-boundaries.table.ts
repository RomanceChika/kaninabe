/**
 * One exact repository-relative path per process adapter (ARCH-0004).
 * Only existing files that mix decisions with I/O may be marked migrating.
 */
export const gitBoundaryRows = [
  { path: "tools/arch/src/node-io.ts", kind: "boundary" },
  { path: "tools/contract-minimal/src/node-io.ts", kind: "boundary" },
  { path: "tools/dist-check/src/node-io.ts", kind: "boundary" },
  { path: "tools/gate/src/brief-run/runner.ts", kind: "boundary" },
  { path: "tools/gate/src/collect/sys.ts", kind: "boundary" },
  { path: "tools/gate/src/local-pass/local.ts", kind: "boundary" },
  { path: "tools/gate/src/pre-commit/hook.ts", kind: "boundary" },
  { path: "tools/metrics/src/history.ts", kind: "migrating" },
  { path: "tools/mutation/src/node-io.ts", kind: "boundary" },
  { path: "tools/quiet/src/node-io.ts", kind: "boundary" },
] as const satisfies readonly { readonly path: string; readonly kind: "boundary" | "migrating" }[];

export type GitBoundaryRow = (typeof gitBoundaryRows)[number];
