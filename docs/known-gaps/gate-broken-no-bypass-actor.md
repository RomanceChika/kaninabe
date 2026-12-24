# When the gate is broken, the fix cannot pass, and no bypass actor exists, the playbook has no exit

Case 1 of `docs/rules/process/common/playbooks/gate-broken.md` is: a step of the gate cannot run on GitHub, so every pull request, the one that fixes it included, is red. Its only exit is that the owner merges the fix with the bypass of the ruleset of the default branch, and only when the owner's actor is in that ruleset's bypass list. When the list is empty, or the owner's actor is not in it, the playbook stops and reports to the owner. It has no other exit.

Why it is undecided: as far as the REST API shows, the bypass lists of the three rulesets (`dev`, `main` and tags) are empty (permissions may hide something, so this is not certain). What to do then is a decision about repository settings, which only the owner makes; it is not a condition of the exit of Stage 0. The playbook does not give a way to change a ruleset, and the agent that stops there does not run any plan that changes ruleset settings by itself.

What exists today: the playbook stops and reports. If the gate breaks in this way, no pull request can be merged until the owner decides and changes the settings.
