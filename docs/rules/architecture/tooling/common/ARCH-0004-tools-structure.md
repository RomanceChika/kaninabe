---
doc_type: architecture
scope: common
id: ARCH-0004
norms: [PRIN-0002, PRIN-0003, PRIN-0005, PRIN-0006, PRIN-0007, PRIN-0008, PRIN-0013, ARCH-0002, ARCH-0003]
decisions: [ADR-0026]
---

# ARCH-0004 — 検査の仕組みの構造

---

## 目的

- 検査を 1 つ足す変更を、その検査の登録と test に閉じる。判定だけが増えて、起動する段や一覧から漏れることを防ぐ。[出典: NEW DECISION、PRIN-0007] [未検査: known-gaps]

---

## 概要

- **gate に検査を足すには、型のある表に 1 行を登録する。** その行から command の型、呼び分け、judge の各段、usage、一覧を導く。以下は移行先の決まりである。いまは `FindingCommand`、`findingsOf`、`steps` にも手で書く箇所が残る。[出典: NEW DECISION、PRIN-0007、PRIN-0013、tools/gate/src/commands.ts、tools/gate/src/judge.ts] [未検査: known-gaps]

---

## スコープ

- **対象**は `tools/` の中の構造と、外の tool から検査を起動する口である。tool の範囲は ARCH-0002 が指す interface の基準に従う。[出典: ARCH-0002「構成」] [未検査: known-gaps]
- **対象外**は module の内部、凍結した木の内部、product 固有の tool である。repository 全体の配置は ARCH-0003 に譲る。[出典: ARCH-0002「スコープ」、arch/v3/gate-data.json] [未検査: known-gaps]

---

## 構成

### 5 つの考え方をどこに使うか

