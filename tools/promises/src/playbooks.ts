import { wordsOfBindings } from "./bindings.ts";
import type { Finding } from "./finding.ts";
import type { Io } from "./main.ts";

const escaped = (word: string): string => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Where `word` is a word unit: not between ASCII letters or digits, case not told apart. */
const unitOf = (word: string): RegExp => new RegExp(`(?<![A-Za-z0-9])${escaped(word)}(?![A-Za-z0-9])`, "i");

/** A word of the bindings in a `*.md` under `dir`: one finding for each word and line. */
export const playbookFindings = (io: Io, bindings: string, dir: string): Finding[] => {
  const units = wordsOfBindings(io.read(bindings)).map((word) => ({ word, unit: unitOf(word) }));
  if (units.length === 0) throw new Error("the bindings hold no word");
  const names = io.files(dir).filter((name) => name.endsWith(".md"));
  if (names.length === 0) throw new Error(`the folder ${dir} has no *.md`);
  return names
    .flatMap((name) =>
      io
        .read(`${dir}/${name}`)
        .split("\n")
        .flatMap((text, index) => units.filter(({ unit }) => unit.test(text)).map(({ word }) => ({ file: `${dir}/${name}`, line: index + 1, text: `the word ${word} of the bindings is named in a playbook` }))),
    );
};
