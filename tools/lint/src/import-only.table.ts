/** The names that a module uses without a declaration of its own (LC-090 of the SPEC): the values of the language, and in the last line those of the host that a module needs. A name that gives code to run, or the object that holds all of them, has no row. */
export const names = [
  "undefined", "NaN", "Infinity",
  "Object", "Boolean", "Symbol", "Number", "BigInt", "Math", "Date", "String", "RegExp", "JSON", "Intl", "Reflect", "Proxy", "Promise", "Iterator",
  "Array", "Map", "Set", "WeakMap", "WeakSet", "WeakRef", "FinalizationRegistry",
  "ArrayBuffer", "DataView", "Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "BigInt64Array", "BigUint64Array", "Float32Array", "Float64Array",
  "Error", "AggregateError", "EvalError", "RangeError", "ReferenceError", "SyntaxError", "TypeError", "URIError",
  "isFinite", "isNaN", "parseFloat", "parseInt", "encodeURI", "encodeURIComponent", "decodeURI", "decodeURIComponent",
  "TextEncoder", "URL", "structuredClone",
] as const;

/** The parts of Node that a module imports, with the names that it takes from each (LC-093 of the SPEC). */
export const builtins = [
  { name: "node:crypto", uses: ["createHash", "randomBytes"], why: "the hash of a text, and random bytes for the name of a database" },
] as const;
