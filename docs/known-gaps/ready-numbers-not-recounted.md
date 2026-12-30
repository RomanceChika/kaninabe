# Nothing counts again the numbers that the maker of a pull request writes in `ready`

Before a round of review is asked for, the maker writes in the record what was checked and how much of it is left ([development-flow.md](../rules/process/common/development-flow.md), "作る側の確かめ(`ready`)。"). The gate reads the numbers, the commit and the order. It does not open the evidence file that the sha256 names, count again what a search or a run gives, or judge whether the reason in `none` is true. Nor does it know whether the reading was done by a session that did not write the change, or how many readings there were beyond those that are written. A maker that writes numbers without doing the work passes. The reviewers, who get the evidence files, and the share of first rounds without findings show whether the numbers were true.

The units in the table of those that are not asked are outside the rule until they are merged. The gate judges by the table of the base every round of an open pull request, so a later change that asks for more also asks it of rounds that are already pushed: that change looks at the open pull requests first.

Close it in two steps: a script counts the lines of `same-words` again from the words in the evidence file, and CI runs the patches of `mutants` again. Delete this file when both are in the gate, or name here what is left.
