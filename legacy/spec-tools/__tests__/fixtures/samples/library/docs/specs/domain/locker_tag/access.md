---
doc_type: access_spec
scope: common
id: locker_tag-access
entity: locker_tag
reads:
  - by: librarian
    scope: all                    # 発行の取り残しを窓口で確かめるため全件
  - by: patron
    scope: none                   # 結果は発行した操作の応答で返す。行を読み直す口は持たない
  - by: loan_owner
    scope: none
  - by: hold_owner
    scope: none
  - by: anonymous
    scope: none
  - by: system
    scope: all
creates:
  - by: patron
    # 発行を頼む利用者(patron_id)は locker_tag.create の owner(作成者で埋める欄)で、実行者で埋まる。
    # この欄を根拠にする文脈ロールは持たないので、self_assign で受け入れる役も無い
writes:
  # 結果と取り残しの記録の欄は system だけが書く(ADR-0025 の条件 1・3)。人間のロールの規則は作らない。
  # 書くのは生成された external の段と掃除の job だけで、手書きのコードからは書けない
  - by: system
    fields: [tag_code, checked_at, released_at, inflight_until]
---

# ロッカー札のアクセス権限

- 結果の欄(`tag_code`)・`checked_at`・`released_at`・`inflight_until` を人間のロールが書ける規則は作らない — 利用者が確定の結果や取り消しの完了を偽れる口になるため。
- 削除は持たない — 取り消しの完了は `released_at` の記録で表し、行は残す(データの保持の既定は無期限)。

<!-- AUTO-GENERATED:access-matrix -->
<!-- /AUTO-GENERATED:access-matrix -->
