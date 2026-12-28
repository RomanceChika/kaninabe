/** A file read as YAML of one written form: maps, lists and one-line values, two spaces for each level, nothing else. A comment, an anchor, a quoted or folded value or a second document is not of the form. */
export type Tree = string | readonly Tree[] | ReadonlyMap<string, Tree>;

const KEY = /^([a-z_]+):(?: (.+))?$/;
const REFUSED_START = /^[\s"'|>&*!%@`{[\]}#]/;

class NotOfTheForm extends Error {}

const refuse = (line: number, why: string): never => {
  throw new NotOfTheForm(`line ${line + 1}: ${why}`);
};

const valueOf = (text: string, line: number): Tree => {
  if (text === "[]") return [];
  return REFUSED_START.test(text) || text.endsWith(" ") ? refuse(line, "not a plain value") : text;
};

/** The lines that a reading walks over. The first line of a map inside a list starts after its `- `. */
class Lines {
  private readonly lines: string[];
  at = 0;
  constructor(lines: readonly string[]) {
    this.lines = [...lines];
  }
  /** The text of the line after its indent, or undefined when the line is not at that indent. */
  here(indent: number): string | undefined {
    const line = this.lines[this.at];
    return line !== undefined && line.startsWith(" ".repeat(indent)) && !/^\s/.test(line.slice(indent)) ? line.slice(indent) : undefined;
  }
  /** Turns `- ` at the indent into two spaces, so that the map after it is read as any other. */
  open(indent: number): void {
    const line = String(this.lines[this.at]);
    this.lines[this.at] = `${" ".repeat(indent + 2)}${line.slice(indent + 2)}`;
  }
  get done(): boolean {
    return this.at === this.lines.length;
  }
}

const readMap = (lines: Lines, indent: number): Tree => {
  const map = new Map<string, Tree>();
  for (let text = lines.here(indent); text !== undefined; text = lines.here(indent)) {
    const line = lines.at;
    const [, key, value] = KEY.exec(text) ?? refuse(line, "not a key");
    if (key === undefined || map.has(key)) return refuse(line, "a key that is there twice");
    lines.at += 1;
    map.set(key, value === undefined ? readBlock(lines, indent + 2) : valueOf(value, line));
  }
  return map;
};

const readList = (lines: Lines, indent: number): Tree => {
  const items: Tree[] = [];
  for (let text = lines.here(indent); text?.startsWith("- ") === true; text = lines.here(indent)) {
    const item = text.slice(2);
    if (KEY.test(item)) {
      lines.open(indent);
      items.push(readMap(lines, indent + 2));
    } else {
      items.push(valueOf(item, lines.at));
      lines.at += 1;
    }
  }
  return items;
};

const readBlock = (lines: Lines, indent: number): Tree => {
  const text = lines.here(indent);
  if (text === undefined) return refuse(lines.at, "a key with nothing under it");
  return text.startsWith("- ") ? readList(lines, indent) : readMap(lines, indent);
};

/** The tree of a text, or the reason why the text is not of the form (a line number, never the line). */
export const readTree = (text: string): { readonly tree: Tree } | { readonly refused: string } => {
  if (!text.endsWith("\n")) return { refused: "the last line has no line feed" };
  const lines = new Lines(text.slice(0, -1).split("\n"));
  try {
    const tree = readBlock(lines, 0);
    return lines.done ? { tree } : { refused: `line ${lines.at + 1}: not at the place of a key` };
  } catch (error) {
    if (error instanceof NotOfTheForm) return { refused: error.message };
    throw error;
  }
};
