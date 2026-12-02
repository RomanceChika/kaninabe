---
doc_type: entity_spec
scope: common
id: branch-entity
entity: branch
label: 分館
fields:
  - name: id
    type: uuid
    auto: true
    label: 分館ID
    personal: false
  - name: name
    type: string
    max_length: 40
    required: true
    label: 分館名
    personal: false
  - name: founding_card_id
    type: ref(card)
    required: true
    label: 開館時の利用者カード
    description: 分館と最初の利用者カードは同時に生まれる(互いを必須で指す循環。1 つの文で作る)
    personal: false
---

# 分館

- 分館と開館時の利用者カードは互いを必須で参照する — 外部キーは遅延できない(普通の外部キー)。2 行は 1 つの文(データを変更する CTE)で一緒に作る。
- 行を作る・直す口は持たない — この版では分館の登録を操作にしない(行は種まきとテストの world だけが作る)。

<!-- AUTO-GENERATED:field-table -->
<!-- /AUTO-GENERATED:field-table -->
