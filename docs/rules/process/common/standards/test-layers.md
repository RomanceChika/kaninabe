---
doc_type: process
scope: common
norms: [PRIN-0003, PRIN-0006, PRIN-0007, PRIN-0013, ARCH-0003]
decisions: [ADR-0026]
---

# test を書く層と書かない層

すべての path を「test を書く層」か「test を書かない層」のどちらかに割り当てる表と、その定義。

## 目的・スコープ

- **目的:** 「ここには test を書く(coverage 100%)」「ここには test を書かない。そのかわり、test を書くような logic を置けない」を、directory ごとの暗黙の了解でなく、機械が読める表 1 つで決めるためである。多少無駄な test が混じってもよい。見落とすより、分かった上で書くほうがよい。 [出典: owner の決定 2026-12-25、DECIDED (v3 design, R114)、PRIN-0006] [未検査: known-gaps]
- **スコープ:** この repository の木(`framework` の表)と、製品の木(`product` の表)。表は [test-layers.tsv](../../../../../arch/v3/test-layers.tsv) の 1 枚である。**表を読んで執行する検査はまだ無い**(known-gaps の `test-layers-table-not-enforced`)。いまのこの文書と表は、決まりと、決まりが指す事実を置くところまでである。 [出典: PRIN-0013] [未検査: known-gaps]
- **対象外:** 層の名前(画面の層など)と画面の生成の仕様、検査の実装、coverage の閾値の設定。

## ルール

### 2 つの層

- **書く層。** 判断を持つ code を置く層である。4 つの指標(行・分岐・関数・文)がどれも 100% でなければならない。test の置き場は表の `guard` の列が指す。仕様から必要と決まった case は、全部が実行されなければならない。 [出典: DECIDED (v3 design, R114)、owner の決定 2026-12-25] [未検査: known-gaps]
- **書かない層。** 手で書いた判断を置けない層である。test の file も置かない。判断は、生成器や runtime や host や operation といった書く層にあり、この層はそれを呼ぶだけにする。守るのは、書く層の test と、表の `guard` の列が指す別の検査である。 [出典: owner の決定 2026-12-25、ruling 2026-12-25 14:05 JST の 8] [未検査: known-gaps]
- **迷ったら書く層。** 層が決まらない module(中身がまだ無いものを含む)は書く層とする。書かない層へ移すときは、表の変更と、書かない層の検査の変更を同じ PR に入れる。 [出典: ruling 2026-12-25 14:05 JST、B6] [未検査: known-gaps]

### 書かない層に置けないもの

- 条件(`if`、`switch`、三項演算子)、`&&`、`||`、`??`(既定値も)、optional chaining、default 引数と destructuring の既定値。
- loop、`try` / `catch`、`throw`。
- 比較、算術、文字列の連結、式を含む template literal、computed property、単項・更新・代入の式、dynamic import、JSX の spread。
- 入口ごとに許した呼び出しの外の関数(`Boolean(x)` や自作の関数も)、callback を取る呼び出し(`.map()`、`.filter()`、`.catch()` ほか)。
- test の file と test の宣言、test runner の import。
- JSX の `style` 属性(`styling.md` の G4 と同じ決まりで、表を執行する検査としては「触れる」から入れる)。
- 検査を弱める inline の設定コメント。 [出典: ruling 2026-12-25 14:05 JST、B2(三項、`&&`、`try/catch`、`??` を全部禁じる)、16:30 JST の 1 と 3] [未検査: known-gaps]

「書かない層」に置けるのは、import、固定の値の並び、許された入口の呼び出し、許された JSX の組、export だけである。手書きの container に直に置いてよい対話の要素は、宣言した part の内側で対応する操作と一致するものと、宣言した navigation に対応する link(「もどる」など。`{owner}.nav.{on}` の test id を持ち、遷移先が宣言と一致するもの)の 2 種類だけである。手書きの container は `_screens/{screen-name}.tsx` の本体のことである。表示の条件がある link は、条件を許された部品が持つ。この範囲の機械的な定義は、表を執行する検査が持つ。

### 表

