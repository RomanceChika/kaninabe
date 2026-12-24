# The product repository has no guard of its own

No workflow of the product repository refuses a feature pull request or a deploy workflow, and the product has no fixture that shows it. Whether one is needed is decided in the cutover work, not in Stage 0 (the decision of 2026-12-24; Issue 207, comment 8024698192).

Closing it: the cutover work decides whether the guard is needed; if it is, the change that adds it and its two fixtures deletes this file; if it is not, the change that records that decision deletes this file.
