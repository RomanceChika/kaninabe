# Brief ST-56: Run the unbound fixture
Version 1.
Started: 2026-12-14T10:41Z
Kind: stopper

## 1. Goal
- Exercise the unbound case of brief-run.
## 2. Base
- dev: 3a6e0fd70e5faa449488499b79188e0ce5156e42
- needs: none
## 3. Read
- docs/handoffs/ST-56.md
## 4. Scope
- may change: none
- must not change: none
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/ST-56.md | add | the brief |
## 5. Commits
- none
## 6. Procedure
- none
## 7. Facts
- command: `true`
  expected: exit 0
  measured: exit 0
- command: `echo "$NOT_GIVEN_VAR"`
  expected: exit 0
  measured: exit 0 with the variable supplied
## 8. Done when
1. command: `true`
   expected: exit 0
   fails when: the command fails
   when: planning
## 9. Review points
- none
## 10. Left to the implementer
- none
## 11. Not in this unit
- none
## 12. Stops
- none
