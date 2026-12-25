# Brief BK-3: 設計の本の §4(contract)と §22(runtime)の、作る前に決めておく 3 つの抜けを埋める

Version 1.

Cast: default

Started: 2026-12-25T00:55Z

Kind: stopper

Needs: ST-136

## 1. Goal

- 本(`arch/v3/interfaces.md`)から、runtime の `evaluateGuard` が decimal の値をどう比べるかが 1 通りに読める。いまの本は「decimal は `compareDecimal` で比べ、runtime も同じ関数を持つ」と言うが、`GuardData` と `GuardValue` は値の種類を運ばないので、runtime は文字列が decimal か text かを知れない。直した後は、`GuardData` の宣言と、§6 の比べ方の文と、§22 の `evaluateGuard` の文が、同じ 1 つの答えを言う。
- 本の §4 から、package `contract` が持てる import が 1 通りに読める。いまは、冒頭の文「import の文を持たない」と、§4.2 の `./plan` からの相対の `import type` が食い違う。直した後は、冒頭の文と §4.2 の宣言が食い違わない。
- 本の `DEFENSE_FLOOR` の型は、legacy の守りの床が判定する項目のそれぞれについて、欄を持つか、欄を持たない理由(床が見ない、またはほかの持ち主が見る)を本の文で言う。値は legacy を出どころにし、出どころの無い値を足さない。
- 上の 3 つのほかに、宣言の意味は変わらない。`arch/v3/module-tree.json` は変わらない。`arch/v3/design-files.sha256` の本の行は、直した後の本の hash と合う。
- 直す節には「入った」印(`Landed:`)がまだ無いので、この unit は contract の変更の手続きを使わない(戦略の役の裁定)。この unit の merge の前に、直す節のどれかに印が付いたときは、その節の分はこの unit から外し、最初の contract の変更に回す。
- `transitionOf` は本に足さない。使う unit が計画の表に名指しで無いからである(名前があるのは、入れる側の D-04a の行だけ)。行からの削除は、計画の表を直す unit がする。code と test は変えない。

## 4. Scope

- may change: `arch/v3/interfaces.md`, `arch/v3/design-files.sha256`
- must not change: `arch/v3/module-tree.json`, `arch/v3/work-units.json`, `compiler/`, `packages/`, `framework/`, `legacy/`, `tools/`, `tests/`, `docs/rules/`, `.github/`, `.githooks/`, `scripts/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/BK-3.md | add | この brief |
| records/BK-3.json | add | review の記録 |
| arch/v3/interfaces.md | edit | §4、§6 の比べ方の文、§22 の `evaluateGuard` の文、§27 のうち同じことを言う行 |
| arch/v3/design-files.sha256 | edit | 本の行の値だけ |

## 8. Done when

| 状態か入力 | 期待 |
|---|---|
| decimal の列と decimal の literal を比べる guard を、本の宣言だけで `GuardData` にし、runtime の側で評価する道筋を本の文でたどる | decimal として比べるか、そこへ届かないか(lowering が拒む、など)が、1 通りに決まる。「runtime が値の種類を推測する」読みが残らない |
| `GuardData` の宣言を変えた場合 | legacy の `GuardExprData` との差が、宣言の注記に書いてある。`GuardData` を持つほかの節の宣言と食い違わない |
| §4 の冒頭の文と、§4.1、§4.2 の `ts` block の import の行を並べる | 食い違わない。外の package と、package の外の file を読めないことは、変わらずに読める |
| legacy の床が判定する項目を 1 つずつ、本の `DEFENSE_FLOOR` の型と文に当てる | どの項目も、欄があるか、無い理由が本にある |
| `DEFENSE_FLOOR` に足した欄 | PR の本文に、欄ごとに、legacy の出どころ(file と行)がある |
| base と head の本の差分 | 上の 3 つにかかわる行だけ |
| base と head の本で `Landed:` の印を数える | 直した節に、base の時点で印が無い |
| `arch/v3` で `sha256sum -c design-files.sha256` | 全部の行が OK。base との差は本の行だけ |
| `arch/v3/module-tree-check.py` | 緑。`module-tree.json` は base と同じ |
| D-01a と D-04a の下書き | 直した本と食い違う所が、PR の本文に並べてある(直すのは、それぞれの unit) |

## 12. Stops

- 3 つのどれかが、module の間の辺か、`module-tree.json` を変えないと決まらない。
- decimal の答えが、`GuardData` のほかに plan の型(§9、§12〜§18)の宣言の意味を変える。
- `DEFENSE_FLOOR` の欄の値の出どころが legacy に無い。
- 直す節に、merge の前に「入った」印が付く。
