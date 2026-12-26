import type { Row } from "./rows.table.ts";

/** One leading `--` among the extra arguments is dropped (npm removes its own, so both spellings give the same arguments). */
export const extraArguments = (rest: readonly string[]): readonly string[] => (rest[0] === "--" ? rest.slice(1) : rest);

/** The first extra argument that the row does not allow, if any: the first one at all for a row that takes none. */
export const refusedArgument = (row: Row, extra: readonly string[]): string | undefined => (row.extra === "none" ? extra[0] : undefined);
