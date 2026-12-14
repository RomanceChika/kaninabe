import { splitArguments } from "../../../shared/src/commands.ts";
import { times } from "../brief-form.ts";
import { commands } from "../commands.table.ts";

const row = commands.find((c) => c.name === "brief-run");
const positive = /^[1-9][0-9]*$/;
/** The form of a variable name of a command (brief-writing.md, `brief-run`). */
export const NAME = "[A-Z][A-Z0-9_]*";

export const argumentsOf = (words: readonly string[]) => {
  const parsed = row && splitArguments(row, words);
  if (!parsed || parsed.positional.length !== 1) return undefined;
  const { options, positional: [file] } = parsed;
  for (const [name, values] of options) {
    if (name !== "--var" && values.length !== 1) return undefined;
  }
  const item = options.get("--items")?.[0];
  const when = options.get("--when")?.[0];
  const only = options.get("--only")?.[0];
  const timeout = options.get("--timeout")?.[0] ?? "600";
  if (!file || !positive.test(timeout)) return undefined;
  if (item !== undefined && item !== "7" && item !== "8") return undefined;
  if (when !== undefined && (item === "7" || !times.includes(when))) return undefined;
  if (only !== undefined && (!item || !positive.test(only))) return undefined;

  const variables = new Map<string, string>();
  for (const assignment of options.get("--var") ?? []) {
    const equal = assignment.indexOf("=");
    const name = assignment.slice(0, equal);
    if (equal < 0 || !new RegExp(`^${NAME}$`).test(name) || variables.has(name)) return undefined;
    variables.set(name, assignment.slice(equal + 1));
  }
  return { file, item, when, only, timeout: Number(timeout), variables };
};

export type RunOptions = NonNullable<ReturnType<typeof argumentsOf>>;
