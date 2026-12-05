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
unscanned: []

# A12（注釈の台帳）のベースライン。無印テストは 1 本も無い。
test_tag_baseline: []
---

# Server Action 仕様（図書館）

- 利用者の行の作成はサインインの帰り道が起こす(Server Action は持たない)。

<!-- AUTO-GENERATED:actions-index -->
<!-- /AUTO-GENERATED:actions-index -->
