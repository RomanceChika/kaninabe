import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach } from "vitest";
import { main } from "../main.ts";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A new folder for the lists of one test. */
export const temporary = (): string => {
  const folder = realpathSync(mkdtempSync(path.join(tmpdir(), "coverage-")));
  folders.push(folder);
  return folder;
};

/** A list file with these exact bytes (the text is written as it is), by the name `name`. */
export const write = (folder: string, name: string, text: string | Uint8Array): string => {
  const file = path.join(folder, name);
  writeFileSync(file, text);
  return file;
};

export const directory = (folder: string, name: string): string => {
  const file = path.join(folder, name);
  mkdirSync(file);
  return file;
};

/** A list kept under `lists/`. */
export const listed = (name: string): string => fileURLToPath(new URL(`lists/${name}`, import.meta.url));

export interface Run {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** Runs `main` on two list files, reading them from disk. */
export const run = (...argv: string[]): Run => {
  let out = "";
  let err = "";
  const code = main(argv, {
    read: (file) => readFileSync(file, "utf8"),
    out: (text) => void (out += text),
    err: (text) => void (err += text),
  });
  return { code, out, err };
};
