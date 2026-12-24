# The Stage 0 rows of the unit table do not all match what was merged

This is a fact about `dev` at commit 60187e99c00c6a05f3b94fb45471b705ad09dff0. The change that adds this file brought the Stage 0 rows of `arch/v3/work-units.json` to the units merged up to that commit. A unit merged after that commit is not reflected in the table.

Three things are still not matching as of that commit:

1. The rows S0-1a and ST-27 keep their old values. Measured the way the other rows are measured (the code and test lines of the merge commit of the unit's PR), they are 2,432 lines and 2,282 lines of code and tests, above the limit of 1,800. The limit was decided before both merges, but both units were merged before the gate judged the size of a PR, so the rows are not changed.
2. The original rows of the units that were split (S0-2b, ST-26, S0-2c, S0-4b, S0-2d, ST-28) and the rows that name a host (ST-15, ST-16, ST-17, ST-22, ST-23, ST-26) have no record file under `records/`. What to do with them is not decided. S0-2c-2b was merged (aabe022) and its brief puts this out of its scope. The unit that owns it is the first unit of Stage 1 that derives the merged rows of the plan table from the records by machine.
3. The Stage 0 rows that had no merged PR at that commit were not measured, so their values are unchanged.

The last two are input to that Stage 1 unit.
