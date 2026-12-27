---
doc_type: process
scope: common
norms: [PRIN-0005, PRIN-0007, PRIN-0013, ARCH-0002, ARCH-0003]
decisions: [ADR-0026]
---

# module と unit の書き方

## 目的・スコープ

- **目的**は、足す約束がどの module のどの入口に属するかを、実装を書く前に決めることである。 [出典: ARCH-0002、DECIDED (v3 design, P12)] [未検査: known-gaps]
- **対象**は v3 の module とその中の unit である。作業の単位の id は `arch/v3/interfaces.md` K5 で引く。製品の実装の置き場は対象外とする。 [出典: ARCH-0003「スコープ」、`arch/v3/interfaces.md` K5] [未検査: known-gaps]

## ルール

### 名前と表の行

- module を足すときは、実装の directory より先に [module-tree.json](../../../../../arch/v3/module-tree.json) の `modules` に 1 行を持たせる。`name` で呼び、`dir` を repository の根から書く。表に無い module の directory を作らない。 [出典: DECIDED (v3 design, R90)、`interfaces.md` K4b、PRIN-0013、NEW DECISION] [検査: dir-outside-table] [未検査: known-gaps]
- どの行の `dir` にも、その module 自身が持つ追跡済みの file を置く。 [出典: `tools/arch/src/check.ts`] [検査: dir-missing]
- `division` は contract・compiler・runtime・conformance のどれかにする。`tier` は共通に使う部分なら `shared`、独立に扱う機能なら `feature` にする。 [出典: `module-tree.json`、`interfaces.md` §26、`tools/shared/src/schemas.ts`] [未検査: known-gaps]
- `shared` には `pattern`、`feature` には `why_independent` を書く。`visibility` は `public`・`library`・`internal` から選ぶ。 [出典: `arch/v3/module-tree-check.py`] [検査: arch/v3/module-tree-check.py]
- `adapter-<名>` は `packages/adapters/<名>` に置き、`group` は `adapter`、`side` は `driven` とする。`host-<名>` は `packages/hosts/<名>` に置き、`host`、`driving` とする。どちらにも `pattern` を書く。この 2 つの directory に、`group` の無い module は置かない。 [出典: DECIDED (v3 design, R97)、`module-tree.json`] [検査: arch/v3/module-tree-check.py]
- 新しい module 名・unit 名と、手で書く実装と test の file の語幹は、英小文字で始め、英小文字と数字の語を `-` でつなぐ。入口と表のように名前が決まっている file は、その名前を使う。 [出典: NEW DECISION] [検査: arch/v3/module-tree-check.py] (module と unit の名前に使う字だけを見る) [未検査: known-gaps]
- unit を足すときは、親の `units` と `unitImports` の親の下に同じ名を載せる。兄弟を読まない行も空の配列で持つ。`spec`・`rules`・`lower` の unit は、さらに `unitLayer` に層を 1 つ、または `joinUnits` に層を 2 つ以上、載せる(どちらにも無いと `module-tree-check.py` が赤になる)。層を持つ `spec` と `rules` の unit 名には層の名を使う。 [出典: DECIDED (v3 design, R90)、DECIDED (v3 design, R92)、`module-tree.json`、`arch/v3/module-tree-check.py`] [検査: arch/v3/module-tree-check.py]
- 依存は [ARCH-0003](../../../architecture/system/common/ARCH-0003-kaninabe-repository-structure.md) の「依存方向」で決め、`imports` に module 名を書く。unit ごとの禁止と library unit の許しも同じ表で絞る。 [出典: `interfaces.md` K4・K4b] [検査: import-not-in-table] [検査: unit-ban] [検査: library-unit-import]
- `v3:lint` の規則 `arch/import-only` は、module の test でない code を、動かさずに file ごとに読み、file の外の値を import だけで受けているかを見る。言語と host の名前のうち、`tools/lint/src/import-only.table.ts` の `names` に在るものは、import なしで使える。Node の module は、同じ file の `builtins` に在るものから、そこに並ぶ名前だけを import する。どちらの一覧にも、どの module が使ってもよいものだけを、それが要る変更の中で足す。1 つの module だけが要るものは、module ごとの許しを表に持たせてから使う。 [出典: `tools/lint/SPEC.md` の LC-090〜LC-095、NEW DECISION] [検査: tools/arch/src/lint/__tests__/import-only-rule.test.ts]

### file の分け方

