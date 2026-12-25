import { z } from "zod";
import { compareText } from "./finding.ts";
import { isCanonicalPath } from "./path-form.ts";

const schema = z.object({ modules: z.array(z.object({ name: z.string(), dir: z.string() })) });

/** A module: its name and its folder from the root of the tree. */
export interface Module {
  readonly name: string;
  readonly dir: string;
}

/** The modules of the module tree (JSON), in the order of their folders (then names), whatever the order of the list. It stops when the text is not JSON, has no list of modules with a name and a dir, the list is empty, or a dir is not a canonical relative path. */
export const readModules = (text: string): Module[] => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("the module tree is not JSON");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error("the module tree does not have a list of modules with a name and a dir");
  if (parsed.data.modules.length === 0) throw new Error("the module tree has no module");
  const bad = parsed.data.modules.find((module) => !isCanonicalPath(module.dir));
  if (bad !== undefined) throw new Error(`the dir of the module ${bad.name} is not a canonical relative path: ${JSON.stringify(bad.dir)}`);
  return [...parsed.data.modules].sort((a, b) => compareText(a.dir, b.dir) || compareText(a.name, b.name));
};
