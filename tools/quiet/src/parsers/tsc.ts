import { linesOf, tailItem } from "./text.ts";
import type { Item, Parsed, ParserInput } from "./types.ts";

const FILE_ERROR = /^(\S.*?)\(\d+,\d+\): error TS\d+: /;
const NO_FILE_ERROR = /^error TS\d+: /;
const CONTINUATION = /^[ \t]/;

/** The error lines of one head (a file, or no file) and how many errors they hold. */
interface Group {
  errors: number;
  readonly lines: string[];
}

interface Found {
  readonly noFile: Group;
  readonly files: Map<string, Group>;
}

const groupOf = (found: Found, line: string): Group | undefined => {
  const file = FILE_ERROR.exec(line)?.[1];
  if (file === undefined) return NO_FILE_ERROR.test(line) ? found.noFile : undefined;
  const known = found.files.get(file);
  if (known !== undefined) return known;
  const made: Group = { errors: 0, lines: [] };
  found.files.set(file, made);
  return made;
};

/** One line: an error line opens its group's chain, a continuation extends the open chain, anything else ends it. */
const step = (found: Found, open: Group | undefined, line: string): Group | undefined => {
  const group = groupOf(found, line);
  if (group !== undefined) {
    group.errors += 1;
    group.lines.push(line);
    return group;
  }
  if (open === undefined || !CONTINUATION.test(line)) return undefined;
  open.lines.push(line);
  return open;
};

const collect = (capture: string): Found => {
  const found: Found = { noFile: { errors: 0, lines: [] }, files: new Map() };
  let open: Group | undefined;
  for (const line of linesOf(capture)) open = step(found, open, line);
  return found;
};

const itemOf = (head: string, group: Group): Item => ({ head: `${head} (errors: ${group.errors})`, lines: group.lines });

/** One item per file with errors, the item of the errors with no file first; none of this when no error line was found. */
export const parseTsc = ({ capture, exitCode }: ParserInput): Parsed => {
  const found = collect(capture);
  const items = [...(found.noFile.errors > 0 ? [itemOf("no file", found.noFile)] : []), ...[...found.files].map(([file, group]) => itemOf(file, group))];
  return { green: true, summary: [], items: items.length === 0 && exitCode !== 0 ? [tailItem("output", capture)] : items };
};
