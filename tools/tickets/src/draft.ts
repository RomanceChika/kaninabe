import type { Draft } from "./ports.ts";
import { briefItem, briefTitle } from "./brief.ts";
import type { Row } from "./rows.ts";

/** Where a brief's permanent link points: a repository (`owner/name`) and the full id of a base commit. */
export interface Source {
  readonly repo: string;
  readonly base: string;
}

const NO_HEADING = "(見出しなし)";
const NO_BRIEF = "(brief なし)";

const link = (source: Source, id: string): string => `https://github.com/${source.repo}/blob/${source.base}/docs/handoffs/${id}.md`;

const dependsOn = (row: Row): string => `Depends-on: ${row.deps.length === 0 ? "(なし)" : row.deps.join(", ")}`;

const section = (name: string, text: string, word: string): string => `## ${name}\n\n${briefItem(text, word) ?? NO_HEADING}`;

const bodyOf = (row: Row, brief: string | undefined, source: Source): string =>
  brief === undefined
    ? `${dependsOn(row)}\n\n${NO_BRIEF}\n`
    : `${dependsOn(row)}\n\nBrief: ${link(source, row.id)}\n\n${section("Goal", brief, "Goal")}\n\n${section("Done when", brief, "Done when")}\n`;

const titleOf = (row: Row, brief: string | undefined): string => {
  const sentence = brief === undefined ? undefined : briefTitle(brief, row.id);
  return sentence === undefined ? row.id : `${row.id}: ${sentence}`;
};

/** The labels: `unit:<id>`, and `module:<place>` for each place of the row (the places are joined by ` + `), spelled as the table spells them. */
export const labelsOf = (row: Row): string[] => [`unit:${row.id}`, ...row.place.split(" + ").map((place) => `module:${place}`)];

/** What is sent for a row: everything comes from the row and, when there is one, from its brief. */
export const draftOf = (row: Row, brief: string | undefined, source: Source): Draft => ({
  title: titleOf(row, brief),
  body: bodyOf(row, brief, source),
  labels: labelsOf(row),
  milestone: `stage ${String(row.stage)}`,
});
