# What a list reads is not decided: the API view or the base table

`QueryPlan.source` of `compiler/plan` is a plain `QName`. Section 14 of the interface book says that it is the API view when `via` is `'rls'`. The prototype that ran the lists read the base table there, under the rights and the policies of the reader.

- **Why.** A policy keeps rows from a reader, and no column. A view can leave out a column that a role may not see; a read of the base table needs another guard for it, and none is decided. So the book is not changed to match the code that ran.
- **What it costs.** Nothing yet: no unit makes or prints a `QueryPlan`. A unit that guesses would show a hidden column or read a view that nobody makes.
- **Where it closes.** Before the plan of `lower/query`, which fills the field, or of the unit of `emit/sql` that prints the reads, whichever comes first: the strategist decides what guards a hidden column, and the note of section 14 and the comment in `compiler/plan/src/query.ts` say so.
