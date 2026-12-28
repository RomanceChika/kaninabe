/** What a free text may not hold, looked for after the characters that only look different are made the same (NFKC). */
const REFUSED: readonly (readonly [form: RegExp, name: string])[] = [
  [/[\p{C}\p{Zl}\p{Zp}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u, "a character that cannot be seen"],
  [/[`{}<>=;\\|]|::|\(\)|[\u2190-\u21ff\u2200-\u22ff\u2500-\u25ff]/u, "code or a table character"],
  [/['"\u2018-\u201f]/u, "a quotation mark"],
  [/\p{Nd}{3}/u, "a number of three digits or more"],
  [/[。．｡!?]|\.(?:\s|$)/u, "more than one sentence, or the end of one"],
  [/: |:$| #|\s{2}|^\s|\s$|[^\S ]/u, "a character that YAML reads"],
  [/^[-?:,[\]#&*!%@~]/u, "a first character that YAML reads"],
];

/** A word that YAML reads as something other than a text. */
const NOT_TEXT = /^(?:true|false|null|yes|no|on|off|[-+.0-9][-+.:_0-9a-z]*)$/i;

/** What is wrong with a free text of at most `max` characters, or undefined. The text itself is never in the answer. */
export const textError = (raw: string, max: number): string | undefined => {
  const folded = raw.normalize("NFKC");
  const length = Math.max([...raw].length, [...folded].length);
  if (length > max) return `${length} characters, at most ${max}`;
  if (!/\p{L}/u.test(folded) || NOT_TEXT.test(folded)) return "not a text";
  const refused = REFUSED.find(([form]) => form.test(folded) || form.test(raw));
  return refused === undefined ? undefined : `holds ${refused[1]}`;
};
