import { z } from "zod";
import { gateSchema } from "../../shared/src/schemas.ts";
import type { Route } from "./judge.ts";
import { Stop } from "./stop.ts";

const packageSchema = z.object({ bin: z.union([z.string(), z.record(z.string(), z.string())]).optional() });

const jsonOf = (text: string, what: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    throw new Stop(`${what} is not JSON`);
  }
};

/** The rows of a file of routes, which has the form of `gate.routes` (a list of rows). It stops when the file is not JSON or is not a list of rows. */
export const readRoutes = (text: string): readonly Route[] => {
  const parsed = gateSchema.shape.routes.safeParse(jsonOf(text, "the file of routes"));
  if (!parsed.success) throw new Stop("the file of routes is not a list of rows of the form of gate.routes");
  return parsed.data;
};

/** The entry of the package that is given the command of a route: `bin` itself when it is a string, else its `kaninabe`; `undefined` for a package that has none. It stops when the text is not a package.json. */
export const readBin = (text: string): string | undefined => {
  const parsed = packageSchema.safeParse(jsonOf(text, "the package.json of the tree"));
  if (!parsed.success) throw new Stop("the package.json of the tree does not have a usable bin");
  const { bin } = parsed.data;
  return typeof bin === "string" ? bin : bin?.["kaninabe"];
};
