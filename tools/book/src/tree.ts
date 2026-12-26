import { z } from "zod";
import { Stop } from "./stop.ts";

/** The form of a name of `entries`, as the check of the module table accepts it: parts of lower-case letters, digits and `-` joined by `/`. */
const ENTRY_NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\/[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

const schema = z.object({ modules: z.array(z.object({ name: z.string(), dir: z.string(), units: z.array(z.string()), entries: z.array(z.string().regex(ENTRY_NAME)).optional() })) });

/** A module of the module tree: the path of each of its entries. */
export interface Module {
  readonly entries: readonly string[];
  /** The entry points that only `entries` gives, whose file may be absent. */
  readonly optional: readonly string[];
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    throw new Stop("the module tree is not JSON");
  }
};

export const readTree = (text: string): readonly Module[] => {
  const tree = schema.safeParse(parsed(text));
  if (!tree.success) throw new Stop("the module tree does not have a list of modules with a name, a dir, units and, if any, entries");
  return tree.data.modules.map(({ dir, units, entries = [] }) => {
    const path = (name: string): string => `${dir}/src/${name}/index.ts`;
    const required = [`${dir}/src/index.ts`, ...units.map(path)];
    return { entries: required, optional: entries.map(path).filter((p) => !required.includes(p)) };
  });
};
