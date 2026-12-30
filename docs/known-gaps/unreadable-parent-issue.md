# A parent issue that cannot be read turns every pull request red

The step of `.github/workflows/pr-gate.yml` that gives the gate the comments reads the comments of every issue that `plan/pbis.yaml` of the base names. When one of them cannot be read, the step ends with "could not run", as it must: a gate that goes on without the comments would take a missing answer for no answer. So a row whose issue does not exist turns every later pull request red, and so does an issue that is deleted after its row was merged, or one that holds a comment in a form that the step does not know.

Nothing checks before the merge that the issue of a new row can be read. The pull request that adds the row is judged with the list of the base, which does not have the row yet, so it is green. Afterwards the row cannot be repaired by an ordinary pull request: that one is red as well, and `gate unit-form` refuses to change or remove a row. The way out is [gate-broken.md](../rules/process/common/playbooks/gate-broken.md).

Until this is closed, whoever reviews a pull request that adds a row opens the issue that the row names, and an issue that the list names is not deleted. Reading, before the merge, the issue of every row that the head adds closes the first case. An issue that changes after the merge stays a case for the way out.
