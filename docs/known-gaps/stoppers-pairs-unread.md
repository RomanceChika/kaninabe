# `arch stoppers` does not read the pairs of `arch/v3/stoppers.json`, and 108 rows in force are unsure

`arch stoppers` judges the shape of the table: every id of `arch/v3/rule-ids.json` has a row, every named check is a row of `checks` with units of `arch/v3/work-units.json` or an id of `tools/checks.table.ts`, and every row in force has one of three marks. It does not judge the pairs.

- **The names of `checks` are copied, not judged.** A row that has `checks` carries the names written in the check column of the design record. That a named check really stops that rule, and that the list of names is all of them, is not judged by any check.
- **108 rows in force are marked `unsure` (of 156 in force at this unit).** The pair of a marked row was not confirmed, and the rows were not read again; a row that was marked because a word of the check column was misread is among them.

Closing it: a change that reads each of the 156 rows in force against its rule and every check that stops it, puts all the names of the checks that stop it on its row, takes `unsure` off every row (the ids of `arch/v3/stoppers-open.json` leave its `unsure`), and adds a check that fails when a named check does not stop the rule of its row, or when a check that stops the rule is not named in the `checks` of its row, deletes this file.
