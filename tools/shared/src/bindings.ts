type BindingValue = string | boolean | readonly string[];
type Block = Readonly<Record<string, BindingValue>>;
/** The file: a top-level value or a block of values, in maps without a prototype. */
export type Bindings = Readonly<Record<string, BindingValue | Block>>;

/** A top-level value that is a block of values (not a string, a flag or a list). */
export const isBlock = (value: Bindings[string]): value is Block => typeof value === "object" && !Array.isArray(value);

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

/** Reads one line into a map; the key of a duplicate is not named (it is part of the line). */
const store = <T>(into: Record<string, T>, key: string, value: T, line: number): void => {
  if (key in into) refuse(line, "duplicate key");
  into[key] = value;
};

const emptyBlock = (): Record<string, BindingValue> => Object.create(null);

/**
 * Reads the subset of YAML that `bindings.yaml` uses (the subset `tests/slot-ledger` holds the real file to) and refuses
 * everything else with an error that names the line number, never the line.
 */
export const readBindings = (text: string): Bindings => {
  const lines = text.split("\n");
  const bad = lines.findIndex((line) => line.includes("\t") || line.includes("\r"));
  if (bad >= 0) refuse(bad + 1, "a tab or a carriage return");
  const out: Record<string, BindingValue | Block> = Object.create(null);
  let block: Record<string, BindingValue> | undefined;
  const read = (line: string, number: number): void => {
    const top = TOP.exec(line);
    const nested = NESTED.exec(line);
    if (top !== null) {
      const [, key, raw] = top;
      block = raw === undefined ? emptyBlock() : undefined;
      store(out, String(key), block ?? valueOf(String(raw), number), number);
    } else if (nested !== null && block !== undefined) {
      store(block, String(nested[1]), valueOf(String(nested[2]), number), number);
    } else refuse(number, nested === null ? "unsupported line" : "a nested key outside a block");
  };
  lines.forEach((line, index) => {
    if (line.trim() !== "" && !line.startsWith("#")) read(line, index + 1);
  });
  return out;
};
