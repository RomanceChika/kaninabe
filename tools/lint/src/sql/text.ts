/** What stands for a quoted name in a text that was worked out: a character that no source text holds. */
export const NAME = "\u0000";

const OPENS: readonly (readonly [open: RegExp, close: (opened: string) => string])[] = [
  [/^'/, () => "'"],
  [/^"/, () => '"'],
  [/^--/, () => "\n"],
  [/^\/\*/, () => "*/"],
  [/^\$(?:[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$/, (tag) => tag],
];
/** A word of SQL. A dollar inside one belongs to it and opens no body. */
const WORD = /^[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*/;

/** The end of the quote, the comment or the dollar body that begins at `at`, or null when none begins there. One that never ends goes to the end of the text. */
const endOf = (text: string, at: number): number | null => {
  const rest = text.slice(at);
  for (const [open, close] of OPENS) {
    const opened = open.exec(rest)?.[0];
    if (opened === undefined) continue;
    const end = close(opened);
    const found = rest.indexOf(end, opened.length);
    return found < 0 ? text.length : at + found + end.length;
  }
  return null;
};

/** A literal with a backslash and a comment inside a comment end where the settings of the server say, so nothing after them is trusted. */
const isUnsure = (inside: string): boolean => (inside.startsWith("'") && inside.includes("\\")) || (inside.startsWith("/*") && inside.includes("/*", 2));

/** Whether every quoted name stands where SQL reads a name: outside a literal, a comment, a body between dollars and other quotes. */
export const namesStandFree = (source: string): boolean => {
  // A comment of one line ends at a carriage return as well.
  const text = source.replaceAll("\r", "\n");
  for (let at = 0; at < text.length; at += 1) {
    const end = endOf(text, at);
    if (end === null) {
      at += Math.max(0, (WORD.exec(text.slice(at))?.[0].length ?? 0) - 1);
      continue;
    }
    const inside = text.slice(at, end);
    if (inside.includes(NAME) || isUnsure(inside)) return !text.slice(at).includes(NAME);
    at = end - 1;
  }
  return true;
};
