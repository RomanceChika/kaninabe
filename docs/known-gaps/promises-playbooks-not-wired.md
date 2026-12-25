# `promises playbooks` is not run on the real tree

The check `promises playbooks` (a playbook names no model or person) is not run on the real tree of this repository, because one playbook of it names a model. Until a run is wired, it is a tool that is started by hand and is not a guard: nothing stops a playbook that names a model or a person.

Closing it: the unit of the small corrections (the one before the first unit of Stage 1) fixes the playbook and adds the wiring that runs `promises playbooks` on the real tree, and deletes this file.
