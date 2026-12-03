---
doc_type: access_spec
scope: common
id: branch-access
entity: branch
reads:
  - by: patron
    scope: all
  - by: librarian
    scope: all
  - by: loan_owner
    scope: none
  - by: hold_owner
    scope: none
  - by: anonymous
    scope: none
  - by: system
    scope: all
---

# 分館のアクセス権限

- 分館の行を作る口は持たない — 分館の登録はこの版では仕様化しない。

<!-- AUTO-GENERATED:access-matrix -->
<!-- /AUTO-GENERATED:access-matrix -->