- 各 module の根に `SPEC.md` を置く。 [出典: ARCH-0002] [検査: spec-missing]
- `SPEC.md` には外に約束する振る舞いを 1 つずつ、`interfaces.md` §26 が指す節の英大文字 2 字、`-`、数字 3 桁から成る id で書く。接頭辞を持たない unit や module の約束を足すときは、自分で接頭辞を決めず止まって planner に知らせる。検査と指摘の id は K5 の別の形に従う。 [出典: DECIDED (v3 design, P12)、`interfaces.md` K5・§27(22)] [未検査: known-gaps]
- 実装は `<dir>/src/<名>.ts` に置く。分けた部分は `src/<unit>/` に収める。module の `src/index.ts` は木の名前の解決に使う。公開する入口は `interfaces.md` の当該の節で決める。 [出典: `basis-paths.tsv`、`tools/arch/src/sync.ts`、`interfaces.md` K4] [未検査: known-gaps]
- 各 unit は `<dir>/src/<unit>/index.ts` を 1 つの入口とする。 [出典: `interfaces.md` K4] [検査: unit-folder-missing] [検査: unit-index-missing] [未検査: known-gaps]
- 木の中で module と unit を引く別名は `@kaninabe/<module>` と `@kaninabe/<module>/<unit>` とする。unit 名のところに内部の file 名を書かない。`contract` の `./plan` のように unit ではない入口の名前は、いまの検査では未知の unit 名として止まる。 [出典: `tools/arch/src/sync.ts`・`edges.ts`、`interfaces.md` K4・§4] [検査: unit-name-not-in-table] [検査: tools/arch/src/__tests__/sync.test.ts] [未検査: known-gaps]
- `<dir>/tsconfig.json` と、module を置く木の根ごとの `package.json` は `arch sync` の出力に合わせる。根の型の設定・test の別名の表・`architecture.json` も同じである。 [出典: DECIDED (v3 design, R119)、`tools/arch/src/sync.ts`] [検査: generated-drift]
- test は `__tests__/<名>.test.ts` に、そこで読む fixture も同じ `__tests__/` の下に置く。どの入口を確かめるかは [test の書き方](./test-structure.md) で決める。 [出典: ARCH-0002、`basis-paths.tsv`、`vitest.v3.config.mts`] [未検査: known-gaps]
- `__tests__/` の外の file は、`__tests__/` の下の file を、型だけの import も含めて import しない。`__tests__/` の外の file が import する名前は、文字列リテラルで、相対 path、package の名前、`node:<名前>` のどれかで書く。使う字は、英数字と `_`、`.`、`-`、`/`、scope の付く package の名前の先頭の `@` と、`node:` の `:` だけである。 [出典: NEW DECISION(module に入る code と、それを確かめる file を分け、何を import するかを検査が文字のまま読めるようにするため)、`tools/arch/src/edges.ts`] [検査: test-file-import] [検査: import-name-form]
- module の file が import する、書いてある名前は、test の file でも、相対 path、`@kaninabe/<module>` で始まる別名、Node の module(`node:<名前>`)、根の `package.json` に版で載せた package のどれかである。相対 path は、英数字と `_`、`.`、`-` の名前を 1 つの `/` でつないで書く。package の名前のあとに `.` と `..` の部分を書かない。木の根からの path では import しない。検査が見るのは書いてある名前だけで、package の名前で何が install されるかは見ない。 [出典: NEW DECISION(module の境目を、書いてある名前から表で判定するため)、`tools/arch/src/edges.ts`] [検査: import-name-unknown]
- 決まりの文書と、判定の値を持つ表の置き場は [ARCH-0002](../../../architecture/system/common/ARCH-0002-sources-of-the-framework.md) の「構成」で引く。 [出典: ARCH-0002] [未検査: known-gaps]

### program を足す場合

- `tools/<名前>/src/cli.ts` を入口にする program は [tool の interface](../tooling/standards/tool-interface.md) の「定義」に従い、`tools/arch/src/tables.ts` に登録する。 [出典: `tool-interface.md`、`tools/arch/src/tool-checks.ts`] [検査: commands-table-missing] [検査: commands-impl]
- 外の script・hook は同じ standard の外の tool の行で扱う。一覧は定義から生成する。 [出典: `tool-interface.md`] [検査: outside-table] [検査: tools-readme-drift]

## 検証方法

- `python3 arch/v3/module-tree-check.py` で表の中の食い違いを調べる。 [出典: `arch/v3/module-tree-check.py`] [検査: arch/v3/module-tree-check.py]
- `node tools/arch/src/cli.ts check` では、追跡された path とその手元の中身を表に照らす。`interfaces.md` §26 の生成した表も照合する。 [出典: `tools/arch/src/node-io.ts`・`check.ts`] [検査: book-table-drift] [検査: dir-missing]
- review では約束の id ごとに、入口と test が同じ振る舞いを指すかを確かめる。実装の前に基準を確かめる順は [開発の流れ](../development-flow.md) の「仕様・test・実装の関係」に従う。 [出典: ARCH-0002、DECIDED (v3 design, P12)] [未検査: known-gaps]

## 関連ドキュメント

- 表に書けない公開口の型と呼び出しの条件は [interfaces.md](../../../../../arch/v3/interfaces.md) の持ち主の節で引く。 [出典: ARCH-0002] [未検査: known-gaps]
