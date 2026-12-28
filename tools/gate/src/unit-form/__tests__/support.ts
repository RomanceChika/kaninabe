export const BRIEF = `brief: 1
id: C-16c
parent: 398
kind: module
goal:
  - 検査の結果から view の SQL を作れる
scope:
  touches:
    - compiler/emit/src/view/
    - arch/v3/interfaces.md#7
  not_ours:
    - C-16d
stops:
  - 隣の module の public API を変えないと進めない
`;
export const PLAN = `plan: 1
brief: C-16c
design_changes:
  - at: arch/v3/interfaces.md#7.2
    decides: view の列の順
content_at:
  - compiler/emit/src/view/__tests__/
done_when:
  - check: v3:test
  - check: vitest
    target: compiler/emit/src/view/__tests__/view.test.ts
questions: []
`;
