import { z } from "zod";
import { finding } from "./finding.ts";
import type { Finding, Snapshot } from "./finding.ts";

const packageSchema = z.object({ scripts: z.record(z.string(), z.string()).optional() });

/** The check `v3-script-direct` (brief ST-27, 4.4): a root script `v3:<x>` must be exactly the call of the quiet runner with its own name. */
export const scriptDirect = (files: Snapshot): Finding[] => {
  const text = files["package.json"];
  if (text === undefined) return [];
  const scripts = packageSchema.parse(JSON.parse(text)).scripts ?? {};
  return Object.entries(scripts)
    .filter(([name, body]) => name.startsWith("v3:") && body !== `node tools/quiet/src/cli.ts ${name}`)
    .map(([name]) => finding("v3-script-direct", "package.json", `the script ${name} is not exactly "node tools/quiet/src/cli.ts ${name}"`));
};
