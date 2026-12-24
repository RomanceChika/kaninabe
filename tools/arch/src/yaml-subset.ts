/** The part of YAML that a GitHub workflow file is written in. Anything outside it throws, so a caller can say "not read". */
export type Node = string | Node[] | Map<string, Node>;
interface Row { indent: number; text: string }
interface Ctx { rows: Row[]; at: number; anchors: Map<string, Node> }
interface Cur { s: string; i: number; c: Ctx }
const COMMENT = /^\s*(#.*)?$/;
const BLOCK = /^[|>][+-]?\d?[+-]?$/;
const BAD_PLAIN = /^[@`%!?|>]|^[-:](\s|$)|:(\s|$)/;
const FLOW_PLAIN = /[^\s,[\]{}:#]+(?:\s+[^\s,[\]{}:#]+)*/y;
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
    if (map.has(k)) fail(`duplicate key ${k}`);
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
const skip = (cur: Cur): void => {
  cur.i = cur.s.length - cur.s.slice(cur.i).trimStart().length;
};
const flowItems = (cur: Cur, close: string, item: () => void): void => {
  cur.i++;
  skip(cur);
  while (cur.s[cur.i] !== close) {
    item();
    skip(cur);
    if (cur.s[cur.i] === ",") cur.i++;
    else if (cur.s[cur.i] !== close) fail("bad flow collection");
    skip(cur);
  }
  cur.i++;
};
const flowSeq = (cur: Cur): Node[] => {
  const items: Node[] = [];
  flowItems(cur, "]", () => items.push(flowNode(cur)));
  return items;
};
const flowMap = (cur: Cur): Map<string, Node> => {
  const entries: [string, Node][] = [];
  flowItems(cur, "}", () => {
    const key = flowNode(cur);
    if (typeof key !== "string") return fail("a flow key that is not a scalar");
    skip(cur);
    const colon = cur.s[cur.i] === ":";
    cur.i += colon ? 1 : 0;
    entries.push([key, colon ? flowNode(cur) : ""]);
  });
  return mapOf(entries);
};
const flowNode = (cur: Cur): Node => {
  skip(cur);
  switch (cur.s[cur.i]) {
    case "[":
      return flowSeq(cur);
    case "{":
      return flowMap(cur);
    case '"':
    case "'": {
      const [v, next] = quoted(cur.s, cur.i);
      cur.i = next;
      return v;
    }
    case "*": {
      const name = /^\*([^\s,[\]{}]+)/.exec(cur.s.slice(cur.i)) ?? fail("bad alias");
      cur.i += name[0].length;
      return aliasOf(cur.c, name[1] as string);
    }
    default: {
      FLOW_PLAIN.lastIndex = cur.i;
      const m = FLOW_PLAIN.exec(cur.s);
      cur.i += m?.[0].length ?? 0;
      return m?.[0] ?? "";
    }
  }
};
const peek = (c: Ctx): Row | undefined => {
  let row = c.rows[c.at];
  while (row !== undefined && COMMENT.test(row.text)) row = c.rows[++c.at];
  if (row?.text.startsWith("\t")) fail("a tab in the indentation");
  return row;
};
const splitKey = (text: string): [string, string] | undefined => {
  if (isDash(text) || /^[[{]/.test(text)) return undefined;
  if (/^[?&*!]/.test(text)) return /:(\s|$)/.test(text) ? fail("a key form that is not read") : undefined;
  if (/^["']/.test(text)) {
    const [key, next] = quoted(text, 0);
    const m = /^\s*:(?:\s+(.*))?$/.exec(text.slice(next));
    return m ? [key, m[1] ?? ""] : undefined;
  }
  const m = /^(.+?)(?::\s+|:$)(.*)$/.exec(text);
  return m && !/(^|\s)#/.test(m[1] as string) ? [(m[1] as string).trimEnd(), m[2] as string] : undefined;
};
const blockScalar = (c: Ctx, owner: number): string => {
  const lines: string[] = [];
  for (let r = c.rows[c.at]; r !== undefined && (r.text === "" || r.indent > owner); r = c.rows[c.at]) {
    lines.push(r.text);
    c.at++;
  }
  return lines.join("\n");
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
  if (/^[[{"']/.test(rest)) {
    const cur: Cur = { s: rest, i: 0, c };
    const node = flowNode(cur);
    return COMMENT.test(rest.slice(cur.i)) ? node : fail("text after a flow or quoted value");
  }
  return BAD_PLAIN.test(text) ? fail(`a plain scalar that is not read: ${text}`) : text;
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
  const rows = text.split(/\r\n|\r|\n/).map((line) => {
    const m = /^( *)(.*)$/.exec(line) as RegExpExecArray;
    return { indent: (m[1] as string).length, text: (m[2] as string).trimEnd() };
  });
  const c: Ctx = { rows, at: 0, anchors: new Map() };
  if (peek(c)?.text === "---") c.at++;
  const node = peek(c) === undefined ? "" : block(c, -1);
  return peek(c) === undefined ? node : fail("text after the document");
};
