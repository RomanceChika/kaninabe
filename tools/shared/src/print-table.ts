import type { ModuleRow, Tree } from "./schemas.ts";

const HEADER = "| module | division | kind | directory | visibility | may import | units |";
const SEPARATOR = "|---|---|---|---|---|---|---|";

const kindOf = (m: ModuleRow): string =>
  m.group === undefined ? m.tier : `${m.tier} · ${m.group}${m.side === undefined ? "" : ` (${m.side})`}`;

const listOf = (names: readonly string[], empty: string): string => (names.length === 0 ? empty : names.join(", "));

const rowOf = (m: ModuleRow): string =>
  `| \`${m.name}\` | ${m.division} | ${kindOf(m)} | \`${m.dir}\` | ${m.visibility} | ${listOf(m.imports, "nothing")} | ${listOf(m.units, "—")} |`;

/** The lines of the generated block `module-table` of the book (brief S0-1a, 4.5 and 12.6). */
export const printModuleTable = (tree: Tree): string[] => [HEADER, SEPARATOR, ...tree.modules.map(rowOf)];
