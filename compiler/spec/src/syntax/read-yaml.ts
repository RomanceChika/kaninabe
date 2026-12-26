import { load, YAMLException, type State } from "js-yaml";
import { FORBIDDEN_CHARACTER, inspectValues } from "./inspect-values.ts";
import { lateCommentLine } from "./late-comment.ts";
import { ONE_WAY, TwoWays } from "./one-way.ts";
import { PROBLEMS, Stop, type Placed, type Problem } from "./problem.ts";
import { lineAt, splitFrontMatter } from "./split-front-matter.ts";

export type Mapping = Readonly<Record<string, unknown>>;
/** `data` is null when the document has no front matter. */
export type Read = { readonly data: Mapping | null } | Placed;

const MAX_BODY_LENGTH = 1_048_576;
/** The line of the file on which the body begins. */
const FIRST_LINE = 2;

export const isMapping = (value: unknown): value is Mapping => typeof value === "object" && value !== null && !Array.isArray(value);

/** A line that speaks to the YAML reader: a directive, or the end or the start of a document. */
const MARKER = /^(?:%|---|\.\.\.)/u;
/** The white space of YAML, which is less than that of JavaScript, and comments. */
const GAP = /(?:[ \t\r\n]|#[^\r\n]*(?:[\r\n]|$))*/uy;

/** The position of the first sign at or behind `position` that is neither white space nor a comment. */
function pastGap(input: string, position: number): number {
  GAP.lastIndex = position;
  GAP.test(input);
  return GAP.lastIndex;
}

/** Whether something of the node between the two positions stands behind its first line. */
function goesOn(input: string, start: number, end: number): boolean {
  const lineEnd = input.slice(start, end).indexOf("\n");
  return lineEnd !== -1 && pastGap(input, start + lineEnd) < end;
}

/** Any value but a text, while the YAML reader has it. The reader asks a key for its text: only `on`, a key of the standard, which nobody reads as a truth value there, gives one. */
class Held {
  readonly [Symbol.toStringTag] = "Held";
  readonly #value: unknown;
  readonly #line: () => number;
  constructor(value: unknown, line: () => number) {
    this.#value = value;
    this.#line = line;
  }

  toString(): string {
    if (this.#value instanceof TwoWays && this.#value.text === "on") return "on";
    throw this.#stop(this.#value instanceof TwoWays ? PROBLEMS.twoWays : PROBLEMS.keyNoText);
  }

  /** The value itself, with nothing held inside it. A pair in a list (`[a: b]`) is a mapping that no node stands for, so it comes here as it is. */
  static release(given: unknown): unknown {
    const value = given instanceof Held ? given.#open() : given;
    if (Array.isArray(value)) return value.map((item: unknown) => Held.release(item));
    return isMapping(value) ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, Held.release(item)])) : value;
  }

  #open(): unknown {
    if (this.#value instanceof TwoWays) throw this.#stop(PROBLEMS.twoWays);
    return this.#value;
  }

  #stop(problem: Problem): Stop {
    return new Stop({ problem, line: this.#line() });
  }
}

/** The line of the file on which a position of the body stands. */
const fileLine = (input: string, position: number): number => lineAt(input, position) + FIRST_LINE - 1;

/** Hears every node at its start (`open`) and right behind it (`close`), and stops at the first that is wrong. */
class Listener {
  readonly #starts: number[] = [];

  hear(event: "open" | "close", state: State): void {
    if (event === "open") this.#open(state.input, pastGap(state.input, state.position));
    else this.#close(state);
  }

  #open(input: string, start: number): void {
    this.#starts.push(start);
    if (/[!&*]/u.test(input.charAt(start))) throw new Stop({ problem: PROBLEMS.indirect, line: fileLine(input, start) });
  }

  #close(state: State): void {
    const { input, position, result } = state;
    const start = this.#starts.pop() ?? position;
    if (result instanceof Held) return; // the YAML reader opened the node a second time, to look for a key
    if (typeof result !== "string") state.result = new Held(result, () => fileLine(input, Math.min(start, position)));
    else if (!/["'|>]/u.test(input.charAt(start)) && goesOn(input, start, position)) throw new Stop({ problem: PROBLEMS.openText, line: fileLine(input, start) });
  }
}

/** The message of the YAML reader quotes the document, so only its line is kept. */
function placedOf(cause: unknown): Placed {
  if (cause instanceof Stop) return cause.placed;
  return cause instanceof YAMLException && cause.mark !== undefined ? { problem: PROBLEMS.yaml, line: cause.mark.line + FIRST_LINE } : { problem: PROBLEMS.yaml };
}

function readBody(body: string): Read {
  if (body.length > MAX_BODY_LENGTH) return { problem: PROBLEMS.tooLarge };
  const hidden = body.split("\n").findIndex((line) => FORBIDDEN_CHARACTER.test(line.replace(/\r$/u, "")));
  if (hidden !== -1) return { problem: PROBLEMS.forbiddenCharacter, line: hidden + FIRST_LINE };
  const marker = body.split("\n").findIndex((line) => MARKER.test(line));
  if (marker !== -1) return { problem: PROBLEMS.marker, line: marker + FIRST_LINE };
  const listener = new Listener();
  try {
    const data = Held.release(load(body, { ...ONE_WAY, listener: listener.hear.bind(listener) })) ?? {};
    const late = lateCommentLine(body, data);
    if (late !== null) return { problem: PROBLEMS.lateComment, line: late + FIRST_LINE - 1 };
    return isMapping(data) ? (inspectValues(data) ?? { data }) : { problem: PROBLEMS.notMapping };
  } catch (cause) {
    return placedOf(cause);
  }
}

/** Reads the front matter of a document as a mapping. Empty content is an empty mapping. */
export function readFrontMatter(text: string): Read {
  const split = splitFrontMatter(text);
  if ("problem" in split) return split;
  return split.body === null ? { data: null } : readBody(split.body);
}
