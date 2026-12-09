import path from "node:path";
import { stop } from "../load-facts.ts";
import { gitAs, linesOf } from "./git.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";

const within = (target: string, dir: string): boolean => path.join(target, "/").startsWith(path.join(dir, "/"));

/** A directory that git named and that must exist: its real path. */
const realOf = (sys: Sys, printed: string): string => sys.realDir(path.resolve(sys.root, printed)) ?? stop(REASONS.gitRead);

/** The root is the top level of a work tree, and its git directory has no attributes file of its own (brief S0-2b3a, 4.2). Gives the directories to keep out of. */
export const topLevel = (sys: Sys): string[] => {
  const asked = ["--show-toplevel", "--absolute-git-dir", "--git-common-dir", "--git-path", "info/attributes"];
  const found = gitAs(sys, ["rev-parse", ...asked], [0, 128]);
  if (found.status !== 0) return stop(REASONS.notTopLevel);
  const [top, gitDir, common, attributes] = linesOf(found.stdout, 4) as [string, string, string, string];
  if (sys.realDir(sys.root) !== top) return stop(REASONS.notTopLevel);
  const entry = sys.entry(path.resolve(sys.root, attributes));
  if (entry !== "none" && entry !== "empty-file") return stop(REASONS.attributes);
  return [top, realOf(sys, gitDir), realOf(sys, common)];
};

/** Where the output goes: the parent (a real path outside the checkout) and the name, which does not exist yet (brief S0-2b3a, 4.1 points 1 to 3). */
export const outputPlace = (sys: Sys, out: string): { readonly parent: string; readonly name: string } => {
  const keep = topLevel(sys);
  const name = out.split("/").at(-1) as string;
  if (name === "" || name === "." || name === "..") return stop(REASONS.outName);
  const parent = sys.realDir(path.resolve(sys.root, out, "..")) ?? stop(REASONS.outParent);
  if (keep.some((dir) => within(parent, dir))) return stop(REASONS.outInside);
  if (sys.entry(path.join(parent, name)) !== "none") return stop(REASONS.outExists);
  return { parent, name };
};
