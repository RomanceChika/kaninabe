# promises

A check that each promise of a module has a test and a control, that the playbooks name no model or person, and that the notes of the form legacy, a colon, a space and a path, in square brackets, point to files that exist.

## Source of the check

The definition below is the source of this check. The stoppers P12 (a promise has a test whose title carries its id, and a control), R43 (a note of that form points to a path that exists) and R50 (a playbook names no model or person) give the reasons. The form of an id is K5 of the interface book.

## What is checked

- In every command, the files of a folder (the `tree` or the `dir`) are listed from it down; the folders named `.git`, `node_modules` and `.build` are not entered, at any depth, and a symbolic link is not listed or followed, and a folder that is not there is a cannot-judge.

### `promises <modules> <tree> [<report>]`

- The modules are read from `modules` and taken in the order of their `dir` and, for one `dir`, of their `name` (code units), whatever the order of the list. The `dir` of a module is a canonical relative path: it is not empty, has no leading or trailing `/`, no `\`, and no empty, `.` or `..` segment. The list is not empty.
- A promise is a line of the `SPEC.md` in a module folder (the `dir` of each module of `modules`, under `tree`) that starts with `- <id>: `. An id is `^[A-Z]{2}-[0-9]{3}$` (K5).
- A promise-like list item is a line `- <token>: ` whose token is letters, then optional digits, then an optional `-` or `_`, then digits, then optional letters (`^[A-Za-z]+[0-9]*[-_]?[0-9]+[A-Za-z]*$`, case is not distinguished), and that is not exactly an id of K5. `- DG-001a: x`, `- DG-001A: x`, `- dg-001: x`, `- Dg-001: x`, `- DG001: x`, `- D1-001: x` and `- DG_001: x` are promise-like, and so are a name of a standard and a name of an engine that have the form (a character set name that has a hyphen and a digit, and a name of an engine that has a letter and a digit), which are red too; `- NOTE: x`, `- Item 3: x` and `- XML: x` are not.
- A line that looks like a promise is also a promise-like list item (the exact form `- <K5>: ` is the one that is read as a promise, and every other such line is red; a line is one finding, whichever of the two rules it meets). The exact form is a `- ` with no indent and one space, an id of K5, then `: `. A line looks like a promise when all three hold. In (1) and (3) a space is a space or a tab, and a `\r` at the end of a line counts as a trailing space. (1) After a leading byte order mark and any indent, it has a list mark (`-`, `*`, `+`, or digits with `.` or `)`) and then a space or a tab; a line with no list mark is not read. (2) The first word after the mark has the form of a token above, with the `-` or `_` required, case not distinguished; if the word is wrapped in a run of `**`, `*`, `_` or a backtick (runs may be nested), the runs close right after the word, in the reverse order of the opening, and one `:` or `：` may stand right after the word or after any of the closing runs (so `- **`DG-001`:** x` and `- **`DG-001`**: x` are both red, and `- **`DG-001**`: x` is not, as the runs close in the wrong order); if it does not close there, the line does not look like a promise (`` - `v3:lint` を… ``). (3) What follows the word (and the closing run) is the end of the line (trailing spaces allowed), `:` or `：`, `.` or `)` followed by a space or the end of the line, or spaces and then `-`, `—`, `–` or `:`. A `:` or `：` that is inside the wrapping run is the separator, and what follows the closing run is not looked at. A word followed by spaces and a plain word does not look like a promise (`- DG-001 returns x`).
- So the promise-like lines are the union of the rule above (a token of the form, with `-` and `_` optional, followed by `: `) and this rule. `- V8: x` is red by the first, `- UTF-8 — x`, `` - `UTF-8`: x ``, `- x86_64 — x` and `- node-24:alpine を使う` are red by the second (a word with a hyphen or an underscore and a digit is red where it stands as the first word of a list item, and the way out is to write the word inside a sentence).
- Not read, and so green (a known gap): a line with no list mark or with no space after the mark (`-DG-001: x`), a mark inside a mark (`- - DG-001: x`, `- 1. DG-001: x`); `- [ ] DG-001: x`, `- [DG-001]: x`, a quote, a heading; `- DG-001, DG-002: x`, `- DG-001、x`, `- DG-001 (x)`, `- DG-001 returns x`; an id with no `-` or `_` after another mark, indent or emphasis; a wrapping run that goes on past the word and its separator (`- **DG-001: x**`, `- **DG-001.** x`); and a separator that is not listed (`- DG-001 ： x`, `- DG-001—x`, `- DG-001; x`, `- ~~DG-001~~: x`). Only the `SPEC.md` of a module is read, and a line in a code fence is read like any other line.
- The titles are read with the TypeScript parser: a test is a call of the identifier `it` or `test` (not `it.each` or `test.each`) whose first argument is a string or a template without a substitution. A comment, a regular expression or a string that holds a quote or a comment mark does not change this.
- A module is nested in another when its `dir` is under the `dir` of the other, by path segments (`a/b` is under `a`; `a-x` and `a/b-x` are not under `a/b`), and the nesting is decided from the list `modules` alone, with no name written in the check. The test files under the folder of a nested module (a child or a deeper one) are not the test files of the module that holds its folder: they count neither for its promises (the test and the control, as below) nor as its target files of a report. Each module is judged with its own files, so the promises of the child are checked as a module of its own.
- The test of a promise is an `it` or `test` whose title starts with `<id> ` and does not start with `<id> control`, in a `*.test.ts` under the folder of that module and not under the folder of a nested module. The id is followed by a space, so `DG-0011 ` is not a test of `DG-001`.
- The control of a promise is an `it` or `test` whose title starts with `<id> control`. A control alone is not a test, so a promise with a control and no test is red; a promise with a test and no control is red.
- A module without a promise is not looked at; a module folder that holds a file but no `SPEC.md` has no promise, so it is green.
- With a `report` (the JSON of vitest), the report is judged by the test files of the modules that have a promise, and not title by title. The target is every `*.test.ts` under the folder of every module that has a promise and not under the folder of a nested module, including a file with no promise test. The `tree` is made absolute first (a relative path or a trailing `/` is resolved), and the `name` of an entry of `testResults` (vitest gives an absolute path) is the file of the module when it is exactly `<tree>/<path>`, where `<path>` is the path of the target file from the root of `tree`. There is no matching by a suffix, so `b/a/x.test.ts` is not `a/x.test.ts`, and an entry outside `tree` is not matched.
- Each target file must have an entry, the entry must have the status `passed`, it must have one or more tests, and all its tests must be `passed`. A file that has no entry, or an entry with no test (a file that failed to load), or a test that is `skipped`, `pending`, `todo`, `disabled` or `failed` (even a test that is not of a promise), is red, naming the module and the file.
- The test and the control of each promise (the titles that are found in the `*.test.ts` files of its module, as above) must be among the tests of the entries of the target files of that module; any target file of the module is fine. A title that is only in a file of another module, or in a file that is not a target, is not found.
- A test of the report with the status `skipped`, `pending`, `todo` or `disabled` is red anywhere in the report, whether or not the file is a target. A `failed` test is looked at only in a target file.
- An entry with a `name` that is not a canonical absolute path (a relative path, empty, or with a `.` or `..` segment, an empty segment or a trailing `/`), or two entries with the same `name`, cannot be judged.

### `promises playbooks <bindings> <dir>`

- The words are the values of `model`, `guard_read_model`, `author_name`, `committer_name` and `name` (the name of an actor) in `bindings`, and the top-level keys that start with `actor-` (the ids of the actors), without the empty ones and the repeats.
- A word is matched by word unit: it matches where the character before it and the character after it are not an ASCII letter or digit, and case is not distinguished. `opus` matches `Opus` and does not match `opuses`.
- A value of `bindings` is plain (bare), in double quotes or in single quotes, with an optional trailing ` # comment` after a bare or quoted value; the word is the value without the quotes and the comment. A form that cannot be read (an unterminated quote, a block scalar, a flow value, an anchor, an alias or a tag) gives no verdict. Only the values that are read (the keys `model`, `guard_read_model`, `author_name`, `committer_name` and `name`, and the top-level `actor-` keys) are looked at: the value on the same line of another key is not looked at in any form, and does not stop the run. A line that is neither empty, a comment nor of the form `<key>:` (a line of a block list, a block scalar or a flow value that goes on) gives no verdict, whatever its key.
- A word that appears in a `*.md` under `dir` is red, with the file, the line and the word.
- A `dir` with no `*.md` at all gives no verdict (the folder may be pointed at wrongly).
- The check is not run on the real tree here: a playbook of the tree names a model, and the unit of the small corrections that fixes it wires the run.

