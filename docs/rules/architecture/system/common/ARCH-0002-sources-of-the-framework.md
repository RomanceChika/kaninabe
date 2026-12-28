---
doc_type: architecture
scope: common
id: ARCH-0002
norms: [PRIN-0006, PRIN-0007, PRIN-0008, PRIN-0013]
decisions: [ADR-0026]
---

# ARCH-0002 — 仕組み自身の出典の体系

## 目的

この仕組み自身(code・tool・検査・文書)を作るときの出典が、どの種類で、どこにあり、作ったものと何が突き合わせるかを、1 か所に定める。置き場が決まっていなければ、作る者は出典を探せず、出典の無いものが作られる([PRIN-0013](../../../principles/common/PRIN-0013-made-from-a-source.md))。

---

## 概要

- 仕組み自身の出典は 5 種類である: **ルール文書**・**module の interface**・**tool の interface**・**data の表**・**test**。
- 種類ごとに、置き場と、作ったものと突き合わせるものが決まっている。
- 出典から機械で導ける一覧は、出典から導く。

---

## スコープ

- **対象**: この repository のうち、関門の freeze の list(`arch/v3/gate-data.json` の `freeze`)が変更を許す path。
- **対象外**:
  - 同じ list が変更を許さない path。変更を受けないので、出典を新しく定めない。ただし、そこにある tool は、tool の interface の定義に行を持つ(定義は変更を許す path にあり、tool 自身は変えない)。
  - product の仕様と実装の対応。この repository の `docs/specs/` は、その demo である。
  - 公開できないために repository の外に置く情報。出典の種類ではない。外にあることと、何のためのものかは、それを読む tool のルール文書に書く。
  - 5 種類を決めた経緯(→ [ADR-0026](../../../decisions/common/ADR-0026-framework-made-from-sources.md))。

---

## 構成

| 種類 | 定めること | 置き場 | 作ったものと突き合わせるもの |
|---|---|---|---|
| ルール文書 | 原則、構造、手順、文書の形 | `docs/rules/`。入口は `AGENTS.md` | 文書の test(`tests/rule-hierarchy/`・`tests/playbook-ledger/`・`tests/slot-ledger/`)と `npm run verify`。作業と成果がルールの意味に従っているかは、review |
| module の interface | [ARCH-0003](./ARCH-0003-kaninabe-repository-structure.md) の木の module と unit、そのあいだの import、module が外に出す型と関数 | `arch/v3/module-tree.json`・`arch/v3/interfaces.md` と、module ごとの `SPEC.md` | `arch check`(検査の一覧は `tools/checks.table.ts`)、`arch/v3/module-tree-check.py`、type check。型で表せない約束は、review |
| tool の interface | tool の command、引数、起動される場面 | tool ごとの typed な定義。`tools/` の下に置く | type check、`arch check`、program の test。定義の文が実物と合っているかは、review。tool の一覧は、定義から生成して `tools/README.md` に置く |
| data の表 | program が読んで判定に使う値。役の割り当て、path の分類、許す名前の list、検査の行 | 表を読む program のそばか、根。`.yaml`・`.tsv`・`.json`・`.toml` の file と、`tools/` の下の TypeScript の表 | 表を読む program と、実物の表を読む test。TypeScript の表は type check も |
| test | 入力と、期待する結果 | `__tests__/` と `tests/` の下の test の file と、test が読む fixture | test の実行。どの path が基準であるかは `basis-paths.tsv` が分ける |

- module の表は `arch/v3/module-tree.json` である。`arch sync` が書く file(根の `architecture.json` など)は、生成物である。
- `arch/v3/gate-data.json` は、関門が読む list を持つ data の表である。
- tool とは、`tools/` の下の program と、その外にある script・hook などの program である。どれが tool であるかは、tool の interface の standard が定める。
- 次のものは、出典ではない。
  - 生成物。出典から tool が書く file である。
  - review の記録(`records/`)と、知られている穴の報告(`docs/known-gaps.md`)。
  - 元ネタ(`docs/intake/` の件)。決まりになる前の言葉であり、規範でも出典でもない。決まりにするときは、仕分けを経て、ルール文書として書き直す。
  - 1 つの変更の指示(`plan/briefs/` の brief と `plan/plans/` の plan)。brief は、その変更の commit と review の順では基準として扱われるが、出した時点の指示であり、出典ではない。brief が定める値と振る舞いは、その変更の中で 5 種類のどれかに書き、作ったものはその出典と突き合わせる。

---

## 制約・不変条件

- **MUST**: 仕組みを成すものを作る・変えるときは、その出典が上の 5 種類のどれかにある。
- **MUST**: 出典と作ったものの食い違いのうち、機械で検出できる部分は、検査にする。検査にしない部分は、review が何を見て判定するかを、その種類のルール文書に書く([PRIN-0006](../../../principles/common/PRIN-0006-evaluability.md))。
- **MUST NOT**: 同じ値を、2 つの出典に書かない([PRIN-0007](../../../principles/common/PRIN-0007-single-source-of-truth.md))。
- **MUST NOT**: 出典から機械で導ける一覧(検査の一覧、tool の一覧、module の一覧)を、手で写して別の場所に持たない。
- **MUST NOT**: 6 つ目の種類の出典を、この文書を変えずに作らない。
