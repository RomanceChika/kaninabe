---
doc_type: architecture
scope: common
id: ARCH-0003
norms: [PRIN-0003, PRIN-0005, PRIN-0006, PRIN-0007, PRIN-0013]
decisions: [ADR-0026]
---

# ARCH-0003 — kaninabe 自身の repository の構成

## 目的

- kaninabe 自身の repository で、どの directory に何を置き、何が何を import してよいかを、実装を始める前に 1 か所で決める。決まっていないと、実装する者が置き場と依存を自分で決め、同じ責務が別々の場所に生まれる。 [出典: PRIN-0005、PRIN-0007、ARCH-0002「目的」] [未検査: known-gaps]

---

## 概要

- 構造は 4 つの区分(division)に分ける。仕様を読んで計画と生成物を作る compiler、製品に載せて計画を実行する runtime、両者が受け渡す語と型を持つ contract、両者の答えを突き合わせる conformance である。compiler と runtime は互いを import せず、どちらも contract だけを共有する。 [出典: DECIDED (v3 design, P1)、DECIDED (v3 design, P9)、`arch/v3/interfaces.md` §4・§26] [検査: import-not-in-table]
- compiler は一方向の段である。仕様を読み、名前を 1 度だけ決め、計画にしてから書き出す。書き出す側は計画だけを読む。 [出典: DECIDED (v3 design, P1)、DECIDED (v3 design, P3)、`arch/v3/interfaces.md` §11・§27 N1] [未検査: known-gaps]
- 判断をする核は渡された値だけで答えを返し、file・process・通信は決まった接点に閉じる。 [出典: DECIDED (v3 design, P2)、`arch/v3/interfaces.md` §0・§21] [未検査: known-gaps]
- 構造の唯一の表は `arch/v3/module-tree.json` である。依存の決まりは、この表から生成した設定と検査が止める。この文書の文には、止める検査の名前か「未検査(known-gaps)」を付ける。 [出典: DECIDED (v3 design, R90)、PRIN-0006、PRIN-0013] [検査: generated-drift]

---

## スコープ

- **対象**はこの repository の v3 の木と、それを作り、確かめるための道具である。出典の種類は [ARCH-0002](./ARCH-0002-sources-of-the-framework.md) に従う。 [出典: ARCH-0002「スコープ」、`arch/v3/interfaces.md` §26] [未検査: known-gaps]
- **対象外**とするのは製品の実装である。その層と依存方向は [ARCH-BE-0001](../backend/ARCH-BE-0001-app-layer-structure.md) に従う。 [出典: [system の入口](../README.md)] [未検査: known-gaps]

---

## 構成

- module の所属(division)、共通の部分か個々の機能か(tier)、公開の範囲(visibility)、置き場、unit、依存の正は [module-tree.json](../../../../../arch/v3/module-tree.json) の 1 枚にする。[interfaces.md](../../../../../arch/v3/interfaces.md) §26 の module の表はそこから生成する。 [出典: DECIDED (v3 design, R90)、`interfaces.md` K4b] [検査: book-table-drift]
- 関門が読む根の `architecture.json` は、同じ表と `arch/v3/gate-data.json` から生成する。 [出典: `tools/arch/src/sync.ts`] [検査: generated-drift]
- module を分けるときは、ひとまとまりの file を収める directory を unit とする。分けない module は全体を 1 unit と数える。 [出典: DECIDED (v3 design, R90)、`interfaces.md` §26] [未検査: known-gaps]

- 根の directory は下の表に 1 行ずつ載せる。表の範囲の中で、実装を担う役がその PR に許された path だけを変える。変更を受ける範囲は、どの行も `arch/v3/gate-data.json` の `freeze` で引く。 [出典: NEW DECISION、DECIDED (v3 design, R46)、`tools/gate/src/judges.ts`] [検査: tests/rule-hierarchy/arch-0003.test.mjs] [未検査: known-gaps]

### 根の directory

