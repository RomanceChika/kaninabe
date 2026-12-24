import path from "node:path";
import { z } from "zod";
import { Stop } from "./stop.ts";

const treeSchema = z.object({ modules: z.array(z.object({ name: z.string(), dir: z.string() })) });

/** Where each module is in the tree, from the module tree (`arch/v3/module-tree.json`): the name of a module, and its folder relative to the root of the tree. It stops when the text is not JSON, has no list of modules, or puts a module outside the root (an absolute folder, or one that climbs out with `..`). */
export const readModules = (text: string): ReadonlyMap<string, string> => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Stop("the module tree is not JSON");
  }
  const parsed = treeSchema.safeParse(json);
  if (!parsed.success) throw new Stop("the module tree does not have a list of modules with a name and a dir");
  for (const { name, dir } of parsed.data.modules) {
    if (path.isAbsolute(dir) || path.normalize(dir).split(path.sep).includes("..")) throw new Stop(`the module ${name} has a dir that is not inside the tree: ${dir}`);
  }
  return new Map(parsed.data.modules.map(({ name, dir }) => [name, dir]));
};
