# The table of strict-review paths and the record field of the attack round are not built yet

The step `attack` of [review.md](../rules/process/common/playbooks/review.md) runs for a strict PR (permissions, SQL emitters, identity and actor, secrets and scans, `.github/**`, migrations, gates and hooks). There is no table of paths for it yet, so until one exists reviewer-a decides from the paths of the diff, and nothing reads that decision.

There is also no field in the review record where the attack round, the holes it found (assumption, fact, place to fix) and the fix target (a test, a check or a generator PR) are written. A hole with no named target is kept as a known gap by hand.

Both are to come with F4 of the new development flow: a table of paths in the form of `tools/gate/ai-tool-config.tsv`, the gate that decides strictness from the diff, and the record field. The change that adds them deletes this file.

Also not built: a check that measures whether the list of viewpoints in [security-viewpoints.md](../rules/process/common/standards/security-viewpoints.md) brings out holes (for example, a set of seeded changes that the list plus an attack round must find). Until it exists, the only evidence is one trial, which found that reading alone with the list did not bring out the holes and that running inputs did.
