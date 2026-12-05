---
doc_type: directory_guide
id: DG-BE-0001
norms: []
scope: backend

# A4（ハンドラの網羅）の免除宣言。作らないイベントが出たら理由つきで足す。
unhandled: []

# A10（走査の網羅）の宣言。サインインの帰り道が作る利用者の行だけが対象。
scans:
  - event: patron.create
    implementation: app/src/operation/patron/create.ts
  # 同期の外部書き込み(ADR-0025)の掃除。expire / recover の発火元は掃除の job の fires と 1 対 1(J2・A10)。
  # confirm / fail の発火元は external の段なので、ここには書かない
  - event: room_pass.recover
    implementation: app/src/composition/generated/jobs/reconcile-room-pass.ts
  - event: room_pass.expire
    implementation: app/src/composition/generated/jobs/expire-room-pass.ts
  - event: locker_tag.recover
    implementation: app/src/composition/generated/jobs/reconcile-locker-tag.ts
  - event: locker_tag.expire
    implementation: app/src/composition/generated/jobs/expire-locker-tag.ts
unscanned: []

# A12（注釈の台帳）のベースライン。無印テストは 1 本も無い。
test_tag_baseline: []
---

# Server Action 仕様（図書館）

- 利用者の行の作成はサインインの帰り道が起こす(Server Action は持たない)。
- 入室コード・ロッカー札の `confirm` / `fail` / `expire` / `recover` は `by: [system]` だけで Server Action を持たない — 起こすのは生成された external の段と掃除の job である(`create` だけが利用者の操作)。

<!-- AUTO-GENERATED:actions-index -->
<!-- /AUTO-GENERATED:actions-index -->
