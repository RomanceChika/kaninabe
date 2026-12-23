import { exitOf } from "./exit.ts";
import type { Source } from "./draft.ts";
import { draftOf } from "./draft.ts";
import { issuesOf, numbers, whyNotListed } from "./issues.ts";
import type { Draft, Issue, Issues, Ports, Scan, Scanned, Sent } from "./ports.ts";
import type { Row } from "./rows.ts";
import { viewOf } from "./rows.ts";
import { readTable } from "./table.ts";

export type Mode = "dry-run" | "send";

export interface SyncArgs {
  readonly stage: number;
  readonly mode: Mode;
  readonly source: Source;
}

/** What became of a row: done, red (the row has two issues or more), or not done (the run could not do it). */
type Step = "done" | "finding" | "failed";

type Decision = { readonly kind: "duplicate" | "closed" | "create" } | { readonly kind: "update"; readonly number: number };

const decide = (found: readonly Issue[]): Decision => {
  const [only] = found;
  if (only === undefined) return { kind: "create" };
  if (found.length > 1) return { kind: "duplicate" };
  return only.state === "closed" ? { kind: "closed" } : { kind: "update", number: only.number };
};

/** The title first, then the body; the first thing that is not a pass is the answer (a match is never turned into a pass). */
const scanDraft = async (scan: Scan, draft: Draft): Promise<Scanned> => {
  const title = await scan(draft.title);
  return title === "pass" ? scan(draft.body) : title;
};

const sendTo = (issues: Issues, decision: Decision, draft: Draft): Promise<Sent> =>
  decision.kind === "update" ? issues.update(decision.number, draft) : issues.create(draft);

const planLine = (row: Row, decision: Decision, draft: Draft): string =>
  decision.kind === "update" ? `plan update ${row.id} #${String(decision.number)} title: ${draft.title}` : `plan create ${row.id} title: ${draft.title}`;

const deliver = async (ports: Ports, row: Row, decision: Decision, draft: Draft): Promise<Step> => {
  const sent = await sendTo(ports.issues, decision, draft);
  if (sent !== "ok") {
    ports.out(`send-failed ${row.id}: ${sent}`);
    return "failed";
  }
  ports.out(`sent ${decision.kind} ${row.id}`);
  return "done";
};

const syncRow = async (ports: Ports, args: SyncArgs, found: readonly Issue[], row: Row): Promise<Step> => {
  const brief = ports.files.read(`docs/handoffs/${row.id}.md`);
  const decision = decide(found);
  if (decision.kind === "duplicate") ports.out(`issue-duplicate ${row.id}: ${numbers(found)} (nothing is sent for this row)`);
  if (brief.status === "failed") {
    ports.out(`brief-unreadable ${row.id}`);
    return "failed";
  }
  if (decision.kind === "duplicate") return "finding";
  if (decision.kind === "closed") {
    ports.out(`skip ${row.id}: ${numbers(found)} is closed`);
    return "done";
  }
  const draft = draftOf(row, brief.status === "found" ? brief.text : undefined, args.source);
  const scanned = await scanDraft(ports.scan, draft);
  if (scanned !== "pass") {
    ports.out(`scan-${scanned} ${row.id}`);
    return "failed";
  }
  if (args.mode === "dry-run") {
    ports.out(planLine(row, decision, draft));
    return "done";
  }
  return deliver(ports, row, decision, draft);
};

/** `tickets sync`: one issue for each row to look at, planned (dry-run) or sent. The rows go one after another; a row that cannot be done does not stop the rest. */
export const sync = async (ports: Ports, args: SyncArgs): Promise<number> => {
  const table = readTable(ports.files);
  if (table.status === "unreadable") {
    ports.err(`tickets: ${table.reason}`);
    return 2;
  }
  const listing = await ports.issues.list();
  if (listing.status !== "ok") {
    ports.err(`tickets: ${whyNotListed(listing)}`);
    return 2;
  }
  const view = viewOf(table.table, args.stage);
  const steps: Step[] = [];
  for (const row of view.rows) steps.push(await syncRow(ports, args, issuesOf(listing.issues, row.id), row));
  ports.out(`対象外(後の stage) ${String(view.later)}`);
  return exitOf({ findings: steps.filter((s) => s === "finding").length, failures: steps.filter((s) => s === "failed").length });
};
