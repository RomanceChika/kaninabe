# Brief BK-1: 設計の本の §5 を、どの名前をどの入口が出すかが読める形に書き直す

Version 1.

Cast: default

Started: 2026-12-25T00:10Z

Kind: stopper

Needs: ST-136

## 1. Goal

- 本(`arch/v3/interfaces.md`)の §5 が宣言する名前は、どれも、出す入口が 1 つに読める: unit `syntax` の入口、6 つの layer unit の入口、unit `model` の入口のどれかである。
- unit `syntax` の入口が出す名前の宣言は、layer unit の名前も、22 種の schema の中身も参照しない。22 種の schema の中身が要る名前(KINDS と、KINDS から導く名前)は、unit `model` の入口が出す。`arch/v3/module-tree.json` は変わらない。
- unit `syntax` の入口に、kind によらずに schema を文書に当てる関数がある。SYN3〜SYN7 は、test の中の小さな schema で、`syntax` の入口だけから確かめられる。
- layer unit の入口が出す、この節の名前は、layer ごとに 1 つに読める。schema が全部は入っていない段でも、§5 の宣言の文は変わらずに成り立つ。
- §5 の `##` の見出しは、`syntax`、`model`、6 つの layer unit のどれを place に持つ PR に対しても、gate の `book-section` の判定が、その unit の節として読む。
- SYN1〜SYN7 の文と、kind によらない名前(KindId、ExprPositionName、Schema、Infer、`s`、Optional、ObjectOf、Relation、KindSchema、defineKind、sniffKind、at)の宣言の文は、変わらない。
- §5 の外で変わるのは、conformance の節の `generateKeyDocs` の注記にある KINDS の持ち主の 1 語だけである。`arch/v3/design-files.sha256` の本の行は、直した後の本の hash と合う。
- §5 には「入った」印(`Landed:`)がまだ無いので、この unit は contract の変更の手続き(contract-window と playbook)を使わない(戦略の役の裁定)。code と test は変えない。§5 の外に見つけた本の穴は直さず、PR の本文に次の本の直しの候補として書く。

## 4. Scope

- may change: `arch/v3/interfaces.md`, `arch/v3/design-files.sha256`
- must not change: `arch/v3/module-tree.json`, `compiler/`, `packages/`, `tools/`, `tests/`, `docs/rules/`, `.github/`, `.githooks/`, `scripts/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/BK-1.md | add | この brief |
| records/BK-1.json | add | review の記録 |
| arch/v3/interfaces.md | edit | §5 と、conformance の節の注記の 1 語 |
| arch/v3/design-files.sha256 | edit | 本の行の値だけ |

## 8. Done when

| 状態か入力 | 期待 |
|---|---|
| §5 の宣言の名前を 1 つ選ぶ | 出す入口が、§5 の文から 1 つに決まる |
| `syntax` の入口の宣言を、ほかの小節の宣言なしで型検査する | 通る(本のほかの節の名前 `Result` などは与えてよい) |
| layer の名前を 2 つの layer に 1〜2 種ずつ置き、残りを空にして、`model` の入口の宣言を型検査する | 通る。文書の型は unknown ではなく schema の中身の型になる。まだ入っていない kind を渡すと型 error になる |
| gate の `book-section` の判定の式に、§5 の見出しと、place が `spec/syntax`、`spec/model`、`spec/product`、`spec/domain`、`spec/access`、`spec/data`、`spec/ops`、`spec/ui` の unit を当てる | 全部 true |
| base と head の本の差分 | §5 の中と、conformance の節の 1 語だけ |
| base と head の §5 で、SYN1〜SYN7 の文と、kind によらない名前の宣言の行を比べる | 同じ |
| `arch/v3` で `sha256sum -c design-files.sha256` | 全部の行が OK。base との差は本の行だけ |
| `arch/v3/module-tree-check.py` | 緑。`module-tree.json` は base と同じ |
| 足した名前 | PR の本文に、名前ごとに、最初に使う unit が 1 行ずつある。22 種がちょうど揃うことの検査の持ち主の unit も 1 行ある |
| `book`(ST-12、ST-12b)の印の形 | 直した §5 を比べられる、と ST-12 の planner が答えたことが、PR の本文にある |

## 12. Stops

- §5 の外(上の 1 語のほか)か、`module-tree.json` を直さないと、食い違いが残る。
- 本の趣旨(`syntax` は layer unit を読まない、KINDS が 1 つの表である)を変えないと、Goal の文が成り立たない。
- `book` の印の形では、直した §5 を比べられない。
