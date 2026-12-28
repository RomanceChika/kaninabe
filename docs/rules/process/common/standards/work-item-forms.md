---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013, PRIN-0011]
decisions: [ADR-0022]
---

# PBI の brief と PR 本文の形

PBI の brief(Issue の本文)と PR 本文の形を定める規約。

## 目的・スコープ

- **目的:** 何を・なぜ作るか(PBI の brief)と、PR が何をしたか(PR 本文)を、短い決まった形で書かせる。
- **語:** PBI(Product Backlog Item。製品に足す価値の 1 まとまり。終わりの確かめ方で閉じる)、SBI(Sprint Backlog Item。PR 1 本で終わる作業)。
- **スコープ:** [playbook の台帳](../playbook-ledger.md) の行「PBI を切って SBI を進める」の手順で進める PBI と SBI。SBI の brief と plan は [brief-writing.md](./brief-writing.md) と [plan-writing.md](./plan-writing.md) が持つ。

## ルール

### PBI の brief

strategist が書く。Issue の本文。10 行ほど。やり方は書かない。

```text
PBI: <id> <題>
親: <Stage の番号と、その Stage の「終わると何ができるか」の 1 文>
目的: <1〜2 文。何を、なぜ>
具体例: <こういう場面で、こう動く。正常・拒否・境界>
終わりの確かめ方: <実際に動かして確かめられること。検査の名前ではなく、できること>
しないこと: <範囲の外>
優先順位: <順番と、先に要るもの(deps)>
出典: 旧 code に同じ目的のもの: <path と、動かす command> | 無い(探した語: …)
```

- 目的の次に、owner がこれを知らないまま進むと後で手戻りになる点があれば、1 文で書く。手戻りを防ぐためで、埋める欄ではない(無ければ何も書かない)。
- 1 本の SBI で済む PBI は、切ることと分割の comment を省いて SBI の brief に進む。
- Issue を作ったら、番号と題を `plan/pbis.yaml` に 1 行足す(SBI の brief の `parent` が指す。変えるのも消すのもできず、題は id を除き、brief の文と同じ字で 40 字まで、1 つの PR で 3 行まで)。
- 具体例は、題材の中でそのまま動く test にする。文章だけの具体例を別に溜めない。
- 行 `出典:` は必須で、private のものは一般の言い方で書き、出典は `private` とだけ書く(path を公開の Issue に書かない)。「無い」と書くときは、探した語を書く(探さずに「無い」と書けない形にする)。ある場合は、旧のものを実際に動かして見てから plan を書く(移植ではなく正しく作る。ただし、見ずに作らない)。

### PR 本文

```text
親: <PBI> / <SBI>
触った file: <差分から作る一覧>
完了条件と結果: <`gate done-when <unit>` の出力>
決めたこと: <担当が goal と `scope` を変えずに決めたこと。無ければ書かない>
意図: <AI が書く 1〜3 文>
```

- 触った file の一覧は差分から作る。AI が書くのは意図だけである。
- 決まり(`## Procedure` など)と、公開してよいかの読みは、[push-and-merge.md](./push-and-merge.md) と [development-flow.md](../development-flow.md) が先に効く。

## 検証方法

| 確かめること | 手段 |
|---|---|
| PBI の Issue の番号と題が `plan/pbis.yaml` に在ること | `gate unit-form` |
| 行 `出典:` が PBI の brief に在ること、PR 本文の「触った file の一覧」が差分と一致すること | 検査はまだ無い([known gap](../../../../known-gaps/work-flow-checks-not-built.md))。前者は strategist が投稿の前に、後者はポスト planning の役が読む |

## 関連ドキュメント

- [playbook の台帳](../playbook-ledger.md) — この形を使って進める手順は、行「PBI を切って SBI を進める」から引く
- [brief-writing.md](./brief-writing.md)、[plan-writing.md](./plan-writing.md) — SBI の brief と plan
- [PRIN-0012](../../../principles/common/PRIN-0012-follow-written-procedures.md) — 作業は書かれた手順に従う
