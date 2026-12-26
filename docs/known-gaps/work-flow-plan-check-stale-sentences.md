# Sentences of docs/rules that say the gate does not read the lines of a plan are stale since ST-160

Since ST-160, `gate brief-form` reads the tags, the parent, the `[質問]` and `[未確認]` lines left, and the cells of the test cases of the plan of an SBI (the rules `brief-form-plan-tag`, `brief-form-plan-parent`, `brief-form-plan-open` and `brief-form-plan-test`). It also reads a plan that the pull request carries unchanged from the base, for the open questions only, when the kind is not `module` or `contract`. These sentences of `docs/rules/` say otherwise, and ST-160 does not change `docs/rules/`:

- [brief-writing.md](../rules/process/common/standards/brief-writing.md): the sentence in the light form (what `brief-form` reads) that it does not read what stands under the headings, the sentence after rule (3) that the text of the form of an SBI plan is not read, and the sentence that a brief carried from the base without a change is outside the check (a plan is now read for the open questions), and the row of the table of how a brief is verified that says that only the head and the headings of the form of an SBI plan are read.
- [work-item-forms.md](../rules/process/common/standards/work-item-forms.md): the rows of the table of how an SBI plan is verified that say "検査はまだ無い" for the tags, the open questions, the parent and the empty cells of the test cases, and the sentence that points to `work-flow-checks-not-built.md` for them.
- [work-flow.md](../rules/process/common/playbooks/work-flow.md): the `done_when` of the step `plan`, whose command counts the lines `[未確認]` and `[質問]` by `grep -c` and is described as a check by hand that stays until the checks come in.

The next change that touches one of these documents corrects the sentences and deletes this file.
