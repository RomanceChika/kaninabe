import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import type { Handlers } from "../../shared/src/commands.ts";
import { commands } from "./commands.table.ts";
import { absent, readList } from "./list.ts";
import type { Problem } from "./list.ts";

/** What `main` does to the outside world: reading a file as text (it throws when it cannot), and the two streams. */
interface Io {
  read(file: string): string;
  out(text: string): void;
  err(text: string): void;
}

type Side = "required" | "generated";

/** The ids of a list, or the lines that stop it from being read (nothing of what the lines say). */
const load = (io: Io, side: Side, file: string): { ids: readonly string[] } | { stops: readonly string[] } => {
  let text: string;
  try {
    text = io.read(file);
  } catch {
    return { stops: [`cannot read the ${side} list`] };
  }
  const { ids, problems } = readList(text);
  return problems.length === 0 ? { ids } : { stops: problems.map((p: Problem) => `${side} list line ${p.line}: ${p.what}`) };
};

const handlers = (io: Io): Handlers<typeof commands> => ({
  "": (words) => {
    const [requiredFile, generatedFile] = words as [string, string]; // `matchCommand` has checked that there are two
    const required = load(io, "required", requiredFile);
    const generated = load(io, "generated", generatedFile);
    if ("stops" in required || "stops" in generated) {
      const stops = [...("stops" in required ? required.stops : []), ...("stops" in generated ? generated.stops : [])];
      io.err(stops.map((stop) => `coverage: ${stop}\n`).join(""));
      return 2;
    }
    const missing = absent(required.ids, generated.ids);
    const extra = absent(generated.ids, required.ids);
    io.out(
      missing.length === 0
        ? `coverage: all ${required.ids.length} required ids are in the generated list\n`
        : `coverage: required ids not in the generated list (${missing.length} of ${required.ids.length}): ${missing.join(" ")}\n`,
    );
    if (extra.length !== 0) io.out(`coverage: ids only in the generated list (${extra.length}): ${extra.join(" ")}\n`);
    return missing.length === 0 ? 0 : 1;
  },
});

/** Compares the two lists and returns the exit code (0 every required id is in the generated list, 1 one is not, 2 a list cannot be used or the arguments do not fit). */
export const main = (argv: readonly string[], io: Io): number => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) {
    io.out(`${usageLines("coverage", commands).join("\n")}\n`);
    return 2;
  }
  return handlers(io)[matched.row.name](matched.rest);
};
