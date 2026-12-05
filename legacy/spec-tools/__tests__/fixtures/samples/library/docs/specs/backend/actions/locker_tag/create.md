---
doc_type: action_spec
scope: backend
id: locker_tag-create-action

handles: locker_tag.create

# 持ち主の欄(作成者で埋める欄)の明示。予約の行を重複させない確認の「自分の行か」は、この欄を実行者と比べる
owner: locker_tag.patron_id

# 外部連携カタログの `invocation: user_sync` の行(ADR-0025)。この作成は「予約を作る → 外部の issue を同期で呼ぶ →
# confirm か fail」を踏む生成された段(external)になる。confirm / fail の action_spec と scans の行は要らない
external: locker_tag_service

input:
  - locker_tag.locker

# external_failure は共通の結末に載る固有のエラー種別で、ここには書かない
errors:
  inherits: common
  additional: []

test_cases:
  - id: TC-LOCKER_TAG-CREATE-001
    type: unit
    covers: [success]
    by_role: patron
    spec_ids: [locker_tag.create]
    implementation: app/src/operation/__tests__/locker_tag/create.test.ts::利用者はロッカーの札を発行できる
  - id: TC-LOCKER_TAG-CREATE-002
    type: unit
    covers: [forbidden]
    spec_ids: [locker_tag.create]
    implementation: app/src/operation/__tests__/locker_tag/create.test.ts::未ログインではロッカー札を発行できない
  - id: TC-LOCKER_TAG-CREATE-003
    type: integration
    covers: [invariant]
    spec_ids: [INV-LOCKER_TAG-001]
    implementation: app/src/composition/__tests__/locker_tag/create.test.ts::同じロッカーへの二重の発行は拒否される
---

# ロッカー札を発行する(locker_tag.create)

- 発行の結果(コード・札番号)は操作の応答で返す — 行を読み直す口は持たない(access_spec の reads は利用者に `none`)。
- 失敗した予約は再操作で新しい予約になる — 外部が作らなかったと確かに返した場合だけ枠が開き、結果が分からない失敗は掃除が確かめるまで枠を保つ。

<!-- AUTO-GENERATED:action-body -->
<!-- /AUTO-GENERATED:action-body -->
