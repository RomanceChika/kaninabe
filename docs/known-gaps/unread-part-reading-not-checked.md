# Nothing checks how a part that a reviewer did not read was read by another session

When reviewer-b says that it did not read a part of the diff because of what the part is about, another session of the actor of reviewer-a reads the whole diff, and the rounds are recorded as [development-flow.md](../rules/process/common/development-flow.md), "reviewer が一部を見ていないと答えたとき", says. No gate checks this. `gate judge` reads the verdicts and the links of the rounds, not the text of the answers: a round of reviewer-b recorded as clear passes even when its answer names an unread part that nobody else read, and the round of the other session looks like any other `full` round of reviewer-a. The description of the pull request and its comments hold what the record cannot. An answer that says that no part is unread is taken at its word, even when its list of files leaves one out.

The rule does not apply to the pull requests of a product. The gate of a product cannot see an unread part either, and there a re-review reads only the fix, so an unread part could be lost without anything turning red. When a reviewer of a product's pull request says that it did not read a part, the work stops and is reported. Extend the rule to products together with a check in the gate that supports it.

What is weaker when the rule is used: for that part, the two readers may be the same model, so they may miss the same thing.

Look at the rule again when the stage that follows Stage 0 ends, and count the pull requests that used it. If reviewer-b reads those parts by then, delete the rule and this file. If the rule is used often, give the record a field for the reading, so that the gate can ask for it.
