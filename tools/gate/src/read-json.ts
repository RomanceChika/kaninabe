import type { Io } from "./main.ts";

/** The text of a file of the base checkout, or a reason why not. */
export const need = (io: Io, path: string): string => {
  const text = io.read(path);
  if (text === undefined) throw new Error(`${path} is not there`);
  return text;
};

/** A JSON file of the base checkout, still untyped: the caller parses it with a schema. */
export const jsonOf = (io: Io, path: string): unknown => {
  try {
    return JSON.parse(need(io, path));
  } catch (error) {
    throw error instanceof SyntaxError ? new Error(`${path} is not JSON`) : error;
  }
};
