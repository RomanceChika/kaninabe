# tools

<!-- AUTO-GENERATED: `arch sync` writes this file from `tools/*/src/commands.table.ts` and `tools/outside.table.ts`. Edit a table, not this file. -->

The list of the tools of this repository, by the interface standard of the tools (`docs/rules/process/common/tooling/standards/tool-interface.md`).

When a tool starts:

- `commit`: at a commit (the hook, and the checks it runs)
- `push`: at a push (the hook, and the checks it runs)
- `ci`: a workflow starts it
- `hand`: a person starts it by the written procedure
- `install`: `npm ci` and `npm install` start it
- `product`: it runs in a product repository
- `part`: only another tool starts it

## Programs of tools/

### arch

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `arch check` | Judges a snapshot of the tracked files against the design files and the tables of the tools. |  | commit, ci, hand |
| `arch sync` | Writes the files that the design files and the tables of the tools generate. |  | hand |
| `arch frozen [<path>...] [--record <path>]` | Fails when a given path is in a frozen tree, unless the one record that the PR added is of kind frozen-security-fix. The arguments are read from the start: one or more pairs `--record <path>` and then a lone `--` give the records, and every word after the `--` is a path; any other list has no option, and every word of it is a path. | `path` (optional) (repeats): a changed path (with records, only after the lone `--`; a path named `--record` or `--` is a path there)<br>`--record <path>`: a record file (records/<id>.json) that the PR added, read from the work tree; only in the pairs that start the list and are followed by a lone `--`; given exactly once and of kind frozen-security-fix, it lets the frozen paths pass (repeat the pair for each added record) | commit, ci, hand |
| `arch work-units` | Judges the table of the units of work against the module tree and the riders of the gate data (cycles, missing deps, hosts and places, the size of a PR). |  | hand |
| `arch check-workflows` | Names the tracked workflow files under .github/workflows/ that have the key continue-on-error in a job or a step, or that it cannot read to the end. |  | hand |
| `arch stoppers` | Judges the stopper table against the list of ids, the table of units and the checks of the tools (every id has a row, every named check is real, every row in force has one of three marks). |  | hand |

### book

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `book <book> <modules> <tree> [<base book>]` | Compares the exported declarations of each entry that the book marks as landed (the whole entry, or the names that the mark lists) with the ts blocks of its section of the book, and exits 1 and names each difference, each entry (of a unit, a module or the `entries` of a module of the module tree, or one that a mark names) that exports something that no mark says has landed, and each thing that a mark of the base book says and the book no longer does; exits 2 when a verdict cannot be reached (the arguments, or a file that is missing, unreadable or malformed; the file of an entry that only `entries` gives and no mark names may be absent); the last line of a verdict is `book: green` or `book: <count> finding(s)`. | `book`: Path of the book (arch/v3/interfaces.md)<br>`modules`: Path of the module tree (arch/v3/module-tree.json), which gives the folder, the units and the `entries` of each module<br>`tree`: Path of the folder that the module folders are in (the root of the repository)<br>`base book` (optional): Path of the text of the book at the base; without it a removed mark is not checked | hand |

### contract-minimal

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `contract-minimal <module> <base> <head>` | Judges the tree of the checkout at the head of a contract PR: builds the base with only the change of the module (`tsc -b`), and names every changed file of a dependent of the module that has no diagnostic there (the build reports no diagnostic for it; a file that the build does not include is not told apart); exits 1 for such a file, exits 2 when it cannot be judged (an unknown module, a base or a head that is no commit, a head that is not the checked-out commit, a changed dependent `.ts` file that the head adds (the base tree does not have it), a base build that has a diagnostic or does not build by itself, a project that cannot be built, the arguments) and otherwise exits 0. | `module`: the name of the module of the contract in `architecture.json`; its dependents are the modules that list it in `imports` in the union of the tables of the base commit and the head commit, each read from its own commit<br>`base`: the full id of the base commit<br>`head`: the full id of the head commit, the one that is checked out | ci, hand |

