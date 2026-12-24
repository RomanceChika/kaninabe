# Four rows of `arch/v3/stoppers.json` name a check that was decided not to be built

The rows R76 (`gate authors`) and R127, R128 and R138 (`gate brief`) in force name a check that is not in the table of the commands of `gate`, and no unit builds it: `gate authors` was dropped by the decision of 2026-12-18 (the planner writes the tests first, and the implementer cannot change them; Issue 207, comment 8015778506), and `gate brief` was not built (Issue 207, comment 8015730197). `arch stoppers` does not read the pairs, so these names are not seen.

- **What is kept by other means.** Reading in a separate session is not read by a machine (it is declared by the one who reads, and cannot be shown); the rule and the review keep it.

Closing it: the change that makes the rows of `arch/v3/stoppers.json` right for these four rows (a name of a check that exists, or the mark "no check" or "pair unconfirmed" with its unit) deletes this file; the unit that reduces the unsure pairs of Stage 1 holds it.
