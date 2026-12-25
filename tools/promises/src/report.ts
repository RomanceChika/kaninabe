import { isAbsolute, resolve } from "node:path";
import { z } from "zod";

const schema = z.object({ testResults: z.array(z.object({ name: z.string(), status: z.string(), assertionResults: z.array(z.object({ title: z.string(), status: z.string() })) })) });

/** A test of the report of vitest, by its title and its status. */
export interface Row {
  readonly title: string;
  readonly status: string;
}

/** The entry of a test file in the report: its name, its status and its tests. */
export interface Entry {
  readonly name: string;
  readonly status: string;
  readonly rows: readonly Row[];
}

/** The entries of a report of vitest (JSON), by their names: one for each test file. It stops when the text is not JSON, an entry is not in the form of `name`, `status` and `assertionResults`, a name is not a canonical absolute path, or two entries have the same name. */
export const readReport = (text: string): Map<string, Entry> => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("the report is not JSON");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error("the report does not hold tests in the form of assertionResults");
  const byName = new Map<string, Entry>();
  for (const file of parsed.data.testResults) {
    if (!isAbsolute(file.name) || resolve(file.name) !== file.name) throw new Error(`the name of an entry of the report is not a canonical absolute path: ${JSON.stringify(file.name)}`);
    if (byName.has(file.name)) throw new Error(`the report has two entries for ${file.name}`);
    byName.set(file.name, { name: file.name, status: file.status, rows: file.assertionResults });
  }
  return byName;
};
