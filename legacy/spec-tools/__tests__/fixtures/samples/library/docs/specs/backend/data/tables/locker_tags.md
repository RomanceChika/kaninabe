---
doc_type: data_table
scope: backend
id: table-locker_tags

table: locker_tags
entity: locker_tag

# RLS の select ポリシー全数は access_spec の reads から生成する
policies_migration: 20260912110108_policies_locker_tags.sql

# 表の DDL（列・型・NOT NULL・主キー・導出 CHECK・索引・外部キー・RLS・comment on）は
# entity_spec と この宣言から生成する
ddl_migration: 20260911080011_ddl_locker_tags.sql

# 外から届く `surface` のビュー(列は entity_spec、隠し列は access_spec の fields_hidden が正)
surface_migration: 20260912130108_api_view_locker_tags.sql

indexes:
  # 二重の発行を止めるのは、この業務キーの一意である(予約の行の id が主キーで一意であることは止めない)。
  # where は pending と confirmed に絞るので、failed で行を閉じれば枠が開く(ADR-0025)
  - name: locker_tags_active_unique
    on: [patron_id, locker]
    unique: true
    where: "(state = ANY (ARRAY['pending'::text, 'confirmed'::text]))"
    invariant: INV-LOCKER_TAG-001

foreign_keys:
  - column: patron_id
    references: patrons
    on_delete: no_action

# 作成の冪等な再送で既存の行を返すのは、作成者(patron_id)が実行者の行だけ
resend:
  returns_existing: true
  creator: patron_id

functions:
  - name: insert_locker_tag
    args: [uuid, uuid, text, uuid, "text[]"]
    params: [p_id, p_patron_id, p_locker, p_actor_id, p_actor_roles]
    kind: rpc
    shape: create
    migration: 20260912100010_rpc_insert_locker_tag.sql
    also_writes: {domain_events: [insert]}
  - name: apply_locker_tag_transition
    args: [uuid, text, text, "text[]", text, uuid, "text[]"]
    params: [p_locker_tag_id, p_expected_state, p_next_state, p_effects, p_event_id, p_actor_id, p_actor_roles]
    kind: rpc
    shape: transition
    migration: 20260912100011_rpc_apply_locker_tag_transition.sql
    also_writes: {domain_events: [insert], jobs: [insert]}
  # 結果と取り残しの記録の欄(system だけが書く writes の規則)の書き込み口
  - name: update_locker_tag
    args: [uuid, text, jsonb, uuid, "text[]", "text[]"]
    params: [p_locker_tag_id, p_expected_state, p_changes, p_actor_id, p_actor_roles, p_effects]
    kind: rpc
    shape: update
    migration: 20260912100012_rpc_update_locker_tag.sql
    also_writes: {domain_events: [insert], jobs: [insert]}

test_cases:
  - id: TC-TABLE-LOCKER_TAGS-001
    type: integration
    covers: [success]
    spec_ids: [table-locker_tags]
    implementation: app/src/infrastructure/__tests__/schema/data-table-parity.test.ts::locker_tags の宣言どおりの実体だけが DB にある
  - id: TC-DDL-LOCKER_TAGS-001
    type: integration
    covers: [success]
    spec_ids: [table-locker_tags]
    implementation: app/src/infrastructure/__tests__/schema/ddl-parity.test.ts::locker_tags の列と制約が宣言どおりである
  - id: TC-TABLE-LOCKER_TAGS-002
    type: integration
    covers: [success]
    spec_ids: [table-locker_tags]
    implementation: app/src/infrastructure/__tests__/schema/rpc-parity.test.ts::locker_tags の RPC が宣言どおりの本文である
---

# locker_tags — ロッカー札のテーブル実装

- 掃除の走査用の索引(回収の期限・期限切れの期限)は置かない — 走査する行は発行中と閉じ残しだけで、行数が小さい題材では全走査で足りる。

<!-- AUTO-GENERATED:data-table-body -->
<!-- /AUTO-GENERATED:data-table-body -->
