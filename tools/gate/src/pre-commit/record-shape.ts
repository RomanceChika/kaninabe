import { UTF8 } from "../collect/git.ts";
import { reasonOf } from "../commands.ts";
import { recordSchema } from "../record.ts";
import { answersInOrder } from "../round-order.ts";
import type { Hook } from "./hook.ts";
import { addedRoundFinding } from "./record-rounds.ts";
import { gitBytes, textFields } from "./staged.ts";

const RECORD_PATH = /^records\/([A-Za-z0-9][A-Za-z0-9-]*)\.json$/;

/** The one finding of a staged record, or undefined: the checks in this order, the first that holds (ST-40, 4.3 step 4; the last two are ST-114's). */
const findingOf = (hook: Hook, path: string): string | undefined => {
  const named = RECORD_PATH.exec(path);
  if (named === null) return "the path is not records/<id>.json";
  let json: unknown;
  try {
    json = JSON.parse(UTF8.decode(gitBytes(hook, ["cat-file", "blob", `:${path}`])));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return "not JSON"; // not UTF-8 (TypeError) or not JSON
    throw error;
  }
  const parsed = recordSchema.safeParse(json);
  if (!parsed.success) return reasonOf(parsed.error);
  const id = parsed.data.id;
  if (id !== named[1] || (parsed.data.unit !== undefined && parsed.data.unit !== id)) return "the id and the unit of the record are the id of its file";
  if (!answersInOrder(parsed.data.rounds)) return "the comments of the answers are not in the order of the rounds";
  return addedRoundFinding(hook, path, parsed.data.rounds);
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
