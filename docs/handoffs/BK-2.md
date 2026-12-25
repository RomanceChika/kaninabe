# Brief BK-2: design book の re-export の書き方、section の heading、§0 の文と、合議で確定した小さな抜けを直す

Version 3.

Cast: default

Started: 2026-12-25T04:40Z

Kind: stopper

Needs: BK-1

## 1. Goal

- design book(`arch/v3/interfaces.md`)で、ある entry が別の entry の名前を re-export することは、re-export する側の section の `ts` block の 1 行 `export { … } from '<持ち主の entry>';`(型は `export type { … }`)で読める。いまは書き方が 3 通りある(§3 は `ts` block の中の comment、§9 は block の外の文、§24 はこの 1 行)。直した後は、§3、§9、§24 が同じ形で、宣言の文は持ち主の section だけが持つ。1 つの entry の 1 つの名前について、re-export の行は design book に 1 つだけ在る(同じ entry に同じ名前の行が 2 つあると TypeScript として成り立たない)。同じ re-export を言うほかの文(§10 の表、§18、§20、§27 など)は、この行を指す文で、この行と食い違わない。
- `plan` が `contract` の `./test-data` から re-export する名前の一覧は、§9 の re-export の行が持ち、design book から 1 通りに決まる。§18 は一覧を繰り返さず、§9 の行を指す。いまは §9 が `TestData` を名指し、§18 は「`./test-data` の型」と言うだけで、一覧が読めない。一覧は planner が、design book の `plan` と `pipeline` の宣言が名指す `./test-data` の名前を数えて決める。
- 判定の単位は「宣言を持つ section と、その宣言の持ち主(module の表の module か unit)の組」である。どの組でも、その section の heading が、gate の `book-section` の判定(`tools/gate/src/book-rule.ts`)で持ち主を名指す。持ち主でない module と unit は、base で名指されていなければ、head でも名指されない(持ち主の unit を含む module だけの place は除く。gate の式は、unit を名指す heading なら、その module だけの place も名指すと読む)。いまは次の組が欠けている: §19 の `emit`、`rules`、`targets` の unit(module の表に在る unit の全部。`rules/docs` を含む)、§21 の `cli` の 3 つの unit、§23 の `host-next` と 3 つの adapter、§10 の 3 つの持ち主(`plan`、`base/artifact`、`pipeline`)、§12 から §18 の `plan`(`plan` の型を宣言する)。宣言を持たない `targets/plain` は、§19 を持ち主の section とする。
- §0 の K8 の `[frame]` の文は、「中身が design book に入らない名前」にも使えることを言う(§5.2 が使っている)。design book の 3 行目は、`Landed:` の印が無い section の直しが、design book だけの PR(両方の reviewer の review)で入ることを言う(strategist の裁定と同じ意味)。
- `PhaseToken` は、持ち主の entry、opaque な型の宣言、値を作れる場所が design book から読める。いまは `Phase` が参照するだけで、宣言も `[frame]` も無い。
- `selectTargets` の宣言は、boolean の parameter を持たない。いまの `hasAppRoot: boolean` は、lint の `boolean-parameter` の禁止に当たり、宣言の一致と lint を同時に満たせない。直した後は、literal union か options の field で同じ意味を運び、この関数を名指すほかの文と食い違わない。
- 小さな直し: v3.0 では `targets/plain` が export を持たないことを 1 文で言う。`host-next` の directory の書き方を module の表の `packages/hosts/next` に揃える。§7 の `ReadResult` の注記で、SYN の finding の持ち主が §5 と読める。
- 合議の指摘のうち S1-039(`evidence` の非公開の `Loc`)と S1-040(`MdNode`)は、期限が後で、この unit には入れない。
- 上のほかに、宣言の意味は変わらない。module の間の辺と `arch/v3/module-tree.json` は変わらない。直す section には `Landed:` の印がまだ無いので、contract の変更の手続きは使わない。code と test と計画の表は変えない。

## 4. Scope

- may change: `arch/v3/interfaces.md`, `arch/v3/design-files.sha256`
- must not change: `arch/v3/module-tree.json`, `arch/v3/work-units.json`, `compiler/`, `packages/`, `framework/`, `legacy/`, `tools/`, `tests/`, `docs/rules/`, `.github/`, `.githooks/`, `scripts/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/BK-2.md | add | この brief |
| records/BK-2.json | add | review の記録 |
| arch/v3/interfaces.md | edit | Goal の section と文 |
| arch/v3/design-files.sha256 | edit | design book の行の値だけ |

## 8. Done when

| 状態か入力 | 期待 |
|---|---|
| design book で、ある entry が名前を re-export していると言う所を全部並べる(re-export を禁じる lint の文は数えない) | `ts` block の `export { … } from '…';` の行か、その行を指す文だけ。comment や block の外の文だけで言う re-export が残らない |
| `contract` の `./test-data` からの re-export の行 | §9 に 1 つだけ。名前は §4.2 の宣言に在るものだけで、design book の `plan` と `pipeline` の宣言が名指す `./test-data` の名前を全部含む。§18 は一覧を持たず、§9 を指す |
| design book の `ts` block から、re-export の行を entry ごとに集める | 同じ entry に同じ名前が 2 回出ない |
| re-export の行の持ち主の entry | module の表の辺と `unitImports` が許す import だけ。新しい辺が要らない |
| 宣言を持つ section と持ち主の組を全部(PR の本文に表で並べる)、`book-section` の判定の式に当てる | 全部 true。§10 は `plan`、`base/artifact`、`pipeline` の 3 つとも true。`plan` は §9、§10、§11、§12 から §18 で true。`targets/plain` は §19 で true |
| 上の表に無い section と place の組を全部、同じ式に当てる | base で false の組は head でも false(持ち主でない place が、その section を変えられるようにならない)。持ち主の unit を含む module だけの place(§10 の `base` など)は、この行から除く |
| BK-1 と BK-3 が直した §5、§4、§22 の heading | 判定の結果が base と同じ |
| `Phase` と `PhaseToken` の宣言を、design book のほかの section の名前だけを与えて型検査する | 通る。`PhaseToken` の値を、決めた場所の外で作る code は、type assertion を使わない限り型 error になる(type assertion は lint が止める) |
| `selectTargets` の宣言と、それを名指す文 | boolean の parameter が無い。意味は base と同じ(app の根が在るか無いかの 2 通り) |
| base と head の design book の差分 | Goal の項目にかかわる行だけ |
| base と head の design book で `Landed:` の印を数える | 直した section に、base の時点で印が無い |
| `arch/v3` で `sha256sum -c design-files.sha256` | 全部の行が OK。base との差は design book の行だけ |
| `arch/v3/module-tree-check.py` | 緑。`module-tree.json` は base と同じ |
| 足した名前と、形を変えた宣言 | PR の本文に、最初に使う unit が 1 行ずつある |
| この PR の文 | 技術用語を独自の日本語に訳していない(entry、module、re-export、heading など) |

## 12. Stops

- re-export の行のどれかが、module の間の辺か `module-tree.json` を変えないと書けない。
- §18 の re-export の一覧が、design book のほかの場所から 1 通りに決まらない(その 1 か所を挙げて戻す)。
- heading だけでは判定を true にできない place がある(gate の判定の側を変える必要がある)。
- `PhaseToken` か `selectTargets` の答えが、ほかの section の宣言の意味を変える。または、両方の reviewer の設計の答えが割れる(その項目をこの unit から外し、設計の合議に回す)。
- 直す section に、merge の前に `Landed:` の印が付く。
