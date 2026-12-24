import { z } from "zod";

/** The fields of `architecture.json` that `contract-minimal` reads: the modules, their directories and the modules that they import. */
export const architectureSchema = z.object({
  tree: z.object({ modules: z.array(z.object({ name: z.string(), dir: z.string(), imports: z.array(z.string()) })) }),
});

export type Modules = z.infer<typeof architectureSchema>["tree"]["modules"];