### coverage

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `coverage <required> <generated>` | Compares the list of required case ids with a generated list, by whole id: exits 1 and names every required id the generated list lacks, exits 2 for a list that cannot be read or breaks the form (empty, blank line, space, carriage return, repeated id, a character outside letters, digits, - and _), and otherwise exits 0, naming the ids only the generated list has. | `required`: Path of the list of required case ids, one id per line<br>`generated`: Path of the generated list of case ids, one id per line | hand |

### dist-check

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `dist-check <routes> <modules> <book> <stage> <tree>` | Runs every row of the given routes (a file of the form of `gate.routes`) on a tree that was already exported, each route on its own copy of the tree (removed afterwards), as a node program whose working folder is the copy and whose environment is small (the folder of node on `PATH`, and a `HOME` and a `TMPDIR` in the copy's holder), and exits 1 and names each route that is not served at the given stage (a route is served when its target module, found in the tree by the module tree, is in the tree and its command run from the copy alone exits 0), each served route that is earlier than its stage, each link of the tree that does not point to a file of the tree (no route is run on such a tree), and each difference between the given routes and the route table of section 26 of the book; exits 2 when a verdict cannot be reached (the arguments, a file, the tree (including a file in it that is neither a file, a folder nor a link, such as a pipe), a target that the module tree does not know, a route that does not finish); the last line of a verdict is `dist-check: green` or `dist-check: <count> finding(s)`. | `routes`: Path of a JSON file with the rows to run, in the form of `gate.routes`: a list of rows with command, target (a module name), since and row<br>`modules`: Path of the module tree (arch/v3/module-tree.json), which gives the folder of each module in the tree<br>`book`: Path of the book (arch/v3/interfaces.md), whose section 26 holds the route table<br>`stage`: The stage to check at, a whole number: a route is expected to be served when its `since` is not above it<br>`tree`: Path of the exported tree, already made by the caller and left as it is (it is copied): a folder with a package.json whose `bin` is the entry that is given the command of each route | hand |

### gate

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `gate freeze <input.json>` | Judges the paths of a change against the freeze list of the base checkout. | `input.json`: the scope input of the change | part |
| `gate pr-scope <input.json>` | Judges the scope of a change: its kind, its place, the sizes of its parts. | `input.json`: the scope input of the change | ci |
| `gate brief-scope <input.json>` | Checks the changed paths and change types of a pull request against item 4 (Scope) of its brief. | `input.json`: the scope input of the change | part |
| `gate brief-form <input.json>` | Checks the form of the unit brief and compares its Kind and Cast with the pull request record. | `input.json`: the scope input of the change | part |
| `gate unit-form <input.json>` | Checks that each brief and plan that a pull request changes, and those of its unit, are of the form of the schema and name what is there, and that no brief stands in another place. | `input.json`: the scope input of the change | part |
| `gate unit <unit>` | Checks the form of the brief of a unit, and of its plan when there is one, in the work tree, and prints the SHA-256 of each; while `questions` of the plan holds one, it prints `open` and exits 1. | `unit`: the id of the unit | hand |
| `gate keys` | Prints the tables of the keys of a brief and a plan, as brief-writing.md and plan-writing.md hold them. |  | hand |
| `gate carry <input.json>` | Judges that a carry PR adds only the destination files of one listed move, and that each is byte-equal (content and mode) to its source file at the base. | `input.json`: the scope input of the change | part |
| `gate done-when <unit>` | Judges the brief and the plan of a unit in the work tree, runs the checks that `done_when` of the plan names, prints one line per check (green or red) and writes the output of each to a log. | `unit`: the id of the unit | hand |
| `gate brief-run <brief path> [--items <7\|8>] [--when <planning\|before the push\|on the PR>] [--only <number>] [--var <NAME=value>] [--timeout <seconds>]` | Runs the commands of the item Done when of a brief file and of the item Facts when it has one, prints one line per entry (green, red or unjudged) and writes the output of each to a log; the caller holds the brief and calls it by hand. | `brief path`: the path of the brief file, read from where the call is made<br>`--items <7\|8>`: run only the entries of item 7 or of item 8<br>`--when <planning\|before the push\|on the PR>`: run only the entries of item 8 with this when:<br>`--only <number>`: run only one entry of the item that --items names<br>`--var <NAME=value>`: give a value to a variable name of the commands (repeat for several)<br>`--timeout <seconds>`: stop a command after this many seconds (default 600) | hand |
| `gate results <input.json>` | Judges the results of the checks of a pull request, from the base checkout alone: each job that the policy of the base names for the kind must be a success of the pull_request event, of this base and this head, from a workflow file that the head leaves as the base has it (exit 2 when the kind is missing). | `input.json`: the result set of the pull request, with its kind, its base and its head | part |
| `gate review-record <input.json>` | Judges the review record of a pull request against the casts and the per-role namings of bindings.yaml. | `input.json`: the facts of the pull request that collect wrote | part |
| `gate basis <input.json>` | Judges the order of the basis commits and the implementation commits of a change. | `input.json`: the facts of the pull request that collect wrote | part |
| `gate collect <input.json>` | Reads the facts of a pull request from git and writes them to the place its request names, with the scope input when the head holds a record of the right form. | `input.json`: the request: base, head, repository, pull request number and output place | part |
| `gate judge <input.json>` | Runs collect and the judging commands in turn (freeze, pr-scope, brief-scope, brief-form and carry only when collect wrote the scope input) and prints one verdict; when the request says the pull request is a draft, a finding that comes only from a round of reviewer-b that is not there yet is a wait, and the verdict can be green. | `input.json`: the request, as for collect, with an optional field draft (true or false) that says whether the pull request is a draft | ci, hand |
| `gate local-pass run <base>` | Runs the list of checks of the v3 tree once before a push and records the result. | `base`: the full id of the current commit of the base branch | hand |
| `gate local-pass check <head> <git dir> <work tree>` | Judges whether the local pass and the review record of a head allow a push; the pre-push hook runs it. | `head`: the full id of the commit that is pushed<br>`git dir`: the absolute path of the git directory of the push<br>`work tree`: the absolute path of the work tree of the push | push, hand |
| `gate dates` | Judges that plan/dates.json is accepted and that no other file of .github/**, the two design files and the tool sources holds a date. |  | hand |
| `gate stage <input.json>` | Judges that the stage of the unit of a pull request is open (the exit of the stage before it is complete), and, for the nightly run, that no stage is past its due day with its exit not complete. | `input.json`: the input: for (pr or nightly), unit (for pr only) and now (an ISO 8601 time with an offset); the other values are read from the base checkout | hand |
| `gate stage exit <list> <record>` | Judges that the record of a stage names every item of the exit list of that stage and no item that list does not have. | `list`: the JSON file of the exit list: the items of each stage, each with its name and the sentence that must be true on dev<br>`record`: the JSON file of the record: the stage it ends, the commit of dev it checked at and, for each item, where it checked | hand |
| `gate pre-commit` | Runs the static checks that the staged paths select, on a work tree that is what is staged. |  | commit |
| `gate commit-identity <commit>` | Judges the form, the identity and the message keys of one commit by the identity block of bindings.yaml at that commit; the commit-msg hook runs it. | `commit`: the full id of the commit | commit |

### metrics

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `metrics [--unit <id>]` | Reports brief versions, full review rounds, lead time, target overruns and finding counts by cause for each unit. | `--unit <id>`: Limit the report and totals to this unit. | hand |
| `metrics wip <list> <stage>` | Names each open pull request of a recorded list that is open or idle longer than the limits of plan/dates.json, and a list longer than the limit of the stage. | `list`: The JSON file of the recorded list: its time `at` and the pull requests `prs`.<br>`stage`: The stage whose limit of open pull requests is applied. | hand |
| `metrics stop <record>` | Writes `stop: true` and names each stop value of plan/dates.json that a recorded set of measurements meets: the points of stages 0 and 1, checkpoint B, contract pull requests merged within the window, a boundary changed again. | `record`: The JSON file of the recorded measurements. | hand |

### mutation

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `mutation <base>` | Runs mutation testing (Stryker) on the TypeScript files of `compiler/`, `packages/` and `conformance/` that the commits from the merge base to HEAD add or change and that `tools/gate/security-paths.tsv` of the base lists, and writes to standard output, in Markdown, the changes that no test turned red (with those that ran out of time), the changed lines that no change starts on, and every listed path that was not run with its reason; exits 0 when at least one file ran, whatever is left, or when there is none to run, and 2 when there are files to run and not one of them did (or the arguments, the table, the diff or the report cannot be read, something is not committed, or HEAD or the tree is another one at the end of the run). | `base`: The commit at the head of the base branch: the table is read from it, and the diff starts at its merge base with HEAD | hand |

### product-ci

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `product-ci classify <root> [<path>...]` | Names the checks that the changed paths of a product need, from the `roots` of its `product.md`: one of verify, fresh, typecheck, lint and unit per line (all five for a path in none of the three known shapes, nothing for a document outside every root other than the `product.md` of the product root), exits 2 and answers nothing for roots that cannot be read, for a path that is not a normal relative path, and for an empty list. | `root`: Path of the root of the product (the folder that holds `product.md`)<br>`path` (optional) (repeats): A changed path, relative to the product root (a rename gives both sides, a deletion the deleted path) | product |
| `product-ci copies <root>` | Compares each copied workflow of a product with its template in the framework mount `kaninabe/`, byte for byte: exits 1 and names every copy that differs or is missing, exits 2 when a template or a copy cannot be judged (missing mount, not a plain file, a link, unreadable), and otherwise exits 0 without reading `product.md`. | `root`: Path of the root of the product | product |

### promises

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `promises <modules> <tree> [<report>]` | Checks that each promise (a `- <id>: ` line of the `SPEC.md` of a module; a line that looks like a promise and is not in that exact form is a finding) has a test (a title that starts with its id and a space, and not with the id and `control`) and a control (a title that starts with the id and `control`), that the ids are of the form of K5 and not used twice, and, with a report, that all of them passed and that the report holds no skipped, pending, todo or disabled test; exits 1 and names each finding; exits 2 when a verdict cannot be reached (the arguments, or a file that is missing, unreadable or malformed); the last line of a verdict is `promises: green` or `promises: <count> finding(s)`. | `modules`: Path of the module tree (arch/v3/module-tree.json), which gives the folder of each module<br>`tree`: Path of the folder that the module folders are in (the root of the repository)<br>`report` (optional): Path of the JSON report of vitest | hand |
| `promises playbooks <bindings> <dir>` | Exits 1 and names each place in a `*.md` under the folder where a word of the bindings (a model, an author or committer name, an actor id, an actor name) is named as a word unit, ignoring case; exits 2 when a verdict cannot be reached (the arguments, a file, or bindings without a word); the last line of a verdict is `promises: green` or `promises: <count> finding(s)`. | `bindings`: Path of bindings.yaml, whose model, guard_read_model, author_name, committer_name and name values and the actor- keys are the words<br>`dir`: Path of the folder of the playbooks | hand |
| `promises notes <tree>` | Exits 1 and names each `[legacy: path]` note of a `SPEC.md` or a `*.test.ts` whose path is not allowed or is not in the tree; exits 2 when a verdict cannot be reached; the last line of a verdict is `promises: green` or `promises: <count> finding(s)`. | `tree`: Path of the folder that the notes' paths are from (the root of the repository) | hand |

### quiet

| Command | Summary | Arguments | When |
| --- | --- | --- | --- |
| `quiet <row> [<arguments>...]` | Runs one row of the table of rows and keeps its whole output in a log; prints one line for a green run, more for a red one, and under CI the output of the row as well. | `row`: a name of tools/quiet/src/rows.table.ts<br>`arguments` (optional) (repeats): arguments added to the row (a row that promises to run everything takes none); one `--` in front of them is dropped | commit, ci, hand |

## Tools outside the programs of tools/

A name is a path from the root or a key of the root `package.json` scripts.

| Tool | Summary | Arguments | When |
| --- | --- | --- | --- |
| `.githooks/commit-msg` | Builds the commit that is about to be made as an object that no ref names and judges it: the scan of the word list and of the generic rules (`scan-public.sh`), then its form, identity and message keys (`gate commit-identity`). | `message file`: the path of the file that holds the message (git gives it) | commit |
| `.githooks/pre-commit` | Scans the staged content for secrets (gitleaks), asks for Node.js 24 and the installed dependencies, then runs `gate pre-commit`. |  | commit |
| `.githooks/pre-push` | Refuses the push of a tag (a deletion too) and of any ref outside refs/heads/*, of an object that is not the checked-out commit, of a head without a content review record that names it and the range id the push has now, and of a head that `gate local-pass check` does not pass; a branch deletion passes. Then runs `push-gate.sh` in words mode over the commits that the destination does not have. | `remote`: the name of the remote (git gives it; the hook asks the destination by the URL, not by this name)<br>`url`: the URL of the destination (git gives it) | push |
| `bin/kaninabe.mjs` | Starts a command of the framework on a product (the verifier, the generator and the other programs that its usage lists), or installs the framework's dependencies. | `command` (optional): setup, or a command of the framework (not needed with `--help`)<br>`arguments` (optional) (repeats): options and arguments of that command; for verify, a path among them is read from the place the command is typed in and must lie inside the product root<br>`--root <product-root>`: the directory that holds product.md (for a command of the framework; `setup` refuses it)<br>`--help`: in the place of the command, or after `setup`: prints the usage (also as `-h`) | product, hand |
| `arch/v3/module-tree-check.py` | Checks the shape of the module tree table; exit 1 on any violation. | `path` (optional): the table to check (default: the module tree table) | commit, ci, hand |
| `scripts/check-basis-record.sh` | Checks the basis record of a pull request body against the commits of the change. | `--body <file>`: the pull request body<br>`--head <sha>`: the head commit<br>`--base <sha>`: the tip of the base branch<br>`--repo <owner/repo>`: the repository the links must point to<br>`--pr <number>`: the number of the pull request<br>`--list <file>`: the list of the basis rule of the base | product |
| `scripts/check-import-fence.mjs` | Checks who may import whom, from the import specifiers of the TypeScript syntax tree. |  | commit, ci, hand |
| `scripts/check-review-record.sh` | Checks the review record in a pull request body against a head commit. | `body-file`: the pull request body<br>`head-sha`: the head commit<br>`--emit <file>`: writes the values of the basis lines when the verdict is matches | hand, product |
| `scripts/check-workflows.mjs` | Checks that the workflow files of a head keep the required check and the table of privileged workflows. | `--head <sha>`: the head commit whose workflow files are read from git<br>`--contexts <file>`: the table of required checks<br>`--privileged <file>`: the table of privileged workflows | ci, product |
| `scripts/classify-paths.sh` | Classifies paths as basis, generated or implementation by a basis list. | `--list <file>`: the basis list<br>`--paths <file>`: a file of NUL-terminated paths<br>`--range <a b>`: the paths changed between two commits (two values)<br>`--out <file>`: writes one class and path per line<br>`--quiet`: prints no line per path: the count line, and the line of a failed `--require`<br>`--require <basis-only\|no-basis\|any>`: fails when a path has the class implementation (basis-only) or the class basis (no-basis); a generated path fails neither, and any fails nothing | hand, product |
| `scripts/neutral-git.sh` | Runs git commands in a throwaway repository without any configuration (sourced by push-range.sh, push-gate.sh, scan-public.sh and scan-rules.sh). |  | commit, push, ci, hand, product |
| `scripts/push-gate.sh` | Runs every check that must be green before commits are pushed to a public repository. | `--mode <words\|general>`: words (with the word list) or general<br>`--head <sha>`: the commit that is pushed<br>`--list-id <id>`: the id of the commit list the range id was computed from<br>`--base <sha>`: scans the commits after this one<br>`--not-on <sha,sha...>`: scans the commits that none of these commits has<br>`--all`: scans every commit reachable from the head | push, ci |
| `scripts/push-range.sh` | Prints the commits that a push puts in front of the scans, and the range id to record for the review. | `remote`: a remote name or a URL<br>`remote sha` (optional) (repeats): a commit the destination had for the ref; it is used only when the destination still says it has it<br>`--gate-args`: prints the arguments for push-gate.sh, the range id and the count<br>`--head <sha>`: the commit that is pushed | push, hand, product |
| `scripts/range-id.sh` | Computes the list id and the range id of a push (sourced by the pre-push hook, push-range.sh and push-gate.sh). |  | push, ci, hand, product |
| `scripts/repo-context.sh` | Reads the git directory and the top of the work tree once (sourced by push-range.sh, push-gate.sh and scan-public.sh). |  | commit, push, ci, hand, product |
| `scripts/scan-pr-text.sh` | Scans a text of a pull request for attribution lines, local paths, the shapes of keys and of mail addresses, and, when SCAN_WORDS_FILE names a word list, for its words. | `file`: the text to scan | ci, hand, product |
| `scripts/scan-public.sh` | Scans the commits of a range for the patterns of the word list and for the generic rules, which hold without a word list; prints counts and places, never a line. | `base` (optional): scans the commits after this one (default: every commit reachable from HEAD)<br>`--revs <rev-list arguments...>`: scans exactly the commits that `git rev-list` names for the arguments that follow<br>`--inside-clean-env`: as the first argument: the mark of the second start, which the script gives itself when it starts again in a clean environment; no caller writes it | commit, push, ci |
| `scripts/scan-rules.sh` | Holds the scan rules of the public scans (sourced by scan-public.sh and scan-pr-text.sh). |  | commit, push, ci, hand, product |
| `scripts/setup-dev-env.sh` | Installs the scanners at pinned versions and sets the hook path of the repository. | `--bin-dir <dir>`: where the tools go<br>`--words <file>`: the word list file<br>`--owner <name>`: the repository owner<br>`--no-hooks`: installs the tools only<br>`--no-path-check`: does not require the installed tools to be first on PATH | hand, ci |
| `scripts/strip-pr-signature.sh` | Removes the signature block that a writing service adds to a pull request body. | `in`: the body as stored<br>`out`: where the cleaned body is written | ci, hand, product |
| `arch` | Starts `arch` with the arguments it is given. | those of the program | hand |
| `book` | Runs the generator of the handbook of the legacy tools. | `--out <dir>`: writes under this directory (needed, when the handbook is written, for a product that has an implementation tree; not with `--check`)<br>`--check`: writes nothing and compares the output with the handbook that `generate` wrote<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | hand |
| `build:framework` | Builds the runtime and the adapters and records the freshness of the build. |  | install, hand |
| `check:exports` | Checks the exports of the runtime and the adapters. | `options` (optional) (repeats): options and arguments handed on to npm | hand |
| `check:exports:write` | Writes the exports record of the runtime and the adapters. |  | hand |
| `check:exposure` | Asks the hosted API which schemas it exposes and compares them with the specification. | `--url-env <name>`: the name of the environment variable that holds the URL of the hosted API<br>`--key-env <name>`: the name of the environment variable that holds its public key<br>`--timeout-ms <milliseconds>`: how long an answer is waited for<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | hand |
| `check:fence` | Runs scripts/check-import-fence.mjs. |  | commit, ci, hand |
| `deps:check` | Checks the dependencies of every lockfile under the root of the product against the registry. | `--sbom`: writes the software bill of materials after the check<br>`--ship-gate`: judges by the rules of the gate of a shipment (legacy/spec-tools/lib/deps/ship-gate.ts), which turn red a waiting-time warning and most parts that were not checked<br>`--complete`: judges as a complete run: every part that was not checked is red<br>`--fresh`: runs no check and answers whether the record of the last run, whatever it was, is of a complete green run, recent, and of the lockfiles of now<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | hand |
| `deps:check:gate` | Runs the check of `deps:check` with `--ship-gate`, without the installed dependencies. | `--sbom`: writes the software bill of materials after the check<br>`--fresh`: as for `deps:check`<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | hand |
| `deps:check:offline` | Checks the lockfiles under the root of the product without the registry. | `--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | hand |
| `docs:build` | Builds the documentation site. | `options` (optional) (repeats): options and arguments handed on to npm | hand |
| `generate` | Generates documents and parts of the implementation from the specifications. | `--base <ref>`: shows in the chapters what changed since this commit (a reading that is not committed)<br>`--check`: writes nothing, as `generate:check`<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | hand |
| `generate:check` | Checks that the generated files are what the specifications generate now. | `--base <ref>`: as for `generate`<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | hand |
| `hooks:install` | Runs scripts/setup-dev-env.sh. | `--bin-dir <dir>`: where the tools go<br>`--words <file>`: the word list file<br>`--owner <name>`: the repository owner<br>`--no-hooks`: installs the tools only<br>`--no-path-check`: does not require the installed tools to be first on PATH | hand |
| `lint:framework` | Lints the runtime, the adapters and the lint configuration. | `options` (optional) (repeats): options and arguments handed on to npm | commit, ci, hand |
| `lint:spec-tools` | Lints the legacy tools. | `options` (optional) (repeats): options handed on to eslint | ci, hand |
| `prepare` | Builds the framework packages after an install. | `options` (optional) (repeats): options and arguments handed on to npm | install |
| `quiet` | Starts `quiet` with the arguments it is given. | those of the program | hand |
| `samples:db` | Runs the samples against a database; a started local environment is asked for, whatever samples are named. | `sample` (optional) (repeats): the name of a sample to run (default: all the samples; one without a data table runs the wiring stage only)<br>`--no-restore`: does not bring the database back to the form of the repository after the run<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | ci, hand |
| `secrets:scan` | Scans the work tree for secrets with gitleaks. | `options` (optional) (repeats): options and arguments handed on to gitleaks | hand |
| `spec:diff` | Prints the difference of two states of the specifications. | `--base <ref>`: the earlier state to compare with<br>`--head <ref>`: the later state (default: the work tree)<br>`--out <path>`: writes the text to this file too<br>`--help`: prints the usage<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | hand |
| `test:bin` | Runs every test of `tests/` (`tests/**/*.test.mjs`): the scripts, the documents, the gate of a pull request, the list of classes, the entry. | `options` (optional) (repeats): options and arguments handed on to node --test | ci, hand |
| `test:spec-tools` | Runs the tests of the legacy tools. |  | ci, hand |
| `test:unit` | Runs the unit tests of the framework with coverage. | `options` (optional) (repeats): options and arguments handed on to vitest | ci, hand |
| `typecheck:framework` | Type-checks the runtime and the adapters. | `options` (optional) (repeats): options and arguments handed on to npm | commit, ci, hand |
| `typecheck:spec-tools` | Type-checks the legacy tools. | `options` (optional) (repeats): options handed on to tsc | ci, hand |
| `v3:arch` | Runs `arch check` through quiet. |  | commit, ci, hand |
| `v3:db` | Runs all the tests of the v3 tree that need a PostgreSQL server (`*.db.test.ts`) through quiet, which hands no extra argument on, on the server that `V3_DB_URL` and `V3_DB_MAJOR` name. |  | ci, hand |
| `v3:lint` | Runs the failing lint of the v3 tree (the rows of `tools/lint-limits.table.ts` whose effect is `fail`, the cleanliness rules of `tools/lint` among them, and its rules on the code of the modules) through quiet, which hands no extra argument on. |  | ci, hand |
| `v3:test` | Runs all the tests of the v3 tree, but those that need a PostgreSQL server, with coverage through quiet, which hands no extra argument on. |  | ci, hand |
| `v3:typecheck` | Type-checks the v3 tree through quiet. | `options` (optional) (repeats): options and arguments handed on to tsc through quiet | commit, ci, hand |
| `verify` | Verifies the specifications and traces them to the tests. | `path` (optional): the tree of domain specifications to verify (default: the one that product.md declares); with a path, the root of the product is searched upward from that path and `--root` does not decide it<br>`--fail-on-unclassified`: exits 1 when a warning is not in the ledger<br>`--implemented-base <product.md>`: the product.md to compare the implemented range with<br>`--list-out-of-scope`: prints the names of the specifications outside the implemented range<br>`--root <path>`: the root of the product, the directory of product.md (default: searched upward from the place the command is called from) | commit, ci, hand |
