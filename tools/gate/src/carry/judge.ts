import { PR, finding } from "../finding.ts";
import type { Finding } from "../finding.ts";
import type { ScopeInput } from "../input.ts";
import { within } from "./list.ts";
import type { CarryList, CarryMove, CarryPart } from "./list.ts";

/** Every rule id `gate carry` can answer with. Each has a red and a silent case in the tests. */
export const carryRuleIds = [
  "carry-path", "carry-source-changed", "carry-edit", "carry-extra", "carry-mixed", "carry-empty", "carry-incomplete", "carry-differs",
  "carry-source-unreadable",
] as const;

const GITLINK = "160000";

type Facts = NonNullable<ScopeInput["carry"]>;

const destinationOf = (part: CarryPart, source: string): string => `${part.to}${source.slice(part.from.length)}`;

/** The move and the part whose destination holds the path. */
const ownerOf = (list: CarryList, path: string): { move: CarryMove; part: CarryPart } | undefined => {
  for (const move of list.moves) for (const part of move.parts) if (within(path, part.to)) return { move, part };
  return undefined;
};

/** The findings about one path of the diff: whether it may be in a carry PR at all, and whether it is only an addition. */
const pathFinding = (path: string, status: string, list: CarryList, unit: string | undefined, occupied: ReadonlySet<string>): Finding[] => {
  if (unit !== undefined && (path === `docs/handoffs/${unit}.md` || path === `records/${unit}.json`)) return [];
  if (list.moves.some((m) => m.parts.some((p) => within(path, p.from)))) {
    return [finding("carry-source-changed", path, `${path} is in a source tree of the list; a carry PR leaves its sources as they are`)];
  }
  if (ownerOf(list, path) === undefined) return [finding("carry-path", path, `${path} is not a destination of the list`)];
  if (status === "A" && occupied.has(path)) return [finding("carry-edit", path, `${path} is already a file at the base; merging would update it`)];
  return status === "A" ? [] : [finding("carry-edit", path, `${path} is changed (${status}); a carry PR only adds its destination files`)];
};

/** The findings about one part of the one move: every source file has its copy, identical in mode and in content, and the copy has no other file beside it. */
const partFindings = (part: CarryPart, facts: Facts): Finding[] => {
  const sources = facts.sources.filter((s) => within(s.path, part.from));
  if (sources.length === 0) return [finding("carry-source-unreadable", part.from, `${part.from} has no file at the base`)];
  const added = new Map(facts.changes.map((c) => [c.path, c]));
  const found = sources.flatMap((source): Finding[] => {
    const to = destinationOf(part, source.path);
    const copy = added.get(to);
    if (source.mode === GITLINK) return [finding("carry-source-unreadable", source.path, `${source.path} is a submodule entry; its content is not a file of this repository`)];
    if (copy === undefined) return [finding("carry-incomplete", to, `${to} is missing; ${source.path} is not carried`)];
    if (copy.status !== "A") return []; // named by carry-edit
    return copy.mode === source.mode && copy.object === source.object ? [] : [finding("carry-differs", to, `${to} differs from ${source.path} at the base (mode or content)`)];
  });
  const known = new Set(sources.map((s) => destinationOf(part, s.path)));
  const extra = facts.changes.filter((c) => within(c.path, part.to) && !known.has(c.path));
  return [...found, ...extra.map((c) => finding("carry-extra", c.path, `${c.path} has no source file under ${part.from} at the base`))];
};

/**
 * `gate carry` (row P13 of the design, R74): a carry PR changes only the destinations of one listed move, its unit's brief and its record;
 * every destination is added (never edited), and every file of every source tree is carried, byte for byte (the git object and the mode are
 * the same). Pure: it reads the scope input, which holds what git says of the candidate as data, and the list of the base.
 * A PR of another kind has nothing to judge here. A carry PR whose scope input has no carry facts stops the gate (it throws).
 */
export const carryFindings = (input: ScopeInput, list: CarryList): Finding[] => {
  if (input.kind !== "carry") return [];
  const facts = input.carry;
  if (facts === undefined) throw new Error("the scope input of a carry PR has no carry facts");
  if (facts.changes.length !== input.paths.length || !input.paths.every((p) => facts.changes.some((c) => c.path === p))) {
    throw new Error("the carry facts do not list the paths of the PR");
  }
  const occupied = new Set(facts.occupied);
  const perPath = facts.changes.flatMap((c) => pathFinding(c.path, c.status, list, input.unit, occupied));
  const owners = facts.changes.flatMap((c) => ownerOf(list, c.path) ?? []);
  const moves = [...new Set(owners.map((o) => o.move.id))];
  if (moves.length === 0) return [...perPath, finding("carry-empty", PR, "the PR adds no destination of any listed move")];
  if (moves.length > 1) return [...perPath, finding("carry-mixed", PR, `the PR holds destinations of more than one move: ${moves.join(", ")}`)];
  const owning = list.moves.filter((m) => m.id === moves[0]);
  return [...perPath, ...owning.flatMap((move) => move.parts.flatMap((p) => partFindings(p, facts)))];
};
