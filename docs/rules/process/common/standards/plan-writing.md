---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013, PRIN-0011]
decisions: [ADR-0022]
---

# plan の書き方

1 つの unit の plan に書くものと、書く前に確かめることを定める規約。

## 目的・スコープ

plan は、何を決め、中身をどこに書き、何で終わりを判定するかを指す。planner が、受け入れられた brief を読んで調べた後に、`plan/plans/<unit>.yaml` に書く。中身そのものは書かない。

## ルール

### 書けるもの

書けるのは、次の表の key だけである。文と path の決まりは brief と同じで、`scope.touches` が足す folder の下では、木が既に使う folder の名前を重ねてよい。足りている時と、review で言えることは、[brief-writing.md](./brief-writing.md) の同じ名前の 2 節が持つ(その 2 節だけを読む)。

<!-- keys:start (`node tools/gate/src/cli.ts keys`) -->
| plan の key | 書くこと | 形 | review の問い |
|---|---|---|---|
| `plan` | 形の版 | `1` | 機械が見る |
| `brief` | brief の id。file の名前と同じ | unit の id | 機械が見る |
| `design_changes` | 設計を変える決め | 0〜8 個 | 機械が見る |
| `design_changes[].at` | 決めた文を書く文書。設計書は `#` の後に節の番号を書く | path | 機械が見る |
| `design_changes[].decides` | 何を決めるか。決めた文は文書の差分に書く | 文 1 つ、40 字まで。使える字は、かな、漢字、英字、読点、空白、語の中のハイフンだけ | brief の範囲の中の決めか |
| `content_at` | 中身を書く所。足す file と、足すか変える文書は、全部ここに書く。`__tests__/` は、その folder の test の file をまとめて指す | path。0〜30 個 | 機械が見る |
| `done_when` | 完了を判定する検査 | 1〜12 個 | 機械が見る |
| `done_when[].check` | 検査の id | 決まった語 | この検査で goal を判定できるか |
| `done_when[].target` | 検査に渡す path。取る検査にだけ書く | path。無くてよい | 機械が見る |
| `questions` | 担当が決められない所。空でなければ実装に進めない | 0〜5 個 | 機械が見る |
| `questions[].at` | 決められない brief か plan の key | key の場所 | 機械が見る |
<!-- keys:end -->

- `design_changes[].at` が指せるのは、base に在る `docs/rules/` の文書と、設計書(`arch/v3/interfaces.md`)の節だけである。設計書は `content_at` に書かない。
- plan の path は、どれも `scope.touches` の中だけを指す。`content_at` に、`plan/pbis.yaml` は書き、unit 自身の brief、plan、記録は書かない。足せる文書は、`docs/rules/`、`docs/specs/`、`docs/known-gaps/`、`docs/intake/`、`plan/forecasts/` の md と、`README.md`、`SPEC.md`、`SKILL.md`、folder `fixtures/` の下の file である。
- `check` の語と、`target` を取る検査は、`tools/gate/src/done-when/checks.table.ts` に在るものだけである。
- 事実、例、test の一覧、理由は書かない。test は test の file に、決めた文は `design_changes` が指す文書に、差分として書く。
- 迷いは文で書かず、決められない所の key(「review の問い」を持ち、中身の在る key)を `questions` に書いて strategist に戻す。1 つでも残れば、実装に進めない。答えが出たら消す。

### 調べる時に確かめること

planner が plan を書く前に確かめる。調べるのは、いまの `dev` の先頭である。結果は書き写さず、`design_changes` と `content_at` に反映する。`scope` が足りなければ strategist に戻す。

- 変える決まりを述べている文の全部を command で探し、同じ変更で揃える。
- 変える path を名指す決まりを読む。ほかの変更と混ぜられない path なら、strategist に戻す。
- gate が読む入力は、base と head のどちらから読まれるかを見る。base から読まれるものは、先に merge する。
- 入力を受ける code は、失敗した時と意地の悪い入力の時の振る舞いを、`content_at` の所で決める。
- 外の tool の振る舞いは、固定された版で動かして確かめる。
- 新しい検査や tool を足す前に、同じものが無いことを `tools/README.md` と `tools/checks.table.ts` で確かめる。

## 検証方法

`gate unit-form` が形と参照先を、`gate done-when <unit>` が `done_when` を見る。`package.json` の script が base と違う検査は、`done-when` では走らない。

## 関連ドキュメント

- [brief-writing.md](./brief-writing.md) — 文の決まり、足りている時、review で言えること
- [playbook の台帳](../playbook-ledger.md) — 手順は、行「PBI を切って SBI を進める」から引く
