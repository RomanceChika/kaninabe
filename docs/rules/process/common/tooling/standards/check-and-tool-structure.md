---
doc_type: process
scope: common
norms: [PRIN-0002, PRIN-0003, PRIN-0005, PRIN-0007, PRIN-0008, PRIN-0013, ARCH-0002, ARCH-0004]
decisions: [ADR-0026]
---

# 検査と tool の組み立て方

## 目的・スコープ

- 検査を足す人が、出典から置き場と起動する段を決め、同じ入力で指摘の有無を確かめられるようにする。[出典: ARCH-0004「目的」] [未検査: known-gaps]
- `tools/` の program と共通部、外の tool と CI から検査を呼ぶ箇所に適用する。対象外は [tool-interface.md](./tool-interface.md) の「目的・スコープ」に従う。[出典: ARCH-0004「スコープ」] [未検査: known-gaps]

## ルール

### 名前と置き場

- program 名は空白を含まない 1 語とする。program 名、command の各語、検査の id、file の幹は英小文字と数字で書き、語を `-` でつなぐ。command 名が空のときは語を補わない。表の id、指摘の id、対の名前の幹をそろえる。[出典: NEW DECISION、PRIN-0002、tools/shared/src/commands.ts] [未検査: known-gaps]
- 同じ関心事の file が 3 本になったらその名の folder にまとめ、ほかの folder から読む口を 1 本にする。`src/` 直下の file は 10 本までとする(3 本でまとめる規則のあと、直下に残る入口・表・手前の層で一覧を 1 画面で読める数として決める。数は NEW DECISION で、見直すときはこの文を直す)。[出典: NEW DECISION、PRIN-0002] [未検査: known-gaps]

| 役目 | program の根からの置き場 | 出典と確かめ |
|---|---|---|
| 表 | command は `src/commands.table.ts`、ほかの表は読む側のそばの `<名前>.table.ts` | [出典: tool-interface.md「定義」、ARCH-0002] [検査: commands-table-missing] は前者の有無だけ。読む側のそばに置く決まりは [出典: NEW DECISION、PRIN-0005] [未検査: known-gaps] |
| 検査 1 本の入力の例 | test と同じ箱の `fixtures/`。program 全体を起動する入力は根の `fixtures/` | [出典: NEW DECISION、PRIN-0003、tools/gate/fixtures/] [未検査: known-gaps] |
| ほかの test と補助 | `src/__tests__/<名前>.test.ts` と同じ箱の `fixtures.ts`。arch の表の対は同じ箱の `plants.ts` | [出典: tools/arch/src/__tests__/check.test.ts、NEW DECISION、PRIN-0003] [未検査: known-gaps] |

### 入出力と指摘

- `cli.ts` が実物を `main` に渡す。`main` は引数と `Io`、必要なら `Sys` を受け、終了値を返す。file・git・process・時計に触れる実物は `node-io.ts` と `cli.ts` に閉じ、test では同じ型の fake を渡す。[出典: NEW DECISION、tools/gate/src/main.ts、PRIN-0003] [未検査: known-gaps]
- 入口は選んだ行の `needs` を合わせ、要る data だけを 1 度読み、読み取り専用の `ctx` にする(宣言しない入力を読めない型の規則は ARCH-0004「どの段で何を選ぶか」)。`run(ctx)` は path を受けて読み直さず、同じ値から同じ順の `Finding[]` を返す。[出典: NEW DECISION、PRIN-0007、PRIN-0013、ARCH-0004「構成」] [未検査: known-gaps]
- 指摘 1 件は検査の `id`、違反のある `path`、どの決まりにどう反したかを示す空でない `message` とする。PR 全体の path は `(pr)`。走査した中身を文に写さない。移行中の識別子は arch の `check`、gate の `rule` で読む。[出典: NEW DECISION、PRIN-0007、PRIN-0013、tools/arch/src/finding.ts、tools/gate/src/finding.ts、AGENTS.md] [未検査: known-gaps]

### 登録と段の選び方

