// Brief S0-1a, done-when row 9, the type-check side: under `tsc -b` the name resolves to the empty shell of the new tree
// (the paths of the generated tsconfig.base.json), not to the workspace package of the same name, which has no root entry
// and would make this import an error. The shell has no export, so `Shell` is `never`.
import type * as shell from "@kaninabe/runtime";

// (The compiler lists `default` among the keys of the namespace of a declaration file; it is not an export of the shell.)
type Shell = Exclude<keyof typeof shell, "default">;
export const shellIsEmpty: [Shell] extends [never] ? true : false = true;
