import { childOf, itemOf } from "./pointer.ts";
import { PROBLEMS, type Placed, type Problem } from "./problem.ts";

const MAX_LEVEL = 64;
const MAX_KEY_LENGTH = 256;
const MAX_TEXT_LENGTH = 16_384;
/** The names that lead out of an object, and `null`: the YAML reader gives this text for a key of nothing (`? `). */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype", "null"]);
/** Control characters but the tab, line separators, the empty braille sign, marks around a note, half of a surrogate pair, and every character that shows nothing (the text direction marks are among them). */
export const FORBIDDEN_CHARACTER = /[\u0000-\u0008\u000A-\u001F\u007F-\u009F\u2028\u2029\u2800\uFFF9-\uFFFB\p{Surrogate}\p{Default_Ignorable_Code_Point}]/u;

function textProblem(text: string, maxLength: number): Problem | null {
  if (text.length > maxLength) return PROBLEMS.tooLong;
  if (FORBIDDEN_CHARACTER.test(text)) return PROBLEMS.forbiddenCharacter;
  return text === text.normalize("NFC") ? null : PROBLEMS.notNormal;
}

const keyProblem = (key: string): Problem | null => (FORBIDDEN_KEYS.has(key) ? PROBLEMS.forbiddenKey : textProblem(key, MAX_KEY_LENGTH));

/** `level` is 1 for the mapping of the front matter. */
interface Place { readonly value: unknown; readonly pointer: string; readonly level: number }

/** The values directly inside a list or a mapping, or the problem of one of its keys, which is placed at the mapping: the key itself is not fit to be shown. */
function childrenOf({ value, pointer, level }: Place & { readonly value: object }): readonly Place[] | Placed {
  if (Array.isArray(value)) return value.map((item: unknown, index) => ({ value: item, pointer: itemOf(pointer, index), level: level + 1 }));
  const children: Place[] = [];
  for (const [key, child] of Object.entries(value)) {
    const problem = keyProblem(key);
    if (problem !== null) return { problem, pointer };
    children.push({ value: child, pointer: childOf(pointer, key), level: level + 1 });
  }
  return children;
}

/** Walks every key and value without recursion. Without aliases there are never more of them than characters. */
export function inspectValues(root: object): Placed | null {
  const queue: Place[] = [{ value: root, pointer: "", level: 1 }];
  for (let place = queue.pop(); place !== undefined; place = queue.pop()) {
    const { value, pointer, level } = place;
    if (level > MAX_LEVEL) return { problem: PROBLEMS.tooDeep, pointer };
    const problem = typeof value === "string" ? textProblem(value, MAX_TEXT_LENGTH) : null;
    if (problem !== null) return { problem, pointer };
    if (typeof value !== "object" || value === null) continue;
    const children = childrenOf({ value, pointer, level });
    if ("problem" in children) return children;
    for (const child of children) queue.push(child);
  }
  return null;
}
