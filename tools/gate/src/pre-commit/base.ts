import type { Hook } from "./hook.ts";

const BASE_REF = "refs/remotes/origin/dev";

/** The merge base of `HEAD` and the remote tracking ref of `dev`, or undefined when it is not one commit id. */
export const mergeBase = (hook: Hook): string | undefined => {
  const merged = hook.git(["merge-base", "--all", "HEAD", BASE_REF]);
  return merged.kind === "done" && merged.status === 0 ? /^([0-9a-f]{40})\n$/.exec(merged.stdout.toString("utf8"))?.[1] : undefined;
};
