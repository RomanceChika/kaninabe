---
doc_type: access_spec
scope: common
id: card-access
entity: card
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

# 利用者カードのアクセス権限

- カードの行を作る口は持たない — カードの発行はこの版では仕様化しない。

<!-- AUTO-GENERATED:access-matrix -->
<!-- /AUTO-GENERATED:access-matrix -->
