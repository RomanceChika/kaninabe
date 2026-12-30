# After a comment, an older green of the gate can stay in some cases

`.github/workflows/gate-rerun.yml` runs the newest pr-gate run of the head again when a comment of the owner of the repository is written, edited or deleted in the conversation of an open pull request. In the cases below the required check `gate` keeps the result that it had before. An edit of the description of the pull request starts a new run in each of them.

- **A comment on a line of the diff, and a review.** They do not start the workflow. Their events run the definition of the pull request itself, so a workflow on them may not hold the write right that a re-run needs ([development-flow.md](../rules/process/common/development-flow.md), "何から守るか").
- **A comment that somebody else wrote, a closed pull request, a pull request from a fork, and a head without a run of the gate.** Nothing runs again. The reviewers answer with the account of the owner; a pull request that is opened again gets a new run; the gate refuses a fork.
- **GitHub no longer runs the run again.** It does so 50 times at most, and for 30 days after the run first started. The workflow then ends red, and an older green stays.
- **The red of the workflow is not on the pull request.** It is in the list of the runs of the default branch, and its log says that an older green may still stand. This holds for every end where the gate could not be run again.
- **The list of the runs is behind.** A run that started before the comment and is not in the list yet when the workflow looks first counts as a run of after the comment, or, when the list is empty, as no run. A newer run that is not in the list yet can be cancelled by the re-run of the one before it; the result of the re-run stands then.
- **The workflow is stopped from outside.** A runner that fails, a cancel by hand and the time limit of the job end it without its words.
- **A comment on the parent Issue.** It belongs to no pull request, so nothing runs again.
- **Two pull requests with the same head commit.** The runs are found by the head, so the newest one can belong to the other pull request.

Until the workflow has asked for the re-run, the older result stands. That is some seconds after the comment; it is longer while a run of the gate, or the workflow for an earlier comment on the same pull request, is under way. A re-run uses the event and the base commit of its run: a rule that came to the base later is applied only by a new run.
