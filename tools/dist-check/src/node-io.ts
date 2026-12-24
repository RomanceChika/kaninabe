import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { linkFinding } from "./judge.ts";
import type { Io, Outcome } from "./main.ts";
import { Stop } from "./stop.ts";

/** How long one route may run. A route that is not over by then gives no verdict. */
export const ROUTE_SECONDS = 30;

/** The repository that this program is in: no folder of it is given to a route. */
const REPOSITORY = realpathSync(fileURLToPath(new URL("../../../", import.meta.url)));

const isInside = (folder: string, file: string): boolean => {
  const relative = path.relative(folder, file);
  return relative !== ".." && !relative.startsWith("../") && !path.isAbsolute(relative);
};

/** The place that a link of the tree points to, when it is a place of the tree; `undefined` for a link that dangles or points to the tree itself or out of it. */
const insideTarget = (root: string, source: string): string | undefined => {
  let real = "";
  try {
    real = realpathSync(source);
  } catch {
    // the link dangles: `real` stays empty
  }
  return real === "" || real === root || !isInside(root, real) ? undefined : real;
};

/** Looks at the tree (files, folders and links that point to a file of the tree), copies it to `to` when `to` is given, and gives the links that do not point to a file of the tree (a link that dangles, or one to the tree itself or out of it), which are not copied. It stops at a file that is neither a file, a folder nor a link: such a tree cannot be held to itself. */
const walkTree = (root: string, from: string, to: string | undefined, outside: string[]): void => {
  if (to !== undefined) mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = to === undefined ? undefined : path.join(to, entry.name);
    if (entry.isSymbolicLink()) {
      const real = insideTarget(root, source);
      if (real === undefined) outside.push(path.relative(root, source));
      else if (target !== undefined) symlinkSync(path.relative(path.dirname(source), real), target); // the same place in the copy, relative to the link
    } else if (entry.isDirectory()) {
      walkTree(root, source, target, outside);
    } else if (entry.isFile()) {
      if (target !== undefined) copyFileSync(source, target);
    } else {
      throw new Stop(`the tree has a file that is neither a file, a folder nor a link: ${path.relative(root, source)}`);
    }
  }
};

/** The folder for the copies: the temporary folder of the machine, as a real path. It stops when that folder is inside this repository, because a route would then find the modules of the repository above its copy. */
const copyFolder = (): string => {
  const folder = realpathSync(tmpdir());
  if (folder === REPOSITORY || isInside(REPOSITORY, folder)) {
    throw new Stop("the folder for the copies (TMPDIR) is inside this repository, so a route could find the modules of the repository above its copy: set TMPDIR to a folder outside it");
  }
  return folder;
};

/** The file that `bin` is in the copy (the real path of `root/bin`), when that is a file inside the copy; `undefined` when `bin` leaves the copy (by `..`, an absolute path or a link), is a folder or is not there. */
const binFile = (root: string, bin: string): string | undefined => {
  try {
    const real = realpathSync(path.resolve(root, bin));
    return isInside(root, real) && statSync(real).isFile() ? real : undefined;
  } catch {
    return undefined; // not there
  }
};

/** What a route is given as its environment, and nothing else: `PATH`, which holds only the folder of the node that runs it (what it takes to start `node` again), and a `HOME` and a `TMPDIR` that are folders next to the copy, in its holder, so that what the route or its processes keep in the home folder or the temporary folder is lost with the holder and is not left in those of the machine. No `NODE_PATH`: a module is found from the copy. */
const environment = (holder: string): Record<string, string> => ({
  PATH: path.dirname(process.execPath),
  HOME: path.join(holder, "home"),
  TMPDIR: path.join(holder, "tmp"),
});

/** Starts `node <bin> <command>` on a copy of the tree (made for this route outside this repository, in a holder that also holds its `HOME` and `TMPDIR`, and removed after it, whatever the route did), with the copy as its working folder, with standard input closed, and with the small environment above: it is an ordinary program, with no permission model, so what it writes is lost with the copy and it changes neither the tree nor what the next route sees, and a file that it finds only outside the copy is not found by a relative path. A route that does not end in time is killed with SIGKILL, which it cannot ignore. It does not start the route when its bin is not a file inside the copy (it gives `not-started`). It stops (`Stop`) when the tree has a link that does not point into it (`main` gives that as a finding, and starts no route on such a tree). */
export const runRoute = (tree: string, bin: string, command: string, seconds: number): Outcome => {
  const source = realpathSync(tree);
  const holder = realpathSync(mkdtempSync(path.join(copyFolder(), "dist-check-")));
  try {
    const root = path.join(holder, "tree");
    const outside: string[] = [];
    walkTree(source, source, root, outside);
    const [link] = outside;
    if (link !== undefined) throw new Stop(linkFinding(link)); // `main` does not start a route on such a tree
    mkdirSync(path.join(holder, "home"));
    mkdirSync(path.join(holder, "tmp"));
    const entry = binFile(root, bin);
    if (entry === undefined) return { kind: "not-started", why: `its bin ${bin} is not a file of the tree` }; // nothing is started from where the bin points to, if that is not a file of the copy
    const child = spawnSync(process.execPath, [entry, command], {
      cwd: root,
      env: environment(holder),
      stdio: ["ignore", "ignore", "pipe"],
      encoding: "utf8",
      timeout: seconds * 1000,
      killSignal: "SIGKILL",
      maxBuffer: Infinity, // a route that exits with 0 is not red because it wrote a lot to the standard error
    });
    if (child.error !== undefined && Reflect.get(child.error, "code") === "ETIMEDOUT") return { kind: "timeout" };
    return { kind: "done", code: child.status, stderr: String(child.stderr) }; // "null" when the process did not start
  } finally {
    rmSync(holder, { recursive: true, force: true });
  }
};

/** The real `Io`: files from disk, routes as processes, the two streams. */
export const nodeIo = (seconds: number = ROUTE_SECONDS): Io => ({
  read: (file) => readFileSync(file, "utf8"),
  has: (tree, relative) => existsSync(path.join(tree, relative)),
  inspect: (tree) => {
    const source = realpathSync(tree);
    const outside: string[] = [];
    walkTree(source, source, undefined, outside);
    return outside;
  },
  run: (tree, bin, command) => runRoute(tree, bin, command, seconds),
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});
