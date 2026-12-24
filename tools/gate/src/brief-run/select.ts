import { readBrief } from "../brief-form.ts";
import { isLightBrief } from "../brief-light.ts";
import { NAME } from "./arguments.ts";
import type { RunOptions } from "./arguments.ts";

export const select = (text: string, { item, when, only, variables }: RunOptions) => {
  const entries = readBrief(text, (rule, line) => {
    throw new Error(`brief-form-${rule} line ${line}`);
  });
  if (isLightBrief(text)) throw new Error("a brief of the light form has no command to run");
  const selected = entries.filter((entry) =>
    (!item || String(entry.item) === item) &&
    (!only || String(entry.number) === only) &&
    (!when || entry.when === when));
  if (!selected.length) throw new Error("no entries selected");
  for (const { command } of selected) {
    for (const match of command.matchAll(new RegExp(`\\$\\{?(${NAME})`, "g"))) {
      if (!variables.has(String(match[1]))) throw new Error("missing --var assignment");
    }
  }
  return selected;
};
