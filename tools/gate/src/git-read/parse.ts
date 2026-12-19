/** Pure decoders return undefined for invalid output. Null and empty lists are valid answers. */
export const fields = (bytes: Buffer): Buffer[] | undefined => {
  const result: Buffer[] = [];
  let from = 0;
  for (let at = bytes.indexOf(0); at !== -1; at = bytes.indexOf(0, from)) {
    result.push(bytes.subarray(from, at));
    from = at + 1;
  }
  return from === bytes.length ? result : undefined;
};

const lines = (bytes: Buffer, count?: number) => {
  const rows = bytes.toString().split("\n");
  return rows.pop() === "" && (count === undefined || rows.length === count) ? rows : undefined;
};

export const line = (bytes: Buffer) => lines(bytes, 1)?.[0];
export const count = (bytes: Buffer) => {
  const text = line(bytes);
  return /^(0|[1-9][0-9]*)$/.test(String(text)) ? Number(text) : undefined;
};

export const layout = (bytes: Buffer, status: number) => {
  if (status === 128) return null;
  const paths = lines(bytes, 4);
  if (!paths) return undefined;
  const [top, gitDir, common, attributes] = paths as [string, string, string, string];
  return { top, gitDir, common, attributes };
};

const SHA = /^[0-9a-f]{40}$/;
export const head = (bytes: Buffer, status: number) => {
  if (status === 128) return null;
  const id = line(bytes);
  return id && SHA.test(id) ? id : undefined;
};

export const bases = (bytes: Buffer, status: number) => {
  const ids = lines(bytes);
  return ids && (ids.length === 0) === (status === 1) && ids.every(id => SHA.test(id)) ? ids : undefined;
};

export const commits = (bytes: Buffer, total: number) => {
  const rows = lines(bytes, total);
  if (!rows) return undefined;
  const result = [];
  for (const row of rows) {
    const ids = row.split(" ");
    if (!ids.every(id => SHA.test(id))) return undefined;
    result.push({ sha: ids[0] as string, parents: ids.slice(1) });
  }
  return result;
};

export type Letter = "A" | "D" | "M" | "T";
export type Change = { path: Buffer; status: Letter };
export type Raw = Change & { oldMode: string; mode: string; oldObject: string; object: string };

export const raw = (text: string, path: Buffer): Raw | undefined => {
  const match = /^:([0-7]{6}) ([0-7]{6}) ([0-9a-f]{40}) ([0-9a-f]{40}) ([ADMT])$/.exec(text);
  if (!match) return undefined;
  return {
    oldMode: match[1] as string, mode: match[2] as string,
    oldObject: match[3] as string, object: match[4] as string,
    status: match[5] as Letter, path,
  };
};

export const change = (text: string, path: Buffer): Change | undefined =>
  /^[ADMT]$/.test(text) ? { path, status: text as Letter } : undefined;

export const numstat = (bytes: Buffer) => {
  const rows = fields(bytes);
  if (!rows) return undefined;
  const result = [];
  for (const row of rows) {
    const match = /^([0-9]+|-)\t([0-9]+|-)\t([^]+)$/.exec(row.toString());
    if (!match || (match[1] === "-") !== (match[2] === "-")) return undefined;
    const path = match[3] as string;
    result.push(match[1] === "-" ? { path, added: null, deleted: null } : { path, added: Number(match[1]), deleted: Number(match[2]) });
  }
  return result;
};

export type Entry = { mode: string; type: string; object: string };
export type TreeEntry = Entry & { path: string };

const treeRow = (text: string): TreeEntry | undefined => {
  const parts = /^(\d{6}) (blob|tree|commit) ([0-9a-f]{40})\t([^]*)$/.exec(text);
  return parts ? { mode: parts[1] as string, type: parts[2] as string, object: parts[3] as string, path: parts[4] as string } : undefined;
};

export const entry = (bytes: Buffer, target: string) => {
  const rows = tree(bytes, "utf8");
  if (rows?.length === 0) return null;
  const row = rows?.[0];
  return rows?.length === 1 && row?.path === target ? { mode: row.mode, type: row.type, object: row.object } : undefined;
};

export const tree = (bytes: Buffer, encoding: BufferEncoding = "latin1") => {
  const rows = fields(bytes);
  if (!rows) return undefined;
  const result = [];
  for (const field of rows) {
    const row = treeRow(field.toString(encoding));
    if (!row) return undefined;
    result.push(row);
  }
  return result;
};

export const serialize = ({ mode, type, object, path }: TreeEntry) =>
  Buffer.from(`${mode} ${type} ${object}\t${path}\0`, "latin1");

export const flags = (bytes: Buffer) => {
  const rows = fields(bytes);
  if (!rows) return undefined;
  const result = [];
  for (const row of rows) {
    const match = /^([a-zA-Z]) [^]/.exec(row.toString("latin1"));
    if (!match) return undefined;
    result.push(match[1] as string);
  }
  return result;
};

export const sources = (bytes: Buffer, count: number) => {
  const rows = fields(bytes);
  if (rows?.length !== count * 4) return undefined;
  return Array.from({ length: count }, (_, i) => ({
    source: (rows[i * 4] as Buffer).toString(), hidden: rows[i * 4 + 3] as Buffer,
  }));
};
