import { createHash } from "node:crypto";
import path from "node:path";
import { BRIEF_FILE, PLAN_FILE, unitBrief, unitPlan } from "../../__tests__/judge-repo.ts";
import { basisA, briefA, briefB, planA, planB, fullA, fullB, ready, rec } from "../../__tests__/support.ts";
import type { Io } from "../../main.ts";
import { IDENTITY, MARKER, need, repos } from "../../collect/__tests__/repo.ts";
import type { Repo } from "../../collect/__tests__/repo.ts";
import { realLocal } from "../local.ts";
import type { Local } from "../local.ts";
import type { Row } from "../rows.ts";

export { MARKER, repos };
export type { Repo };

export const RECORD_FILE = "records/ST-99.json";
export { BRIEF_FILE };
const PLAN_TEXT = unitPlan();
/** The brief and the plan of the unit, as files. */
export const PAPERS = { [BRIEF_FILE]: unitBrief(), [PLAN_FILE]: PLAN_TEXT };
export const reasonLine = (reason: string): string => `gate: could not run (${reason})`;

/** A fake `Io` that collects what a command prints. */
export const capture = (): { readonly io: Io; readonly out: string[] } => {
  const out: string[] = [];
  return { out, io: { read: () => undefined, out: (line) => void out.push(line) } };
};

/** The real interface to the outside over the work tree of a repository (the environment of the process is only read). */
export const localOf = (repo: Repo): Local => realLocal(repo.dir, process.env);

/** A row that runs a script of node with the arguments the row gets after it (`--` ends the options of node, so that an argument such as `--record` is the script's own). */
export const row = (id: string, code = ""): Row => ({ id, argv: [process.execPath, "-e", code, "--"] });
export const OK: readonly Row[] = [row("one")];

/** Where the local records of this work tree are: what git prints for the path, resolved against the work tree. */
export const placeOf = (repo: Repo): string => path.resolve(repo.dir, repo.git("rev-parse", "--git-path", "kaninabe/local-pass"));

/** The key of a tree, made here without the code under test: the sha256 of the recursive listing, with the object ids of `records/` zeroed. */
export const expectedKey = (repo: Repo, head: string): string => {
  const listing = repo.git("ls-tree", "-r", "-z", "--full-tree", head);
  const entries = listing.split("\0").filter((entry) => entry !== "");
  const text = entries
    .map((entry) => {
      const [meta, name] = entry.split("\t");
      const [mode, type, object] = need(meta).split(" ");
      return `${need(mode)} ${need(type)} ${need(name).startsWith("records/") ? "0".repeat(40) : need(object)}\t${name}\0`;
    })
    .join("");
  return createHash("sha256").update(text).digest("hex");
};

/** A `bindings.yaml` that holds only an `identity` block: the identity of the git environment of the test repositories, and two refused keys. */
export const IDENTITY_TEXT = [
  "identity:",
  `  author_name: "${IDENTITY.name}"`,
  `  author_email: "${IDENTITY.email}"`,
  `  committer_name: "${IDENTITY.name}"`,
  `  committer_email: "${IDENTITY.email}"`,
  "  refused_keys: [co-authored-by, refused-key]",
  "",
].join("\n");

/** The list of AI tool config the base holds: `local-pass check` reads it from the merge base (ST-114). */
export const LIST_PATH = "tools/gate/ai-tool-config.tsv";
export const LIST_TEXT = "**/AGENTS.md\tinstructions that an agent reads\ntools/gate/ai-tool-config.tsv\tthis list\n";

export const BASE_FILES = { ".gitignore": ".build/\n", "base.txt": "b\n", "bindings.yaml": IDENTITY_TEXT, [LIST_PATH]: LIST_TEXT };

/** The history of a PR for the record gate: base, the basis commit (brief, record with the brief rounds, a test), one implementation commit. */
export interface Pr {
  readonly base: string;
  readonly c1: string;
  readonly c2: string;
}
const hashOf = (text: string): string => createHash("sha256").update(text).digest("hex");
export const briefHash = hashOf(unitBrief());
export const planHash = hashOf(PLAN_TEXT);
export const recordText = (rounds: readonly Record<string, unknown>[], header: Record<string, unknown> = {}): string => JSON.stringify(rec(rounds, header));
export const BRIEF_ROUNDS = [briefA(briefHash), briefB(briefHash), planA(planHash, undefined, briefHash), planB(planHash, undefined, briefHash)];

export const greenPr = (repo: Repo): Pr => {
  const base = repo.commit(BASE_FILES, "base");
  const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", ...PAPERS, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
  const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "implementation");
  return { base, c1, c2 };
};

/** The two record-only commits of a PR that holds its evidence: first what the maker checked on each commit, then the rounds of the internal reviewer. */
export const addReadyRounds = (repo: Repo, pr: Pr): string => {
  const held = { ready: [...ready(pr.c1), ...ready(pr.c2)] };
  repo.commit({ [RECORD_FILE]: recordText(BRIEF_ROUNDS, held) }, "record: evidence");
  return repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2)], held) }, "record: internal full round");
};

/** The record-only commit that adds the internal reviewer's basis round and the clear full round on the reviewed point. */
export const addInternalRound = (repo: Repo, pr: Pr): string =>
  repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2)]) }, "record: internal full round");

/** The record-only commit that adds the external reviewer's rounds. */
export const addExternalRounds = (repo: Repo, pr: Pr, answerBase = 100): string =>
  repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), fullB(pr.c2, answerBase)]) }, "record: external rounds");