- 出典は ARCH-0002「構成」の 5 種類から選び、`docs` に file と該当箇所を書く。形のそろった条件なら `tools/checks.table.ts` の 1 行に置き、共通の判定関数に読ませる。その場合は `summary` か対応する基準に出典を書く。[出典: NEW DECISION、PRIN-0013] [未検査: known-gaps]
- 個別の判定が要るときは `new-check` のひな型を使い、`checks/<id>/` に `definition.ts`(基準)と `run.ts`(実装)を置く。`Check` の欄と、基準の commit が `definition.ts` だけを積む順は ARCH-0004「構成」が決める。`basis-paths.tsv` の分類はこの形をまだ知らない: known-gaps 97。[出典: ARCH-0004「構成」、NEW DECISION、PRIN-0005] [未検査: known-gaps]
- `appliesTo` の書き方、profile の足し方は ARCH-0004「どの段で何を選ぶか」に従う。profile の最初の一覧と名前は、`Check` の型を作る unit が、いまの commit 前の表と local-pass の表と CI の段から導いて決める(この文書は決めない。実際の段から導くため、NEW DECISION、PRIN-0013)。commit 前は静的に決まるものに限り、検査対象を動かす test は local-pass と CI で走らせる。[出典: ARCH-0004「どの段で何を選ぶか」、tools/gate/src/pre-commit/rows.ts、tools/gate/src/local-pass/rows.ts] [未検査: known-gaps]
- 検査を command として公開するとき、その行の `args` と `options` は `needs` から、`when` は ARCH-0004 の規則で `appliesTo` の profile から、1 つの対応表(`tools/shared` の段の union と並べて持つ)で導く。手で書く定義の行を、検査の欄と二重に持たない。対応表を新しく持つのは、command の行を検査の欄と二重に持たないための NEW DECISION である。[出典: ARCH-0004「どの段で何を選ぶか」、NEW DECISION、PRIN-0007、tool-interface.md「定義」] [未検査: known-gaps]
- 検査を足したら、一覧の文書 `tools/CHECKS.md` も `arch sync` が書き直す(規則は ARCH-0004「構成」)。手で書かない。決まりを書く文には、この文書の各文と同じ形の「検査」の印か「未検査」の印を付ける。検査の出典の欄には、ARCH-0002「構成」の 5 種類のどれかの、実在する id か path(と節)を書く。[出典: ARCH-0004「構成」、PRIN-0008、PRIN-0007] [未検査: known-gaps]
- 表の行で足す検査は `tools/checks.table.ts` の行だけを、個別の検査は検査の directory だけを手で変え、`node tools/arch/src/cli.ts sync` で生成物(対象は ARCH-0004「構成」)を導く。usage と一覧は command の表から導く。手で列挙を足さない。どこまでを基準の commit で生成するかは ARCH-0004「構成」に従う。[出典: NEW DECISION、PRIN-0007、PRIN-0013、ARCH-0004「概要」、tool-interface.md「定義から導くもの」] [未検査: known-gaps]

### 移行中の登録

- **いまはこの節を使う。** ひな型と登録表の生成はまだ無い。test の置き場を定める ARCH-0002「構成」、test の収集と基準の分類が移行先にそろうまでは `src/__tests__/` の下に test と入力を置く。基準と実装の区分は `basis-paths.tsv`、定義の表と一覧を一緒に積む時点は tool-interface.md「定義」に従う。[出典: vitest.v3.config.mts、basis-paths.tsv、tool-interface.md] [未検査: known-gaps]
- **arch** は `tools/checks.table.ts` の `id`、`summary`、`red`、`silent` と `src/__tests__/plants.ts` の対をそろえる。[出典: tools/checks.table.ts] [検査: tools/__tests__/checks-table.test.ts]
- 判定は `tools/arch/src/check.ts` から呼ぶ。同じ形の判定があればそこへ条件を足す。tool の表との突き合わせは `tool-checks.ts` が受け持つ。[出典: tools/arch/src/check.ts] [未検査: known-gaps]
- **gate** で入力 file から指摘を返す command は `src/commands.table.ts` の行と `when`、`src/main.ts` の handler、`src/commands.ts` の `FindingCommand` と `findingsOf` を合わせる。`FindingCommand` を増やすと `src/judge.ts` の `Record` の型も足りなくなるので、judge が呼ぶかどうかによらず合わせる。judge が呼ぶときは通常時と収集失敗時の `steps`、判定と test も合わせる。[出典: tools/gate/src/main.ts、tools/gate/src/commands.ts、tools/gate/src/judge.ts] [未検査: known-gaps]
- **段** は既存の一括実行で届くかを先に見る。別の起動が要るときだけ、commit 前は `tools/gate/src/pre-commit/rows.ts` に `id`・`argv`・`when` と必要な `headOnly`、local-pass は `local-pass/rows.ts` に `id`・`argv` を書く。後者を `.github/workflows/ci.yml` と照らす。command の `when` と path を選ぶ `when` を取り違えない。[出典: tools/gate/src/pre-commit/rows.ts、tools/gate/src/local-pass/rows.ts、tool-interface.md「定義」] [未検査: known-gaps]
- hook や外の tool の起動を変えるときは `tools/outside.table.ts` の対応する行と合わせる。表の行と実在する file の突き合わせは [出典: tool-interface.md「検証方法」] [検査: outside-table]、workflow や hook が表の file を呼び続けているか(呼び出しだけを消した場合)・表に載せ忘れた起動・実際の引数と場面は review が見る [未検査: known-gaps]

