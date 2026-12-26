import { z } from "zod";
import { linesOf, tailItem } from "./text.ts";
import type { Item, Parsed, ParserInput } from "./types.ts";

const MESSAGE_LINES = 8;
const COVERAGE_FAILURE = /ERROR: Coverage for /;

const reportSchema = z.object({
  numPassedTests: z.number(),
  numFailedTests: z.number(),
  numPendingTestSuites: z.number(),
  testResults: z.array(
    z.object({
      name: z.string(),
      status: z.string(),
      message: z.string(),
      assertionResults: z.array(z.object({ fullName: z.string(), status: z.string(), failureMessages: z.array(z.string()) })),
    }),
  ),
});

type Report = z.infer<typeof reportSchema>;
type Spec = Report["testResults"][number];

const readReport = (sideText: string | undefined): Report | undefined => {
  if (sideText === undefined) return undefined;
  try {
    const parsed = reportSchema.safeParse(JSON.parse(sideText));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

/** The root followed by `/` is removed wherever it occurs; a path outside the root stays as it is. */
const relative = (root: string, text: string): string => text.replaceAll(`${root}/`, "");

const messageLines = (root: string, messages: readonly string[]): string[] =>
  messages
    .flatMap((m) => m.split("\n"))
    .slice(0, MESSAGE_LINES)
    .map((l) => relative(root, l));

const failedTests = (root: string, spec: Spec): Item[] =>
  spec.assertionResults
    .filter((t) => t.status === "failed")
    .map((t) => ({ head: `${relative(root, spec.name)}: ${t.fullName}`, lines: messageLines(root, t.failureMessages) }));

const failedFile = (root: string, spec: Spec): Item[] =>
  spec.status === "failed" && !spec.assertionResults.some((t) => t.status === "failed")
    ? [{ head: relative(root, spec.name), lines: messageLines(root, [spec.message]) }]
    : [];

const coverageFailures = (capture: string): Item[] => linesOf(capture).filter((l) => COVERAGE_FAILURE.test(l)).map((head) => ({ head, lines: [] }));

const failures = (root: string, report: Report): Item[] => [
  ...report.testResults.flatMap((s) => failedTests(root, s)),
  ...report.testResults.flatMap((s) => failedFile(root, s)),
];

const itemsOf = ({ capture, root }: ParserInput, report: Report): Item[] => {
  const found = [...failures(root, report), ...coverageFailures(capture)];
  return found.length === 0 ? [tailItem("output", capture)] : found;
};

/** The two statuses of a test that ran to its end. Every other one, also one that this tool does not know, is a test that did not. */
const RAN: readonly string[] = ["passed", "failed"];

const notRun = (root: string, spec: Spec): Item[] =>
  spec.assertionResults.filter((t) => !RAN.includes(t.status)).map((t) => ({ head: `${relative(root, spec.name)}: ${t.fullName}`, lines: [`did not run (${t.status})`] }));

const noTest = (root: string, spec: Spec): Item[] =>
  spec.status !== "failed" && spec.assertionResults.length === 0 ? [{ head: relative(root, spec.name), lines: ["holds no test"] }] : [];

/** What keeps a run whose command exited 0 from being green: a failure, a test that did not run, a file or a group without a test, or no passed test at all. */
const objections = (root: string, report: Report): Item[] => [
  ...failures(root, report),
  ...report.testResults.flatMap((s) => notRun(root, s)),
  ...report.testResults.flatMap((s) => noTest(root, s)),
  ...(report.numPendingTestSuites > 0 ? [{ head: `${report.numPendingTestSuites} group(s) of tests did not run`, lines: [] }] : []),
  ...(report.numPassedTests === 0 ? [{ head: "no test passed", lines: [] }] : []),
];

/** Counts and failures come from the JSON report the command wrote, never from the text on the screen. */
export const parseVitestJson = (input: ParserInput): Parsed => {
  const report = readReport(input.sideText);
  if (report === undefined) return { green: false, summary: [], items: [tailItem("report not readable", input.capture)] };
  const items = input.exitCode === 0 ? objections(input.root, report) : itemsOf(input, report);
  return { green: items.length === 0, summary: [`${report.numPassedTests} passed`, `${report.numFailedTests} failed`], items };
};
