---
doc_type: directory_guide
id: DG-FE-0001
norms: []
scope: frontend

# S10（UI 到達の網羅）の免除宣言。
unexposed:
  - event: room_pass.create
    reason: 同期の外部書き込み(ADR-0025)の宣言を例示する作成で、この題材はまだ画面を持たない(発行の結果は操作の応答で返す)
  - event: locker_tag.create
    reason: 同上(冪等キーを受けない外部の形)。画面ができたらこの行を消す

# S13（状態×ロールの到達）の免除宣言。
unreachable_states: []

# S14（状態の可視性）の免除宣言。
unseen_states:
  - state: room_pass.pending
    reason: 入室コードの行を読み直す口は持たない(結果は発行の応答で返し、利用者に reads を開けていない)
  - state: room_pass.confirmed
    reason: 同上
  - state: room_pass.failed
    reason: 同上
  - state: locker_tag.pending
    reason: ロッカー札の行を読み直す口は持たない(結果は発行の応答で返し、利用者に reads を開けていない)
  - state: locker_tag.confirmed
    reason: 同上
  - state: locker_tag.failed
    reason: 同上

---

# 画面仕様（図書館）

- 入室コード・ロッカー札の画面は持たない — 外部の発行を同期で呼ぶ作成の宣言を例示する題材で、画面の形は線の外である。

<!-- AUTO-GENERATED:screen-list -->
<!-- /AUTO-GENERATED:screen-list -->
