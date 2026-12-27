/** Why a text cannot be the id of a document, or null. An id is no name of the database, so its parts may be joined with `-`. */
export function idProblem(text: string): string | null {
  return /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/u.test(text) ? null : "is not made of lower-case letters and digits, a letter in front, with one `-` or `_` between two parts";
}