| path | 置くもの | 通常の変更を受ける範囲 | 出典と検査 |
|---|---|---|---|
| `compiler/` | 仕様から計画と生成物を作る module | 許された module と根の設定 | [出典: `module-tree.json`、DECIDED (v3 design, R90)] [検査: dir-outside-table] [未検査: known-gaps] |
| `packages/` | 製品との契約と実行時の package | 許された module と根の設定 | [出典: `module-tree.json`、DECIDED (v3 design, R1)] [検査: dir-outside-table] [未検査: known-gaps] |
| `conformance/` | 照合の suite と参照実装 | 木全体 | [出典: `module-tree.json`、`interfaces.md` §25] [検査: dir-outside-table] [未検査: known-gaps] |
| `tools/` | 開発用の program と定義の表 | 木全体 | [出典: ARCH-0002、`tools/README.md`] [未検査: known-gaps] |
| `scripts/` | 関門などの script と表 | 許された file だけ | [出典: `tools/outside.table.ts`、`gate-data.json`] [検査: outside-table] [未検査: known-gaps] |
| `.githooks/` | commit と push の hook | 木全体 | [出典: `tools/README.md`] [検査: outside-table] [未検査: known-gaps] |
| `bin/` | 製品の根を決める起動用の script | 凍結 | [出典: `interfaces.md` §21.4、`tools/README.md`] [検査: outside-table] [未検査: known-gaps] |
| `arch/` | 木と interface と関門の入力と、test を書く層と書かない層の表(`v3/test-layers.tsv`) | `v3/` | [出典: ARCH-0002、[test-layers.md](../../../process/common/standards/test-layers.md)] [未検査: known-gaps] |
| `docs/` | `rules/` に決まり、`handoffs/` に昔の brief(足さない)、`intake/` に決まりになる前の元ネタ(規範ではない)、`specs/` に根の `product.md` が宣言するデモの仕様 | `rules/`、`intake/`、`known-gaps.md`、`known-gaps/*.md` | [出典: ARCH-0002、`product.md`、NEW DECISION(元ネタを階層の外に置くため。PRIN-0011: 決まりを持つ層の外に、決まりでないものを置く)] [検査: tools/gate/src/__tests__/freeze.test.ts] [検査: tools/shared/src/__tests__/path-class.test.ts] [検査: tests/rule-hierarchy/intake.test.mjs] [未検査: known-gaps] |
| `plan/` | 日付の表(日付を書いてよい唯一の file)と、stage を終える前に `dev` で成り立つべきことの一覧と、その記録と、stage の予測と、unit の brief と plan、親の PBI の一覧 | `briefs/<unit>.yaml`、`plans/<unit>.yaml`、`pbis.yaml`、`dates.json`、`stage-exit.json`、`exit-records/<stage>.json`(stage を終えた記録)、`forecasts/<stage>.md`(stage の予測の file) | [出典: ARCH-0002、`tools/shared/src/schemas.ts`、DECIDED (v3 design, Stage 0 の計画の節 5)] [検査: tools/gate/src/stage-exit/__tests__/plan-list.test.ts] [未検査: known-gaps] |
| `records/` | PR ごとの review の記録 | 当該 PR の記録 | [出典: ARCH-0002、`basis-paths.tsv`] [未検査: known-gaps] |
| `tests/` | 文書・script・関門のつなぎの test | 許された directory だけ | [出典: ARCH-0002、`tools/shared/src/path-class.ts`] [未検査: known-gaps] |
| `templates/` | 製品に写す workflow の雛形 | 凍結 | [出典: `basis-paths.tsv`] [未検査: known-gaps] |
| `supabase/` | デモの migration と設定 | 凍結 | [出典: `product.md`、`README.md`] [未検査: known-gaps] |
| `.github/` | workflow と PR の雛形 | 木全体 | [出典: `basis-paths.tsv`] [未検査: known-gaps] |
| `.claude/` | 仕様を書く手順の移しが済むまでの補助 | `skills/` だけ。settings・hook・command・agent などそれ以外は凍結 | [出典: `AGENTS.md`「スキル」、NEW DECISION(skill を playbook への pointer に縮めるため。PRIN-0012: 手順の正は playbook にあり、skill は playbook を指すだけにする)] [検査: tools/gate/src/__tests__/freeze.test.ts] [検査: tools/shared/src/__tests__/path-class.test.ts] [未検査: known-gaps] |
| `legacy/` | 旧い検証器・生成器 | 凍結 | [出典: `README.md`、DECIDED (v3 design, R1)] [検査: tools/gate/src/__tests__/freeze.test.ts] [未検査: known-gaps] |
| `framework/` | 旧い実行時の package と lint の設定 | 凍結 | [出典: `README.md`、DECIDED (v3 design, R1)] [検査: tools/gate/src/__tests__/freeze.test.ts] [未検査: known-gaps] |

---

## 制約・不変条件

