# The workflow check does not read what the steps of a required job do; the `.github/**` review is the guard

`scripts/check-workflows.mjs` (pr-gate, run from the base) fixes the shape that makes each required job run: no `continue-on-error`, no `uses:`, and, for a row of `scripts/required-contexts.tsv` with 4 columns, the exact `if:` and `needs:` of the job. A required check that is skipped counts as passed, so this closes a change that skips the job through its own `if:` or `needs:` (ST-129).

**Not closed:** the steps of a required job, and the settings of the jobs it waits for, are the head's own definition (ci.yml runs on `pull_request` from the head). The check does not read them, so a required check can succeed without checking what it names. What guards this today is the review of every change under `.github/**` by both reviewers. It is not a check.

**A procedure to change the `if:` or `needs:` of a required job is not decided** (a separate unit). The table is the base's, so a change of both the job and the table is read against the old table. Until the procedure exists, do not change them.

**A product with a 2-column `required-contexts.tsv`** fixes neither `if:` nor `needs:` (it still refuses `continue-on-error` and `uses:`); it adds the two columns when it pins this table.

**Sentences that no longer match the code after ST-129** (ST-129 does not touch `docs/rules/`): in `AGENTS.md`, the sentence of the `.github/**` review about the `secrets` and `checks` jobs; in `docs/rules/process/common/development-flow.md`, the row of the table "どの検査が何を守るか" with the same meaning, the list of what a product receives, the line that describes `scripts/required-contexts.tsv`, the list of keys the reader reads, and (d) of "これが与えないもの". A later unit corrects them.

**The reader is not a YAML parser.** `scripts/check-workflows.mjs` reads the few things it needs line by line; for the files of the required checks it reads a closed list of line forms and treats any other form as a finding. The list is not proven equal to the YAML reader of GitHub. What guards a form that the two read differently is the `.github/**` review. A parser in the base checkout would end the class; it is a unit of its own. The closed list is applied to the files of the required checks only. The files of the privileged table are held to a separate, narrower set of line rules, which is not a closed list; the other workflows are read by the same reader but held to neither. For all of them the `.github/**` review is the guard.
