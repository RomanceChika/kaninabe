# work-flow.md, work-item-forms.md and security-viewpoints.md are not in the list of `tools/gate/ai-tool-config.tsv`

[work-flow.md](../rules/process/common/playbooks/work-flow.md) carries steps of the gates (the reviews, the stops before a PR and a merge), and [work-item-forms.md](../rules/process/common/standards/work-item-forms.md) says what the brief of a PBI and the text of a pull request hold, so both meet criterion (ii) of [ai-tool-config.md](../rules/process/common/standards/ai-tool-config.md). The two playbooks of the same kind, `review.md` and `pr-to-merge.md`, are in the list; these two are not, because the list lives under `tools/` and the change that added the playbook does not touch `tools/`.

[security-viewpoints.md](../rules/process/common/standards/security-viewpoints.md) steers reviews in the same way and is not in the list either.

Until the list names them, a later change that weakens any of these documents is not asked by the gate for a reading of its `config` path. Adding the rows is a separate change that touches `tools/gate/ai-tool-config.tsv`.
