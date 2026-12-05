---
doc_type: job_spec
scope: backend
id: job-catalog

vocabulary:
  kind:
    - id: notification
      label: 通知の送信
    - id: scan
      label: 時刻で実行できるものを実行する走査
    - id: transaction_effect
      label: 書き込みと同じトランザクションで実現する効果
      in_transaction: true
  on_failure:
    - id: retry_then_dead_letter
      label: 既定のリトライ(指数バックオフ・max_attempts 回で dead letter)
      means: retry_to_dead
    - id: not_queued
      label: キューに積まない(書き込みと同じトランザクションの中で実現する)
      means: never_queued
    - id: skip_and_next_run
      label: その 1 件を飛ばして続行(次の起動が拾い直す)
      means: next_run

jobs:
  # --- source: outbox（発火はドメインイベントの effects。発火元は effects が正なので書かない） ---
  # docs/specs/domain/loan/states.md
  - id: notify_overdue_patron
    source: outbox
    kind: notification
    on_failure: retry_then_dead_letter
    summary: 返却期限を過ぎたことを借受本人へ送る
  # docs/specs/domain/loan/states.md(返却の記録は、遷移の RPC が書き込みと同じトランザクションで残す)
  - id: record_loan_return
    source: outbox
    kind: transaction_effect
    on_failure: not_queued
    summary: 返却の遷移の記録(domain_events の行)を、遷移の RPC が同じトランザクションで残す
    realized_by:
      loan.return_item: apply_loan_transition
  # --- source: schedule(予約の掃除。ADR-0025。external.md の cleanup が名指す 2 本ずつ。本体は生成された配線) ---
  - id: reconcile_room_pass
    source: schedule
    kind: scan
    on_failure: skip_and_next_run
    summary: 回収期限を過ぎた入室コードの予約を外部に照会して回収し、閉じた予約の外部の物を取り消す
    schedule: "*/1 * * * *"
    scheduler: database
    endpoint: /api/jobs/reconcile-room-pass
    implementation: app/src/composition/generated/jobs/reconcile-room-pass.ts
    fires: room_pass.recover
    due_from: room_pass.reconcile_at
  - id: expire_room_pass
    source: schedule
    kind: scan
    on_failure: skip_and_next_run
    summary: 不在が確かめられたまま期限を過ぎた入室コードの予約を失敗で閉じ、一意の枠を開ける
    schedule: "*/1 * * * *"
    scheduler: database
    endpoint: /api/jobs/expire-room-pass
    implementation: app/src/composition/generated/jobs/expire-room-pass.ts
    fires: room_pass.expire
    due_from: room_pass.expires_at
  - id: reconcile_locker_tag
    source: schedule
    kind: scan
    on_failure: skip_and_next_run
    summary: 回収期限を過ぎたロッカー札の予約を外部に照会して回収し、閉じた予約の外部の物を取り消す
    schedule: "*/1 * * * *"
    scheduler: database
    endpoint: /api/jobs/reconcile-locker-tag
    implementation: app/src/composition/generated/jobs/reconcile-locker-tag.ts
    fires: locker_tag.recover
    due_from: locker_tag.reconcile_at
  - id: expire_locker_tag
    source: schedule
    kind: scan
    on_failure: skip_and_next_run
    summary: 不在が確かめられたまま期限を過ぎたロッカー札の予約を失敗で閉じ、一意の枠を開ける
    schedule: "*/1 * * * *"
    scheduler: database
    endpoint: /api/jobs/expire-locker-tag
    implementation: app/src/composition/generated/jobs/expire-locker-tag.ts
    fires: locker_tag.expire
    due_from: locker_tag.expires_at

test_cases:
  - id: TC-JOB-CATALOG-001
    type: unit
    covers: [success]
    spec_ids: [job-catalog]
    implementation: app/src/operation/__tests__/jobs/job-catalog.test.ts::カタログの outbox ジョブと登録済みハンドラが過不足なく一致する
  - id: TC-JOB-RECONCILE_ROOM_PASS-001
    type: integration
    covers: [success]
    spec_ids: [reconcile_room_pass]
    implementation: app/src/composition/__tests__/jobs/reconcile_room_pass.test.ts::回収期限を過ぎた入室コードの予約は、外部に物があれば確定へ回収される
  - id: TC-JOB-EXPIRE_ROOM_PASS-001
    type: integration
    covers: [success]
    spec_ids: [expire_room_pass]
    implementation: app/src/composition/__tests__/jobs/expire_room_pass.test.ts::不在が確かめられた入室コードの予約だけが期限切れで閉じる
  - id: TC-JOB-RECONCILE_LOCKER_TAG-001
    type: integration
    covers: [success]
    spec_ids: [reconcile_locker_tag]
    implementation: app/src/composition/__tests__/jobs/reconcile_locker_tag.test.ts::回収期限を過ぎたロッカー札の予約は、外部の一覧に目印があれば確定へ回収される
  - id: TC-JOB-EXPIRE_LOCKER_TAG-001
    type: integration
    covers: [success]
    spec_ids: [expire_locker_tag]
    implementation: app/src/composition/__tests__/jobs/expire_locker_tag.test.ts::不在が確かめられたロッカー札の予約だけが期限切れで閉じる
---

# ジョブカタログ

- 予約の掃除の 4 本(入室コード・ロッカー札の回収と期限切れ)は、外部連携の `cleanup` が名指す行である。宣言の正は external.md で、ここは Cron の結線と全数のためにだけ書く。
- 延滞の走査(毎日決まった時刻に期限切れを拾う)は載せない — by に system を持つ遷移をこの版で宣言しておらず、起こす主体が無い。

<!-- AUTO-GENERATED:job-body -->
<!-- /AUTO-GENERATED:job-body -->
