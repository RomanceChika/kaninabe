# The fixed sets of `arch/v3/stoppers-open.json` only shrink, and nothing stops an id from coming back

The fixed sets (`unsure` and `none`) list the ids that may carry a mark. The rule is that they only shrink.

- **The test sees only the unit's list.** `tools/arch/src/__tests__/stoppers-table.test.ts` checks that every id of the sets is in its own list of this unit (108 ids for `unsure`, 0 for `none`). It does not compare the sets with an earlier version of the file.
- **A return is not stopped.** Putting an id back into a set and its mark back on its row, after the id was taken out, passes every check.

Closing it: a check that compares `arch/v3/stoppers-open.json` with its version at the base commit of a change, and fails when an id is in a set that was not in the base set (including an id that was taken out earlier), deletes this file.
