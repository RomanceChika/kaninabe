import type { CommandRow } from "../commands.ts";

/** The word of the argument at a place (from 0): the default is `x` at every place. */
export type Word = (place: number) => string;

const words = (row: CommandRow, count: number, word: Word): string[] => [...(row.name === "" ? [] : row.name.split(" ")), ...Array.from({ length: count }, (_, place) => word(place))];

/**
 * For each row of a table of commands, the argument lists whose count its `args` do not allow: one fewer than the arguments that are not
 * optional, and one more than all of them (no such list for a row that takes any count). A program that takes its commands from the table
 * answers each of them with its usage; the tests of the three programs run them. A program whose handlers refuse an argument by its form
 * passes a `word` that gives arguments of the right form, so that only the count is wrong.
 */
export const wrongCounts = (rows: readonly CommandRow[], word: Word = () => "x"): [string, string[]][] =>
  rows.flatMap((row) => {
    const least = row.args.filter((arg) => arg.optional !== true).length;
    const fewer: [string, string[]][] = least === 0 ? [] : [[`"${row.name}" with ${String(least - 1)} argument(s)`, words(row, least - 1, word)]];
    const more: [string, string[]][] = row.args.some((arg) => arg.repeat === true) ? [] : [[`"${row.name}" with ${String(row.args.length + 1)} argument(s)`, words(row, row.args.length + 1, word)]];
    return [...fewer, ...more];
  });