### test の対

- 検査ごとの test の数と置き場は ARCH-0004「制約・不変条件」に従う。表で渡す入力は、共通の関数に変更、期待する id と path を渡し、正しい snapshot を例ごとに作り直してその外を読まない。移行中の arch は `greenSnapshot()` と `plants` を使って全行を一緒に試す。[出典: NEW DECISION、PRIN-0003、tools/arch/src/__tests__/fixtures.ts] [未検査: known-gaps]
- `invalid` は違反を植える `red`、`valid` はその境目だけを正しい側に戻す `silent` とする。前者で当該 id が当該 path を指し、文が空でないこと、後者で、その program の全検査の指摘が 0 件であることを見る(arch ではこの形で、ほかの program へ広げるのは NEW DECISION、PRIN-0003)。arch の対の結果は [出典: tools/checks.table.ts] [検査: tools/arch/src/__tests__/check.test.ts]、例の近さとほかの program の対は [未検査: known-gaps]

### program を足すとき

- **新しい program を足す作業は、いまの木では最後まで進められないので条件付きで保留とする**(一覧の生成に実装の区分の `tables.ts` の変更が要るため。known-gaps 97(e))。足すときは次の 2 つに従う。[出典: NEW DECISION、PRIN-0013、known-gaps 97(e)] [未検査: known-gaps]
- [tool-interface.md](./tool-interface.md) の「定義」と「定義から導くもの」に従う。`tools/arch/src/tables.ts` の `programs` に新しい表を載せる。[出典: tools/arch/src/tool-checks.ts] [検査: commands-impl]
- いまの sync は `tables.ts` に載った表だけを読む。新しい program では、一覧を生成するのに要る `tables.ts` が実装の区分に入る。基準の commit に混ぜて解決しない。[出典: tools/arch/src/main.ts、tools/arch/src/tables.ts、basis-paths.tsv、tool-interface.md「定義」] [未検査: known-gaps]
- 検査の間の共通の部品は、ARCH-0004「構成」の 3 層に置く。置き場の迷いの解き方もそこに従う。[出典: ARCH-0004「構成」、PRIN-0007] [未検査: known-gaps]
- program 間の import の辺は ARCH-0004「制約・不変条件」の規則に従う。いまは辺の表が無いので、新しい辺が要る場合は先にその表を定める。[出典: ARCH-0004「制約・不変条件」] [未検査: known-gaps]

## 検証方法

- `npm run v3:typecheck` で表と handler の型の不一致を 0 件にする。`npm run v3:test` で全件を通し、`tools/**/*.ts` のうち `__tests__` を除いた行・分岐・関数・文をいずれも 100% 通す。実行の有無と対象の漏れは review でも見る。[出典: tools/quiet/src/rows.table.ts、vitest.v3.config.mts] [未検査: known-gaps]
- `npm run v3:arch` で表から作った `tools/README.md` との差を 0 件にする。[出典: tools/arch/src/readme.ts] [検査: tools-readme-drift]
- review では出典の条件を対がまたぐか、test が実際に収集されるか、判定が外を読まないか、指摘が入力を漏らさないか、選んだ段から判定まで届くかをたどる。検査で拾えない差は `docs/known-gaps.md` に残す。[出典: NEW DECISION、PRIN-0013] [未検査: known-gaps]

## 関連ドキュメント

- 分担と依存の向きは [ARCH-0004](../../../../architecture/tooling/common/ARCH-0004-tools-structure.md)、command の定義は [tool-interface.md](./tool-interface.md) を正とする。[出典: ARCH-0002「構成」] [未検査: known-gaps]
