# The nightly run does not call `gate stage` or `metrics stop`

The workflow [ci.yml](../../.github/workflows/ci.yml) has a `schedule`, and `plan/dates.json` is read by `gate stage` and `metrics stop`, which tests show. But no step of the night calls either command, so a date that has passed, or a stage that has not ended, is not seen by the night.

Closing it: a change that adds the two calls to the night, after the night has been run once on the state of `dev` to see whether it turns red (the dates and the stop criteria mean something from Stage 1 on), deletes this file. It is put in the small bundle of fixes before the first unit of Stage 1 (the ruling of Issue 207, comment 8027259747).
