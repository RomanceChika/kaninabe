import { UTF8 } from "../collect/git.ts";
import { reasonOf } from "../commands.ts";
import { isWrittenForm, recordSchema } from "../record.ts";
import type { RecordFile } from "../record.ts";
import { answersInOrder } from "../round-order.ts";
import type { Finding } from "../finding.ts";
import type { Hook } from "./hook.ts";
import { paperFindings } from "../review-record.ts";
import { rulingFindings } from "../round-ruling.ts";
import { addedRoundFinding } from "./record-rounds.ts";
import { addedReadyFindings } from "./record-ready.ts";
import { gitBytes, textFields } from "./staged.ts";

const RECORD_PATH = /^records\/([A-Za-z0-9][A-Za-z0-9-]*)\.json$/;

/** What is wrong with a well-formed record at its path, or undefined. */
const contentFinding = (hook: Hook, path: string, record: RecordFile, name: string): string | undefined => {
  const { id, unit, rounds } = record;
  if (id !== name || (unit !== undefined && unit !== id)) return "the id and the unit of the record are the id of its file";
  if (!answersInOrder(rounds)) return "the comments of the answers are not in the order of the rounds";
  const said = ({ path: place, message }: Finding): string => `${place}: ${message}`;
  const [first] = [...paperFindings(rounds), ...rulingFindings(rounds)];
  if (first !== undefined) return said(first);
  return addedRoundFinding(hook, path, rounds) ?? addedReadyFindings(hook, record).map(said)[0];
};

/** The one finding of a staged record, or undefined: the checks in this order, the first that holds (ST-40, 4.3 step 4; then those of ST-114 and ST-253, and the last is ST-260's). */
const findingOf = (hook: Hook, path: string): string | undefined => {
  const named = RECORD_PATH.exec(path);
  if (named === null) return "the path is not records/<id>.json";
  let text: string;
  let json: unknown;
  try {
    text = UTF8.decode(gitBytes(hook, ["cat-file", "blob", `:${path}`]));
    json = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return "not JSON"; // not UTF-8 (TypeError) or not JSON
    throw error;
  }
  const parsed = recordSchema.safeParse(json);
  if (!parsed.success) return reasonOf(parsed.error);
  if (!isWrittenForm(text, json)) return "not in the written form of a record (a key twice, the spaces)";
  return contentFinding(hook, path, parsed.data, String(named[1]));
};

/** Step 4: the lines for every staged record that is not a deletion, then `record: green` or `record: red`. */
export const recordShape = (hook: Hook): { readonly lines: string[]; readonly green: boolean } => {
  const paths = textFields(gitBytes(hook, ["diff", "--cached", "--name-only", "-z", "--no-renames", "--diff-filter=d", "HEAD", "--", "records/"]));
  const lines = paths.flatMap((path) => {
    const finding = findingOf(hook, path);
    return finding === undefined ? [] : [`record-shape ${path}: ${finding}`];
  });
  return { lines: [...lines, lines.length === 0 ? "record: green" : "record: red"], green: lines.length === 0 };
};
