# Brief BK-5: design book の画面の section を、骨格 2 の試作で動いた形に書き直す

Version 8.

Cast: default

Started: 2026-12-25T14:50Z

Kind: stopper

Needs: BK-4

## 1. Goal

- 骨格 2(生成する画面と `@kaninabe/ui` を、図書館の題材で実 DB と browser まで通す縦の 1 本)の試作が合格した(版 `b7a1436`、branch `fixed-squash`。この repository の外に在り、module の PR が順に運ぶ)。module の PR は design book(`arch/v3/interfaces.md`)の宣言を正として写す。いまの design book は画面を「v3.0 に無い」と書いているので、動いた形に合わせて書き直す。
- 動かした事実だけを「動いた」として書く。動かしていない範囲は 2 つに分けて書く。(a) いま finding で止まるもの。id ごとに並べる(この list は例で、全部ではない。`kind: actions` の part、parameter の在る route、2 つ目の cursor の list も `P5` で止まる): `SYN7`(`variants`、`detail`、`overlays`、part の `edit` と `shows`、layout の `header`・`footer`・`left`・`right`)、`P5`(form の part、`loading` / `error` / `not_found`、read を持つ `requires_auth: false` の画面)、`P4`(role を名指す `requires_auth: false` の画面。範囲の外ではなく矛盾した仕様)、`SYN3`(row link、sort と filter、確認 dialog)、`P0`(本物の sign-in)。(b) 現行の finding は出ないが、試作では生成器の throw で止まるもの。裁定が決めた finding の形を後の PR が作る(read も role も持たない `requires_auth: false` の画面)。(a) の行には finding の id と対照の test の名前を付ける。(b) の行には「現行の finding は無い」と、finding にする後続の PR(骨格 2 の順)を書く。対照の test が無い行は「無い」と書き、作る PR を名指す。
- 裁定が決めたが、試作が動かしていないもの(入口の画面の宣言、cursor が query を持つことと長さの上限、sign-in が切れた後の送信の答え)は、「決めた(動いていない)」として書き、確かめる PR(骨格 2 の順 6 など)を名指す。入口の画面は `product_roots` の key で宣言する(sign-in の後と `/` の行き先)。入口の画面の gate は、実行者の行を持つ人の既定の role(`authenticated_default`)だけを書く(strategist の裁定 2026-12-26 01:30 JST)。検査は 2 つで、入口に宣言した画面の `gate.roles` が `authenticated_default` の role ちょうど 1 つでなければ finding、製品の仕様に `authenticated_default` の role が無ければ入口を宣言できない(finding)。既存の finding `P5`(role を名指さない画面)は変えない。画面を持つ製品で入口の宣言が無ければ finding で止める(「最初の画面」を既定にしない)。実行者の行が無い人は入口で 404 のままで、「触れる」の既知の穴として known gap(`docs/known-gaps/entry-screen-without-actor-row.md`)に載せる(行き先の画面は、本物の sign-in の SBI が決める)。(strategist の裁定 2026-12-26 01:40 JST)
- 画面の仕様(`screen_spec`)で読む key の範囲と、`unsupported` で止める key、2 通りに読める値の行、`UiData`(contract の `./ui`)、`@kaninabe/ui` の解釈する側、test id の規則、画面の gate と 404 の揃え方、手書き container の検査、`'use client'` と配り方、coverage の見方、HTTP の入口の確かめ方を、骨格 2 の PR の順(spec、contract、plan、lower、`@kaninabe/ui`、container の検査、targets/next、reference と検査)に並べた section で書く。
- 骨格 2 の報告の「自分で決めた 12 項目」のうち、strategist の裁定(split-ruling の 2026-12-25 19:45 JST の 2 と 20:15 JST の B、21:05 JST の「BK-5 に残した 3 件」)が書き取れと言うものを書き取る。`OutputRole` に UI の role は足さない(裁定 23:50 JST。順 6 の PR が決める)。
- 設計書の ほかの section のうち、画面に触れて動いた形と食い違う文(§4、§5、§7、§9、§15、§18.2、§19、§22、§23、§24、§25、§27)を直す。§2 の「UI の role は無い」は残す。画面に関わる型を足すので、§4 の heading の entry の数も直してよい。直した行の一覧と各行の根拠は PR の本文の表が名指す。
- 画面の仕様の書き方の決まり(`docs/rules` の standard)との食い違いは、known gap に 1 件載せ、直す SBI を名指す(ST-154)。standard 自体は直さない(strategist の裁定 2026-12-25 16:00 JST)。

