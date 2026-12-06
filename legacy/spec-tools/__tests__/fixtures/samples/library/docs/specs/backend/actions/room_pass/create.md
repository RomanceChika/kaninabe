---
doc_type: action_spec
scope: backend
id: room_pass-create-action

handles: room_pass.create

# 持ち主の欄(作成者で埋める欄)の明示。予約の行を重複させない確認の「自分の行か」は、この欄を実行者と比べる
owner: room_pass.patron_id

# 外部連携カタログの `invocation: user_sync` の行(ADR-0025)。この作成は「予約を作る → 外部の issue を同期で呼ぶ →
# confirm か fail」を踏む生成された段(external)になる。confirm / fail の action_spec と scans の行は要らない
external: room_pass_access

input:
  - room_pass.room

# external_failure は共通の結末に載る固有のエラー種別で、ここには書かない
errors:
  inherits: common
  additional: []

test_cases:
  - id: TC-ROOM_PASS-CREATE-001
    type: unit
    covers: [success]
    by_role: patron
    spec_ids: [room_pass.create]
    implementation: app/src/operation/__tests__/room_pass/create.test.ts::利用者は閲覧室の入室コードを発行できる
  - id: TC-ROOM_PASS-CREATE-002
    type: unit
    covers: [forbidden]
    spec_ids: [room_pass.create]
    implementation: app/src/operation/__tests__/room_pass/create.test.ts::未ログインでは入室コードを発行できない
  - id: TC-ROOM_PASS-CREATE-003
    type: integration
    covers: [invariant]
    spec_ids: [INV-ROOM_PASS-001]
    implementation: app/src/composition/__tests__/room_pass/create.test.ts::同じ閲覧室への二重の発行は拒否される
---

# 入室コードを発行する(room_pass.create)

- 発行の結果(コード・札番号)は操作の応答で返す — 行を読み直す口は持たない(access_spec の reads は利用者に `none`)。
- 失敗した予約は再操作で新しい予約になる — 外部が作らなかったと確かに返した場合だけ枠が開き、結果が分からない失敗は掃除が確かめるまで枠を保つ。

<!-- AUTO-GENERATED:action-body -->
<!-- /AUTO-GENERATED:action-body -->
