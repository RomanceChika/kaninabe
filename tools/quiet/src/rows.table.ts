import type { ParserKind } from "./parsers/types.ts";

/** A command the runner knows (brief ST-27, 4.2). `fixed` lists the options the extra arguments may not carry; `extra: "none"` means the row takes no extra argument at all. */
export interface Row {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly parser: ParserKind;
  readonly sideFile?: string;
  readonly fixed?: readonly string[];
  readonly extra?: "none";
}

export const rows: readonly Row[] = [
  {
    name: "v3:test",
    command: "npx",
    args: ["vitest", "run", "-c", "vitest.v3.config.mts", "--coverage", "--reporter=default", "--reporter=json", "--outputFile.json=.build/logs/v3-test.json"],
    parser: "vitest-json",
    sideFile: ".build/logs/v3-test.json",
    fixed: ["--reporter", "--outputFile", "--output-file", "--root", "-r", "--config", "-c"],
  },
  {
    name: "v3:db",
    command: "npx",
    args: ["vitest", "run", "-c", "vitest.v3.config.mts", "--mode", "db", "--reporter=default", "--reporter=json", "--outputFile.json=.build/logs/v3-db.json"],
    parser: "vitest-json",
    sideFile: ".build/logs/v3-db.json",
    fixed: ["--reporter", "--outputFile", "--output-file", "--root", "-r", "--config", "-c", "--mode"],
  },
  { name: "v3:typecheck", command: "npx", args: ["tsc", "-b"], parser: "tsc" },
  { name: "v3:arch", command: "node", args: ["tools/arch/src/cli.ts", "check"], parser: "lines" },
  {
    name: "v3:lint",
    command: "npx",
    args: ["eslint", "--no-inline-config", "--max-warnings", "0", "-c", "tools/arch/src/eslint.config.mjs", "tools", "compiler", "packages", "conformance"],
    parser: "tail",
    extra: "none",
  },
  { name: "legacy:test", command: "npm", args: ["run", "test:spec-tools"], parser: "tail" },
  { name: "legacy:typecheck", command: "npm", args: ["run", "typecheck:spec-tools"], parser: "tsc" },
  { name: "legacy:lint", command: "npm", args: ["run", "lint:spec-tools"], parser: "tail" },
  { name: "legacy:verify", command: "npm", args: ["run", "verify"], parser: "tail" },
  { name: "install", command: "npm", args: ["ci"], parser: "tail" },
];
