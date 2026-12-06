---
doc_type: entity_spec
scope: common
id: room_pass-entity
entity: room_pass
label: 入室コード
context:
  room_pass: room_pass.id                   # 自分自身
  patron: room_pass.patron_id          # 発行を頼んだ利用者
fields:
  - name: id
    type: uuid
    auto: true
    label: 入室コードID
    personal: false
  - name: patron_id
    type: ref(patron)
    required: true
    label: 発行を頼んだ利用者
    personal: false
  - name: room
    type: string
    required: true
    max_length: 40
    label: 閲覧室
    description: どの閲覧室の入室コードか(同じ利用者・同じ閲覧室で有効な予約は 1 本まで)
    personal: false
  - name: code
    type: string
    max_length: 64
    label: 入室コード
    description: 外部の発行が済んで確定したときに入る(それまでは空)
    personal: false
  - name: reconcile_at
    type: datetime
    label: 回収の期限
    description: この時刻を過ぎた予約を、掃除が外部に照会して回収する(作成のとき external_spec の reconcile_after_ms から入る)
    personal: false
  - name: checked_at
    type: datetime
    label: 不在の確認時刻
    description: 掃除が外部に物が無いと確かめた時刻(system だけが書く)
    personal: false
  - name: released_at
    type: datetime
    label: 片づけの完了時刻
    description: 外部の物の片づけが済んだ時刻(生成された external の段と掃除だけが書く)
    personal: false
  - name: inflight_until
    type: datetime
    label: 呼び出しの終わりうる時刻
    description: 外部への呼び出しが同時に 1 つだけであるための鍵(生成された external の段だけが書く)
    personal: false
  - name: expires_at
    type: datetime
    label: 期限切れの期限
    description: この時刻を過ぎ、確かめが済んでいる予約を、掃除が閉じる(作成のとき external_spec の expires_after_ms から入る)
    personal: false
  - name: state
    type: state(room_pass)
    label: 発行状態
    personal: false
---

# 入室コード

- 入室コードの有効期限は持たない — 発行した外部の入退室サービスが持つ値で、この木の仕様の線の外である。
- 予約と確定を別の entity に分けない — 同じ行が `pending` から `confirmed` まで進み、二重を止める一意の枠もこの行が持つ。

<!-- AUTO-GENERATED:field-table -->
<!-- /AUTO-GENERATED:field-table -->
