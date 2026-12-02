---
doc_type: job_spec
scope: backend
id: job-catalog

vocabulary:
  kind:
    - id: notification
      label: 通知の送信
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

test_cases:
  - id: TC-JOB-CATALOG-001
    type: unit
    covers: [success]
    spec_ids: [job-catalog]
    implementation: app/src/operation/__tests__/jobs/job-catalog.test.ts::カタログの outbox ジョブと登録済みハンドラが過不足なく一致する
---

# ジョブカタログ

- 延滞の走査(毎日決まった時刻に期限切れを拾う)は載せない — by に system を持つ遷移をこの版で宣言しておらず、起こす主体が無い。

<!-- AUTO-GENERATED:job-body -->
<!-- /AUTO-GENERATED:job-body -->
