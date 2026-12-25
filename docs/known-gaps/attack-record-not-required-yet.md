# A strict pull request is named, but no gate asks it for the record of an attack round

The table `tools/gate/security-paths.tsv` says which paths make a pull request strict, and `gate judge` prints each path of the diff that the table lists, with the reason ([security-viewpoints.md](../rules/process/common/standards/security-viewpoints.md)). The lines are information only: a strict pull request with no record of an attack round (a round in which a reviewer tries to break the change) passes like any other, and the review record has no field that could hold one.

The requirement and the field are left out on purpose, because no document describes the steps of an attack round yet, and a gate must not ask for a step that is not written. They land with those steps, in the change of ST-185, which reads the same function of the gate (`securityPaths`). That change deletes this file.
