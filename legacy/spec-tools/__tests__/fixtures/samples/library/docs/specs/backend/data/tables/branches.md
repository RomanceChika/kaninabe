---
doc_type: data_table
scope: backend
id: table-branches

table: branches
entity: branch

# RLS の select ポリシー全数は access_spec の reads から生成する
policies_migration: 20260912110105_policies_branches.sql

# 表の DDL（列・型・NOT NULL・主キー・導出 CHECK・索引・外部キー・RLS・comment on）は
# entity_spec と この宣言から生成する
ddl_migration: 20260911080007_ddl_branches.sql

# 外から届く `surface` のビュー(列は entity_spec、隠し列は access_spec の fields_hidden が正)
surface_migration: 20260912130105_api_view_branches.sql

# 必須の循環(cards.branch_id と対)。外部キーは遅延できない普通のもので、2 行は 1 つの文で作る
foreign_keys:
  - column: founding_card_id
    references: cards
    on_delete: no_action

test_cases:
  - id: TC-TABLE-BRANCHES-001
    type: integration
    covers: [success]
    spec_ids: [table-branches]
    implementation: app/src/infrastructure/__tests__/schema/data-table-parity.test.ts::branches の宣言どおりの実体だけが DB にある
  - id: TC-DDL-BRANCHES-001
    type: integration
    covers: [success]
    spec_ids: [table-branches]
    implementation: app/src/infrastructure/__tests__/schema/ddl-parity.test.ts::branches の列と制約が宣言どおりである
---

# branches — 分館のテーブル実装

- 書き込み RPC を持たない — 分館の行を作る / 直す操作をドメインに宣言していない。
- 外部キーは遅延できない — 循環の相手(利用者カード)と同じ 1 つの文で作る(種まきとテストの world の作り方)。

<!-- AUTO-GENERATED:data-table-body -->
<!-- /AUTO-GENERATED:data-table-body -->
