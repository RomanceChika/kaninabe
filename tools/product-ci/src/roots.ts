import { isNormalRelative } from "./paths.ts";

export const REQUIRED_NAMES = ["specs", "book", "generated", "migrations"] as const;
const OPTIONAL_NAMES = ["app", "knowledge", "previews"] as const;
const KNOWN_NAMES: readonly string[] = [...REQUIRED_NAMES, ...OPTIONAL_NAMES];

/** The roots that `product.md` gives, by name (the optional names that it does not give are not there). */
export type Roots = Readonly<Record<string, string>>;

export type Parsed = { readonly roots: Roots } | { readonly stop: string };

// The words that YAML reads as something other than text, when a value is just one word. A value with `/` in it is always text.
const NOT_TEXT = /^(~|null|true|false|yes|no|on|off|y|n)$|^[-+]?\.?[0-9]|^-$|^[-+]?\.(inf|nan)$/i;

/**
 * A value that is a normal relative path, written the one plain way that YAML reads as text: letters, combining marks and digits of any script (Unicode),
 * `.`, `_`, `-`, `/`. Control characters, spaces, and the characters that YAML reads as a line break or a byte order mark (U+0085, U+2028, U+2029, U+FEFF) are not
 * letters, marks or digits, so they are refused. The value is kept as it is (it is not made NFC): the parts are compared byte for byte.
 */
const readable = (value: string): boolean => /^[\p{L}\p{M}\p{N}._/-]+$/u.test(value) && isNormalRelative(value) && (value.includes("/") || !NOT_TEXT.test(value));

const BLANK = /^ *(#.*)?$/;
const KEY = /^[A-Za-z_][A-Za-z0-9_-]*:( .*)?$/;
// A key with something after the colon: an indented line under it is not a nested block, so the roots cannot be read as ended.
const VALUED = /^[^:]+: +\S/;
const ROOTS_LIKE = /^\s*["']?roots["']?\s*:/;
const ENTRY = /^ {2}([A-Za-z_]+): (.*)$/;

/** Reads the lines under `roots:` into `roots`: the stop when a line is not fit, otherwise `undefined` (the block ends at the first key at the left edge). */
const readEntries = (body: readonly string[], roots: Record<string, string>): string | undefined => {
  for (const [index, line] of body.entries()) {
    if (BLANK.test(line)) continue;
    if (/^[^ \t]/.test(line)) return leftEdge(body, index, line);
    const entry = ENTRY.exec(line);
    if (entry === null) return "roots has a line that is not a name and a value";
    const [, name = "", value = ""] = entry;
    if (!KNOWN_NAMES.includes(name)) return `roots has a name that is not known: ${name}`;
    if (name in roots) return `roots gives \`${name}\` twice`;
    if (!readable(value)) return `roots: the value of \`${name}\` is not a plain normal relative path`;
    roots[name] = value;
  }
  return undefined;
};

/** The stop for a line of the block at the left edge, or `undefined` when it is a key that ends the block. */
const leftEdge = (body: readonly string[], index: number, line: string): string | undefined => {
  if (!KEY.test(line)) return "roots is followed by a line at the left edge that is not a key";
  if (VALUED.test(line) && body.slice(index + 1).find((next) => !BLANK.test(next))?.startsWith(" ")) return "roots is followed by a key with a value and an indented line under it";
  return undefined;
};

/**
 * The roots of the front matter of a `product.md`. Only one form is read: the line `roots:` at the left edge, and under it lines of two spaces,
 * a name, `: `, and a value that is a plain path (comments and blank lines are skipped). Anything else is a stop, not a guess.
 */
export const parseRoots = (text: string): Parsed => {
  if (text.includes("\u0000")) return { stop: "product.md has a NUL" };
  const lines = text.split("\n");
  const end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end === -1) return { stop: "product.md has no front matter" };
  const front = lines.slice(1, end);
  const start = front.indexOf("roots:");
  if (start === -1) return { stop: "product.md has no `roots` block" };
  if (front.filter((line) => ROOTS_LIKE.test(line)).length > 1) return { stop: "product.md has two `roots` blocks" };
  const body = front.slice(start + 1);
  const roots: Record<string, string> = {};
  const stop = readEntries(body, roots);
  if (stop !== undefined) return { stop };
  const missing = REQUIRED_NAMES.find((name) => !(name in roots));
  return missing === undefined ? { roots } : { stop: `roots lacks \`${missing}\`` };
};
