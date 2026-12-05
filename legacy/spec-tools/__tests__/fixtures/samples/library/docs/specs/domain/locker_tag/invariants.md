---
doc_type: invariant_spec
scope: common
id: locker_tag-invariants
invariants:
  - id: INV-LOCKER_TAG-001
    statement: 同じ利用者が同じロッカーについて持てる有効な予約(発行中・発行済み)は1件までである
    entities: [locker_tag]
    formal:
      type: uniqueness
      keys: [patron_id, locker]
      where: state in [pending, confirmed]
    enforced_by:
      - kind: db_constraint
        ref: locker_tags_active_unique
---

# ロッカー札の不変条件

- 予約の行の id が主キーで一意であることは二重を止める根拠に数えない — 止めるのは上の業務キーの一意で、`failed` で閉じれば枠が開く(ADR-0025)。

<!-- AUTO-GENERATED:invariant-table -->
<!-- /AUTO-GENERATED:invariant-table -->
