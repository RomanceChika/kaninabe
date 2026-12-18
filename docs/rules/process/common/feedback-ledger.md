---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
decisions: []
---

# 規則違反と時間超過の台帳

unit ごとの規則違反と目標を超えた事柄を 1 件ずつ載せる。毎日の振り返りと月曜日の週報で読む。tool はこの台帳を読まない。

## 目的

どの決まりを守れなかったか、何がどれだけ目標を超えたかを、原因と対処までたどれるようにする。

## 全体の手順・流れ（概要）

1. strategist か、毎日の振り返りをする人が、次のどちらかに当たるときに行を足す。
   - `violation` は決まりを守らなかった場合に書く。`records/<id>.json` の原因が `process` か `code-rule` の指摘は候補である。指摘を決まりと照らして違反を確かめるまで、違反に数えない。
   - `overrun` は [feedback-loop.md](./standards/feedback-loop.md) の「目的・スコープ」「測るものと目標」「brief の版の数え方」「原因の報告とやり直し」に従い、放棄した系列の分は strategist が原因の報告から渡した 3 項目を使い、unit の所要時間の合計、内容の版数の合計、review の往復をそれぞれの目標と比べ、超えた場合に書く。実測値と目標を並べ、超えた原因を書く。
2. 対処が進んだら、同じ行の `fix` と `status` を直す。

## 関連ドキュメント

- [feedback-loop.md](./standards/feedback-loop.md) — 測るものと目標
- [known-gaps.md](../../../known-gaps.md) — 台帳の形の検査

## 詳細

列は次の 7 つに固定する。`unit` は unit の id、`kind` は `violation` か `overrun`、`what` は守れなかった決まりか目標を超えた項目、`measured` は確認した事実か実測値と目標、`cause` は原因、`fix` は対処、`status` は対処の状況を書く。

| unit | kind | what | measured | cause | fix | status |
|---|---|---|---|---|---|---|
