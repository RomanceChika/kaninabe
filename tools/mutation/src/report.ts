import { z } from "zod";
import type { NotRun } from "./targets.ts";

const place = z.object({ line: z.number(), column: z.number() });
const mutant = z.object({ mutatorName: z.string(), replacement: z.string().default(""), status: z.string(), location: z.object({ start: place, end: place }) });
const report = z.object({ files: z.record(z.string(), z.object({ source: z.string(), mutants: z.array(mutant) })) });

/** The parts of the JSON report of Stryker that this program reads. */
export type Report = z.infer<typeof report>;
type Mutant = z.infer<typeof mutant>;

export const readReport = (text: string): Report => report.parse(JSON.parse(text));

/** One row of the list: `count` changes that are alike in the six other fields after the path. */
export interface Row {
  readonly path: string;
  readonly line: number;
  readonly mutatorName: string;
  readonly before: string;
  readonly after: string;
  readonly status: string;
  readonly count: number;
}

export interface Verdict {
  /** The files with a verdict, each with the lines that its changes start on. */
  readonly ran: readonly { readonly path: string; readonly lines: readonly number[] }[];
  readonly notRun: readonly NotRun[];
  readonly rows: readonly Row[];
  /** The changes of the files with a verdict: all, those that are left, and those that ran out of time, counted before they are put into rows. */
  readonly count: number;
  readonly left: number;
  readonly timedOut: number;
}

/** The text of a source from one place to another; lines and columns start at 1, and the end is not included. */
const textAt = (source: string, { start, end }: Mutant["location"]): string => {
  const lines = source.split("\n").slice(start.line - 1, end.line);
  const last = lines.length - 1;
  return lines.map((line, i) => line.slice(i === 0 ? start.column - 1 : 0, i === last ? end.column - 1 : undefined)).join("\n");
};

const hasVerdict = ({ status }: Mutant): boolean => status === "Killed" || status === "Survived";

const undecided = (mutants: readonly Mutant[]): string => {
  if (mutants.length === 0) return "変えられる所が無いか、Stryker の報告に載っていない";
  const counts = new Map<string, number>();
  for (const { status } of mutants) counts.set(status, (counts.get(status) ?? 0) + 1);
  const parts = [...counts].map(([status, count]) => `${status} ${count}`).sort();
  return `判定の出た変更が無い(${parts.join("、")})`;
};

const compareText = (a: string, b: string): number => (a < b ? -1 : Number(a > b));
const compareRows = (a: Row, b: Row): number =>
  a.line - b.line || compareText(a.mutatorName, b.mutatorName) || compareText(a.before, b.before) || compareText(a.after, b.after) || compareText(a.status, b.status);

const rowsOf = (path: string, source: string, mutants: readonly Mutant[]): Row[] => {
  const rows = new Map<string, Row>();
  for (const { mutatorName, replacement: after, status, location } of mutants) {
    const row = { path, line: location.start.line, mutatorName, before: textAt(source, location), after, status };
    const key = JSON.stringify(row);
    rows.set(key, { ...row, count: (rows.get(key)?.count ?? 0) + 1 });
  }
  return [...rows.values()].sort(compareRows);
};

/** Reads the report for the files that were to run. A status that this program does not know is left over: what nobody judged does not read as guarded. */
export const judgeFiles = ({ files }: Report, paths: readonly string[]): Verdict => {
  const ran: { path: string; lines: number[] }[] = [];
  const notRun: NotRun[] = [];
  const rows: Row[] = [];
  let count = 0;
  for (const path of paths) {
    const { source, mutants } = files[path] ?? { source: "", mutants: [] };
    if (!mutants.some(hasVerdict)) {
      notRun.push({ path, reason: undecided(mutants) });
      continue;
    }
    ran.push({ path, lines: mutants.map(({ location }) => location.start.line) });
    rows.push(...rowsOf(path, source, mutants.filter(({ status }) => status !== "Killed")));
    count += mutants.length;
  }
  const total = (some: readonly Row[]): number => some.reduce((sum, row) => sum + row.count, 0);
  const timedOut = total(rows.filter(({ status }) => status === "Timeout"));
  return { ran, notRun, rows, count, left: total(rows) - timedOut, timedOut };
};
