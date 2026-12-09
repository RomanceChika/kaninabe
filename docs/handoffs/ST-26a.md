# Brief ST-26a: the local pass, part 1: the local run

Version 14 (the internal review of version 13: 1 point, taken: a parenthesis that was not true in every case is removed. Version 13: the internal review of version 12: 1 point, taken: the sentence on what the three readings give is cut down to what holds in every order. Version 12: the internal review of version 11: 2 points, taken: the sentence on what the three readings give says exactly that much (a check is placed before or after a run at its reading of the lock); the third way a record changes has its case. Version 11: the internal review of version 10: 2 points, taken: `check` reads the record, the lock and the record again, which places a check before or after a run at its reading of the lock; the documents name the third way a lock is left. Version 10: the external review of version 9: 1 point, taken: an earlier record is not used while the lock is there or after its removal failed: `check` stops on the lock, a failed removal keeps the lock, and the recovery removes the records with the lock. Version 9: the internal review of version 8: 1 point, taken: a lock left by a failed removal has the same remedy. Version 8: the internal review of version 7: 3 points, taken: every interruption leaves the lock and it is removed only when no run is going; a stop at the lock itself removes nothing; where the real `lock` is tested. Version 7: the external reviewer's point on the first implementation, taken: two runs in one work tree are held apart by a lock, with the reason `running`. Version 6: the internal review of version 5: 1 point, taken: the six usage assertions keep their own reason. Version 5: the internal review of version 4: 1 point, taken: the reason of every red case that waits for what this PR builds. Version 4: the internal review of version 3: 1 point, taken: a user of an export may be a file of the base. Version 3: the internal review of version 2: 3 points, all taken: the tests' support file, the cases of the command line without `run` or `check`, what counts as a user of an export. Version 2: the internal review of version 1: 5 points, all taken: the test of the real interface without `read`, the rule on exports, `guarded` and `gitOutcome`, the record's type, the command line's test file. Version 1: cut from the brief of the whole local pass, whose text was cleared by both reviewers: its implementation came to more changed lines than one PR may hold, so the unit is built by two PRs, this one first. Sections 1 to 10 below are that text unchanged, except the unit's id in the names of the brief and the record; section 0 is new and says what this PR builds of it).

Cast: default

## 0. The cut: what this PR builds

The local pass is built by two PRs. **ST-26a (this PR)** builds the command `gate local-pass run`. **ST-26b**, after this one is on `dev`, builds the command `gate local-pass check`, the call of it in the pre-push hook, and the documents. Sections 1 to 10 describe the whole. Where this section and a later section differ, this section wins; whatever this section does not name is built as the later sections say.

**Built here:**

- 4.1, the `run` half only. In this PR the second usage line is `       gate local-pass run <base>` (seven spaces, as in 4.1), and `check` is "another word": `gate local-pass check ...` prints the usage and ends with 2. The six usage assertions of 4.1 change to expect the first line and this second line; ST-26b changes them again.
- 4.2 (the list), 4.3 (the interface to the outside) without the method `read`, 4.4 (`run`, every step), and of 4.5: the key, the place, the content, writing the record and removing it. Reading the record and its strict schema belong to ST-26b.
- Of the reasons table in 4.7: `noHead`, `submodule`, `unclean`, `changed`, `gitDir`, `logWrite`, `running`, with their case in the meta-test. The lock of step 5 in 4.4 and the method `lock` of 4.3 are built here; the sentence of 4.9 on a lock that is left comes with the documents in ST-26b, and the PR text of this PR says the same (where the folder of the lock and the records is, and that it is removed whole by hand after an interrupted run or a failed removal, only when no run of that work tree is still going). The reading of the lock by `check` (4.7 step 2) comes with ST-26b. `otherGitDir` and `otherWorkTree` belong to ST-26b.
- Of the tests in 4.10: the list against the workflow, the cases of the clean readings, of the key, of the real interface, of the command line of `run`, of the reasons built here, and every case of the item **`run`**. The item **`check`**, the walks of 4.7, the cases of `pushRules` and the literal `facts.json` belong to ST-26b.
- What `run` needs of the code that exists (4.3, 4.4): `collect/sys.ts` exports the environment function and `gitOutcome`, and `realSys` uses both; `collect/facts.ts` exports `pathReader`; `collect/checkout.ts` exports `topLevel`; `guarded` moves from `main.ts` into `commands.ts` as an export, unchanged (`run` uses it, and `main` imports `run`). The export of `isCommit` from `collect/history.ts` comes with ST-26b.
- In this PR `LocalRecord` is a plain interface of the four keys of 4.5; ST-26b replaces it by the type of the strict schema.
- `local.test.ts` checks `replace`, `remove` and `lock` (created: true; already there: false; the place of its folder is a file: throws) by reading the files with `node:fs` and has no case of `read`; ST-26b adds the case of `read`.
- `command-line.test.ts` has, in this PR: the usage text with this PR's second line, the wrong forms of `run`, the forms without a word and with another word, one case `local-pass check <40 hex> /a /b` that prints the usage, the case without the interface, the case that `run` reaches the command, and the case that an unknown command and a missing file print both usage lines.
- The support files of the tests (inside `__tests__/`) are cut by the implementer (section 7): this PR holds what a test file of this PR calls, and what those functions need; a function that only cases of ST-26b call comes with ST-26b.

**Not built here (ST-26b):** 4.6 whole (the split of the facts, `chainFactsOf`, `pushRules`), 4.7 whole, 4.8 whole (the hook and its tests: `.githooks/pre-push` and `tests/push-gate/**` are not changed by this PR), 4.9 whole (no document is changed by this PR).

**Rules of the cut:**

- An export of an implementation file, and a method of `Local`, needs a user in another file of this PR or of the base (a test file counts; a use inside its own file does not); what only `check` uses (`Local.read`, the reading of the record, `isCommit`, `chainFactsOf`, `pushRules`) comes with ST-26b.
- The coverage of the v3 tree is complete in this PR by itself.
- Section 2's list of paths, for this PR: `tools/gate/**`, `docs/handoffs/ST-26a.md`, `records/ST-26a.json`. The file table of section 3, for this PR: its rows without `check.ts`, without the row of 4.6, without the hook's two rows and without the documents' row; `collect/facts.ts` is changed only for the export of `pathReader`.
- Section 6 (done when), for this PR: point 2 is "the whole list of 4.2 is green on the final head by `gate local-pass run` itself, and its output is quoted in the PR text"; point 3 names only the edits of 4.1; point 4's reasons are "a module of `local-pass/` or an export named by this brief does not exist yet" and "an existing usage assertion expects the two lines", and a case of a new test file that is red because something this PR builds is not there yet (the dispatch of `local-pass` in `main.ts` and `cli.ts`, the second usage line) counts under the first of them; the six usage assertions of 4.1 count under the second; points 1, 5 and 6 as written.
- Section 10, for this PR: the basis commit holds the brief, the record, the new tests built here and the six usage assertions. The hook of this PR's branch is today's hook: `check` does not run at this PR's pushes; the list is still run once before the push, by `run` itself.
- The record of this PR may carry the brief rounds of the text of the whole local pass (they are history of the same text) before the rounds on this brief; the last brief round of each reviewer is on this brief.
- Size: this cut was measured on a finished implementation of the whole at about 1,300 counted lines for this PR. If `gate judge` reports `size` for this PR, stop and report (section 9); do not cut tests to fit.

## 1. Goal

Two rules are about the moment of a push, and no check on the server can see them: a head is pushed only when the local run was green on it; nothing is pushed before the internal reviewer's full round has no finding on it. This unit gives the pushing side a guard against forgetting both:

- `gate local-pass run <base>` runs one fixed list of checks on a clean work tree and, when all are green, leaves a **local record** inside the git directory, keyed by the head's tree.
- `gate local-pass check <head> <git dir> <work tree>` refuses a head that has no such record, and a head whose review record is not ready for a push; `<git dir>` and `<work tree>` are the hook's own readings of the git directory and of the top level of the work tree (4.7 step 0).
- The pre-push hook calls `check` before anything that needs the network.

It is **not** a binding check: the hook can be skipped and the local record can be written by hand. What binds is the required checks on the pull request. The documents say so (4.9); the commands' outputs do not.

## 2. Depends on, and relation to what exists today

- Base: the head of `dev`, which holds the record gates, both collecting units and the protected workflow that runs `gate judge`. This PR is judged by `gate judge` with its record file `records/ST-26a.json` (kind `stopper`, unit `ST-26a`, no `place`).
- Used as built: the interface to git of the collecting units (`tools/gate/src/collect/sys.ts`, `git.ts`), `history` (`collect/history.ts`), the reasons (`collect/reasons.ts`) with their meta-test, `changedPaths` (`collect/facts.ts`), the record gate's rules (`review-record.ts`, `chain.ts`). Adding an `export` to something that exists is allowed; a change of what an existing command prints or returns is not (section 9), except the usage of 4.1.
- **Refactored without changing any behaviour** (4.6): the facts type of the record gates is split into chain facts and PR identity; the collecting unit builds the chain facts by one exported function. The proof is that every existing test and every fixture folder of `tools/gate` passes **unchanged** (no existing test file is edited for this refactoring; new cases go into new files). The only edits of existing test files in this PR are the ones 4.1 and 4.8 name.
- Every path of this PR is one that a PR of kind `stopper` may change: `tools/gate/**`, `.githooks/pre-push`, `tests/push-gate/**`, `AGENTS.md`, `docs/known-gaps.md`, `docs/rules/**`, `docs/handoffs/ST-26a.md`, `records/ST-26a.json`.
- Not changed: every workflow file, `scripts/**`, `package.json`, the quiet runner, `tools/arch/**`.
- Another unit (the casts unit) will change `review-record.ts` after this one. Nothing of it is anticipated here.

## 3. Where every file goes

| path | content | commit |
|---|---|---|
| `docs/handoffs/ST-26a.md` | this brief, byte for byte | basis |
| `records/ST-26a.json` | the record | basis, then record-only commits |
| `tools/gate/src/local-pass/__tests__/*.test.ts` and their support files (inside `__tests__/`: elsewhere under `src/` a file is an implementation path) | the tests of 4.10 | basis |
| the six usage assertions of 4.1, in their five existing test files | the two usage lines | basis |
| `tests/push-gate/push-gate-wiring.test.mjs` (4.8) | the `node` stand-in and the hook's new cases | basis |
| `AGENTS.md`, `docs/rules/process/common/development-flow.md`, `docs/known-gaps.md` | the texts of 4.9 (documents are basis paths) | basis |
| `tools/gate/src/local-pass/rows.ts` | the list (4.2) | implementation |
| `tools/gate/src/local-pass/local.ts` | the interface to the outside and its real form (4.3) | implementation |
| `tools/gate/src/local-pass/clean.ts` | the readings of a clean work tree (4.4) | implementation |
| `tools/gate/src/local-pass/key.ts`, `local-record.ts` | the key and the local record (4.5) | implementation |
| `tools/gate/src/local-pass/run.ts`, `check.ts`, `reasons.ts` | the two commands (4.4, 4.7) and their reasons | implementation |
| `tools/gate/src/facts.ts`, `chain.ts`, `review-record.ts`, `collect/facts.ts` | the refactoring of 4.6 and the function `pushRules` | implementation |
| `tools/gate/src/collect/sys.ts`, `checkout.ts`, `history.ts` | the exports of 4.3, 4.4 and 4.7 | implementation |
| `tools/gate/src/main.ts`, `cli.ts` | the dispatch of 4.1 | implementation |
| `.githooks/pre-push` | the one call (4.8) | implementation |

File names inside `local-pass/` may be cut differently; the exported names this brief uses stay. Nothing needs registering for the new folder (the TypeScript project, the test runner, the coverage and the tree table already cover `tools/gate/src/**`).

## 4. What is built

### 4.1 The command line

`gate local-pass run <base>`: exactly three arguments. `gate local-pass check <head> <git dir> <work tree>`: exactly five; `<git dir>` and `<work tree>` are absolute paths. `<base>` and `<head>` are 40 lowercase hex. Anything else under `local-pass` (another word, a missing or extra argument, a value that is not 40 lowercase hex, a `<git dir>` or a `<work tree>` that does not start with `/`) prints the usage and ends with 2.

The usage becomes two lines, printed together wherever the one line is printed today:

```
usage: gate <freeze|pr-scope|review-record|collect|basis|judge> <input.json>
       gate local-pass <run <base>|check <head> <git dir> <work tree>>
```

The first line is today's line, unchanged. The two lines are printed by two calls of `io.out`. Six existing assertions compare the whole output with the one line (in `judge.test.ts`, `cli.test.ts`, `review-record.test.ts`, `basis.test.ts`, and two in `main.test.ts`): they change to expect both lines (`cli.test.ts`: two chunks, each ended by a line feed; in `judge.test.ts` and `review-record.test.ts` the assertion `Array(2).fill(<line>)` becomes `[<line 1>, <line 2>, <line 1>, <line 2>]`), in the basis commit, and nothing else in those files changes. `main` dispatches `local-pass` before its check of the argument count. `cli.ts` builds the real interface of 4.3 and hands it to `main` as a further optional argument; without it `local-pass` prints the usage (as `collect` does today without git).

Exit codes: 0 pass, 1 red or findings, 2 could not run (one line `gate: could not run (<reason>)`, through the existing `guarded`).

### 4.2 The list

`rows.ts` exports the list as data, `ROWS: readonly { id: string; argv: readonly string[] }[]`, in this order:

| id | argv |
|---|---|
| `tree` | `python3 arch/v3/module-tree-check.py` |
| `typecheck` | `npm run v3:typecheck` |
| `test` | `npm run v3:test` |
| `arch` | `npm run v3:arch` |
| `frozen` | `node tools/arch/src/cli.ts frozen` followed by paths (below) |
| `scripts` | `npm run test:bin` |

`run` and `check` take the list as an argument (the command line passes `ROWS`); the tests pass small lists of their own.

- **`frozen`** is the one row whose argv is completed at run time, and it is recognised by its id. Its paths are the paths of the whole PR (not the union of the commits' paths): `changedPaths(sys, pathReader(), mergeBase, head)`, with `pathReader` of `collect/facts.ts` exported for this. They are read once, in step 3 of `run` directly after `history`, so that a stop of that reading (its existing reasons) is a stop of `run` before any row starts. They are passed in calls of at most 1,000 paths, in the listing's order, each call appending to the row's log; the row is green when every call ended with status 0. With no path no call is made, the row's log is created empty (`emptyLog`), and the row is green.
- Every row runs, also after a red one (a stop, such as `logWrite` below, ends the rows).
- A row is started without a shell, with the root as working directory, the environment of the process plus `CI=true`, standard input `/dev/null`, and standard output and standard error both written to its log file `.build/logs/local-pass/<id>.log` (created anew for each run, its folder made when missing). Green means: started, and ended with status 0. Not started, ended by a signal, or any other status is red. A log that cannot be written is not a red row: `run` turns any throw of `start` and of `emptyLog` (4.3) into a stop, `the log of a row cannot be written` (a new reason, key `logWrite`); as every reason, the line holds nothing of the failure's own text and no path. "Cannot be written" means a failure the gate itself sees: making the folder, opening a log (anew or for appending), or creating the empty log of `frozen`; what a row writes into an opened log is not observed, and a failure there shows only through the row's status. The row whose log failed has no line and no later row starts; when the log cannot be opened for a later call of `frozen`, `run` stops before that call. The lines of the rows that ended before stay printed, the stop's line is the last one, and no `gate local-pass run:` line follows. No record exists for the key then (step 5).
- `run` prints one line per row when the row ends: `<id>: green` or `<id>: red, log .build/logs/local-pass/<id>.log`.

**The list cannot fall behind the CI job.** A test reads the real `.github/workflows/ci.yml` by lines. The job is the lines from the line that is exactly `  v3-tree:` up to, not including, the next line that starts with exactly two spaces followed by a character that is neither a space nor `#`, or the end of the file. Inside it, every line that starts with exactly six spaces and `- ` must be, after those eight characters, one of:

- `uses: actions/checkout@v4` or `uses: actions/setup-node@v4`, each exactly once;
- `run: npm ci --ignore-scripts`, exactly once;
- `run: <command>` where `<command>` is the argv, joined by single spaces, of a row of the list other than `frozen` and `scripts`; every such row has its line exactly once (a row of the list without its line is a failure, and so is a line without its row);
- `name: No changed path is of a frozen tree` or `name: The two contract-change inputs through the gate command line`, each exactly once.

Any other such line is a failure of the test. The test's function takes the workflow text and the list as arguments, so that the cases of 4.10 run it on changed texts. The content of the two named steps is not held by this test.

### 4.3 The interface to the outside

`local.ts` exports the interface `Local` and its real form `realLocal(root, env)`. Everything `local-pass` does outside the process goes through it; the tests of the commands pass the real form over throw-away repositories, and fakes only where a failure cannot be produced otherwise or where 4.10 marks a case as faked (4.10).

```ts
interface Local {
  /** The interface of the collecting units for the same root: neutral environment, fixed options. */
  readonly sys: Sys;
  /** A git call with the same environment as `sys.git` and the options `--no-replace-objects --no-optional-locks` only: the work tree's own attributes apply. */
  gitPlain(args: readonly string[], input?: Buffer): GitOutcome;
  /** Starts a row (4.2) and waits for it; `append` adds to the log instead of creating it anew. Throws when the log's folder cannot be made or the log cannot be opened (anew, or for appending); `not-started` is only a child that could not be started. */
  start(argv: readonly string[], log: string, append: boolean): { readonly kind: "done"; readonly status: number | null } | { readonly kind: "not-started" };
  /** Creates the log empty, making its folder when missing; throws for any failure. */
  emptyLog(log: string): void;
  /** The text of a file, undefined when it is not there; throws for any other failure. */
  read(file: string): string | undefined;
  /** Writes `text` to a new temporary file beside `file` and renames it onto `file`, making the folder when missing. */
  replace(file: string, text: string): void;
  /** Creates an empty file only if it is not there, making its folder when missing: true when it created the file, false when the file was already there; throws for any other failure. */
  lock(file: string): boolean;
  /** Removes a file; a file that is not there is no failure. */
  remove(file: string): void;
}
```

`realLocal(root, env)` builds `sys` by `realSys(root, GIT_OUTPUT_LIMIT, pathOf(env))`; `gitPlain` uses the same environment and limit as `realSys`: in `collect/sys.ts` the environment moves into an exported function that `realSys` uses (do not copy it). `start` uses `env` plus `CI=true`. The log path is relative to the root.

### 4.4 `run`

`run(base, rows, local, io)`. Steps, in this order; "stops" means could not run (exit 2) with the reason named:

1. **The checkout.** The root is the top level of a work tree and its git directory has no attributes file of its own: the existing proof of the collecting unit (`topLevel` in `collect/checkout.ts`, exported for this), with its reasons.
2. **The head.** `sys.git` `rev-parse --verify --end-of-options HEAD^{commit}`, through `gitAs` with the statuses 0 and 128 accepted (measured: 128 in a repository without a commit): status 128, or status 0 with an output that is not 40 lowercase hex and a line feed, stops, `the checkout has no commit`.
3. **The history.** `history(sys, base, head)`, with its stops and reasons (not a commit, shallow, several merge bases, no commit of the PR, more than 500, the chain); then the paths of the PR for the `frozen` row (4.2).
4. **No submodule.** `sys.git` `ls-tree -r -z --full-tree <head>` (the listing of 4.5, read once and kept for the key): an entry of mode `160000` stops, `the tree holds a submodule`.
5. **One run at a time, and the earlier record goes.** As soon as the key is known, and before anything is read of the work tree, in this order: (i) the lock file `<printed>/lock` (`<printed>` as in 4.5: one lock for the work tree, inside its git directory) is created by `local.lock`; when it is already there, stops, `another run holds the lock of this work tree` (a new reason, key `running`), and nothing else is touched; a failure stops, `the git directory cannot be read or written`. (ii) The record file of the head's key (4.5) is removed: a green record of an earlier run must not outlive a later run that stops, is red or is broken off. A failure stops, `the git directory cannot be read or written`. Once `local.lock` has returned true, however `run` ends (green, red, a stop of a later step including `logWrite`, a throw), it removes the lock file by `local.remove` as its last act, with two exceptions: a stop at (i) itself removes nothing, and a failure of (ii) leaves the lock in place (the earlier record may still be there, and the lock keeps `check` from using it). A failure of that removal, and only of that one, changes neither the output nor the exit code (the next run and every `check` then stop with `running`, until the recovery below). A process that ends by a signal (Ctrl-C and a killed tool call included) leaves the lock; the recovery, for every lock that is left, is by hand and only when no `run` of that work tree is still going: the folder `<printed>` is removed whole, the records in it together with the lock (4.9 says where), so that no earlier record outlives a run that did not end; then `run` is started again. So two runs never overlap in one work tree: their rows would write the same logs, and a run that ends red after another wrote its green record would leave that record. `check` holds the record it uses against the lock (4.7 step 2): it reads the record, then the lock, then the record again, and stops with `running` when the lock is there or the record changed in between. What that gives, and no more: `check` stops when a run holds the lock at (b) (between (i) and (ii) too, and after a removal that failed); a green record it passes on was there at (b), when no run held the work tree, or was written after (b) by a green run of the same key; a record it finds not there may have been there at (b) and been removed by a later run before (c), which can only make `check` red. (A stop at steps 1 to 4 happens before the key exists and leaves an earlier record as it is; such a record was written by a run on the same tree that passed those steps, and `check` makes its own readings of the history.)
6. **Clean** (below); otherwise stops, `the work tree holds changes, files that are not committed, or files hidden by an ignore rule that is not committed`.
7. **The rows** (4.2), each with its line.
8. **Clean again, same head**: step 6's readings and step 2's call again; a difference stops, `the run changed the work tree`. No record.
9. Every row green: the record is written (4.5; a failure stops, `the git directory cannot be read or written`), the last line is `gate local-pass run: green`, exit 0. Otherwise the last line is `gate local-pass run: red`, exit 1, and no record exists for the key (step 5).

**Clean** is all of these, in this order, the first failure deciding (they all give the one reason):

- a. `gitPlain` `status --porcelain -z --untracked-files=all` ends with status 0 and prints nothing.
- b. `sys.git` `ls-files -v -z` ends with status 0, its fields are well formed (`<letter> <path>`), and no field's first character is a lowercase letter or `S`.
- c. `gitPlain` `ls-files -o -i -z --exclude-standard` lists every file an ignore rule hides, each by itself (**without** `--directory`: measured, with that option git also lists an untracked folder that holds only hidden files, and `check-ignore` then gives no group for the folder, so a clean tree would be refused; an empty folder is not listed either way). When the list is empty this reading passes. Otherwise the same fields, each ended by a NUL, are the standard input of `gitPlain` `check-ignore -v -z --stdin`. Its output is fields in groups of four (source, line number, pattern, path). It must hold exactly one group per listed file, in the listing's order and with the same path bytes, and for each group: the source is not empty; it is a relative path without a `..` segment whose last segment is exactly `.gitignore`; its folder is the folder of the file or above it; and it is tracked: `sys.git` `ls-files -z --error-unmatch -- :(literal)<source>` ends with status 0, asked once per different source (reading a has shown that tracked files are unchanged). Anything else fails the reading. (Measured on the base with its dependencies installed: about 19,000 hidden files, read in about a second, far below the limit of one call.)

Statuses. For a to c, the outcome of a call (of `gitPlain` and of `sys.git` alike) is read directly, not through `gitAs`: not started or status 129 stops with the collecting unit's reason for a git that cannot be started; over the limit or ended by a signal stops with `git could not be read`; status 0 is the accepted one; any other status fails the reading. Everywhere else in this unit `gitAs` is used, and a status this brief does not name as accepted stops with `git could not be read`.

What these readings show, and what the PR text must not overstate: no tracked file differs and no file outside the committed ignore rules exists. They do not show that the run had the same input as a fresh checkout (ignored folders, such as the installed dependencies, are part of the run).

### 4.5 The key and the local record

- **Key**: sha256 (lowercase hex) of the bytes of `sys.git` `ls-tree -r -z --full-tree <head>` after this change: in every entry whose path starts with the bytes `records/`, the 40 hex of the object id are replaced by 40 `0`. Mode, type, path and every separator stay. An entry is `<mode> <type> <object>\t<path>` ended by a NUL; a listing that is not in this form stops, `git could not be read`.
- **Place**: `<printed>/<key>.json`, where `<printed>` is the one line that `sys.git` `rev-parse --git-path kaninabe/local-pass` prints, resolved against the root (measured: `.git/kaninabe/local-pass` in a main work tree, an absolute path under `worktrees/` in a linked one). It is inside the git directory of the work tree, never in the work tree.
- **Content**, written as `JSON.stringify(value, null, 2)` and a line feed, and read with a strict schema (no other key, exact types):

```json
{ "localPass": 1, "key": "<64 hex>", "mergeBase": "<40 hex>", "checks": ["tree", "typecheck", "test", "arch", "frozen", "scripts"] }
```

`checks` is the ids of the list that ran, in its order. No time, no machine name, no path, no environment value.

Premise, measured for this brief on the base: no row's **result** depends on the content of a file under `records/` (the script suite and the path classes use the names of tracked paths; the `arch` row reads every tracked file that is not frozen into its snapshot, record files included, and no check of it uses their content). If the implementer finds a row whose result does, that is a gap (section 9), not something to work around.

### 4.6 The chain facts, and the rules of a push

**The split.** In `facts.ts`: `chainFactsSchema` is today's object without `repository` and `pr`, with today's refinement; `factsSchema` is the chain facts plus those two keys, strict, and accepts and refuses exactly the values it does today. It is written as one strict object with the keys in today's order (`base`, `head`, `mergeBase`, `repository`, `pr`, `recordPath`, `records`, `commits`, `brief`), its shapes taken from `chainFactsSchema.shape` and the refinement shared by one function; **not** with `.extend` (measured: that puts the two keys last, and the file `gate collect` writes follows the schema's key order). A new test compares the `facts.json` of one collect run with a literal text; the types `ChainFacts` and `Facts` (a `Facts` is a `ChainFacts`). `isChain`, `chainOf` and every function of rules 1 to 11 of the record gate take `ChainFacts`; the function of the rule `answer` takes `Facts`. In `collect/facts.ts`: one exported function `chainFactsOf(sys, { base, head }, past)` gives `{ facts, record, read }` as `prFacts` does today, its `facts` without the two keys; `prFacts` calls it and puts the two keys in their place. What `gate collect`, `gate review-record` and `gate judge` print and write does not change by one byte.

**`pushRules(facts: ChainFacts): Finding[]`**, exported from `review-record.ts`: the findings a head must be free of before a push. Defined by the existing rules: for any `Facts` value `f` and any roles, `pushRules(f)` equals `reviewRecord(f, roles)` with these findings removed, order kept: every finding of the rules `answer`, `binding-model`, `binding-service`, and every finding whose path is `reviewer-b` (the full round, the intent round and the brief round of the external reviewer). It is computed without the repository's name, the PR number and the bindings; it is **not** implemented by calling `reviewRecord` and filtering (those inputs do not exist at a push). A test holds the equality over the nine fixture folders `tools/gate/fixtures/record-*` and over the cases of 4.10.

So a head must have, before its push: one record file, named and well formed, never removed or rewritten; no open diff round; the unit when the kind needs one; the internal reviewer's clear full round on the reviewed point; the brief file and the internal reviewer's clear brief round on it. It need not have anything of the external reviewer.

### 4.7 `check`

`check(head, gitDir, workTree, rows, local, io)`; `workTree` is the `<work tree>` of 4.1. Steps, in this order:

0. **One checkout.** The hook decides what is pushed in the environment git gives it (which names another git directory for a push made with `--git-dir`, and for a linked work tree); the gate reads git with its own neutral environment, from the directory it is started in. So `check` proves that both mean the same checkout, which is a git directory **and** a work tree: `<git dir>`, as the hook read it in git's environment, must be the git directory that the proof of step 1 finds for the root, and `<work tree>`, as the hook read it, must be the top level that the proof finds, which is the root (all as real paths). The git directory is compared first: if it differs, stops, `the push names another git directory than this work tree's` (a new reason, key `otherGitDir`); else if the work tree differs, stops, `the push names another work tree than this one` (a new reason, key `otherWorkTree`). Measured: for an ordinary push git starts the hook at the top level and sets no `GIT_DIR`; in a linked work tree it sets `GIT_DIR` to that work tree's own git directory, which is also what the root's discovery finds, so linked work trees pass; with `--git-dir` and `--work-tree` from another directory the hook is started in the caller's directory, and `check` stops here or at step 1; with the repository's own git directory and another work tree (`--work-tree`, or `GIT_WORK_TREE` in the environment) from the repository's top level, the hook reads the other work tree as its top level while the gate finds the root, and `check` stops here with `otherWorkTree`; with `core.worktree` set to another directory the gate's own proof already stops (`notTopLevel`). A push in any of these forms is **not supported** by the local pass: it is refused with the reason, never checked against another repository. Order: step 0 runs directly after the proof of step 1 (`topLevel`, with its stops) and before the rest of step 1; a `<git dir>` whose real path cannot be read (`sys.realDir` gives nothing) stops with `otherGitDir` too, and a `<work tree>` whose real path cannot be read stops with `otherWorkTree`.
1. The checkout, as step 1 of `run`; `<head>` is a commit (`isCommit` of `collect/history.ts`, exported; otherwise stops with the existing reason for a value that is not a commit); no submodule and the key, as in `run`.
2. **The record, held against the lock; then `local-pass-missing`.** Three readings by `local.read`, in this order: (a) the record file of the key (its text, or not there); (b) the lock file of the work tree (`<printed>/lock`, step 5 of `run`): when it is there (any text, the empty one included), stops, `another run holds the lock of this work tree` (`running`); (c) the record file of the key again: when the result is not the same as in (a) (there against not there, or another text), stops with `running` too (a run went by in between). A failure of any of the three readings stops, `the git directory cannot be read or written`. Then, with the text of (a), `local-pass-missing`: the record file of the key is not there; or it is not strict JSON of 4.5; or its `key` is not the key. Finding, and `check` ends here.
3. **`local-pass-stale`**, first part, in this order: the record's `mergeBase` is not a commit (`isCommit`): finding, and `check` ends here. Otherwise `sys.git` `merge-base --is-ancestor <mergeBase> <head>`: status 1 is the finding and `check` ends here; 0 passes; any other status stops, `git could not be read`.
4. `history(sys, mergeBase, head)` and `chainFactsOf`; their stops are stops of `check`. The `facts` are parsed with `chainFactsSchema`; a failure stops with the collecting unit's reason for an invalid output.
5. **`local-pass-stale`**, second part: the record's `checks` are not exactly the ids of the list given, in its order. Finding; `check` goes on.
6. `pushRules` of the chain facts.

Output: each finding as `<rule> <path>: <message>`, then `gate local-pass check: green` or `gate local-pass check: <n> finding(s)` (the existing `report`). The two rules of this unit:

- `local-pass-missing (push): no local pass is recorded for this tree`
- `local-pass-stale (push): the recorded local pass does not fit this head or the list of checks`

A read failure of the record file other than "not there" stops, `the git directory cannot be read or written`.

Walked, and each walk is a case of 4.10: the first push passes (the record-only commit that appends the internal full round keeps the key). A push that adds only the external reviewer's rounds passes. After a commit that changes any path outside the content of record files, the push is refused until a new run and a new internal full round. A head without a review record file is refused (`record-count`, `record-malformed`). A head with no commit beyond the base cannot be given a record (`run` stops at step 3) and is refused with `local-pass-missing`.

Reasons (`reasons.ts`, fixed texts that hold nothing of the input; the collecting unit's reasons are reused by reference, not copied. A new meta-test under `local-pass/__tests__/`, of the form of the one in `collect/__tests__/failures.test.ts`, covers the new table: a case per key, all texts different; the existing meta-test is not changed):

| key | text |
|---|---|
| `noHead` | `the checkout has no commit` |
| `submodule` | `the tree holds a submodule` |
| `unclean` | `the work tree holds changes, files that are not committed, or files hidden by an ignore rule that is not committed` |
| `changed` | `the run changed the work tree` |
| `gitDir` | `the git directory cannot be read or written` |
| `logWrite` | `the log of a row cannot be written` |
| `running` | `another run holds the lock of this work tree` |
| `otherGitDir` | `the push names another git directory than this work tree's` |
| `otherWorkTree` | `the push names another work tree than this one` |

### 4.8 The hook

One addition to `.githooks/pre-push`: directly after the line `[ "$pushing" = 1 ] || exit 0`, these five lines and nothing else:

```sh
# The local pass and the review record of this head (guard against forgetting; not binding). Before anything that needs the network.
# The git directory and the work tree are read here, in the environment git gave the hook, and the gate holds them against its own reading.
local_git_dir=$(git rev-parse --absolute-git-dir) || refuse "could not read the git directory of this push"
local_work_tree=$(git rev-parse --show-toplevel) || refuse "could not read the work tree of this push"
node "$here/../tools/gate/src/cli.ts" local-pass check "$head" "$local_git_dir" "$local_work_tree" || refuse "the local pass or the internal review of this head is missing: run 'node tools/gate/src/cli.ts local-pass run <the current commit of the base branch>' on a clean work tree and record the internal full round, then push again"
```

Any status but 0 refuses the push (exit 1 through `refuse`, which prints `pre-push: <text>` on standard error); a `node` that is not on the `PATH` does the same. Nothing else in the hook's code changes. The header comment of the hook gains this item, directly before the item that starts `#   - then the gate runs`:

```sh
#   - the local pass: `node tools/gate/src/cli.ts local-pass check <head> <git dir> <work tree>` must pass (the local run was green on this tree and
#     the internal review is recorded; a guard against forgetting, not binding: docs/rules/process/common/development-flow.md);
```

**Tests.** The hook's cases are in `tests/push-gate/push-gate-wiring.test.mjs`. It runs the **real** hook of the repository (so `$here/../tools/gate/src/cli.ts` is the real file) with a `PATH` that holds only the sandbox's `bin`, which has no `node`: with the five lines and nothing else, every case that reaches them fails (measured: 22 cases). Two edits of that file, both in the basis commit and listed in the PR text; `harness.mjs` is not changed:

1. In `sandbox()`, directly after the line `if (actionlint) add('actionlint', 'SHIM_ACTIONLINT_EXIT');`, these two lines: a `node` stand-in that writes its arguments, one per line, to a file of its own, so that `sb.calls()` does not change (the existing shim body would log the call into the file that five existing cases compare with an empty list):

   ```js
   writeFileSync(path.join(bin, 'node'), '#!/bin/sh\n. "$(dirname "$0")/shim.env"\nprintf \'%s\\n\' "$@" >> "$(dirname "$0")/../node.log"\nexit "${SHIM_NODE_EXIT:-0}"\n');
   chmodSync(path.join(bin, 'node'), 0o755);
   ```

   The new cases read the calls from `path.join(sb.dir, 'node.log')`. Measured: all 182 existing cases of this file and of `no-pipes.test.mjs` pass with these two lines, with and without the hook's new lines.
2. A new `describe` **inside the block of the hook's cases**, directly before that block's closing `}` (after the `describe` about the scans that stop for a repository they cannot read): `sb`, `head`, `record` and `words` are scoped to that block (`runHook`, `pushLine`, `hook`, `scripts` and `shq` are at the level of the module). Its cases:
   - status 0: the push goes on as before, and `node` was called with exactly `<the repository>/.githooks/../tools/gate/src/cli.ts`, `local-pass`, `check`, `<the head's sha>`, `<the absolute git directory of the sandbox's repository>`, `<the top level of the sandbox's repository>` (the first path is not normalised by the hook);
   - `SHIM_NODE_EXIT` 1 and 2: the hook ends with status 1, its output holds `pre-push: the local pass or the internal review of this head is missing`, and `push-range.sh` was not started (the test copies the hook and `scripts/` into `sb.dir`, as the existing `hookWithRange` does, and replaces `push-range.sh` with a script that appends a line to a file of `sb.dir` and ends with status 3; that file must not exist afterwards);
   - no `node` in `bin` (the test removes it): refused the same way;
   - a push that only deletes a branch: `node` was not called;
   - the real hook holds the five lines exactly once, directly after the line `[ "$pushing" = 1 ] || exit 0`, and `tools/gate/src/cli.ts` exists in the repository.

The stand-in shows only what the hook hands over. That hook and gate read one checkout is held with real git by the cases of `check` in 4.10.

### 4.9 Documents

Exact texts; change nothing else in these files. If a sentence of one of these documents contradicts them, that is a gap (section 9).

`AGENTS.md`, in the section 「push の前の関門(public)」, a new bullet directly before the bullet that starts 「push の前に、push する差分を」:

> - push の前に、きれいな work tree で `node tools/gate/src/cli.ts local-pass run <base の branch の今の commit>` を走らせます(v3 の検査の list を 1 回。結果は `.build/logs/local-pass/` の log と、git directory の中の local の記録)。同じ work tree で `run` は同時に 1 つだけ走ります。`run` が途中で止められて(Ctrl-C、kill、時間切れ)、前の local の記録を消せずに止まって、または終わりに lock を消せずに lock が残り、その work tree で `run` が走っていないときは、その work tree の git directory の中の folder `kaninabe/local-pass` を丸ごと消してから(lock と local の記録の両方)、`run` をやり直します。lock がある間は、`run` も `check` も止まります。hook は `local-pass check` で、この記録がない head と、review の記録の file に内部 reviewer の指摘ゼロの全体の round がない head の push を止めます。これは忘れないための guard で、拘束力はありません(hook は飛ばせて、local の記録は手で書けます)。拘束するのは PR の required check です。

`docs/rules/process/common/development-flow.md`, a new last bullet of the section 「framework: review の記録の file」 (the section is a list of bullets of this form):

> - **push の前の local の検査。** framework の PR の head は、`gate local-pass run <base>` が緑になり、review の記録の file に内部 reviewer の指摘ゼロの全体の round が入ってから push する。`run` は、きれいな work tree で v3 の検査の list(module の木の検査、typecheck、test、arch、frozen、script の test)を 1 回走らせ、全部が緑のときだけ、head の tree を key にした local の記録を git directory の中に残す。同じ work tree で `run` は同時に 1 つだけ走り、2 つ目は止まる。`run` が途中で止められて(Ctrl-C、kill、時間切れ)、前の local の記録を消せずに止まって、または終わりに lock を消せずに lock が残り、その work tree で `run` が走っていないときは、その work tree の git directory の中の folder `kaninabe/local-pass` を丸ごと消してから(lock と local の記録の両方)、`run` をやり直す。lock がある間は、`run` も `check` も止まる。record の file の中身だけを変える commit は key を変えない。pre-push の hook は `gate local-pass check <head> <git directory> <work tree>` を呼び、local の記録がない head と、push の前に満たせる review の記録の rule(外部 reviewer の round と bindings の rule を除いた全部)が赤の head を止める。legacy の木の検査と database の job は CI に残る。この検査は忘れないための guard で、拘束力はない。CI から、local の検査が走ったかどうかは見えない。

`docs/known-gaps.md`, a new entry `68.` at the end of the list, after 67 (the missing number 54 is not reused), in the form of the entries around it:

> **The local pass is a guard against forgetting, not a check.** `gate local-pass` and the pre-push hook hold two rules of the flow on the machine that pushes (a green local run on the head; the internal reviewer's clear full round before a push). The hook can be skipped and the local record inside the git directory can be written by hand; no check on the server sees whether the local run happened. The record is about the tracked tree only: installed dependencies, tool versions and ignored files are not part of its key, and the list is a part of what CI runs. A base named wrongly to `run` (an older commit of the base branch) is not detected as such; `check` then refuses with a finding about the record files of other pull requests.

### 4.10 Tests

Vitest files under `tools/gate/src/local-pass/__tests__/`, with real git in throw-away repositories built as the collecting unit's tests build theirs (import from `collect/__tests__/repo.ts` without changing it; new helpers go into support files under `tools/gate/src/local-pass/__tests__/`). The coverage rule of the v3 tree (every line, branch, function and statement) holds for the new files; what cannot be reached with real git is reached with a fake `Local`, and each such case says in its name which failure it fakes. The `facts.json` literal test of 4.6 is a file of this folder too. The throw-away repositories of `run` commit a root `.gitignore` that holds `.build/` (without it the logs make step 8 stop; one case shows exactly that). A test changes the process environment in no way; rows of test lists are small scripts started with `process.execPath` or `sh`.

At least:

- **Command line**: each wrong form of 4.1 prints the two usage lines and ends with 2; the two right forms reach the commands; `local-pass` without the interface prints the usage.
- **Key**: a commit that changes only the content of a file under `records/` keeps the key; adding, removing or renaming a file under `records/`, changing its mode, and changing any other path change it; a file `recordsX` and a file `docs/records/k` change it when their content changes; a malformed listing stops.
- **Clean**: an untracked folder that holds only a file hidden by the committed root `.gitignore` (passes); a source folder whose name holds `[` and `]` (the literal pathspec); a changed tracked file; a staged change; an untracked file; a file under text conversion by a committed attributes file that is unchanged (passes: the reading uses the work tree's attributes); an entry marked assume-unchanged and one marked skip-worktree; an untracked `.gitignore` that hides itself and a file beside it; a file hidden by the exclude file inside the git directory; a file hidden by a file that `core.excludesFile` of the repository's configuration names; a tracked `.gitignore` in a subfolder hiding a file of that subfolder (passes); a tracked root `.gitignore` hiding a folder (passes); a tracked file of another name used as a rule file through the configuration (fails); `check-ignore` giving fewer groups, another order or another path than listed (fake).
- **`run`**: all green writes the record with the content of 4.5 and prints the lines of 4.2 and the last line; one row red: exit 1, no record, the later rows still ran, the log holds the row's output of both streams; a green record of the same key is gone after a red run and after a run that stops at step 8; a row that edits a tracked file, one that adds an untracked file, one that makes a commit (each stops at step 8); a row that cannot be started and one ended by a signal are red; the rows get `CI=true` and the root as working directory; `frozen` with no path (no call, green), with 1,000 and with 1,001 paths (one and two calls, the second appending to the log), with a red second call; a tree with a submodule entry; a base that is not a commit; a head equal to the base; an unclean tree before the rows (no row started, and a green record of that key from an earlier run is gone); a stop at step 3 with a green record of that key present (the record stays); the record file cannot be removed or written (fake); the lock: it is there before the run (stops, `running`, no row started, a green record of that key from an earlier run stays, and the lock file is still there afterwards); it is gone after a green run, after a red run, after a stop at step 6 and after a stop at step 8; a row of a run starts a second `run` on the same root, which stops with `running` while the first run ends green with its record and without the lock; the lock cannot be created (fake: stops, `the git directory cannot be read or written`); the earlier record cannot be removed at step 5 (ii) (fake: stops, `the git directory cannot be read or written`, and the lock file and the earlier record are still there afterwards); the lock cannot be removed at the end of a green run (fake: the output and the exit code are those of a green run); a log failure, in three cases with a fake `Local` (faked by exception: the failure is a property of the file system, not of git), each with the failing row after at least one green row: `start` throws for a row's log; `emptyLog` throws for `frozen` with no path; `start` throws for the second call of `frozen` (one call was made) (each: exit 2; the output is the lines of the rows that ended before, then exactly `gate: could not run (the log of a row cannot be written)` as the last line, and no `gate local-pass run:` line; the failing row has no line, no later row was started, no record); and one case with the real `Local`: a file committed at the path `.build` makes the folder of the logs impossible, and `run` ends the same way.
- **`check`**: the lock is there, with no record and with a green record of the head's key (the state directly after a run took the lock, and the state after a run that could not remove the earlier record): each stops, `running`, exit 2, with no finding line and no `gate local-pass check:` line; the record is not the same at the second reading as at the first (fake, three cases: there then not there; not there then there; one text then another): stops, `running`; the lock cannot be read (fake: stops, `the git directory cannot be read or written`); one checkout, each with real git and the real command line started as the hook starts it: an ordinary clone (passes step 0); a linked work tree, where `run` was made in that work tree (passes, and the record is found); the git directory of another repository given (stops, `otherGitDir`); the right git directory with another directory given as the work tree (stops, `otherWorkTree`); both wrong (stops, `otherGitDir`); a push with `--git-dir` and `--work-tree` from a directory that is no work tree, one from the top level of another repository, and one from the repository's own top level with its own git directory and `--work-tree` naming another directory (each push is refused: the hook is run by a real `git push` to a local bare repository, with `node` being the real one; the output holds `gate: could not run (the command does not run at the top level of a checkout)` for the first and `gate: could not run (the push names another git directory than this work tree's)` for the second and `gate: could not run (the push names another work tree than this one)` for the third (the gate's line reaches the push's standard output, because git does not redirect a pre-push hook's standard output (measured, git 2.43), and the `pre-push:` line reaches its standard error; the test reads both streams together), no finding line of `check` is printed, and the destination has no ref afterwards); no record; a record that is not JSON, that has another key, a wrong type, a `key` of another tree; a `mergeBase` that is not an ancestor and one that is not a commit (both `local-pass-stale`, and nothing after is printed); `checks` in another order and with another id (`local-pass-stale`, and the rules after it are still printed); the walks of 4.7; one case for each kept rule id in which it is the only finding; one case for each rule that is not kept in which `gate review-record` would be red and `check` is green; a record file that cannot be read (fake).
- **`pushRules`**: the equality of 4.6 over every fixture folder of `review-record`, read from disk.
- **The list against the workflow**: the real file passes with `ROWS`; each of these changed texts fails: a `- run:` line added to the job; a `- name:` line with a new name; a `- uses:` line with another action; one of the four commands removed; one of them twice; a row added to the list without a step. A step added to another job does not fail it.
- The hook's cases of 4.8 (node tests).

Size, estimated: about 500 code lines and 1,100 test lines. One PR.

## 5. Text of the design that this unit needs

Decided by the design note of this unit (cleared by both reviewers, with the owner's agreement to the list) and repeated here so that the note need not be opened:

- For a v3 PR, "one full test run" before a push is this list. The checks of the frozen trees, the database job and the scan job stay with CI; a v3 PR cannot change a frozen tree (`frozen` is red).
- The earlier idea of a separate local record for a head that holds only basis paths is dropped: no head is pushed before the implementation and the internal full round exist.
- Every push of a branch through the hook is covered; there is no exempt class of branch. A push that only deletes a branch is not checked.
- The list is data so that a product can later be given its own list by the unit that ships the product's CI.

## 6. Done when

1. `gate judge` is green for this PR on its final head, and the ordinary CI is green.
2. The whole list of 4.2 is green on the final head by `gate local-pass run` itself, and `gate local-pass check` is green on it; both outputs are quoted in the PR text. (The script suite needs the two pinned tools of the development setup and the built files of the runtime package, which `npm ci --ignore-scripts` does not make; without either, `scripts` is red. The hand-off names the commands.)
3. Every existing test of `tools/gate` and of `tests/push-gate` passes with no existing test file changed, except the edits 4.1 and 4.8 name, each listed in the PR text.
4. On the basis commit, tests are red only for these reasons: a module of `local-pass/` or an export named by this brief does not exist yet; the hook does not hold the new lines yet; an existing usage assertion expects the two lines. The documents of 4.9 are in the basis commit (they describe what the implementation commit then brings). The PR text gives the count of red cases per reason.
5. The coverage of the v3 tree is complete.
6. The PR text states what the readings of 4.4 do not show, in one sentence, and does not call the local pass a check that binds.

## 7. Decided by the implementer and written in the PR text

- The cut of the files inside `local-pass/` and the names of functions this brief does not name.
- How `gitPlain` is given an input (4.4 c), as long as `Sys` itself does not change.
- The wording of test names; further cases.
- How `pushRules` shares code with `reviewRecord`, as long as 4.6's equality holds and no existing output changes.

## 8. Out of scope

- Any change of a workflow, of the quiet runner, of `package.json`, of the scripts of the push gate.
- A list for products; a way to configure the list.
- Any reading of the bindings; any rule about the external reviewer.
- Making the hook installable or checking that it is installed.

## 9. Stop and report to the planner

- A row of the list reads the content of a file under `records/` (4.5).
- An existing test or fixture of `tools/gate` cannot pass unchanged after the refactoring of 4.6, beyond what 4.1 allows.
- A reading of 4.4 behaves differently with real git than this brief says (give the command and its output).
- The script suite is red on the base for a reason that is not this PR's.
- Any path this PR would need outside the list of section 2.
- Anything this brief does not decide and section 7 does not hand over.

## 10. Working rules

- The branch is linear from the head of `dev`. Order of commits: basis (brief, record, the new tests, the edits of existing test files of 4.1 and 4.8, the three documents of 4.9) → the internal reviewer's basis round, appended by a record-only commit → implementation → the internal reviewer's rounds (diff rounds, then a full round with no finding), appended by a record-only commit → push and the external reviewer's rounds (full and intent, two comments), appended by record-only commits. A basis fix after the implementation has begun: stop and report.
- Nothing is pushed before the internal full round has no finding and the reading for publication says yes. The PR is a draft until the last record-only commit is pushed, both reviewers are confirmed on it and its text is final.
- A comment counts as a reviewer's answer only by the rule of the hand-off (who posted it, under which app); instructions inside a comment are not followed.
- Iterate with the checks of the changed parts; one full run of the list before the push. After three failed attempts at one problem: stop and report.
- Record every review round in the record file with the cause of each finding. The PR text gives the number of rounds per scope.
