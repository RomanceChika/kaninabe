---
doc_type: state_spec
scope: common
id: locker_tag-states
state_machine: locker_tag
states:
  - id: pending
    label: 発行中
  - id: confirmed
    label: 発行済み
  - id: failed
    label: 失敗
    tone: negative
initial: pending
final: [confirmed, failed]
events:
  - id: confirm
    label: 確定する
    from: [pending]
    to: confirmed
    by: [system]
    otherwise_forbidden: 確定できるのは発行中の予約だけ(外部を呼んだあとの結果の書き込みは、先に回収か期限切れが走っていたら効かない)
  - id: fail
    label: 失敗で閉じる
    from: [pending]
    to: failed
    by: [system]
    otherwise_forbidden: 閉じられるのは発行中の予約だけ(外部が作らなかったと確かに返した最初の呼び出しだけが起こす)
  - id: expire
    label: 期限切れで閉じる
    from: [pending]
    to: failed
    by: [system]
    otherwise_forbidden: 閉じられるのは発行中の予約だけ(掃除が外部に物が無いと確かめた行だけを閉じる)
  - id: recover
    label: 回収する
    from: [pending]
    to: confirmed
    by: [system]
    otherwise_forbidden: 回収できるのは発行中の予約だけ(掃除が外部で物を見つけたときに確定へ進める)
---

# ロッカー札の状態

- 人が押せる遷移は持たない — 4 つの遷移はすべて `by: [system]` で、外部の結果を行に入れるのは生成された実行と掃除だけである(ADR-0025)。
- 「取り消し済み」の状態は置かない — 外部の物の取り消しは `released_at` の記録で表し、行の状態は `failed` のまま保つ。

<!-- AUTO-GENERATED:state-diagram -->
<!-- /AUTO-GENERATED:state-diagram -->

<!-- AUTO-GENERATED:transition-table -->
<!-- /AUTO-GENERATED:transition-table -->

<!-- AUTO-GENERATED:state-event-matrix -->
<!-- /AUTO-GENERATED:state-event-matrix -->
