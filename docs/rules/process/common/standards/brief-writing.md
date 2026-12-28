---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013, PRIN-0011, PRIN-0006, PRIN-0007, ARCH-0002]
decisions: [ADR-0022, ADR-0026]
---

# brief の書き方

1 つの unit の brief に書くものと、足りていると決まる条件と、review で言えることを定める規約。

## 目的・スコープ

- **brief** は、満たす goal と、担当が持ってよい権限の範囲だけを渡す。strategist が、調べる前に `plan/briefs/<unit>.yaml` に書く。
- 調べた後に決めることは plan に書く([plan-writing.md](./plan-writing.md))。「足りている時」と「review で言えること」は plan にも当たる。PBI の brief(Issue の本文)は [work-item-forms.md](./work-item-forms.md) が持つ。

## ルール

### 書けるもの

書けるのは、次の表の key だけである。表に無い key、足りない key、決まった書き方と違う file は `gate unit-form` が赤にする。

<!-- keys:start (`node tools/gate/src/cli.ts keys`) -->
| brief の key | 書くこと | 形 | review の問い |
|---|---|---|---|
| `brief` | 形の版 | `1` | 機械が見る |
| `id` | unit の id。file の名前と同じ | unit の id | 機械が見る |
| `parent` | 親の PBI の Issue の番号。`plan/pbis.yaml` に在る | 番号 | 機械が見る |
| `kind` | PR の種類。記録の `kind` と同じ | 決まった語 | 機械が見る |
| `goal` | merge の後に成り立つこと。`stops` と合わせて 240 字まで | 文 1 つ、60 字まで。使える字は、かな、漢字、英字、読点、空白、語の中のハイフンだけ。1〜3 個 | 親の目的に合うか |
| `scope` | 権限の範囲 | key の組 | 機械が見る |
| `scope.touches` | 差分が収まる path。設計書は `#` の後に節の番号を書ける | path。1〜20 個 | goal に要る所だけか |
| `scope.not_ours` | 隣の unit の id。base に在るもの | unit の id。0〜12 個 | 隣の unit との境目が合うか |
| `stops` | 担当が決めずに戻す所 | 文 1 つ、40 字まで。使える字は、かな、漢字、英字、読点、空白、語の中のハイフンだけ。0〜5 個 | 担当が決めてはいけない所か |
<!-- keys:end -->

- 数字、記号、code は、文に書けない。path は base に在る folder の下だけを名指せる。足せる folder は 1 段だけで、新しい名前は `*` も数えて 30 字までである。
- 事実、手順、例、test の一覧、理由は、brief にも、ほかの file に分けても書かない。中身は成果物の差分に書く。
- brief に書き足したくなるのは、standard か設計書が足りない時である。そちらを直す。

### 足りている時

- **足りているかは、検査が決める。** `node tools/gate/src/cli.ts unit <unit>` が緑なら、足りている。
- 受け入れは、reviewer-a と reviewer-b の両方の、最後の round が clear であることである。file の SHA-256 に結び付くので、受け入れた後に 1 byte でも変えたら読み直してもらう。brief、plan の順に受け入れる。
- 担当は、goal と `scope` を変えずに決められることを自分で決め、PR の本文に書く。変えないと進めない時と、`stops` に当たった時は止まり、strategist に戻す。

### review で言えること

- 指摘は、表の「review の問い」を持つ key の値が誤っている時だけ出せる。記録の `at` に、指摘ごとに、読んだ版で中身の在る key の path(`scope.touches[2]` など)を書く。親の key とその中の key は、同時に書けない。
- 読んだ版は、直す前に commit に入れる。reviewer-b の round には、答えの comment の link を書く。comment は親の PBI の Issue かその PR に置き、1 つの round にだけ使う。
- 答えには、読んだ file の SHA-256 と、「見ていない部分は無い」か、見ていない部分とその理由を書く。
- 「説明が足りない」「根拠が無い」「例が要る」は、指摘にも気づきにもしない。
- 読むのは、この文書と、brief と、`not_ours` の unit の brief と、親の Issue だけである(plan の round では、plan と plan-writing.md と、この文書の「足りている時」と「review で言えること」も)。

## 検証方法

`gate unit-form` が形と参照先を、`gate brief-scope` が差分と `scope.touches` を、`gate review-record` が受け入れと `at` を見る。

## 関連ドキュメント

- [playbook の台帳](../playbook-ledger.md) — 手順は、行「作業を計画する」から引く
