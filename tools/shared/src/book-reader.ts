/** The book reader (brief S0-1a, section 3): line based, no markdown library. */

export class BookError extends Error {}

export interface Section {
  readonly number: number;
  readonly heading: string;
  readonly lines: string[];
  readonly tables: string[][];
  readonly tsBlocks: string[];
}

export interface Book {
  /** The lines before the first section heading, kept as the lines of a section are kept. */
  readonly preamble: readonly string[];
  readonly sections: readonly Section[];
  readonly generated: ReadonlyMap<string, readonly string[]>;
}

const SECTION = /^## (\d+)\. (.*)$/;
const OPEN = /^<!-- generated:([a-z0-9-]+)\b.*-->$/;
const CLOSE = /^<!-- \/generated:([a-z0-9-]+) -->$/;
const FENCE = /^```(.*)$/;

interface Fence {
  readonly tag: string;
  readonly lines: string[];
}

interface Open {
  readonly name: string;
  readonly lines: string[];
}

class Reader {
  readonly preamble: string[] = [];
  readonly sections: Section[] = [];
  readonly generated = new Map<string, string[]>();
  private fence: Fence | undefined;
  private open: Open | undefined;
  private table: string[] | undefined;

  line(text: string): void {
    if (this.fence !== undefined) {
      this.fenceLine(this.fence, text);
      return;
    }
    this.plainLine(text);
  }

  finish(): Book {
    if (this.fence !== undefined) throw new BookError("a fenced block is not closed");
    if (this.open !== undefined) throw new BookError(`the generated block ${this.open.name} is not closed`);
    return { preamble: this.preamble, sections: this.sections, generated: this.generated };
  }

  private current(): Section | undefined {
    return this.sections.at(-1);
  }

  /** The lines of the section that is open, or the preamble before the first one. */
  private kept(): string[] {
    return this.current()?.lines ?? this.preamble;
  }

  private fenceLine(fence: Fence, text: string): void {
    this.kept().push(text);
    this.open?.lines.push(text);
    if (text !== "```") {
      fence.lines.push(text);
      return;
    }
    if (fence.tag === "ts") this.current()?.tsBlocks.push(fence.lines.join("\n"));
    this.fence = undefined;
  }

  private plainLine(text: string): void {
    const heading = SECTION.exec(text);
    if (heading?.[1] !== undefined && heading[2] !== undefined) {
      this.table = undefined;
      this.sections.push({ number: Number(heading[1]), heading: heading[2], lines: [], tables: [], tsBlocks: [] });
      return;
    }
    this.kept().push(text);
    if (this.marker(text)) return;
    this.open?.lines.push(text);
    this.tableLine(text);
    const fence = FENCE.exec(text);
    if (fence?.[1] !== undefined) this.fence = { tag: fence[1].trim(), lines: [] };
  }

  /** True when the line is a generated-block marker (and was consumed as one). */
  private marker(text: string): boolean {
    const opening = OPEN.exec(text)?.[1];
    if (opening !== undefined) {
      this.startBlock(opening);
      return true;
    }
    const closing = CLOSE.exec(text)?.[1];
    if (closing === undefined) return false;
    this.endBlock(closing);
    return true;
  }

  private startBlock(name: string): void {
    if (this.open !== undefined) throw new BookError(`the generated block ${name} opens inside ${this.open.name}`);
    if (this.generated.has(name)) throw new BookError(`the generated block ${name} appears twice`);
    this.open = { name, lines: [] };
  }

  private endBlock(name: string): void {
    if (this.open?.name !== name) throw new BookError(`the closing marker of ${name} has no opening marker`);
    this.generated.set(name, this.open.lines);
    this.open = undefined;
  }

  private tableLine(text: string): void {
    const section = this.current();
    if (section === undefined || !text.startsWith("|")) {
      this.table = undefined;
      return;
    }
    if (this.table === undefined) {
      this.table = [];
      section.tables.push(this.table);
    }
    this.table.push(text);
  }
}

export const readBook = (text: string): Book => {
  const reader = new Reader();
  for (const line of text.split("\n")) reader.line(line);
  return reader.finish();
};

export const sectionNumbered = (book: Book, number: number): Section | undefined =>
  book.sections.find((s) => s.number === number);

export const generatedBlock = (book: Book, name: string): readonly string[] | undefined => book.generated.get(name);
