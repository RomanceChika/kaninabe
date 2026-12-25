# The design book has no section for the SQL rules and the one-reading rule yet

[security-viewpoints.md](../rules/process/common/standards/security-viewpoints.md) names two rules that the design book is to own: the rules around SQL, and "a written value reads one way; a value that reads two ways is an error". It only points to the design book and does not copy their content.

The design book has no section for either rule yet. Until the section is written, a review cannot cite them, and the reviewer lists the area as not covered. Writing the section is a separate change; the one that does it deletes this file.

Related: [security-viewpoints.md](../rules/process/common/standards/security-viewpoints.md) steers a review in the same way as the documents of [work-flow-not-in-ai-tool-config.md](./work-flow-not-in-ai-tool-config.md), and it is not in the list of `tools/gate/ai-tool-config.tsv` either; a later change that weakens it is not asked for a reading of its `config` path until the list names it.
