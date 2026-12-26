const isPlain = (value: object): boolean => {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** True when the keys of the array are its indexes and nothing else: no hole, no name, no symbol. */
const isDense = (value: readonly unknown[]): boolean => {
  const keys = Reflect.ownKeys(value).filter((key) => key !== "length");
  return keys.length === value.length && keys.every((key, i) => key === String(i));
};

const printArray = (value: readonly unknown[], holders: readonly object[]): string => {
  if (Object.getPrototypeOf(value) !== Array.prototype) throw new Error("canonical JSON: an array of a class");
  if (!isDense(value)) throw new Error("canonical JSON: an array with a hole or a key that is not an index");
  return `[${value.map((item) => print(item, holders)).join(",")}]`;
};

const printObject = (value: object, holders: readonly object[]): string => {
  if (holders.includes(value)) throw new Error("canonical JSON: a cycle");
  const inside = [...holders, value];
  if (Array.isArray(value)) return printArray(value, inside);
  if (!isPlain(value) || Object.getOwnPropertySymbols(value).length > 0) throw new Error("canonical JSON: not a plain object or array");
  const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${print(item, inside)}`).join(",")}}`;
};

const print = (value: unknown, holders: readonly object[]): string => {
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error("canonical JSON: a number that is not finite");
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "object") return printObject(value, holders);
  throw new Error(`canonical JSON: a value of type ${typeof value}`);
};

/** The one printer (book, K2): keys sorted by code unit, arrays in the given order, no white space. */
export function toCanonicalJson(value: unknown): string {
  return print(value, []);
}
