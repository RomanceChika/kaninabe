import { decimalText, wholeNumber } from "./numbers.ts";
import type { CompareOp, Literal, Node, RawPath, Span } from "./types.ts";

interface Token {
  readonly text: string;
  readonly span: Span;
}

const LONGEST = 10_000;
const DEEPEST = 64;
// A number ends where no letter, digit or dot follows. A text in quotes holds neither a NUL nor half a character, which PostgreSQL cannot store.
const TOKEN = /(?:==|!=|<=|>=|<|>|\(|\)|\[|\]|,|-?(?:0|[1-9]\d*)(?:\.\d+)?(?![\w.])|'(?:[^'\0\p{Surrogate}]|'')*'|[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)/uy;
const BLANKS = /[ \t\r\n]*/uy;
const OPS: ReadonlySet<string> = new Set(["==", "!=", "<", "<=", ">", ">="]);
const WORDS: ReadonlySet<string> = new Set(["and", "or", "not", "in", "is", "null", "contains"]);
const isOp = (text: string): text is CompareOp => OPS.has(text);
const isWord = (text: string): boolean => /^[A-Za-z_]/u.test(text) && !WORDS.has(text);

class Refused extends Error {
  readonly span: Span;
  constructor(message: string, span: Span) {
    super(message);
    this.span = span;
  }
}

const tokensOf = (source: string): readonly Token[] => {
  if (source.length > LONGEST) throw new Refused(`an expression is at most ${LONGEST} characters long`, { offset: LONGEST, length: source.length - LONGEST });
  const after = (at: number): number => {
    BLANKS.lastIndex = at;
    BLANKS.test(source);
    return BLANKS.lastIndex;
  };
  const found: Token[] = [];
  for (let at = after(0); at < source.length; at = after(TOKEN.lastIndex)) {
    TOKEN.lastIndex = at;
    const [text] = TOKEN.exec(source) ?? [];
    if (text === undefined) throw new Refused("no part of an expression starts here", { offset: at, length: 1 });
    found.push({ text, span: { offset: at, length: text.length } });
  }
  return found;
};

/** A cursor over the tokens, which counts how deep the open brackets are. */
class Reader {
  private at = 0;
  private depth = 0;
  private readonly list: readonly Token[];
  private readonly end: Span;
  constructor(source: string) {
    this.list = tokensOf(source);
    this.end = { offset: source.length, length: 0 };
  }

  peek(): string | undefined {
    return this.list[this.at]?.text;
  }

  next(): Token {
    const token = this.list[this.at];
    if (token === undefined) throw new Refused("the expression ends too early", this.end);
    this.at += 1;
    return token;
  }

  take(text: string): boolean {
    const isNext = this.peek() === text;
    if (isNext) this.at += 1;
    return isNext;
  }

  expect(text: string): Span {
    const token = this.next();
    if (token.text !== text) throw new Refused(`expected \`${text}\``, token.span);
    return token.span;
  }

  inBrackets<T>(read: () => T): T {
    const open = this.expect("(");
    this.depth += 1;
    if (this.depth > DEEPEST) throw new Refused(`brackets are at most ${DEEPEST} deep`, open);
    const inside = read();
    this.expect(")");
    this.depth -= 1;
    return inside;
  }

  finish(): void {
    const rest = this.list[this.at];
    if (rest !== undefined) throw new Refused("text after the end of the expression", rest.span);
  }
}

const pathOf = ({ text, span }: Token): RawPath => {
  if (!isWord(text)) throw new Refused("expected a path", span);
  return { segments: text.split("."), span };
};
/** In a value place only these are paths; every other bare word is a symbol. */
const isPathText = (text: string): boolean => isWord(text) && (text.includes(".") || text === "actor" || text === "now");

const numberOf = ({ text, span }: Token): Literal => {
  const exact = decimalText(text);
  if (text.includes(".") && exact !== null) return { kind: "decimal", text: exact };
  const whole = wholeNumber(Number(text));
  if (text.includes(".") || whole === null) throw new Refused("a number that cannot be held exactly, or a zero with a sign", span);
  return { kind: "number", value: whole };
};
const literalOf = (token: Token): Literal => {
  if (token.text.startsWith("'")) return { kind: "text", value: token.text.slice(1, -1).replaceAll("''", "'") };
  if (/^-?\d/u.test(token.text)) return numberOf(token);
  if (!isWord(token.text) || isPathText(token.text)) throw new Refused("expected a literal", token.span);
  return { kind: "symbol", value: token.text };
};

const upTo = (from: Span, to: Span): Span => ({ offset: from.offset, length: to.offset + to.length - from.offset });
const denied = (operand: Node<RawPath>): Node<RawPath> => ({ kind: "not", operand });

const listOf = (read: Reader, path: RawPath): Node<RawPath> => {
  read.expect("in");
  read.expect("[");
  const values = [literalOf(read.next())];
  while (read.take(",")) values.push(literalOf(read.next()));
  return { kind: "in", path, values, span: upTo(path.span, read.expect("]")) };
};

const comparisonOf = (read: Reader, path: RawPath): Node<RawPath> => {
  const op = read.next();
  if (!isOp(op.text)) throw new Refused("expected a comparison", op.span);
  const right = read.next();
  const rhs = isPathText(right.text) ? { kind: "path" as const, path: pathOf(right) } : literalOf(right);
  return { kind: "compare", path, op: op.text, rhs, span: upTo(path.span, right.span) };
};

const atomOf = (read: Reader): Node<RawPath> => {
  const path = pathOf(read.next());
  if (read.take("is")) {
    const isDenied = read.take("not");
    const test: Node<RawPath> = { kind: "null", path, span: upTo(path.span, read.expect("null")) };
    return isDenied ? denied(test) : test;
  }
  if (read.take("contains")) {
    const ref = pathOf(read.next());
    return { kind: "contains", path, ref, span: upTo(path.span, ref.span) };
  }
  if (read.take("not")) return denied(listOf(read, path));
  return read.peek() === "in" ? listOf(read, path) : comparisonOf(read, path);
};

/** How far a `not` reaches is written: a bracket follows it. */
const unaryOf = (read: Reader): Node<RawPath> => {
  if (read.take("not")) return denied(read.inBrackets(() => chainOf(read)));
  return read.peek() === "(" ? read.inBrackets(() => chainOf(read)) : atomOf(read);
};

/** Conditions joined by one word. The two words side by side need brackets, because not every reader knows which binds first. */
const chainOf = (read: Reader): Node<RawPath> => {
  let node = unaryOf(read);
  const word = read.peek();
  if (word !== "and" && word !== "or") return node;
  while (read.take(word)) node = { kind: word, left: node, right: unaryOf(read) };
  const other = read.peek();
  if (other === "and" || other === "or") throw new Refused("`and` and `or` side by side need brackets", read.next().span);
  return node;
};

export function parseExpr(source: string): { readonly ok: true; readonly ast: Node<RawPath> } | { readonly ok: false; readonly error: { readonly message: string; readonly span: Span } } {
  try {
    const read = new Reader(source);
    const ast = chainOf(read);
    read.finish();
    return { ok: true, ast };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, error: { message: error.message, span: error.span } };
    throw error;
  }
}
