# No check of the kinds of the values that a screen hands in

The engine of the runtime takes values whose kind was checked where they came from (`packages/runtime/SPEC.md`). `decideAffordance`, which tells a screen whether to show a button, takes its values from the caller, and the interface book does not say who checks them. A text in the place of a boolean could make a condition true there.

- **What it can reach.** Only what is shown. The answer is an `Affordance` and never a `Permit`; the operation itself reads the row again, checks the kinds and is judged by the database.
- **Where it closes.** In the unit that brings `./permission`: it checks the values by the column types of the plan, as the executor does, and permits nothing for a value of another kind.
