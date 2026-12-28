import { splitArguments } from "../../../shared/src/commands.ts";
import { times } from "../brief-form.ts";

/** The syntax of the old command; no table names it any more. */
const row = {
  name: "brief-run",
  summary: "",
  args: [{ name: "brief path", summary: "" }],
  options: ["--items", "--when", "--only", "--var", "--timeout"].map((name) => ({ name, summary: "", value: "value" })),
  when: ["hand"] as const,
};
const positive = /^[1-9][0-9]*$/;
/** The form of a variable name of a command (brief-writing.md, `brief-run`). */
export const NAME = "[A-Z][A-Z0-9_]*";

/** The variables that the `--var` options give, or undefined when one is not `NAME=value`, has a name of a wrong form, or repeats a name. */
const variablesOf = (assignments: readonly string[]): Map<string, string> | undefined => {
  const variables = new Map<string, string>();
  for (const assignment of assignments) {
    const equal = assignment.indexOf("=");
    const name = assignment.slice(0, equal);
    if (equal < 0 || !new RegExp(`^${NAME}$`).test(name) || variables.has(name)) return undefined;
    variables.set(name, assignment.slice(equal + 1));
  }
  return variables;
};

/** Whether the item, the time and the unit of the condition that the options select can go together. */
const selects = (item: string | undefined, when: string | undefined, only: string | undefined): boolean =>
  (item === undefined || item === "7" || item === "8") &&
  (when === undefined || (item !== "7" && times.includes(when))) &&
  (only === undefined || (!!item && positive.test(only)));

/** The value of an option that is given at most once (the text, or undefined when the option is not given). */
const given = (options: ReadonlyMap<string, readonly string[]>, name: string): string | undefined => options.get(name)?.[0];

/** The options and the one file of the words, or undefined when they are not words of the command, have no single file, or repeat an option other than `--var`. */
const splitWords = (words: readonly string[]) => {
  const parsed = splitArguments(row, words);
  if (!parsed || parsed.positional.length !== 1) return undefined;
  if ([...parsed.options].some(([name, values]) => name !== "--var" && values.length !== 1)) return undefined;
  return { options: parsed.options, file: parsed.positional[0] };
};

export const argumentsOf = (words: readonly string[]) => {
  const split = splitWords(words);
  if (split === undefined) return undefined;
  const { options, file } = split;
  const item = given(options, "--items");
  const when = given(options, "--when");
  const only = given(options, "--only");
  const timeout = given(options, "--timeout") ?? "600";
  if (!file || !positive.test(timeout)) return undefined;
  if (!selects(item, when, only)) return undefined;

  const variables = variablesOf(options.get("--var") ?? []);
  if (variables === undefined) return undefined;
  return { file, item, when, only, timeout: Number(timeout), variables };
};

export type RunOptions = NonNullable<ReturnType<typeof argumentsOf>>;
