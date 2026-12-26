import { readFileSync } from "node:fs";
import { main } from "../main.ts";
import type { Io, Outcome } from "../main.ts";
import { rows } from "../rows.table.ts";

/**
 * Test support of the quiet runner: a fake `Io` that records what `main` does to the outside world, and the reader of the recorded
 * fixtures. The shape of `Io` is decided by the implementer (brief ST-27, section 7); these tests fix it as follows, every path
 * being relative to the repository root:
 *
 *   root(): string                        absolute path of the repository root
 *   env(name): string | undefined         an environment variable
 *   now(): number                         the clock, in milliseconds
 *   pid(): number                         the process id of this quiet
 *   mkdirp(dir): void                     create a folder and the folders on the way
 *   createExclusive(file, text): boolean  create a file that must not exist; false when it exists
 *   read(file): string | undefined        the text of a file, undefined when missing
 *   write(file, text): void               write a file, replacing it
 *   remove(file): void                    remove a file; a missing file is fine
 *   out(text): void                       raw text on standard output (no newline is added)
 *   run(command, args, onChunk): Promise<Outcome>
 *                                         run from the root with standard input closed, call onChunk for each chunk of
 *                                         standard output and standard error in arrival order
 *
 * An `Outcome` is `{ kind: "exit", code }`, `{ kind: "signal", name }` or `{ kind: "not-started" }`.
 */

export const ROOT = "/repo";
export const LOGS = ".build/logs";

/** What the fake command does when `run` is called. */
export interface Script {
  readonly chunks: readonly string[];
  readonly outcome: Outcome;
  /** Milliseconds the command takes on the fake clock. */
  readonly ms?: number;
  /** Files the command writes while it runs. */
  readonly writes?: Readonly<Record<string, string>>;
}

interface Setup {
  readonly env?: Readonly<Record<string, string>>;
  readonly files?: Readonly<Record<string, string>>;
  readonly script?: Script;
  /** When set, every exclusive creation fails with an error of this message (a reason other than "exists"). */
  readonly lockFailure?: string;
  /** When set, making the log folder fails with an error of this message. */
  readonly folderFailure?: string;
  /** When set, writing a file fails with an error of this message (the place of the log is a folder, the disk refuses). */
  readonly writeFailure?: string;
}

interface Ran {
  readonly command: string;
  readonly args: readonly string[];
}

interface Fake {
  readonly io: Io;
  /** Every call that touches files or starts the command, in order, as `<op> <path>` (`run <command>` for the command). */
  readonly calls: string[];
  readonly files: Map<string, string>;
  readonly ran: Ran[];
  /** What standard output held right after each chunk was delivered to `main`. */
  readonly seen: string[];
  /** The text each exclusive creation was given. */
  readonly created: Map<string, string>;
  /** The files that existed at the moment the command started. */
  readonly during: string[];
  stdout(): string;
  /** The lines of standard output; fails when the text does not end with a line feed. */
  lines(): string[];
  mutations(): string[];
}

const green: Script = { chunks: [], outcome: { kind: "exit", code: 0 } };

export const exits = (code: number, chunks: readonly string[] = []): Script => ({ chunks, outcome: { kind: "exit", code } });

const MUTATING = /^(mkdirp|createExclusive|write|remove|run) /;

const folderOf = (file: string): string => file.slice(0, file.lastIndexOf("/"));

const requireFolder = (dirs: ReadonlySet<string>, file: string): void => {
  if (file.startsWith(`${LOGS}/`) && !dirs.has(folderOf(file))) throw new Error(`the folder of ${file} was not made`);
};

const linesOf = (text: string): string[] => {
  if (text !== "" && !text.endsWith("\n")) throw new Error(`standard output does not end with a line feed: ${JSON.stringify(text)}`);
  return text === "" ? [] : text.slice(0, -1).split("\n");
};

