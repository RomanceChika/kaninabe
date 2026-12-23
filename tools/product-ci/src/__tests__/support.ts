import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach } from "vitest";
import { disk } from "../io.ts";
import { main } from "../main.ts";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A new folder for one test. */
export const temporary = (): string => {
  const folder = realpathSync(mkdtempSync(path.join(tmpdir(), "product-ci-")));
  folders.push(folder);
  return folder;
};

/** A fixture product, kept under `fixtures/`. */
export const fixture = (name: string): string => fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));

/** A new folder with these files (a path from the folder, and the exact bytes). */
export const tree = (files: Readonly<Record<string, string | Uint8Array>>): string => {
  const folder = temporary();
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(folder, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return folder;
};

/** A new folder that holds a copy of a fixture product. */
export const copyOf = (name: string): string => {
  const folder = temporary();
  cpSync(fixture(name), folder, { recursive: true });
  return folder;
};

/** A `product.md` whose front matter has these lines (written as they are). */
export const productMd = (...lines: string[]): string => ["---", "doc_type: product_roots", ...lines, "---", ""].join("\n");

/** The lines of a readable `roots`, for a test that changes one of them. */
export const rootLines = (changes: Readonly<Record<string, string | undefined>> = {}): string[] => {
  const roots: Record<string, string | undefined> = {
    specs: "docs/specs",
    book: "docs/book",
    generated: "app/src/domain/generated",
    migrations: "supabase/migrations",
    app: "app",
    ...changes,
  };
  return ["roots:", ...Object.entries(roots).filter((entry): entry is [string, string] => entry[1] !== undefined).map(([name, value]) => `  ${name}: ${value}`)];
};

export interface Run {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** Runs `main` on the real disk. */
export const run = (...argv: string[]): Run => {
  let out = "";
  let err = "";
  const code = main(argv, { ...disk, out: (text) => void (out += text), err: (text) => void (err += text) });
  return { code, out, err };
};
