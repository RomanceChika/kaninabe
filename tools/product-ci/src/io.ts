import { lstatSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

/** What a path of a product is: a plain file that is where it says, nothing there, or anything else (a folder, a link, a file reached through a link, a path that cannot be looked at). */
export type FileState = "file" | "missing" | "other";

/** The files of a product, by the product root and a path from it. */
export interface Files {
  /** The bytes of a file; it throws when they cannot be read. */
  read(root: string, relative: string): Uint8Array;
  state(root: string, relative: string): FileState;
}

/** What `main` does to the outside world: the files, and the two streams. */
export interface Io extends Files {
  out(text: string): void;
  err(text: string): void;
}

const ABSENT = new Set(["ENOENT", "ENOTDIR"]);

/** Whether a folder on the way to a path (under the root, not the root itself) is a link, even one that leads nowhere. */
const linkOnTheWay = (root: string, relative: string): boolean => {
  const parts = relative.split("/").slice(0, -1);
  return parts.some((_, index) => {
    try {
      return lstatSync(path.join(root, ...parts.slice(0, index + 1))).isSymbolicLink();
    } catch {
      return false;
    }
  });
};

/** The files on the disk. A file is `file` only when it is a plain file and its real path is the path under the real root: a link in the file or in a folder on the way makes it `other`. */
export const disk: Files = {
  read: (root, relative) => readFileSync(path.join(root, relative)),
  state: (root, relative) => {
    const file = path.join(root, relative);
    try {
      if (!lstatSync(file).isFile()) return "other";
      return realpathSync(file) === path.join(realpathSync(root), relative) ? "file" : "other";
    } catch (error) {
      return ABSENT.has(String(Reflect.get(Object(error), "code"))) && !linkOnTheWay(root, relative) ? "missing" : "other";
    }
  },
};