- **MUST** 根に directory を足す PR は、同じ PR で「根の directory」の表に行を足す。 [出典: PRIN-0007、NEW DECISION] [検査: tests/rule-hierarchy/arch-0003.test.mjs]
- **MUST** 変更する path は、base の `gate-data.json` の `freeze` から生成した許可の一覧で決める。凍結した path の例外は `frozen-security-fix` の判定に従う。npm が自分で読む設定などの file(名前の一覧は `tools/gate/src/freeze.ts` の `NPM_FILES`)と、`node_modules` という名の folder の下は、置き場にも PR の種類にも依らず、どの PR も変更できない。 [出典: DECIDED (v3 design, R46)、NEW DECISION(npm の動きを、script と workflow だけで決まる形にするため)、`tools/gate/src/freeze.ts`] [検査: tools/gate/src/__tests__/freeze.test.ts] [検査: tools/gate/src/__tests__/judge-npm-file.test.ts]
- **MUST** v3 の木(`compiler/`、`packages/`、`conformance/`、`tools/`)に置く file は、`tools/gate/src/tree-files.ts` の一覧の形のどれかを持つ。module の file の形は `MODULE_FILES`、ほかの file の形は `TREE_FILES` である。path の、`/` で区切った 1 つずつの名前に使える文字は、英数字と `.`、`_`、`-` だけである。`.ts` の path は、`.` で始まる名前と、`bower_components`、`jspm_packages` という名の folder を持たず、型の宣言だけの file は 1 つずつ名指す。symbolic link と submodule は、名前が一覧の形でも置けない(gate `review-record` の `config-link` が断る)。一覧に無い形の path は、PR の種類に依らず、どの PR も変更できない。判定は base の一覧で行うので、新しい形は、一覧に足す PR を merge したあとで使う。 [出典: NEW DECISION(v3 の木に何が在るかを、1 つの一覧で決めるため)、`tools/gate/src/tree-files.ts`] [検査: tools/gate/src/__tests__/tree-files.test.ts] [検査: tools/gate/src/__tests__/judge-tree-file.test.ts]
- **MUST** 新しい実装は v3 の木に置く。製品が v3 に切り替わり、旧 tree を比較の相手にする検査が 1 つも残っていなくなったあと、ステージ 4「本番で使える」の最後で `legacy/` と `framework/` を削除する。 [出典: DECIDED (v3 design, R45)、削除の段は NEW DECISION] [未検査: known-gaps]
- **MUST** module の実装は 1 PR で 1 unit を扱う。分けた module では変更する unit まで名指す。 [出典: DECIDED (v3 design, P13)、DECIDED (v3 design, R90)] [未検査: known-gaps]
- **MUST** 指した場所の外の変更は、PR の種類と、関門がその PR に認めた追加の path に限る。契約を変えるときは `contract` の判定で、持ち主と直接の利用側を review の範囲に入れる。 [出典: DECIDED (v3 design, P13)、DECIDED (v3 design, R122)、`tools/gate/src/judges.ts`・`pr-scope.ts`] [検査: tools/gate/src/__tests__/pr-scope.test.ts] [未検査: known-gaps]
- **MUST NOT** 同じ語の意味を使い手ごとに決めない。境界を渡る語は `contract` に、compiler の中で共有する診断と生成物の語は `base` に置く。 [出典: DECIDED (v3 design, P9)、`interfaces.md` §1・§2・§4] [未検査: known-gaps]

---

## 実装配置

| path | pattern | そこで決めること | 出典と検査 |
|---|---|---|---|
| `compiler/spec` | `src/<unit>/` | 仕様を読む。層ごとに形を持ち、層をまたぐ名前の解決を `model` に集める | [出典: DECIDED (v3 design, P3)、`interfaces.md` §5・§7・§27(39)] [未検査: known-gaps] |
| `compiler/rules` | `src/<unit>/` | 仕様の検査を行にし、読む入力を宣言する | [出典: DECIDED (v3 design, P6)、`interfaces.md` §3・§19] [未検査: known-gaps] |
| `compiler/lower` | `src/<unit>/` | 解決済みの仕様から計画を作る。計画の型は `compiler/plan` が持つ | [出典: `interfaces.md` §9・§11] [未検査: known-gaps] |
| `compiler/emit`、`compiler/targets` | `src/<unit>/` | 共通の書き出しは前者、実行先に固有の書き出しと検査は後者に置く | [出典: `interfaces.md` §19] [未検査: known-gaps] |
| `compiler/pipeline`、`compiler/cli` | `src/` | 段の実行は `pipeline`、行を集めて組み立てるのは `cli/registry`、入出力の実装は `cli/node` に集める | [出典: DECIDED (v3 design, P5)、`interfaces.md` §20・§21] [未検査: known-gaps] |
| `packages/` | `contract/src/`、`runtime/src/`、`hosts/*/src/`、`adapters/*/src/`、`testkit/src/`、`lint-config/src/` | 約束の型は contract、計画の解釈と実行は runtime、外からの呼び出しは host、外への呼び出しは adapter、test の共通部品は testkit、lint の設定は lint-config が持つ。v3.0 に UI 専用の package は置かない | [出典: DECIDED (v3 design, P10)、`module-tree.json`、`interfaces.md` §4・§22・§23・§24・§27(14)、DECIDED (v3 design, R37)] [未検査: known-gaps] |
| `conformance/` | `src/`、`reference/src/` | 照合の suite は根の `src/`、参照実装は `reference/src/` に置く | [出典: `module-tree.json`、`interfaces.md` §25] [未検査: known-gaps] |
| `tools/` | `<program>/src/` | PR の判定は `gate`、木の検査は `arch`、作業の計測は `metrics`、検査の実行と結果の要約は `quiet` に置く | [出典: `tools/README.md`] [未検査: known-gaps] |

