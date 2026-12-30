# After a comment, an older green of the gate can stay in some cases

`.github/workflows/gate-rerun.yml` runs the newest pr-gate run of the head again when the owner of the repository adds, edits or deletes a comment on a pull request. The required check `gate` keeps an older green, which was given before the comment, in these cases:

The workflow tried and ended red ("an older green of the gate may still stand"):

- **GitHub does not do what is asked.** A call fails four times, a run does not start again or does not end after a cancel, or the waits together take longer than the workflow allows.
- **An answer has another form than expected.** An id, an attempt or a head sha that does not look like one is not used.
- **The green run is older than 30 days.** GitHub does not run such a run again.
- **The re-runs are used up before a green is gone.** Near the limit of 50 re-runs the workflow runs the gate again and cancels it, so that no green is left. A green stays when the gate ends green before each cancel, when its job is not there before each cancel (the check of the attempt before counts then), or when the last attempt is green already.
- **New runs of the gate keep starting.** The workflow follows three of them.

The workflow says nothing:

- **It does not start, has not started yet, or is stopped.** Between the comment and the job of the re-run there are some seconds; a runner can fail, and the time limit of the job can stop it.
- **A comment on a line of the diff, or a review.** The events of these run the definition of the pull request itself, so a workflow on them may not hold the write right that a re-run needs ([development-flow.md](../rules/process/common/development-flow.md), "何から守るか").
- **A comment of another account.** Only the owner's comments start the workflow; the reviewers answer with that account.
- **A comment on the parent Issue.** It does not belong to one pull request.
- **Two pull requests with the same head commit.** The runs are found by the head, so the newest one can belong to the other pull request.

The other way round, a commit that is pushed in the same seconds as a comment can have its run of the gate cancelled by the re-run of the older head: no green is left then, and the check stays cancelled or is not there.

In each of them an edit of the description of the pull request starts a new run of the gate. A re-run uses the event and the base commit of its run, so a rule that came to the base later is applied only by a new run.

Not yet seen on GitHub, and read on the first pull request after this workflow is on the default branch:

- that the comment starts the workflow from the default branch with the rights written in it, and that its token may run a green run again (the re-run was seen once with another token, on a red run)
- that a re-run which is cancelled when its job `gate` is there leaves the check as cancelled. A run that is cancelled before that has no job at all (seen on two first attempts), so the workflow waits for the job and reads it again afterwards.

A check at the merge that compares the time of the newest comment with the start of the last attempt of the gate would close all of these. It does not exist yet.
