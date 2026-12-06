---
doc_type: invariant_spec
scope: common
id: room_pass-invariants
invariants:
  - id: INV-ROOM_PASS-001
    statement: 同じ利用者が同じ閲覧室について持てる有効な予約(発行中・発行済み)は1件までである
    entities: [room_pass]
    formal:
      type: uniqueness
      keys: [patron_id, room]
      where: state in [pending, confirmed]
    enforced_by:
      - kind: db_constraint
        ref: room_passes_active_unique
---

# 入室コードの不変条件

- 予約の行の id が主キーで一意であることは二重を止める根拠に数えない — 止めるのは上の業務キーの一意で、`failed` で閉じれば枠が開く(ADR-0025)。

<!-- AUTO-GENERATED:invariant-table -->
<!-- /AUTO-GENERATED:invariant-table -->