| 考え方 | 使うところ | 出典 | ほかの決まりと重ならない理由 |
|---|---|---|---|
| Plugin / registry | 関数を要する検査を登録する。1 つの `checks/<id>/` が 1 行を出し、実行側は登録された行をたどる。 | [出典: NEW DECISION、PRIN-0007、PRIN-0013、architecture-research.md §1、[ESLint plugins](https://eslint.org/docs/head/extend/plugins)・[golangci-lint new linters](https://golangci-lint.run/docs/contributing/new-linters/)] | 何を検査の 1 本と数えるかだけを決める。入力の取り方は決めない。[未検査: known-gaps] |
| 登録表の生成と一覧の導出 | `arch sync` が directory から登録表とそれに従う列挙を作る。 | [出典: NEW DECISION、PRIN-0007、PRIN-0013、architecture-research.md §1・§4、[Clippy defining lints](https://doc.rust-lang.org/clippy/development/defining_lints.html)・[Ruff contributing](https://docs.astral.sh/ruff/contributing)] | 登録を各所へ写す仕事を引き受ける。検査の定義は増えない。[未検査: known-gaps] |
| Functional core / imperative shell と ports & adapters | 判定と外界の境を切る。入口が port 越しに集めた値で純粋な関数を呼ぶ。 | [出典: NEW DECISION、PRIN-0003、architecture-research.md §2、[Hexagonal architecture](https://en.wikipedia.org/wiki/Hexagonal_architecture_\(software\))] | 登録の仕方によらず、同じ入力で判定を試せる。[未検査: known-gaps] |
| data の表と共通の判定関数 | path や import のように条件の形がそろう決まりだけを表の行にする。 | [出典: NEW DECISION、PRIN-0005、architecture-research.md §1、[dependency-cruiser rules reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/rules-reference.md)] | 同じ決まりを個別の関数にも書くことを禁じる。表の 1 行は 1 つの `Check`(行ごとに id・profile・出典を持つ登録の単位)とし、行が呼ぶ判定関数は同じ形の行で共有してよい。[未検査: known-gaps] |
| Command pattern と型のある command の表 | program の入口で `commands.table.ts` と `Handlers<typeof commands>` を対応させる。 | [出典: tools/shared/src/commands.ts、ARCH-0002「構成」] | `gate judge` や `arch check` の 1 command が複数の検査を呼べる。表の import は [検査: commands-impl]、呼び分けの意味は [未検査: known-gaps] |

### 採らないもの

- Clean Architecture の同心円は、検査に永続化の層まで設ける理由が無いので採らない。全面を一度に hexagonal に組み替える案も、登録の重複が残るので採らない。[出典: NEW DECISION、PRIN-0007、PRIN-0013、architecture-research.md §4] [未検査: known-gaps]
- [go/analysis](https://pkg.go.dev/golang.org/x/tools/go/analysis) の `Requires` による有向非巡回グラフは採らない。検査どうしで結果を渡さず、必要になった入力を入口で一度だけ用意して共有する。[出典: NEW DECISION、PRIN-0007、PRIN-0013、architecture-research.md §1・§4] [未検査: known-gaps]
- 中央で 1 本ずつ登録する型(cobra 式。この慣行は調査で未確認)は、登録の 1 か所を足すたびに直すことになるので、「足すだけ」の目標に合わない。[oclif の pattern](https://oclif.io/docs/command_discovery_strategies) のように実行時に glob で探すと、import を静的にたどれない。どちらも採らない。[出典: NEW DECISION、PRIN-0005、architecture-research.md §3(oclif の discovery は確認済み、cobra は未確認)・§4] [未検査: known-gaps]
- pipes and filters は処理の順を表せても検査を足す場所を決められないので、配置の決まりには使わない。[出典: NEW DECISION、PRIN-0007、PRIN-0013、architecture-research.md §4] [未検査: known-gaps]

### program と共通部

- `tools/gate/`、`tools/arch/`、`tools/quiet/`、`tools/metrics/` の分担は ARCH-0003 の `tools/` の行が決める。この文書は program の内側を決める。共通の型と関数は `tools/shared/` に置く。名前の対応は [出典: tools/arch/src/tables.ts] [検査: tests/rule-hierarchy/arch-0004.test.mjs]
- `tools/` の根の `tools/checks.table.ts` は arch の検査の表、`tools/outside.table.ts` は外の tool の表、`tools/__tests__/` は program をまたぐ test の置き場とする。これらと program・共通部のほかに箱を増やさない。[出典: NEW DECISION、PRIN-0003、tools/tsconfig.json] [未検査: known-gaps]
- **program の `src/` は関心ごとに folder を分ける。**入口の `cli.ts`、組み立ての `main.ts`、実際の入出力の `node-io.ts`、command の表を直下に置き、判定の本体を直下に並べない。[出典: NEW DECISION、PRIN-0002] [未検査: known-gaps]
- `tools/shared` が `Check` を持つ。各 program の `src/core/` はその型を公開し、port、指摘、実行部を持つ。`src/checks/<id>/` に検査(基準の定義 `definition.ts` と実装の判定 `run.ts`)とその test(置き場は `src/checks/<id>/__tests__/`。ARCH-0002 の test の置き場に従う)、`src/entry/` または既存の hook に入口、`src/generated/` に生成した登録表を置く。[出典: NEW DECISION、PRIN-0005] [未検査: known-gaps]
- **検査の間で共通の部品は、概念の 3 層で置き場が決まる。使い手の数では決めない(「2 つ目の使い手」は後から見つけられないため)。** (1) この repo の domain の知識(brief・review record・規則文書・unit・path の分類など、この repo の何かをどう読むか)は `tools/shared/src/domain/` に、最初から置く。(2) repo を知らない汎用の道具(glob、Markdown と front matter の読み取り、sha256 など)は `tools/shared/src/lib/` に置き、(1) とは別の場所にする。(3) その検査だけの判断は `src/checks/<id>/` に置く。import の向きは (3)→(1)→(2) と (3)→(2) だけで(検査が自分の program の `core/` から読んでよいのは型、すなわち `core/check.ts` と port の型だけで、`core/` に関数の部品は置かない)、汎用が domain を、domain が検査を import することは禁止する。迷ったら「ほかの検査が、この repo について同じ問いをしうるか」を問い、しうるなら (1) に置く。program の `src/core/` は、port・指摘・実行部だけを持ち、共有部品の置き場にしない。3 層で置き場を説明できない共有部品が見つかったら、`core/` に逃がさず、この文書を直して層を決める。検査は別の検査(`checks/<別の id>/`)を import しない(検査は足すだけ・外すだけにできる、が壊れるため)。共通部品は純関数で、I/O は port 経由とし、`node:` の import を持たない。型も同じ層で置く。共通の型(`Check`、profile、入力の種類、結果の形)は `tools/shared`、1 つの検査だけの型はその検査の folder の中に置き、ほかの検査は import しない。`tools/shared` の部品の一覧(名前と 1 行の目的)は、部品の定義から導く生成物とし、`tools/CHECKS.md` と同じ扱いにする。検査を足す前にこの一覧と `tools/shared` を探し、あれば使う。同じ働きの重複した code は CI で見つける。[出典: NEW DECISION、PRIN-0007(導出できるものは導出する)、PRIN-0013(出典に基づく)、Ports and adapters / functional core の考え方、製品側の層の向き] [未検査: known-gaps]
- 共通部は program の下に置かないライブラリとし、`cli.ts` と command の表を持たせない。[出典: NEW DECISION、PRIN-0007、PRIN-0013、tools/shared/src/commands.ts] [未検査: known-gaps]
- 登録の 1 行は `Check` とし(定義の欄は `definition.ts`、判定は `run.ts` が持ち、生成する登録表が合わせて 1 行にする。基準を実装より先に積む順を守るため)、識別子と題、適用先(profile の名前)、変更された path のうちこの検査を選ぶもの `paths`、基準だけの commit でも走るか `onBasis`、要る入力、入力から指摘を返す関数、出典を持つ。`tools/checks.table.ts` の行も、これらの欄に変換できる行だけを許す(変換できない行は表に置かず、検査の directory にする)。生成するものは、定義の欄だけから導く登録表の定義の部分、id の型、judge の `steps`、該当する command の行、commit 前を含む段ごとの選択表(基準の commit で作れる)と、id から `run.ts` を呼ぶ対応表 `src/generated/runs.ts`(実装の commit で作る)である。生成物も木に収める。[出典: NEW DECISION、PRIN-0007、PRIN-0013] [未検査: known-gaps]
- **検査の一覧の文書(`tools/CHECKS.md`)は、出典をたどれる生成物である。** `arch sync` が、次の 3 つの表を書く。手で書かない。(1) 検査ごとの id・題・段(profile が含む段)・選ぶ path・`needs`・出典。(2) 出典から検査への逆引き: 出典の id(`PRIN-…`・`ARCH-…`・standard の path と節)ごとに、それを出典に持つ検査。(3) 検査を持たない決まりの一覧: ルール文書の各項目(箇条書きの 1 項目と表の 1 行。説明の段落・例・見出しは項目に数えない)が末尾に持つ「検査」の印と「未検査」の印(角括弧で書く、この文書の各文の形)を読み、「未検査」の印の文と、どちらの印も無い文を、文書ごとに並べる(検査の抜けが見える)。`Check` の出典の欄は、実在する id か path と節しか書けない(実在しなければ型・`arch check` の誤り)。欄が空の検査は型の誤りで止まり、書き写しのずれは、arch の生成物の一致の検査が赤にする。検査の一覧は `tools/README.md`(tool の一覧)と別に持つ。形は Markdown 1 つで、YAML などの別の正を持たない。正は各検査の TypeScript の定義(型 `Check` の値)で、一覧は AI が最初に読む入口である。file の先頭に「生成物。各検査の定義を直す」と書く印を置き、手で直した写しは、同じ検査が赤にする。[出典: NEW DECISION、PRIN-0008、PRIN-0007、PRIN-0013、ARCH-0002「制約・不変条件」] [未検査: known-gaps]
- 印を読む対象は、印の形で書いたルール文書だけである。印の形に直していない文書の決まりは、表 (3) に出ない。それを示すため、表 (3) は、対象にした文書の一覧を先頭に持つ。[出典: NEW DECISION、PRIN-0006] [未検査: known-gaps]
- program を足すときは ARCH-0002 が指す tool の interface に従う。`src/cli.ts` に対応する表の有無は [出典: tools/arch/src/tool-checks.ts] [検査: commands-table-missing]

### どの段で何を選ぶか

- 各入口は段と対象を指定して同じ `runChecks(select)` を呼ぶ。どの段で選ぶかを `Check.appliesTo` に持たせ、入口には検査名を並べない。[出典: NEW DECISION、PRIN-0007] [未検査: known-gaps]
- **`Check` は interface を先に決める。** 検査は型 `Check` に沿って書くほかなく、置く場所と書き方は型が決める。「どの段で使うか」は、段ごとの interface を実装する形にも合成する形にもせず、`Check` の欄 `appliesTo` の値で書く。生成器が欄の値を読めば足り、build の段が無く型が実行時に消える木で、実装した interface を型の解析で読まずに済む。1 つの検査が複数の段で走るときは、それらの段を含む profile を 1 つ選ぶ。[出典: NEW DECISION、PRIN-0007、PRIN-0013] [未検査: known-gaps]
- **`appliesTo` と、同じ種類の欄は、段を 1 つずつ並べず、名前のついた組(profile)を 1 つ選ぶ。** 段の名前は `tools/shared` の 1 か所に固定の union で置き、「どの段の組み合わせか」は同じ場所の表(profile の名前 → 段の並び)に置く。検査の欄 `appliesTo` は profile の名前の union からしか選べず、検査ごとに段を literal で並べない(並べると 1 つ書き漏らしても型が通る)。組み合わせが足りなければ、検査に段を並べず、表に新しい profile を 1 行足す。profile は段の組み合わせだけに名前を付け、「どの path が変わったら選ぶか」は profile に入れず各検査が持つ。段を足すときは union を直し、profile ごとに「その段を含む・含まない」を必ず宣言させる(`Record<Stage, boolean>` の形。宣言が無ければ型の誤りが直す場所を教える)。 profile は、段ごとに、その検査の command を段が直接起動するか、judge の実行に含まれて走るか(例: 同じ judge で走る 2 つの検査のうち、CI が片方だけを直接起動する)も宣言する。command の `when` は、直接起動する段だけから導き、直接起動する段が無い検査(judge の実行だけで走る)は `part` とする(いまの command の表と同じ)。[出典: NEW DECISION、PRIN-0007、PRIN-0013] [未検査: known-gaps]
- **判定 `run` が引数から読めるのは、`needs` に宣言した入力だけにする。** `needs` は入力の種類の union(自由な文字列にしない)の値の並びで、`Check` はその値の型を持ち、`run` の引数 `ctx` は、その入力だけを持つ型に絞る。宣言していない入力を読む検査は型の誤りになり、`needs` から入口が集める入力が決まる。[出典: NEW DECISION、PRIN-0003、PRIN-0005] [未検査: known-gaps]
- commit の前は stage した中身の走査と path で選ぶ静的な検査、message ができたら候補の commit の走査と identity の検査を行う。[出典: .githooks/pre-commit、.githooks/commit-msg] [未検査: known-gaps]
- push に先立つ local-pass run で木・型・test・arch・凍結・script を確かめる。pre-push はその記録と push の範囲を確かめる。[出典: tools/gate/src/local-pass/rows.ts、.githooks/pre-push、scripts/push-gate.sh] [未検査: known-gaps]
- CI の通常の検査と、merge の条件を判定する pr-gate を分ける。後者は base の code で PR の data を読む。PR の code を実行しない。[出典: .github/workflows/ci.yml、.github/workflows/pr-gate.yml] [未検査: known-gaps]

---

## 制約・不変条件

- **MUST** 検査の出典を ARCH-0002 の 5 種類から選び、1 つの決まりの正を 1 か所に置く。定義と test を基準に置き、実装と分けて先に積む。[出典: ARCH-0002「構成」、basis-paths.tsv] [未検査: known-gaps]
- **MUST** 入口から実行部、実行部から生成した登録表、登録表から検査の順に import する。検査から外へは `core/check.ts`、port の型、共通部だけを参照する。[出典: NEW DECISION、PRIN-0005] [未検査: known-gaps]
- **MUST NOT** 検査から隣の検査や入口を、共通部から program を import しない。program 間は、表に呼ぶ側・公開 file・理由のある辺だけを許し、循環を許さない。[出典: NEW DECISION、PRIN-0005] [未検査: known-gaps]
- `tools/` から module を import しないこと、相対 import で module の外へ出ないことは ARCH-0003 が決める(この文書は繰り返さない)。[出典: ARCH-0003「依存方向」「入出力(境界面)」] [検査: tools-import-module] [検査: relative-escape]
- **MUST NOT** 検査の仕組みから凍結した `legacy/`・`framework/` を import しない。[出典: NEW DECISION、PRIN-0005、arch/v3/gate-data.json] [未検査: known-gaps]
- **MUST** 検査ごとに違反を植えた例と指摘が出ない例の対を備える。個別の検査は 1 本に 1 つの test file(`src/checks/<id>/__tests__/`)を対応させ、同じ形の表で対を渡す。[出典: NEW DECISION、PRIN-0003、tools/checks.table.ts] [未検査: known-gaps]
- **SHOULD** 対の差は違反を生む条件 1 つに絞る。差を 1 つにできないときは理由を残す。[出典: NEW DECISION、PRIN-0003、tools/checks.table.ts] [未検査: known-gaps]

### 検証方法

- arch の表の id の一意性と対の実在は [出典: tools/checks.table.ts] [検査: tools/__tests__/checks-table.test.ts]、両方を走らせた結果は [出典: tools/arch/src/__tests__/plants.ts] [検査: tools/arch/src/__tests__/check.test.ts]
- いまの生成対象と木の一致は [出典: tools/arch/src/sync.ts] [検査: generated-drift]、一覧の一致は [出典: tools/arch/src/readme.ts] [検査: tools-readme-drift]
- `new-check` が作るひな型、各 directory の定義と test の過不足、import の向き、登録表を含む生成物の鮮度は、検査がそろうまで review で突き合わせる。[出典: NEW DECISION、PRIN-0013] [未検査: known-gaps]
