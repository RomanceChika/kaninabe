# No tool and no test reads the ids or the `rule` sentence of `arch/v3/rule-ids.json`, and the document its `rule` sentence names is not in this repository

The file is a copy, byte for byte, of the list of ids of the design log (1,669 bytes, 167 lines, 162 `ids` from P1 to P15 and from R1 to R147, with no id twice and none missing). It is kept as given, so its values and its `rule` sentence are not changed here. There is no tool and no test that reads the `ids` or the `rule` sentence yet. The check that will read it, `arch stoppers`, is added by S0-1b-G.

The check `design-hash` (`tools/arch/src/design-hash.ts`) compares the bytes of the file with its row in `arch/v3/design-files.sha256`, so a change of the file alone is red. No check reads the ids or the `rule` sentence: an id that is wrong or missing in the file and its row together is seen by no check.

The `rule` sentence says that each id has a row in `arch/v3/stoppers.md`; that is a path of the design log. The document is not in this repository and is not imported as prose (S0-1b-G adds a table of the parts that the judgment uses), so the sentence cannot be followed as written and the ids cannot be matched to rows here.

When S0-1b-G adds the table that the judgment uses and the check that reads it, it decides whether to correct the `rule` sentence and the row of `arch/v3/design-files.sha256`, or why it does not, and then removes this file in the change that closes the gap.
