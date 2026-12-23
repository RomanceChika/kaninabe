import type { Draft, FileRead, Issue, Issues, Listing, Ports, Scan, Scanned, Sent } from "../ports.ts";
import type { Row } from "../rows.ts";

export const BASE = "0123456789abcdef0123456789abcdef01234567";
export const SOURCE = { repo: "owner/name", base: BASE };

/** A row of the table: only what a test names differs from this. */
export const unit = (id: string, over: Partial<Row> = {}): Row => ({
  id,
  release: "1.0",
  stage: 0,
  kind: "stopper",
  place: "tools/x",
  code: 1,
  tests: 1,
  carried: 0,
  docs: 0,
  deps: [],
  sizeClass: "small",
  ...over,
});

export const tableText = (...units: Row[]): string => JSON.stringify({ rule: "a rule", otherPlaces: [], units });

export const issue = (number: number, state: Issue["state"], ...labels: string[]): Issue => ({ number, state, labels });

export const listed = (...issues: Issue[]): Listing => ({ status: "ok", issues });

/** A brief with the two items; the numbers of the headings are the caller's. */
export const brief = (id: string, goalHeading = "1. Goal", doneHeading = "5. Done when"): string =>
  `# Brief ${id}: the sentence of ${id}\n\n## 0. Other\n\nnot this\n\n## ${goalHeading}\n\n- the goal of ${id}\n\n## 2. Base\n\n- not this either\n\n## ${doneHeading}\n\n1. the proof of ${id}\n`;

export const TABLE_FILE = "arch/v3/work-units.json";

export const briefFile = (id: string): string => `docs/handoffs/${id}.md`;

/** The files of a fake: a string is a file, `"unreadable"` is a file that is there and cannot be read, and what is not named is absent. */
export type FakeFiles = Record<string, string | "unreadable">;

export interface Options {
  readonly files: FakeFiles;
  readonly listing?: Listing;
  readonly scan?: (text: string) => Scanned;
  readonly create?: Sent;
  readonly update?: Sent;
}

export interface Fake {
  readonly ports: Ports;
  readonly out: string[];
  readonly err: string[];
  readonly created: Draft[];
  readonly updated: { number: number; draft: Draft }[];
  readonly scanned: string[];
  readonly reads: string[];
}

const fileRead = (files: FakeFiles, path: string): FileRead => {
  const file = files[path];
  if (file === undefined) return { status: "missing" };
  return file === "unreadable" ? { status: "failed" } : { status: "found", text: file };
};

/** The ports of a run, with every call written down. Nothing here touches the network or a process. */
export const fake = (options: Options): Fake => {
  const out: string[] = [];
  const err: string[] = [];
  const created: Draft[] = [];
  const updated: { number: number; draft: Draft }[] = [];
  const scanned: string[] = [];
  const reads: string[] = [];
  const issues: Issues = {
    list: () => Promise.resolve(options.listing ?? listed()),
    create: (draft) => {
      created.push(draft);
      return Promise.resolve(options.create ?? "ok");
    },
    update: (number, draft) => {
      updated.push({ number, draft });
      return Promise.resolve(options.update ?? "ok");
    },
  };
  const scan: Scan = (text) => {
    scanned.push(text);
    return Promise.resolve(options.scan?.(text) ?? "pass");
  };
  const ports: Ports = {
    files: {
      read: (path) => {
        reads.push(path);
        return fileRead(options.files, path);
      },
    },
    issues,
    scan,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  };
  return { ports, out, err, created, updated, scanned, reads };
};

/** A table file and the briefs of the named units. */
export const treeOf = (rows: Row[], briefs: string[] = []): FakeFiles => ({
  [TABLE_FILE]: tableText(...rows),
  ...Object.fromEntries(briefs.map((id) => [briefFile(id), brief(id)])),
});
