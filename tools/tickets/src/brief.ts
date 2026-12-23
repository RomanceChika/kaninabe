/** What the issue takes from a brief: the words after the title line, and the body of an item by the word of its heading. */

const lines = (text: string): string[] => text.split("\n");

/** The sentence of the title line `# Brief <id>: <sentence>`, or nothing. */
export const briefTitle = (text: string, id: string): string | undefined => {
  const head = `# Brief ${id}: `;
  const line = lines(text).find((l) => l.startsWith(head));
  const sentence = line?.slice(head.length).trim();
  return sentence === "" ? undefined : sentence;
};

const headingOf = (word: string): RegExp => new RegExp(`^## (?:[0-9]+\\. )?${word}\\s*$`);

/** The body of the item whose heading has this word (a number in front of it does not matter), up to the next `## ` heading; nothing without the heading. */
export const briefItem = (text: string, word: string): string | undefined => {
  const all = lines(text);
  const start = all.findIndex((l) => headingOf(word).test(l));
  if (start < 0) return undefined;
  const rest = all.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
};
