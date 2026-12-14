import type { Result } from "./runner.ts";

const verdict = (expected: string, { code, lines, failure }: Result) => {
  if (failure) return "red";
  const exit = /^ exit (0|[1-9][0-9]*)( |$)/.exec(expected);
  if (exit) return String(code) === exit[1] ? "green" : "red";
  if (/^ no output( |$)/.test(expected)) return lines === 0 ? "green" : "red";
  return "unjudged";
};

export const summary = (id: string, expected: string, result: Result, log: string) => {
  const status = verdict(expected, result);
  const fields = [id, status, result.code, result.lines, log];
  if (result.failure) fields.push(result.failure);
  return { red: status === "red", line: fields.join(" ") };
};
