# Nothing checks that the owner approved a change to the text of a principle

Every change to the text of a principle (other than a typo or link fix that keeps the meaning), including adding a new principle, needs the owner's approval of the wording itself ([development-flow.md](../rules/process/common/development-flow.md), "持ち主の承認が要る種類"). No check reads this: a PR that changes a file of `docs/rules/principles/` without a line in its body that points at the record of the approval passes. A check could ask for that line; whether the owner really read the text cannot be read by a machine.
