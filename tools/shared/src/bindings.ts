/** One value of `bindings.yaml`: a string, a flag or a list of words. */
export type BindingValue = string | boolean | readonly string[];
/** The file: a top-level value or a block of values, in maps without a prototype. */
export type Bindings = Readonly<Record<string, BindingValue | Readonly<Record<string, BindingValue>>>>;

/** A top-level value that is a block of values (not a string, a flag or a list). */
export const isBlock = (value: Bindings[string]): value is Readonly<Record<string, BindingValue>> => typeof value === "object" && !Array.isArray(value);

const TOP = /^([a-z0-9_-]+):(?: (.+))?$/;
const NESTED = /^ {2}([a-z_]+): (.+)$/;
const QUOTED = /^"([^"\\]*)"$/;
const LIST = /^\[([a-z0-9, -]*)\]$/;

const refuse = (line: number, reason: string): never => {
  throw new Error(`line ${line}: ${reason}`);
};

const valueOf = (raw: string, line: number): BindingValue => {
  const quoted = QUOTED.exec(raw);
  if (quoted !== null) return quoted.slice(1).join("");
  if (raw === "true" || raw === "false") return raw === "true";
  const list = LIST.exec(raw);
  if (list !== null) return list.slice(1).join("").split(",").map((item) => item.trim()).filter((item) => item !== "");
  return refuse(line, "a value must be a double-quoted string, true, false or a list of words");
};

const add = (into: Record<string, unknown>, key: string, value: unknown, line: number): void => {
  if (key in into) refuse(line, `duplicate key ${key}`);
  into[key] = value;
};

/**
 * Reads the subset of YAML that `bindings.yaml` uses (the subset `tests/slot-ledger` holds the real file to) and refuses
 * everything else with an error that names the line number, never the line.
 */
export const readBindings = (text: string): Bindings => {
  const lines = text.split("\n");
  const bad = lines.findIndex((line) => line.includes("\t") || line.includes("\r"));
  if (bad >= 0) refuse(bad + 1, "a tab or a carriage return");
  const out: Record<string, unknown> = Object.create(null);
  let block: Record<string, unknown> | undefined;
  lines.forEach((line, index) => {
    const number = index + 1;
    if (line.trim() === "" || line.startsWith("#")) return;
    const top = TOP.exec(line);
    const nested = NESTED.exec(line);
    if (top !== null) {
      const [, key = "", raw] = top;
      block = raw === undefined ? Object.create(null) : undefined;
      add(out, key, raw === undefined ? block : valueOf(raw, number), number);
    } else if (nested !== null && block !== undefined) {
      const [, key = "", raw = ""] = nested;
      add(block, key, valueOf(raw, number), number);
    } else refuse(number, nested === null ? "unsupported line" : "a nested key outside a block");
  });
  return out as Bindings;
};
