---
doc_type: entity_spec
scope: common
id: card-entity
entity: card
label: 利用者カード
fields:
  - name: id
    type: uuid
    auto: true
    label: カードID
    personal: false
  - name: branch_id
    type: ref(branch)
    required: true
    label: 発行した分館
    personal: false
  - name: label
    type: string
    max_length: 40
    required: true
    label: カードの表示名
    personal: false
---

# 利用者カード

- 発行した分館を必須で参照する — 分館の `founding_card_id` と合わせて必須の循環になる(同じ文で作る)。
- 行を作る・直す口は持たない — この版ではカードの発行を操作にしない。

<!-- AUTO-GENERATED:field-table -->
<!-- /AUTO-GENERATED:field-table -->
