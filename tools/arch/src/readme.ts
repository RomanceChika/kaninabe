import { isWrap, syntaxOf } from "../../shared/src/commands.ts";
import type { ArgRow, CommandRow, OptionRow, OutsideRow, When } from "../../shared/src/commands.ts";
import type { Tables } from "./tables.ts";

const WHEN: Readonly<Record<When, string>> = {
  commit: "at a commit (the hook, and the checks it runs)",
  push: "at a push (the hook, and the checks it runs)",
  ci: "a workflow starts it",
  hand: "a person starts it by the written procedure",
  install: "`npm ci` and `npm install` start it",
  product: "it runs in a product repository",
  part: "only another tool starts it",
};

const cell = (text: string): string => text.replaceAll("|", "\\|").replaceAll("\n", " ");

const argOf = (arg: ArgRow): string => `\`${arg.name}\`${arg.optional === true ? " (optional)" : ""}${arg.repeat === true ? " (repeats)" : ""}: ${arg.summary}`;
const optionOf = (option: OptionRow): string => `\`${option.name}${option.value === undefined ? "" : ` <${option.value}>`}\`: ${option.summary}`;

const argumentsOf = (row: CommandRow): string => [...row.args.map(argOf), ...(row.options ?? []).map(optionOf)].map(cell).join("<br>");

const head = (first: string): string[] => [`| ${first} | Summary | Arguments | When |`, "| --- | --- | --- | --- |"];

const line = (name: string, summary: string, args: string, when: readonly When[]): string => `| ${cell(name)} | ${cell(summary)} | ${args} | ${when.join(", ")} |`;

const commandLine = (program: string, row: CommandRow): string => line(`\`${program} ${syntaxOf(row)}\``, row.summary, argumentsOf(row), row.when);

const outsideLine = (row: OutsideRow): string =>
  isWrap(row) ? line(`\`${row.name}\``, `Starts \`${row.wraps}\` with the arguments it is given.`, "those of the program", row.when) : line(`\`${row.name}\``, row.summary, argumentsOf(row), row.when);

/** The text of `tools/README.md`: the list of the tools, made from the tables and from nothing else. */
export const readme = (tables: Tables): string => {
  const programs = Object.entries(tables.programs).flatMap(([program, rows]) => [`### ${program}`, "", ...head("Command"), ...rows.map((row) => commandLine(program, row)), ""]);
  return [
    "# tools",
    "",
    "<!-- AUTO-GENERATED: `arch sync` writes this file from `tools/*/src/commands.table.ts` and `tools/outside.table.ts`. Edit a table, not this file. -->",
    "",
    "The list of the tools of this repository, by the interface standard of the tools (`docs/rules/process/common/tooling/standards/tool-interface.md`).",
    "",
    "When a tool starts:",
    "",
    ...Object.entries(WHEN).map(([when, text]) => `- \`${when}\`: ${text}`),
    "",
    "## Programs of tools/",
    "",
    ...programs,
    "## Tools outside the programs of tools/",
    "",
    "A name is a path from the root or a key of the root `package.json` scripts.",
    "",
    ...head("Tool"),
    ...tables.outside.map(outsideLine),
    "",
  ].join("\n");
};
