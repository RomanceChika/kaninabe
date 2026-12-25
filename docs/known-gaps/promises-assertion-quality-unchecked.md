# No tool checks what the tests of a promise assert

`promises` checks that each promise has a test and a control whose titles start with its id, and that they passed. It does not check that the test derives its value from a call of the public entry (P12 (b)), or that the control is a near-miss of the test, one edit away (P12 (c)). A test that asserts nothing, or a control that has nothing to do with the test, is green.

Until a later unit adds a check for them, reviewers read these two points on each promise.

Closing it: a change that checks (b) and (c) with a tool, and deletes this file.
