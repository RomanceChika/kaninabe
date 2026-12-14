---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
---

# unit ごとの振り返り

unit ごとに何を測り、指摘の原因を次の unit の決まりや手順にどう反映するかを定める。

## 目的・スコープ

- 同じ原因で brief の書き直しや review の往復が続くのを防ぎ、実測に基づいて unit の大きさと日程を決める。
- framework の unit を対象とする。Stage 0 で仕組みを作る unit は測るだけで、目標を当てはめない。

## ルール

### 測るものと目標

- review の往復は unit ごとに平均 1〜2 回、多くて 3 回を目標とする。brief の版の数も平均 1〜2 版、多くて 3 版を目標とする。
- review の記録は `records/<id>.json` に置く。`metrics` は記録と brief と git の履歴から、次の欄を unit ごとに 1 行にまとめる。

| 欄 | 数え方・表示 |
|---|---|
| `id` | unit の id |
| `brief-versions` | `scope` が `brief` の round で、`brief` の sha256 が異なる版の数。同じ版を両方の reviewer が読んでも 1 版と数える |
| `full-rounds` | `role` が `reviewer-a` で `scope` が `full` の round の数 |
| 原因ごとの件数 | 全 round の `causes` の値を原因ごとに足す。`tools/gate/src/record.ts` の `CAUSES` の 11 種類を定義順に並べ、0 件の原因は省く |
| `lead-time` | `docs/handoffs/<unit>.md` の `Started:` から、記録の file を追加した commit の committer の時刻までを時間:分で示す。追加した commit は、いま checkout している commit(`HEAD`)から第 1 親に沿ってたどる履歴で探し、同じ file を足した commit が複数あれば最も古いものを採る。作業 branch で読むと、終わりは、その unit の記録を足した最初の commit(branch の上の commit)になる。これは仮の値で、確定した値は `dev` を checkout して読んだときの、`dev` の commit である([development-flow.md](../development-flow.md) の「数字の出どころ」)。分は切り捨てる(2 時間 15 分 59 秒は `2:15`) |
| `over-target` | `brief-versions` か `full-rounds` のどちらかが 3 を超えたときに `yes`。tool は unit が Stage 0 のものかを知らず、すべての unit に付ける(Stage 0 の unit を測るだけと読むのは読み手の決まりである) |

出力の行は次の形に固定する(欄の区切りは半角の空白 1 つ、unit の id の昇順)。

```
<id> brief-versions <n> full-rounds <n> lead-time <h:mm か unknown> over-target <yes か no> causes <原因>=<件数>,<原因>=<件数>
```

`causes` が空の unit は `causes none` と書く。`lead-time` の `h` は 0 から始めない時間、`mm` は 2 桁の分(2 時間 5 分は `2:05`)。最後に、次の 2 行を出す。

```
total causes <原因>=<件数>,<原因>=<件数>
over-target <id> <id>
```

`total causes` は全 unit の合計(空なら `none`)、`over-target` は `yes` の unit の id の列(無ければ `none`)。規則違反と時間・版数・往復の超過は、原因とともに[規則違反と時間超過の台帳](../feedback-ledger.md)に手で記録する。

### 次の unit に反映すること

- 指摘の原因に `brief-gap`、`process`、`test-gap` のいずれかがあれば、その原因に当たる standard か playbook を直し、次の unit から適用する。
- strategist は、plan-units の `list` の前に `node tools/metrics/src/cli.ts` の出力を読む。PR を 10 本 merge するごとに、unit の大きさ・数・日付を測り直す。
- 毎日の振り返りと月曜日の週報では、どちらも `metrics` の出力と台帳を読む。

## 検証方法

`node tools/metrics/src/cli.ts` で全 unit を、`--unit <id>` を 1 回付けて指定した unit だけを確かめる。`--unit` を付けても最後の 2 行(`total causes` と `over-target`)は出し、その unit だけの合計にする。記録が 0 件なら `total causes none` と `over-target none` だけを出す。unit の行と最後の 2 行は標準出力に、止まるときの 1 行は標準エラーに出す。次の表で時刻は UTC とし、所要時間を出せない場合もエラーにせず、ほかの欄を出す。記録の `id` は file の名前の stem と同じでなければならず、`unit` を持つ記録の `unit` も同じでなければならない(違えば止まる)。`unit` を持たない記録は、stem を unit の id として読む。

| 入力 | 出力 |
|---|---|
| brief の round が同じ版で 2 回、別の版で 1 回。full の round が reviewer-a と reviewer-b に各 1 回 | `brief-versions 2`、`full-rounds 1` |
| brief の round が無い | `brief-versions 0` |
| 2 つの round で `process` がそれぞれ 2 件と 1 件、ほかは 0 件 | `causes process=3` |
| 原因が 1 件も無い | `causes none` |
| 3 版、3 往復 | `over-target no` |
| 4 版、3 往復、または 3 版、4 往復 | `over-target yes` |
| 完全な履歴で `Started: 2026-12-01T09:00Z`、追加した commit は同日 11 時 15 分 59 秒 | `lead-time 2:15` |
| 45 分、ちょうど 0 分、26 時間 30 分 | `lead-time 0:45`、`lead-time 0:00`、`lead-time 26:30` |
| 追加した commit の時刻が `Started:` より前 | `lead-time unknown` |
| 追加した commit の committer の時刻が `+09:00` の offset を持つ | 同じ瞬間の UTC として数える |
| `Started:` が無い、秒付き、`Z` が無い、存在しない日付(`2026-02-30T10:00Z`)など `YYYY-MM-DDThh:mmZ` の形でない | `lead-time unknown` |
| `docs/handoffs/<unit>.md` が無い、または行 `Started:` が 2 本以上ある | `lead-time unknown` |
| 記録の file を追加した commit が履歴に無い | `lead-time unknown` |
| git の履歴を読む command が失敗する(欠けた object、壊れた repository など) | その unit は `lead-time unknown`(エラーにしない。lead-time は読めた分だけ出す) |
| 同じ記録の file を足し、消し、また足した | 最も古い追加の commit を採る |
| shallow clone(開始と追加の時刻が両方読める場合も) | すべての unit が `lead-time unknown` |
| `--unit` が 2 回、`--unit <id>` の記録が無い、JSON として読めない記録、schema が拒む記録(`CAUSES` に無い原因、schema が知らない key)、記録の `id` か(あれば)`unit` が file の名前と違う、git の作業木の外からの呼び出し | 標準エラーの 1 行目が `metrics: ` で始まる誤りの行で、終了コード 2 |
| 未知の option、値の無い `--unit` | 共通の usage を標準出力に出して終了コード 2(gate と quiet と同じ。`metrics: ` の行ではない) |
| 作業木の下位の directory から呼ぶ | 作業木の根の `records/` を読む(directory から読んで黙って 0 件にしない) |
| `--unit ../x` のような値 | path を組まず、記録の id と照らす。記録が無いので `metrics: ` の行で終了コード 2 |

review では、台帳の各行を記録や実測値と照らし、直すべき原因が出たときに次の unit から使う standard か playbook が直っているかを確かめる。

## 関連ドキュメント

- [development-flow.md](../development-flow.md) の「数字の出どころ」
- [brief-writing.md](./brief-writing.md) — brief の版と開始時刻