## 4. Scope

- may change: `arch/v3/interfaces.md`, `arch/v3/design-files.sha256`
- must not change: `arch/v3/module-tree.json`, `arch/v3/work-units.json`, `compiler/`, `packages/`, `conformance/`, `labs/`, `framework/`, `legacy/`, `tools/`, `tests/`, `docs/rules/`, `.github/`, `.githooks/`, `scripts/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/BK-5.md | add | この brief |
| records/BK-5.json | add | review の記録 |
| arch/v3/interfaces.md | edit | 画面の section の追加と、食い違う文の直し。既存の section の番号と heading は変えない(§4 の heading の entry の数だけは直す) |
| arch/v3/design-files.sha256 | edit | design book の行の値だけ |
| docs/known-gaps/screen-spec-writing-differs-from-ui-section.md | add | standard との食い違いの 1 件 |
| docs/known-gaps/entry-screen-without-actor-row.md | add | 実行者の行が無い人は入口で 404 のままである穴の 1 件 |

## 8. Done when

| 状態か入力 | 期待 |
|---|---|
| 試作(版 `b7a1436`)の画面に関わる entry の export と、head の design book の宣言を、`book` と同じ正規化で 1 つずつ比べる | 試作の export のうち、PR の本文に並べた「足さない名前」「書き方だけの違い」「裁定が試作と違う形に決めた宣言(`UiData.entry`、`ScreenPlans` を `plan` に置き `planScreens` が `Lowered<ScreenPlans>` を返す形など)」を除いて、同じ名前の宣言が design book に在り、text が同じ。比べた結果を PR の本文に載せる |
| design book の画面の section の、動かしていない範囲の行 | (a)(b) のどちらかが分かる。(a) の行には現行の finding の id が在る。(b) の行には「現行の finding は無い」、試作の結果(生成器の throw など)、finding にする後続の PR(骨格 2 の順)が在り、現行の finding が在るように読めない。(a) の行には対照の test の名前か「無い。作る PR は順 N」が在る。「決めた(動いていない)」の行は、別の種類で、確かめる PR の名指しだけを見る。動かした行には、根拠の test の名前が在る |
| base の design book の「画面は v3.0 に無い」と書く文(§4、§18.2、§19、§22、§23、§27 の該当行。§2 の UI の role の文は残る) | head に残らない。直した行の一覧が PR の本文に在る |
| 同じことを 2 か所に書いた文 | 食い違わない(特に test id の規則、gate の順、404 の揃え方) |
| `arch/v3/design-files.sha256` | design book の行だけが変わり、`arch/v3` で照合すると全行が合う |
| `docs/known-gaps/` の新しい 2 file | 1 つは standard との食い違いを名指し、直す SBI(ST-154)を名指す。もう 1 つは、実行者の行が無い人が入口で 404 になることを書き、行き先を決める後の SBI(本物の sign-in)を名指す |

## 12. Stops

- design book の画面の宣言が、試作の export の型と合わせられない(試作の側を直す話になる)。
- 骨格 2 の裁定が、動かしていない範囲について、書くか書かないかを言っていない。
- Goal か、Goal が名指す裁定が求める変更のほかに、BK-4 が合わせた宣言の形を変えないと進めない。
