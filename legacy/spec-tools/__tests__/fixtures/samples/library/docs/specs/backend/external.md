---
doc_type: external_spec
scope: backend
id: external-catalog

vocabulary:
  service:                                  # 相手の名前(アプリの事情。検査器は分岐しない)
    - id: room_access
      label: 入退室サービス
      adapter_root: app/src/infrastructure/room_access
    - id: locker
      label: ロッカー管理サービス
      adapter_root: app/src/infrastructure/locker

integrations:
  # --- 同期の外部書き込み(invocation: user_sync。ADR-0025) ---
  # 閲覧室の入室コードを、利用者の操作の中で外部の入退室サービスに発行し、同じ応答で返す。
  # 入退室サービスは冪等キーを受ける(external_key)ので、予約の行の id をキーに渡す。
  #
  # 数値の読み方(B = timeout_ms + request_budget_ms = 4000 + 30000 = 34000
  #              S = receive_ms + settle_ms = 5000 + 10000 = 15000、W = 0(external_key))
  #   reconcile_after_ms 120000 > B + S + W = 49000                      (X9: 確かめる時点で呼び出しは確定している)
  #   expires_after_ms   300000 > reconcile_after_ms + interval_ms = 180000
  #   key_ttl_ms       86400000 > expires_after_ms                       (閉じたあとの遅れた効果を同じキーが止める)
  #   **呼び直しの窓は空でない**: reconcile_after_ms 120000 > 2B + S + W = 83000。
  #   つまり unknown のあと、予約を作ってから 120000 - 49000 = 71000 ms の手前までは、
  #   最初の呼び出しの終わりうる時刻(34000 ms)を過ぎれば、同じ利用者が同じ行の id で呼び直せる
  - id: room_pass_access
    service: room_access
    direction: outbound
    effect: write
    invocation: user_sync
    port: RoomPassIssuer
    reconcile_port: RoomPassReconciler
    adapter: app/src/infrastructure/room_access/room-pass.ts
    config: [ROOM_ACCESS_API_KEY]
    degrade: refuse                         # 鍵が無ければ発行しない(コードを出せないので、縮退で成功を装わない)
    timeout_ms: 4000
    retry: none                             # 再試行は利用者の再操作(user_sync は none 固定)
    idempotency: 予約の行の id を冪等キーとして外部に渡す(unknown のあとの再操作は同じ行の id で呼び直すので同じコードが返る)
    idempotency_source: external_key
    reservation:
      entity: room_pass
      owner_field: room_pass.patron_id
      pending: pending
      confirm: room_pass.confirm
      fail: room_pass.fail
      expire: room_pass.expire
      recover: room_pass.recover
      reconcile_field: room_pass.reconcile_at
      checked_field: room_pass.checked_at
      released_field: room_pass.released_at
      inflight_field: room_pass.inflight_until
      expires_field: room_pass.expires_at
      result_fields: [room_pass.code]
      reconcile_after_ms: 120000
      expires_after_ms: 300000
      request_budget_ms: 30000              # 実行基盤が 1 回のリクエストに許す最長の時間(検証器の外の宣言。ハンドブックに値が出る)
    cleanup:
      reconcile_job: reconcile_room_pass
      expire_job: expire_room_pass
      interval_ms: 60000
    contract:                               # 外部の実際の約束(アダプタの契約テストと、ハンドブックに出す値のレビューが担保する)
      receive_ms: 5000
      settle_ms: 10000
      key_ttl_ms: 86400000
    sends:
      fields: [room_pass.id, room_pass.patron_id, room_pass.room]
      neutralize: [control_chars]           # room は利用者が書く文字列なので、外へ出す前に制御文字を落とす
    summary: 閲覧室の入室コードを入退室サービスに発行し、発行の結果を同じ応答で返す(冪等キーを受ける外部)

  # ロッカーの札を、外部のロッカー管理サービスに発行する。このサービスは冪等キーを受けないので、
  # 予約の行の id を札の注記(目印)に載せ、掃除が一覧を引いて突き合わせる(reconcile)。
  #
  # 数値の読み方(B = 4000 + 30000 = 34000、S = 5000 + 10000 = 15000、W = list_visibility_ms = 20000)
  #   reconcile_after_ms  90000 > B + S + W = 69000                      (X9)
  #   expires_after_ms   240000 > reconcile_after_ms + interval_ms = 150000
  #   **呼び直しの窓は空**: reconcile_after_ms 90000 <= 2B + S + W = 103000。
  #   そもそも reconcile の外部は呼び直さない(掃除が確かめている最中の行に新しい呼び出しを足さない)ので、
  #   unknown のあとは再操作が「確認中です」で拒まれ、行は掃除に任せる(上限は expires_after_ms + interval_ms = 300000 ms)
  - id: locker_tag_service
    service: locker
    direction: outbound
    effect: write
    invocation: user_sync
    port: LockerTagIssuer
    reconcile_port: LockerTagReconciler
    adapter: app/src/infrastructure/locker/locker-tag.ts
    config: [LOCKER_API_KEY]
    degrade: refuse
    timeout_ms: 4000
    retry: none
    idempotency: 予約の行の id を札の注記に載せ、掃除が外部の一覧を引いて目印の行 id と突き合わせる(冪等キーは受けない)
    idempotency_source: reconcile
    reservation:
      entity: locker_tag
      owner_field: locker_tag.patron_id
      pending: pending
      confirm: locker_tag.confirm
      fail: locker_tag.fail
      expire: locker_tag.expire
      recover: locker_tag.recover
      reconcile_field: locker_tag.reconcile_at
      checked_field: locker_tag.checked_at
      released_field: locker_tag.released_at
      inflight_field: locker_tag.inflight_until
      expires_field: locker_tag.expires_at
      result_fields: [locker_tag.tag_code]
      reconcile_after_ms: 90000
      expires_after_ms: 240000
      request_budget_ms: 30000
    cleanup:
      reconcile_job: reconcile_locker_tag
      expire_job: expire_locker_tag
      interval_ms: 60000
    contract:
      receive_ms: 5000
      settle_ms: 10000
      list_visibility_ms: 20000
    sends:
      fields: [locker_tag.id, locker_tag.patron_id, locker_tag.locker]
      neutralize: [control_chars]
    summary: ロッカーの札をロッカー管理サービスに発行し、発行の結果を同じ応答で返す(冪等キーを受けず、目印で突き合わせる外部)

test_cases: []
---

# 外部連携カタログ — 外の誰と何をやり取りするか

- **この題材の外部連携は、利用者の操作が起こす同期の発行 2 本だけである。** どちらも `invocation: user_sync` で、予約の行(`room_pass` / `locker_tag`)を先に取り、外部を呼んでから確定する。outbox 経由の連携・受信の連携は持たない。
- **冪等の根拠を 2 通りで 1 本ずつ置く。** 入退室サービスは冪等キーを受ける(`external_key`)、ロッカー管理サービスは受けない(`reconcile`)。呼び直しの窓は前者で空でなく、後者で空である。
- **発行の取り消しの結果をこちらの行で持たない。** 取り消しの完了は `released_at` の記録で表し、外部の物そのものの有効期限は扱わない(ADR-0025 の範囲外)。

<!-- AUTO-GENERATED:external-body -->
<!-- /AUTO-GENERATED:external-body -->
