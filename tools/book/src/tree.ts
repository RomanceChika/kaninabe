import { z } from "zod";
import { Stop } from "./stop.ts";

const schema = z.object({ modules: z.array(z.object({ name: z.string(), dir: z.string(), units: z.array(z.string()) })) });

/** A module of the module tree: the path of each of its entries. */
export interface Module {
  readonly entries: readonly string[];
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
  if (!tree.success) throw new Stop("the module tree does not have a list of modules with a name, a dir and units");
  return tree.data.modules.map(({ dir, units }) => ({
    entries: [`${dir}/src/index.ts`, ...units.map((unit) => `${dir}/src/${unit}/index.ts`)],
  }));
};