/** A fake `Io`: files in memory, a clock that only the command advances, a command that follows its script. */
const fakeIo = (setup: Setup = {}): Fake => {
  const files = new Map(Object.entries(setup.files ?? {}));
  const dirs = new Set<string>();
  const written: string[] = [];
  const calls: string[] = [];
  const ran: Ran[] = [];
  const seen: string[] = [];
  const created = new Map<string, string>();
  const during: string[] = [];
  const script = setup.script ?? green;
  let clock = 1_000_000;
  const note = (op: string, file: string): void => {
    calls.push(`${op} ${file}`);
  };
  const deliver = (onChunk: (chunk: string) => void): void => {
    for (const chunk of script.chunks) {
      onChunk(chunk);
      seen.push(written.join(""));
    }
  };
  const io: Io = {
    root: () => ROOT,
    env: (name: string) => setup.env?.[name],
    now: () => clock,
    pid: () => 4242,
    mkdirp: (dir: string) => {
      note("mkdirp", dir);
      if (setup.folderFailure !== undefined) throw new Error(setup.folderFailure);
      dirs.add(dir);
    },
    createExclusive: (file: string, text: string) => {
      note("createExclusive", file);
      if (setup.lockFailure !== undefined) throw new Error(setup.lockFailure);
      requireFolder(dirs, file);
      if (files.has(file)) return false;
      files.set(file, text);
      created.set(file, text);
      return true;
    },
    read: (file: string) => {
      note("read", file);
      return files.get(file);
    },
    write: (file: string, text: string) => {
      note("write", file);
      if (setup.writeFailure !== undefined) throw new Error(setup.writeFailure);
      requireFolder(dirs, file);
      files.set(file, text);
    },
    remove: (file: string) => {
      note("remove", file);
      files.delete(file);
    },
    out: (text: string) => {
      written.push(text);
    },
    run: (command: string, args: readonly string[], onChunk: (chunk: string) => void) => {
      note("run", command);
      ran.push({ command, args });
      during.push(...files.keys());
      deliver(onChunk);
      clock += script.ms ?? 0;
      for (const [file, text] of Object.entries(script.writes ?? {})) files.set(file, text);
      return Promise.resolve(script.outcome);
    },
  };
  return {
    io,
    calls,
    files,
    ran,
    seen,
    created,
    during,
    stdout: () => written.join(""),
    lines: () => linesOf(written.join("")),
    mutations: () => calls.filter((c) => MUTATING.test(c)),
  };
};

/** `main` over a fake, and the fake to look at afterwards. */
interface Result {
  readonly code: number;
  readonly fake: Fake;
}

export const runMain = async (argv: readonly string[], setup: Setup = {}): Promise<Result> => {
  const fake = fakeIo(setup);
  const code = await main(argv, fake.io);
  return { code, fake };
};

export const lockOf = (row: string): string => `${LOGS}/${row.replace(":", "-")}.lock`;
export const logOf = (row: string): string => `${LOGS}/${row.replace(":", "-")}.log`;

/** A recorded output, by its name under `fixtures/`. */
export const fixture = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

/** The last `n` lines of a text, as the brief counts them: a final line feed ends the last line, it does not start another. */
export const lastLines = (text: string, n: number): string[] => linesOfText(text).slice(-n);

export const numbered = (prefix: string, count: number): string[] => Array.from({ length: count }, (_unused: unknown, i: number) => `${prefix} ${i + 1}`);

/** What a parser returns for the printer (brief ST-27, 4.3). */
export interface Item {
  readonly head: string;
  readonly lines: readonly string[];
}

export interface Parsed {
  readonly green: boolean;
  readonly summary: readonly string[];
  readonly items: readonly Item[];
}

/** The lines of a recorded text, without the line feed that ends the last one. */
export const linesOfText = (text: string): string[] => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));

/** The names of the rows of the table, in table order. */
export const NAMES: string[] = rows.map((r: { name: string }) => r.name);

/** The arguments of the row v3:test up to the ones a caller adds. */
export const V3_TEST_ARGS: readonly string[] = ["vitest", "run", "-c", "vitest.v3.config.mts", "--coverage", "--reporter=default", "--reporter=json", "--outputFile.json=.build/logs/v3-test.json"];
