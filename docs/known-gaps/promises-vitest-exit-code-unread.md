# `promises` does not read the exit code of vitest

`promises` reads the JSON report of vitest and judges the test files of the modules that have a promise. An error that is thrown outside a test (an unhandled rejection or a throw in a timer after the tests) makes vitest exit 1 and does not show in the JSON report, so the report alone can be green when the run is not.

Closing it: the unit that wires `promises` into a run of the tests also reads the exit code of vitest, and deletes this file.