---

## 境界・レイヤーに関する追加情報

### 置いてよいもの / 置いてはいけないもの

- compiler の核は、渡された値だけで答えを決める。file と process は `cli/node` に閉じ、核で時計・乱数・通信・書き換えられる大域の状態を使わない。`cli/registry` の実行を進める関数には口を渡す。 [出典: DECIDED (v3 design, P2)、`interfaces.md` §0・§21] [未検査: known-gaps]
- runtime の判定も、渡された表と入力だけで決める。外とのやり取りは口を通す。 [出典: DECIDED (v3 design, P10)、`interfaces.md` §22・§23] [未検査: known-gaps]
- 計画は読み取り専用の、JSON に書ける値で渡す。関数や class の instance を入れない。 [出典: DECIDED (v3 design, P2)、`interfaces.md` K1・K2] [未検査: known-gaps]
- 仕様の 6 層(product・domain・access・data・ops・ui)のうち 1 層に属する unit は `unitLayer` に、複数の層を合わせる unit は `joinUnits` に載せる。 [出典: DECIDED (v3 design, R92)、`module-tree.json`] [検査: arch/v3/module-tree-check.py] (表の形と層の名前だけを見る) [未検査: known-gaps]

### 依存方向

- module 間も同じ module の unit 間も循環させない。compiler と runtime は互いを import しない。`plan`・`emit`・`targets` から `spec` へ戻らない。文書の書き出しも同じである。 [出典: DECIDED (v3 design, P9)、`interfaces.md` K3・§27 N1、DECIDED (v3 design, R53)] [検査: arch/v3/module-tree-check.py]
- 別の module の import は `imports` の行に限る。 [出典: `interfaces.md` K4b] [検査: import-not-in-table]
- 同じ module の別の unit を import できるのは `unitImports` に載せた組だけである。 [出典: DECIDED (v3 design, R90)、`interfaces.md` K4] [検査: unit-import-not-in-table]
- 親に許された依存からも `unitBans` の分を除く。 [出典: `module-tree.json`] [検査: unit-ban]
- library unit の外への依存は `libraryUnitImports` に絞る。 [出典: `module-tree.json`] [検査: library-unit-import]
- `tools/` は木の module を、別名でも、module の file への path でも import しない。build が module から書いた物への path、絶対 path、`node:` の外の URL、repository の外への path、`.` か `..` の部分を持つ package の名前も書かない。名前は、英数字と `_`、`.`、`-`、`/` だけで書く(ほかに使えるのは、scope の `@` と `node:` の `:`)。 [出典: `tools/arch/src/edges.ts`] [検査: tools-import-module]
- import を調べる検査は、文字列の literal で書かれた import だけを見る。変数で組んだ `import()` の指定は見ない。 [出典: `tools/arch/src/imports.ts`] [未検査: known-gaps]
- `contract` はほかの package に依存させない。製品で動く code から `testkit` と開発の道具を呼ばない。 [出典: DECIDED (v3 design, P9)、`interfaces.md` §24・§26] [未検査: known-gaps]

### 入出力(境界面)

- 外からは宣言された入口だけを使う。根の入口があるときはその名前で、入口を分けたときはその名前ごとに使う。unit の中の file を直接指さない。 [出典: `interfaces.md` K4・§27(8・32)、DECIDED (v3 design, R91)] [未検査: known-gaps]
- 相対 path で module の外に出ない。 [出典: `tools/arch/src/edges.ts`] [検査: relative-escape]

---

### 検証方法

- 根の directory と検査の id は `node --test tests/rule-hierarchy/arch-0003.test.mjs` で、表の行と実物の対応は `npm run v3:arch` で確かめる。 [出典: `tools/README.md`、`tools/checks.table.ts`、NEW DECISION] [検査: tests/rule-hierarchy/arch-0003.test.mjs]
- 未検査の決まりは、review で出典と変更した箇所を突き合わせる。機械で検出できてまだ止められないものは [知られている穴](../../../../known-gaps.md) に載せる。 [出典: PRIN-0013、ARCH-0002] [未検査: known-gaps]
