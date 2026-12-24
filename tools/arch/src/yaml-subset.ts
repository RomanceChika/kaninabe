/** The part of YAML that a GitHub workflow file is written in. Anything outside it throws, so a caller can say "not read". */
export type Node = string | Node[] | Map<string, Node>;
interface Row { indent: number; text: string }
interface Ctx { rows: Row[]; at: number; anchors: Map<string, Node> }
const COMMENT = /^\s*(#.*)?$/;
const BLOCK = /^[|>](?:[+-][1-9]?|[1-9][+-]?)?$/;
/** What the check reads, and nothing else: a plain value and a flow item start with VALUE_START, a key with KEY_START (or a quote). */
const ALLOWED = /^[\x20-\x7E\n]*$/;
const VALUE_START = /^[A-Za-z0-9_./$]/;
const KEY_START = /^(?:[A-Za-z0-9_]|<<)/;
const BAD_PLAIN = /:(\s|$)/;
const ITEM = /\s*(?:('(?:[^']|'')*'|"(?:[^"\\]|\\.)*")|([A-Za-z0-9_./$](?:[^,[\]{}:#?!&*]*[^\s,[\]{}:#?!&*])?))\s*(?:,\s*|(?=\]))/y;
const END = /\s*\]\s*(#.*)?$/y;
const isEnd = (s: string, at: number): boolean => ((END.lastIndex = at), END.test(s));
const QUOTED: Record<string, RegExp> = { "'": /'((?:[^']|'')*)'/y, '"': /"((?:[^"\\]|\\.)*)"/y };
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", "0": "\0", " ": " ", '"': '"', "/": "/", "\\": "\\" };
const ESCAPE = /\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|(.))/gs;
const fail = (what: string): never => {
  throw new Error(what);
};
const isDash = (text: string): boolean => text === "-" || text.startsWith("- ");
const decomment = (s: string): string => s.replace(/(^|\s)#.*$/, "").trim();
const unescape = (raw: string): string =>
  raw.replace(ESCAPE, (_all, ...g: (string | undefined)[]) => {
    const hex = g[0] ?? g[1] ?? g[2];
    return hex === undefined ? (ESCAPES[g[3] as string] ?? fail(`unknown escape \\${g[3]}`)) : String.fromCodePoint(parseInt(hex, 16));
  });

const quoted = (s: string, from: number): [string, number] => {
  const re = QUOTED[s[from] as string] as RegExp;
  re.lastIndex = from;
  const m = re.exec(s) ?? fail("unterminated quote");
  return [s[from] === '"' ? unescape(m[1] as string) : (m[1] as string).replaceAll("''", "'"), from + m[0].length];
};

const mapOf = (entries: [string, Node][]): Map<string, Node> => {
  const map = new Map<string, Node>();
  for (const [k, v] of entries.filter(([k]) => k !== "<<")) {
    if (map.has(k)) fail(`duplicate key ${JSON.stringify(k)}`);
    map.set(k, v);
  }
  for (const [, v] of entries.filter(([k]) => k === "<<")) {
    for (const from of Array.isArray(v) ? v : [v]) {
      if (!(from instanceof Map)) fail("a merge key needs mappings");
      for (const [k, w] of from as Map<string, Node>) if (!map.has(k)) map.set(k, w);
    }
  }
  return map;
};
const aliasOf = (c: Ctx, name: string): Node => c.anchors.get(name) ?? fail(`unknown alias ${name}`);
const flowSeq = (s: string): Node[] => {
  const items: Node[] = [];
  for (let at = 1; !isEnd(s, at); at = ITEM.lastIndex) {
    ITEM.lastIndex = at;
    const m = ITEM.exec(s) ?? fail("a flow sequence item that is not read");
    items.push(m[1] === undefined ? (m[2] as string) : quoted(m[1], 0)[0]);
  }
  return items;
};
const peek = (c: Ctx): Row | undefined => {
  let row = c.rows[c.at];
  while (row !== undefined && COMMENT.test(row.text)) row = c.rows[++c.at];
  if (row?.text.startsWith("\t")) fail("a tab in the indentation");
  return row;
};
const splitKey = (text: string): [string, string] | undefined => {
  if (/^["']/.test(text)) {
    const [key, next] = quoted(text, 0);
    const m = /^\s*:(?:\s+(.*))?$/.exec(text.slice(next));
    return m ? [key, m[1] ?? ""] : undefined;
  }
  const m = KEY_START.test(text) ? /^(.+?)(?::\s+|:$)(.*)$/.exec(text) : null;
  return m && !/(^|\s)#/.test(m[1] as string) ? [(m[1] as string).trimEnd(), m[2] as string] : undefined;
};
const misplaced = (r: Row, first: number, blank: number): boolean => (r.text !== "" && r.indent < first) || (first >= 0 && blank > first);
const blockScalar = (c: Ctx, owner: number): string => {
  let first = -1;
  let blank = 0;
  for (let r = c.rows[c.at]; r !== undefined && (r.text === "" || r.indent > owner); r = c.rows[c.at]) {
    if (r.text === "") blank = first < 0 ? Math.max(blank, r.indent) : blank;
    else if (first < 0) first = r.indent;
    if (misplaced(r, first, blank)) fail("a block scalar body shallower than its first line, or a blank line deeper than it");
    c.at++;
  }
  return "";
};
const nested = (c: Ctx, owner: number, dashFloor: number): Node => {
  const r = peek(c);
  return r !== undefined && (r.indent > owner || (r.indent >= dashFloor && isDash(r.text))) ? block(c, owner) : "";
};
const bare = (c: Ctx, rest: string, owner: number, dashFloor: number): Node => {
  const text = decomment(rest);
  if (text === "") return nested(c, owner, dashFloor);
  const alias = /^\*(\S+)$/.exec(text);
  if (alias) return aliasOf(c, alias[1] as string);
  if (BLOCK.test(text)) return blockScalar(c, owner);
  if (/^\{\s*\}\s*(#.*)?$/.test(rest)) return new Map();
  if (rest.startsWith("[")) return flowSeq(rest);
  if (/^["']/.test(rest)) {
    const [v, next] = quoted(rest, 0);
    return COMMENT.test(rest.slice(next)) ? v : fail("text after a quoted value");
  }
  return BAD_PLAIN.test(text) || !VALUE_START.test(text) ? fail(`a plain scalar that is not read: ${text}`) : text;
};
const valueOf = (c: Ctx, rest: string, owner: number, dashFloor: number): Node => {
  const trimmed = rest.trim();
  const anchor = /^&(\S+)(?:\s+|$)/.exec(trimmed);
  const node = bare(c, anchor ? trimmed.slice(anchor[0].length) : trimmed, owner, dashFloor);
  if (anchor) c.anchors.set(anchor[1] as string, node);
  return node;
};
const parseMap = (c: Ctx, indent: number): Node => {
  const entries: [string, Node][] = [];
  for (let r = peek(c); r !== undefined && r.indent >= indent; r = peek(c)) {
    const kv = r.indent === indent ? splitKey(r.text) : undefined;
    if (kv === undefined) return fail("not a mapping entry");
    c.at++;
    entries.push([kv[0], valueOf(c, kv[1], indent, indent)]);
  }
  return mapOf(entries);
};
const parseSeq = (c: Ctx, indent: number): Node => {
  const items: Node[] = [];
  for (let r = peek(c); r !== undefined && r.indent >= indent && !(r.indent === indent && !isDash(r.text)); r = peek(c)) {
    if (r.indent > indent) fail("bad indentation");
    const body = r.text.slice(1).trimStart();
    if (COMMENT.test(body)) {
      c.at++;
      items.push(valueOf(c, "", indent, indent + 1));
    } else {
      c.rows[c.at] = { indent: r.text.length - body.length + indent, text: body };
      items.push(block(c, indent));
    }
  }
  return items;
};
const block = (c: Ctx, owner: number): Node => {
  const r = peek(c) as Row;
  if (isDash(r.text)) return parseSeq(c, r.indent);
  if (splitKey(r.text)) return parseMap(c, r.indent);
  c.at++;
  return valueOf(c, r.text, owner, owner + 1);
};

export const parseYaml = (text: string): Node => {
  const lf = text.replaceAll("\r\n", "\n");
  if (!ALLOWED.test(lf)) fail("a character other than printable ASCII, a line feed or a CRLF, which readers read in different ways");
  const rows = lf.split("\n").map((line) => {
    const m = /^( *)(.*)$/.exec(line) ?? fail("a line that is not read");
    return { indent: (m[1] as string).length, text: (m[2] as string).trimEnd() };
  });
  if (rows.some((r) => r.indent === 0 && r.text === "...")) fail("a document end marker");
  const c: Ctx = { rows, at: 0, anchors: new Map() };
  if (peek(c)?.text === "---") c.at++;
  const node = peek(c) === undefined ? "" : block(c, -1);
  return peek(c) === undefined ? node : fail("text after the document");
};
