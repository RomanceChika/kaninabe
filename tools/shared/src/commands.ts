/** The rows of the interface of a tool, and what the programs derive from them (tool-interface.md, "定義"). */

/** When a tool starts: one or more of these. */
export type When = "commit" | "push" | "ci" | "hand" | "install" | "product" | "part";

/** An argument given by position. */
export interface ArgRow {
  readonly name: string;
  readonly summary: string;
  readonly optional?: true;
  readonly repeat?: true;
}

/** An argument given by name (it starts with `--`); `value` names the value it takes. */
export interface OptionRow {
  readonly name: string;
  readonly summary: string;
  readonly value?: string;
}

interface Placed {
  /** A command: the word after the name of the program (empty for a program with one command). A tool outside `tools/`: its path from the root, or its script key. */
  readonly name: string;
  readonly when: readonly [When, ...When[]];
}

/** One command of a program of `tools/`, or one tool outside `tools/`. */
export interface CommandRow extends Placed {
  readonly summary: string;
  readonly args: readonly ArgRow[];
  readonly options?: readonly OptionRow[];
  readonly wraps?: never;
}

/** A tool outside `tools/` that only starts a program of `tools/` with the arguments it is given: it has no summary or arguments of its own. */
export interface WrapRow extends Placed {
  readonly wraps: string;
  readonly summary?: never;
  readonly args?: never;
  readonly options?: never;
}

/** A row of `outside`. */
export type OutsideRow = CommandRow | WrapRow;

export const isWrap = (row: OutsideRow): row is WrapRow => "wraps" in row;

/** The handlers of a table of commands: one per row, by its name, and none without a row. A command in the table without a handler, or a handler without a row, is a type error. */
export type Handlers<Rows extends readonly CommandRow[], Result = number> = {
  readonly [Name in Rows[number]["name"]]: (args: readonly string[]) => Result;
};

const argText = (arg: ArgRow): string => {
  const body = `<${arg.name}>${arg.repeat === true ? "..." : ""}`;
  return arg.optional === true ? `[${body}]` : body;
};

const optionText = (option: OptionRow): string => `[${option.name}${option.value === undefined ? "" : ` <${option.value}>`}]`;

/** The words that follow the program name in a usage line: the command, its arguments, its options. */
export const syntaxOf = (row: CommandRow): string =>
  [...(row.name === "" ? [] : [row.name]), ...row.args.map(argText), ...(row.options ?? []).map(optionText)].join(" ");

/** The usage lines of a program, made from its commands and from nothing else: the only function that makes them. */
export const usageLines = (program: string, rows: readonly CommandRow[]): string[] =>
  rows.map((row, index) => `${index === 0 ? "usage:" : "      "} ${program} ${syntaxOf(row)}`);

const wordsOf = (name: string): string[] => (name === "" ? [] : name.split(" "));

const arityFits = (row: CommandRow, count: number): boolean => {
  const least = row.args.filter((a) => a.optional !== true).length;
  const most = row.args.some((a) => a.repeat === true) ? Number.POSITIVE_INFINITY : row.args.length;
  return count >= least && count <= most;
};

/** Consume a value even when it looks like another option. Repetition is up to the handler. */
export const splitArguments = (row: CommandRow, words: readonly string[]) => {
  const positional: string[] = [];
  const options = new Map<string, string[]>();
  const rest = words.values();
  for (const word of rest) {
    if (!row.options || !word.startsWith("-")) {
      positional.push(word);
      continue;
    }
    const option = row.options.find((o) => o.name === word);
    if (!option) return undefined;
    const values = options.get(word) ?? [];
    if (option.value !== undefined) {
      const next = rest.next();
      if (next.done) return undefined;
      values.push(next.value);
    }
    options.set(word, values);
  }
  return { positional, options };
};

/** The row that the arguments start with (the one with the most words in its name), and the arguments after its name; nothing when no row matches or the count of arguments does not fit its `args`. */
export const matchCommand = <Row extends CommandRow>(rows: readonly Row[], argv: readonly string[]): { readonly row: Row; readonly rest: readonly string[] } | undefined => {
  const fits = rows.filter((row) => wordsOf(row.name).every((word, i) => argv[i] === word));
  const row = fits.sort((a, b) => wordsOf(b.name).length - wordsOf(a.name).length)[0];
  if (row === undefined) return undefined;
  const rest = argv.slice(wordsOf(row.name).length);
  const args = splitArguments(row, rest);
  return args && arityFits(row, args.positional.length) ? { row, rest } : undefined;
};
