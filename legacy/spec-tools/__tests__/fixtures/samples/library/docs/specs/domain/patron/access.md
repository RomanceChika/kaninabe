---
doc_type: access_spec
scope: common
id: patron-access
entity: patron
reads:
  - by: patron
    scope: all                    # 誰が借りているかは館内で共有される(閉じた館内サービス)
  - by: librarian
    scope: all
  - by: loan_owner
    scope: none                   # loan 文脈のロール。利用者の閲覧は patron として行う
  - by: hold_owner
    scope: none                   # hold 文脈のロール。同上
  - by: anonymous
    scope: none
  - by: system
    scope: all
creates:
  - by: system                     # 行を作るのはサインインの帰り道だけ(入口は auth.md の runs と actions の scans)
fields_hidden:
  - field: card_number            # 利用者番号はカウンターの本人確認に使う
    from: [patron]
---

# 利用者のアクセス権限

- 利用者の行はサインインの帰り道だけが作る(窓口の手続きを済ませ、行がまだ無い人。auth.md の決定表の行と actions の README の scans が入口)。

<!-- AUTO-GENERATED:access-matrix -->
<!-- /AUTO-GENERATED:access-matrix -->
