const WORD_KEYS: ReadonlySet<string> = new Set(["model", "guard_read_model", "author_name", "committer_name", "name"]);
const LINE = /^( *)([A-Za-z0-9_-]+):(?: (.*))?$/;
const DOUBLE = /^"([^"\\]*)"(?:\s+#.*)?$/;
const SINGLE = /^'([^']*)'(?:\s+#.*)?$/;
const COMMENT = /(?:^|\s)#.*$/;

/** The value of a line: in double quotes, in single quotes, or bare, with an optional ` # comment` after it, without the quotes and the comment. A form that is not read (an unterminated quote, text after a quote, a block scalar, a flow value, an anchor, an alias, a tag, a colon and a space inside) stops. */
const valueOf = (raw: string, number: number): string => {
  const text = raw.trim();
  const quoted = text.startsWith('"') ? DOUBLE.exec(text) : text.startsWith("'") ? SINGLE.exec(text) : null;
  if (quoted !== null) return quoted.slice(1).join("");
  const bare = text.replace(COMMENT, "").trim();
  if (/^["'|>[{&*!]/.test(bare) || bare.includes(": ")) throw new Error(`bindings line ${number}: the form of the value is not read`);
  return bare;
};

const wordOf = (line: string, number: number): string => {
  const matched = LINE.exec(line);
  if (matched === null) throw new Error(`bindings line ${number}: this is not a key line`);
  const [, indent = "", key = "", raw = ""] = matched;
  const top = indent === "" && key.startsWith("actor-");
  if (!top && !WORD_KEYS.has(key)) return "";
  const value = valueOf(raw, number);
  return top ? key : value;
};

/** The words that a playbook must not hold: the values of `model`, `guard_read_model`, `author_name`, `committer_name` and `name`, and the top-level keys that start with `actor-`; no empty word, no repeat (case does not tell two words apart). */
export const wordsOfBindings = (text: string): string[] => {
  const words = new Map<string, string>();
  text.split("\n").forEach((line, index) => {
    if (line.trim() === "" || line.trimStart().startsWith("#")) return;
    const word = wordOf(line, index + 1);
    if (word !== "" && !words.has(word.toLowerCase())) words.set(word.toLowerCase(), word);
  });
  return [...words.values()];
};
