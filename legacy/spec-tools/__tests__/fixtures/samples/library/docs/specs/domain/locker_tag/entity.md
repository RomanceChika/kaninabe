---
doc_type: entity_spec
scope: common
id: locker_tag-entity
entity: locker_tag
label: ロッカー札
context:
  locker_tag: locker_tag.id                   # 自分自身
  patron: locker_tag.patron_id          # 発行を頼んだ利用者
fields:
  - name: id
    type: uuid
    auto: true
    label: ロッカー札ID
    personal: false
  - name: patron_id
    type: ref(patron)
    required: true
    label: 発行を頼んだ利用者
    personal: false
  - name: locker
    type: string
    required: true
    max_length: 40
    label: ロッカー
    description: どのロッカーの札か(同じ利用者・同じロッカーで有効な予約は 1 本まで)
    personal: false
  - name: tag_code
    type: string
    max_length: 64
    label: 札番号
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
    type: state(locker_tag)
    label: 発行状態
    personal: false
---

# ロッカー札

- 札の返却・紛失の記録は持たない — 外部が発行する札の運用はこの版の線の外で、ここは「発行が二重にならず、孤児が残らない」ことだけを扱う。

<!-- AUTO-GENERATED:field-table -->
<!-- /AUTO-GENERATED:field-table -->
