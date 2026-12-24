import { parseYaml } from "./yaml-subset.ts";
import type { Node } from "./yaml-subset.ts";

export interface WorkflowFinding { readonly rule: "workflow-continue-on-error" | "workflow-unreadable"; readonly path: string; readonly message: string }

const KEY = "continue-on-error";
const isWorkflow = (p: string): boolean => p.startsWith(".github/workflows/") && (p.endsWith(".yml") || p.endsWith(".yaml"));

const mapOf = (node: Node | undefined, what: string): Map<string, Node> => {
  if (!(node instanceof Map)) throw new Error(`${what} is not a mapping`);
  return node;
};

/** Whether a job of the file, or a step of a job, has the key. Throws when the file is not read to the end. */
const hasKey = (text: string | undefined): boolean => {
  if (text === undefined) throw new Error("the file is tracked but not on disk");
  return [...mapOf(mapOf(parseYaml(text), "the file").get("jobs"), "jobs").values()].some((job) => {
    const steps = mapOf(job, "a job").get("steps") ?? [];
    if (!Array.isArray(steps)) throw new Error("steps is not a sequence");
    return mapOf(job, "a job").has(KEY) || steps.some((step) => mapOf(step, "a step").has(KEY));
  });
};

const judgeOne = (path: string, text: string | undefined): WorkflowFinding[] => {
  try {
    return hasKey(text) ? [{ rule: "workflow-continue-on-error", path, message: `a job or a step has the key ${KEY}` }] : [];
  } catch (error) {
    return [{ rule: "workflow-unreadable", path, message: `not read to the end (${String(Reflect.get(Object(error), "message"))})` }];
  }
};

/** The workflow files among the tracked paths, and the findings on them. */
export const judgeWorkflows = (tracked: readonly string[], read: (path: string) => string | undefined): { files: number; findings: WorkflowFinding[] } => {
  const files = tracked.filter(isWorkflow);
  return { files: files.length, findings: files.flatMap((p) => judgeOne(p, read(p))) };
};
