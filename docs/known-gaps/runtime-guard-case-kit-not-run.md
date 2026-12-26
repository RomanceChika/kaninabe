# The case kit of `expr` is not run on the engine of the runtime

The interface book says that `evaluateGuard` of `@kaninabe/runtime/engine` passes the case kit of `expr` (`SEMANTIC_CASES`). No test runs the kit on the engine: the runtime may not import `expr`, and the kit is not merged yet.

- **What stands in for it.** The tests of RT-020 to RT-036 fix the same rules by hand, so a difference between the two sides shows only where both tests disagree with each other, and nobody compares them.
- **The limits of a date-time.** Which texts are read as a date-time, and the order of two texts by code point, were compared with PostgreSQL 16 by hand once, and no test compares them with a real database.
- **Where it closes.** In the units that compare the runtime, the database and the reference in `conformance`: they run the kit and the limits on all of them.
