import { BRIEF } from "./judge-repo.ts";

// A correct brief of the light form (ST-122), shared by the tests that read it.
export const light = `# Brief ST-99: a change

Version 1.

Started: 2026-12-24T00:00Z

Kind: stopper

Needs: none

## 1. Goal

- a

## 4. Scope

- may change: none
- must not change: none
- named:

| path | change | why named |
|---|---|---|
| ${BRIEF} | add | brief |

## 8. Done when

| state | expected |
|---|---|
| a | b |

## 12. Stops

- none
`;