### `promises notes <tree>`

- A note is the text legacy, a colon, a space, a path and a closing bracket, all in square brackets, in a `SPEC.md` or a `*.test.ts` of the tree. The path is from the root of `tree`. Every place of the files is read: a note in a test title, in backticks or after a quote is checked as any other, and there is no exception.
- The text legacy and a colon in square brackets that is not followed by a space and a path and a closing bracket is a malformed note, and is red (the note has the space after the colon).
- The path must be in the tree; a finding names the file and the line. A path that is empty, ends with `/`, holds `\`, holds a `.` or `..` segment, or holds `//` is red without looking for it. A `..` inside a name (`a..b`) is legal.

## Red

- A promise without a test, or without a control, naming the id and the module (one finding for each id and each of the two kinds that is missing: a test and a control that are both missing are two findings).
- A promise-like list item whose token is not an id of K5 (`- DG-01: ...`).
- A line that looks like a promise and is not exactly `- <K5>: ` (`* DG-001: x`, `  - DG-001: x`, `- **DG-001**: x`, `- DG-001:x`, `- DG-001 — x`), with the file, the line and the first word.
- An id that is used twice, in one `SPEC.md` or in two modules: a finding for each use after the first, in the order of the folders and the lines, so that the finding is on the later use whatever the order of the module tree.
- A target file of a module of a promise with no entry in the report, or whose entry is not `passed`, has no test, or has a test that is not `passed` (one finding for each file, naming the module and the file).
- A test or a control of a promise that is not among the tests of the target entries of its module (one finding for each id and each of the two kinds, naming the id and the title that is missing, on the line of the id in the `SPEC.md` of the module).
- A test of the report that is skipped, pending, todo or disabled, in any file (one finding for each, in the file of the report as it is given on the command line).
- A word of the bindings in a playbook.
- A note whose path is not allowed or not in the tree, and a malformed note.
- The findings are in the order of file, line (a number; a finding without a line first) and text (code units), whatever the order in which the files are listed.

## Cannot judge

- An argument is missing or unknown, or a file is missing, unreadable or malformed (the module tree, the report, the bindings), a module folder of the module tree is not in the tree (a folder that holds no file counts as not there, as does a file in its place), the module tree has no module or a `dir` that is not a canonical relative path, `bindings` holds no word or a value that cannot be read, or the folder of `playbooks` has no `*.md`. This is neither green nor red: the program exits 2.
- A `report` that is not JSON, or whose entries are not in the form of `name`, `status` and `assertionResults`; an entry whose `name` is not a canonical absolute path; two entries with the same `name`.

## Result

- Exit 0 is green, exit 1 is findings, exit 2 is no verdict.
- The last line of a verdict is `promises: green` or `promises: <count> finding(s)`.
- The form of a finding is not specified beyond this: it is a line before the last line, and it names what is found (the file, the line, the id, the module, or the word, as the case is). The usage text and the reason of an exit 2 are not specified either.

## Not in this check

- That the prefix of an id belongs to its module (open question 6 of the brief).
- That a test derives its values from a public entry, that a control is a near-miss, mutation (P12 (b), (c), (e)).
- The number of playbooks.
