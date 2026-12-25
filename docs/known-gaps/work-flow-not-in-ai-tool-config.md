# work-flow.md and work-item-forms.md are not in the list of `tools/gate/ai-tool-config.tsv`

[work-flow.md](../rules/process/common/playbooks/work-flow.md) carries steps of the gates (the reviews, the stops before a PR and a merge), and [work-item-forms.md](../rules/process/common/standards/work-item-forms.md) says which steps a light SBI may skip, so both meet criterion (ii) of [ai-tool-config.md](../rules/process/common/standards/ai-tool-config.md). The two playbooks of the same kind, `review.md` and `pr-to-merge.md`, are in the list; these two are not, because the list lives under `tools/` and the change that added the playbook does not touch `tools/`.

Until the list names them, a later change that weakens either document is not asked by the gate for a reading of its `config` path. Adding the rows is a separate change that touches `tools/gate/ai-tool-config.tsv`.
