---
doc_type: data_table
scope: backend
id: table-cards

table: cards
entity: card

# RLS の select ポリシー全数は access_spec の reads から生成する
policies_migration: 20260912110106_policies_cards.sql

# 表の DDL（列・型・NOT NULL・主キー・導出 CHECK・索引・外部キー・RLS・comment on）は
# entity_spec と この宣言から生成する
ddl_migration: 20260911080008_ddl_cards.sql

# 外から届く `surface` のビュー(列は entity_spec、隠し列は access_spec の fields_hidden が正)
surface_migration: 20260912130106_api_view_cards.sql

# 必須の循環(branches.founding_card_id と対)。外部キーは遅延できない普通のもの
foreign_keys:
  - column: branch_id
    references: branches
    on_delete: no_action

test_cases:
  - id: TC-TABLE-CARDS-001
    type: integration
    covers: [success]
    spec_ids: [table-cards]
    implementation: app/src/infrastructure/__tests__/schema/data-table-parity.test.ts::cards の宣言どおりの実体だけが DB にある
  - id: TC-DDL-CARDS-001
    type: integration
    covers: [success]
    spec_ids: [table-cards]
    implementation: app/src/infrastructure/__tests__/schema/ddl-parity.test.ts::cards の列と制約が宣言どおりである
---

# cards — 利用者カードのテーブル実装

- 書き込み RPC を持たない — カードを発行する操作をドメインに宣言していない。

<!-- AUTO-GENERATED:data-table-body -->
<!-- /AUTO-GENERATED:data-table-body -->
