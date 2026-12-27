import type { Io, Run } from "../main.ts";

export const BASE = "b".repeat(40);
export const HEAD = "a".repeat(40);
export const FORK = "f".repeat(40);
export const TABLE = "packages/*/src/**\tthe modules\ntools/gate/**\tthe gates\n";

export interface World {
  /** `<status><path>` of every changed path, as git lists them. */
  readonly changes?: readonly string[];
  readonly table?: string | undefined;
  readonly status?: string | undefined;
  /** The files that are not tracked, and every tracked file with the letter that git gives it. */
  readonly others?: string | undefined;
  readonly tracked?: string | undefined;
  /** What git says once Stryker has run, when it is not what it said before. */
  readonly after?: { readonly status?: string; readonly others?: string; readonly tracked?: string; readonly head?: string };
  readonly fork?: string | undefined;
  /** The text of each file at HEAD. */
  readonly files?: Readonly<Record<string, string>>;
  /** What became of Stryker; a text is what the start of it threw. */
  readonly run?: Run | string;
  readonly head?: string;
}

export interface Mutant {
  readonly line: number;
  readonly status: string;
  readonly mutatorName?: string;
  readonly replacement?: string;
  /** The columns of the text that is replaced, from 1, the end not included. */
  readonly columns?: readonly [number, number];
}

/** The text of a report over one-line files or files given by `files`. */
export const reportOf = (files: Readonly<Record<string, string>>, mutants: Readonly<Record<string, readonly Mutant[]>>): string =>
  JSON.stringify({
    files: Object.fromEntries(
      Object.entries(mutants).map(([path, list]) => [
        path,
        {
          source: files[path] ?? "",
          mutants: list.map(({ line, status, mutatorName = "StringLiteral", replacement = '""', columns = [1, 2] }) => ({
            mutatorName,
            replacement,
            status,
            location: { start: { line, column: columns[0] }, end: { line, column: columns[1] } },
          })),
        },
      ]),
    ),
  });

/** The answers of git, one per command. A part of the world that is named and `undefined` is a command that fails. */
const answers: Readonly<Record<string, (world: World, args: readonly string[]) => string | undefined>> = {
  "rev-parse": ({ head = HEAD }, args) => `${args.at(-1)?.startsWith("HEAD") === true ? head : BASE}\n`,
  "merge-base": (world) => ({ fork: `${FORK}\n`, ...world }).fork,
  show: (world, args) => {
    const [commit, path = ""] = (args.at(-1) ?? "").split(":");
    if (commit === BASE && path === "tools/gate/security-paths.tsv") return ({ table: TABLE, ...world }).table;
    return commit === HEAD ? world.files?.[path] : undefined;
  },
  status: (world) => ({ status: "", ...world }).status,
  "ls-files": (world, args) => (args.includes("--others") ? ({ others: "", ...world }).others : ({ tracked: "H a.ts\0H b.ts\0", ...world }).tracked),
  diff: ({ changes = [] }, args) =>
    args.includes("--name-status") ? changes.map((c) => `${c.slice(0, 1)}\0${c.slice(1)}\0`).join("") : "@@ -0,0 +1,99 @@\n",
};

/** An `Io` over a made world, with what the program wrote and the files that it gave to Stryker. */
export const worldIo = (world: World) => {
  const written: string[] = [];
  const started: (readonly string[])[] = [];
  const asked: (readonly string[])[] = [];
  let clock = 0;
  const io: Io = {
    git: (args) => {
      asked.push(args);
      return answers[args[0] ?? ""]?.(started.length === 0 ? world : { ...world, ...world.after }, args);
    },
    run: (paths) => {
      started.push(paths);
      if (typeof world.run === "string") return Promise.reject(world.run);
      return Promise.resolve(world.run ?? { kind: "ended", code: 0, report: undefined });
    },
    now: () => (clock += 30_000),
    out: (text) => {
      written.push(text);
    },
  };
  return { io, started, asked, text: () => written.join(""), first: () => written.join("").split("\n")[0] };
};