- 表は `arch/v3/test-layers.tsv` の 1 枚で、1 行は 1 つの対象である。列は 7 つで、順も名前も固定、区切りは tab である: `scope`、`pattern`、`layer`、`role`、`guard`、`status`、`reason`。 [出典: `scripts/classify-paths.sh` の list の形、NEW DECISION] [未検査: known-gaps]
- `scope` は `framework`(この repository の木)か `product`(製品の根からの path。製品の根は `product.md` が宣言する)。
- `pattern` の文法と、先に当たった行が決める規則は `scripts/classify-paths.sh` の list と同じである(`*` は `/` も含む任意の文字、`?` と `[` は使わない)。どの行にも当たらない path は、表の穴である。
- `layer` は `write` か `no-write`。`role` は `code`、`test`、`generated`、`config`、`data`、`doc`、`vendored` のどれかである。
- `role: test` の行は test code と test の資材で、coverage の分母に入れない。test の置き場として書く層に数えるが、書かない層の中にある test の file は、書かない層の規則で赤にする(行の順で、書かない層の行を先に置く)。
- `role: generated` の行は、人も AI も手で書かない(`_actions/*` の `runner: manual` の手書きは例外で、書かない層の規則に従う)。中の判断は、生成器の code(書く層)の 100% と、生成物を仕様や実際の DB と突き合わせる検査(`guard` の列)で守る。判断を持つ生成 SQL をどう測るかは決まっていない(known-gaps)。手書きの migration(仕様に列の無い内部テーブル、`hand_written_base`、`handwritten` の関数の本文、既存の列の変更)の全部も、表では同じ行(`supabase/migrations/*`)に当たるが、手書きの file の層は決まっておらず、この行の `generated` は確定した分類ではない(同じ known-gaps)。 [出典: ruling 2026-12-25 14:05 JST の 8] [未検査: known-gaps]
- `guard` は、この行の対象を守る test や検査の置き場である。書く層では test の置き場、書かない層では守る別の検査である。`-` は、守る test も検査も要らない行(data、doc、config、vendored、test の資材)と、守る test がまだ無い行(`migration-pending` と、中身がまだ無い行)に使う。
- `status` は `active` か `migration-pending`。`migration-pending` の行は、検査のたびに「未計測」と名指しで出し、成功に数えない。期限は、`legacy/` と旧 `framework/` は削除まで、shell は判断を測れる module へ移すまで(「業務で使える」の終わりまで)、python の check とサイトの code は測れる形に直すまで。 [出典: ruling 2026-12-25 14:05 JST の 9] [未検査: known-gaps]
- 凍結(`arch/v3/gate-data.json` の `freeze`)は変更の可否で、層とは別の属性である。凍結された path も、表には載る。 [出典: ARCH-0003] [検査: tools/gate/src/__tests__/freeze.test.ts]
- 製品の表は例外なしにする。仕組み自身の表は、新しい code は例外なし、`migration-pending` の行だけが例外である。例外を足す行は書けない(行を足すのは、新しい path の層を決める PR だけである)。

### 表を変えるとき

- 根に directory を足す PR、module を足す PR は、同じ PR で表に行を足す。 [出典: ARCH-0003「制約・不変条件」] [未検査: known-gaps]
- 書かない層から書く層へ、または書く層から書かない層へ動かす PR は、動かす理由を `reason` に書く。

## 検証方法

- 表の形(7 列、重複する pattern が無い、行の順)と、表が全 path を覆うこと(どの行にも当たらない path が 0)は、いまはこの repository の tracked な path を表に当てて確かめた(この PR の記録)。検査としては入っていない。 [未検査: known-gaps]
- 執行する検査(表に無い directory を赤にする、書く層の coverage が 100% に満たなければ赤にする、書かない層の分岐・計算・test の file を赤にする)は、別の unit が入れる。入るまでの review では、表を足した行の層が妥当か、書かない層に判断が入っていないかを読む。 [未検査: known-gaps]

## 関連ドキュメント

- [test-structure.md](./test-structure.md) — 仕組み自身の test の置き場と、段ごとに確かめること
- [ARCH-0003](../../../architecture/system/common/ARCH-0003-kaninabe-repository-structure.md) — 根の directory の表と、変更を受ける範囲
- [frontend-file-layout.md](../../frontend/system/standards/conventions/frontend-file-layout.md) と [ARCH-FE-0001](../../../architecture/system/frontend/ARCH-FE-0001-frontend-structure.md) — `page.tsx` は書かない層で、本体を置かない
- [ARCH-BE-0001](../../../architecture/system/backend/ARCH-BE-0001-app-layer-structure.md) — 製品の層と依存の向き
