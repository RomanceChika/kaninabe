# Brief S0-1b-G: stopper の判定に使う表を置き、arch stoppers を足す

Version 8.

Cast: default

Started: 2026-12-23T23:33Z

Kind: stopper

## 1. Goal

- `arch/v3/stoppers.json` がある。stopper の判定に使う表で、planner が書いた。`rules` は、決まりの id ごとの行で、`id` と印 `state`(`in-force`、`replaced`、`plan-record`)を持ち、`replaced` の行は、置き換えた id の list `by` を持つ。`in-force` の行は、その決まりを止める検査の名前の list `checks`、検査を置かない印 `none`、対が未確認の印 `unsure` の、どれか 1 つだけを持つ(印の値は `true`)。`checks` は、名前の付いた検査ごとの行で、名前 `name` と、その検査を作る unit の list `units` を持つ。この repository では、この表が正である。
- `arch/v3/stoppers-open.json` がある。planner が書いた固定した集合で、`unsure` は印 `unsure` を持ってよい id の list、`none` は印 `none` を持ってよい id の list である。集合は減るだけで、この unit の後に id を足さない。`none` に入れてよいのは、設計の記録が review だけに残すと名指す決まりだけで、この unit では 0 個である。
- `arch stoppers`(引数なし)は、次の 3 つを判定する。実物では exit 0 で終わり、`arch stoppers: unsure <未確認の行の数> of <in-force の行の数> in force` の 1 行を出す。破れがあると、破れた値(id、検査の名前、unit のどれか)を出力で名指し、exit 1 で終わる。表か固定した集合が無い、または JSON として読めないときは、exit 2 で終わる。
- 判定 1: `arch/v3/rule-ids.json` の id は、1 つ残らず `rules` に行を持つ。表が名指す id(`rules` の `id` と `by`)は、どれも一覧にある。
- 判定 2: `checks` の行の検査は、名前が `tools/checks.table.ts` の行の id であるか、`units` を 1 つ以上持ち、その全部が `arch/v3/work-units.json` の行である。
- 判定 3: `in-force` の行は、空でない `checks`、`none`、`unsure` のどれか 1 つだけを持つ。`checks` の名前は、どれも `checks` の行の `name` か、`tools/checks.table.ts` の行の id である。印 `unsure` を持つ行の id の集合は固定した集合の `unsure` と、印 `none` を持つ行の id の集合は固定した集合の `none` と、同じである(集合に無い id が印を持っても、集合にある id が印を持たなくても、赤)。`in-force` でない行は、3 つのどれも持たない。
- test `tools/arch/src/__tests__/stoppers-table.test.ts` が通る。planner が先に書いた test で、実物の表と集合と一覧と unit の表を読んで `arch stoppers` を回し、実物で緑、3 つの plant(行の無い裁定、unit の無い検査、固定した集合に無い id の `unsure`)で赤になることを確かめる。固定した集合の id が、test が文字どおりに持つこの unit の list(`unsure` は 108 個、`none` は 0 個)に全部あることも確かめる。
- `tools/arch/src/commands.table.ts` は行 `stoppers` を持ち、その `when` は `hand` である。`tools/README.md` は、`arch sync` が書くものと同じである。
- `arch/v3/rule-ids.json` の `rule` の文は、`arch/v3/stoppers.md` ではなく `arch/v3/stoppers.json` を名指す。id は変わらない。
- `arch/v3/design-files.sha256` は、`rule-ids.json` と `stoppers.json` と `stoppers-open.json` の行を 1 つずつ持ち、値がその file の sha256 と一致する。
- `docs/known-gaps/rule-ids-unread.md` は無い。S0-1b-F が足した known gap の file で、その file が言う未達(`arch/v3/rule-ids.json` の `ids` と `rule` の文を読む検査が無い、`rule` の文が名指す文書がこの repository に無い)を、この unit が閉じるので、この unit が消す。
- `docs/known-gaps/stoppers-pairs-unread.md` と `docs/known-gaps/stoppers-open-return.md` が、新しい file としてあり、どちらも 1 行目は `# ` に題が続く行である。この unit の未達を、未達ごとに 1 file で言う。閉じる条件は implementer が書き、file が述べる未達を全部閉じるものにする(一部だけを閉じる条件を書かない)。`docs/known-gaps.md` と、`docs/known-gaps/` のほかの file は、base と同じである。
- `docs/known-gaps/stoppers-pairs-unread.md` は、次の 2 つを述べる。`arch/v3/stoppers.json` の `checks` を持つ行は、設計の記録の検査の欄にある名前を写しただけで、その検査がその決まりを本当に止めるか、名前の list が全部かは、`arch stoppers` が判定しないこと。印 `unsure` を持つ行は、この unit の時点で 108 行(`in-force` の 156 行のうち)で、読み直していないこと(読み違えで未確認に倒した行を含む)。
- `docs/known-gaps/stoppers-open-return.md` は、次の 2 つを述べる。固定した集合 `arch/v3/stoppers-open.json` は減るだけ、という決まりのうち、test が見るのは、集合の id がこの unit の list(`unsure` は 108 個、`none` は 0 個)に収まることだけであること。集合から一度外した id を集合と印に戻す変更は、どの検査も止めないこと。

## 2. Base

- dev: 7ec54df608d593e33578883304362b6ca4940ffc (測定時。実際の base は、S0-1b-F が入った `dev` の commit)
- needs: S0-1b-F

## 3. Read

- docs/rules/process/common/standards/brief-writing.md
- docs/rules/process/common/development-flow.md
- docs/rules/process/common/standards/review-viewpoints.md
- docs/rules/process/common/standards/push-and-merge.md
- docs/rules/process/common/standards/test-structure.md
- docs/rules/process/common/tooling/standards/tool-interface.md
- docs/rules/architecture/system/common/ARCH-0002-sources-of-the-framework.md
- docs/handoffs/S0-1b-F.md
- docs/known-gaps.md
- docs/known-gaps/rule-ids-unread.md
- arch/v3/stoppers.json
- arch/v3/stoppers-open.json
- arch/v3/rule-ids.json
- arch/v3/work-units.json
- arch/v3/design-files.sha256
- tools/checks.table.ts
- tools/arch/src/commands.table.ts
- tools/arch/src/main.ts
- tools/arch/src/__tests__/stoppers-table.test.ts
- given: none

## 4. Scope

- may change: `tools/arch/src/`
- must not change: `tools/arch/src/lint/`, `tools/arch/src/eslint.config.mjs`, `tools/arch/src/eslint.cautions.config.mjs`, `tools/arch/src/check.ts`, `tools/arch/src/tool-checks.ts`, `tools/arch/src/sync.ts`, `tools/arch/src/__tests__/plants.ts`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/S0-1b-G.md | add | planner の commit。この brief |
| arch/v3/stoppers.json | add | planner の commit。判定に使う表。implementer は変えない |
| arch/v3/stoppers-open.json | add | planner の commit。固定した集合。implementer は変えない |
| tools/arch/src/__tests__/stoppers-table.test.ts | add | planner の commit。先に書く test。implementer は変えない |
| arch/v3/rule-ids.json | edit | implementer。`rule` の文が名指す path だけ。id は変えない |
| arch/v3/design-files.sha256 | edit | implementer。行 `rule-ids.json` の値と、足す行 `stoppers.json` と `stoppers-open.json` だけ |
| tools/README.md | edit | implementer。`arch sync` が書く file |
| docs/known-gaps/rule-ids-unread.md | delete | implementer。S0-1b-F が足した known gap の file。この unit が閉じるので消す |
| docs/known-gaps/stoppers-pairs-unread.md | add | implementer。この unit の未達の 1 file(対の中身と、この unit の時点で 108 行の未確認。slug は planner が決めた) |
| docs/known-gaps/stoppers-open-return.md | add | implementer。この unit の未達の 1 file(固定した集合への戻り。slug は planner が決めた) |
| records/S0-1b-G.json | add | implementer。review の記録 |

## 6. Procedure

- 変更を実装する
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base の完全な id と一致する。実際の base は、S0-1b-F が入った `dev` の commit である。
  measured: 7ec54df608d593e33578883304362b6ca4940ffc。S0-1b-F は、この commit にまだ入っていない。下の事実と項目 8 は、この commit に S0-1b-F の変更を当てた木で測った。
- command: `node --version`
  expected: Node 24 系である。
  measured: v24.24.0。
- command: `git ls-files arch/v3/rule-ids.json docs/handoffs/S0-1b-F.md`
  expected: 2 行で、S0-1b-F が足した 2 つの file がある。
  measured: 7ec54df では出力なし。S0-1b-F の変更を当てた木で 2 行。
- command: `sha256sum arch/v3/stoppers.json arch/v3/stoppers-open.json`
  expected: planner の commit を積んだ木で、最初の欄が、表は 94cbfd54ab7697083675532d62fbdc7af64fcb1bb126fec6fdad2803766813c3、固定した集合は a4bd9f8cb6c6fe14fe51ba5c0e14c89e1aa5c36f5a0150eb2b43182d771b6e80 と一致する。
  measured: 一致した。表は 240 行で、`rules` が 162 行(`in-force` 156、`replaced` 1、`plan-record` 5)、`checks` が 71 行である。固定した集合は 12 行である。写した元は、repository の外の設計の記録の stopper の一覧で、版は SHA-256 が 5ac9e6a4f3e5f96800ad8b83344cf5694323cd81b4cd938b29a3dd360bbc7bbe の file(319 行)である。planner が script で、次の手順で写した。`rules` は、一覧の id の順に 1 行で、元の表の行が後の id に取り下げられたと言う id は `replaced`(`by` はその id)、検査の欄が計画の記録だと言う行の id は `plan-record`、ほかは `in-force` である。`checks` は、元の「名前の付いた検査と、それを作る unit」の表の行ごとに 1 行で、順は元のままである。直した値は 1 つで、検査 `ESLint limits` の unit を、分けられる前の `S0-1b` から、その検査を足した `S0-1b-B` にした。`units` の `ST-17`(3 行)と `S0-2b`(4 行)は、分けられる前の unit の id で、元の表のまま(履歴の unit のまま)にしてある。どちらも `arch/v3/work-units.json` の行である。元の行の文章は写していない。
- command: `node --input-type=module -e 'import {readFileSync} from "node:fs";const j=(p)=>JSON.parse(readFileSync(p,"utf8")),r=j("arch/v3/stoppers.json").rules.filter((x)=>x.state==="in-force"),u=r.filter((x)=>x.unsure===true).map((x)=>x.id),o=j("arch/v3/stoppers-open.json");console.log(r.length,r.filter((x)=>x.checks!==undefined).length,r.filter((x)=>x.none===true).length,u.length,o.unsure.length,o.none.length,u.join(" "))'`
  expected: planner の commit を積んだ木で、`in-force` の行の数、`checks` を持つ行の数、`none` の行の数、`unsure` の行の数、固定した集合の `unsure` と `none` の id の数、`unsure` の id の一覧が分かる。
  measured: 156 48 0 108 108 0 P2 P3 P5 P6 P7 P8 P9 P11 P12 P13 P14 R1 R2 R3 R4 R5 R6 R7 R8 R9 R10 R11 R12 R14 R15 R17 R20 R21 R22 R23 R25 R26 R27 R28 R29 R30 R31 R32 R33 R34 R36 R37 R39 R40 R41 R42 R43 R46 R47 R48 R49 R50 R51 R52 R53 R54 R55 R56 R57 R58 R59 R60 R61 R62 R63 R64 R65 R66 R67 R68 R71 R72 R73 R74 R77 R81 R84 R85 R86 R87 R89 R97 R98 R99 R100 R103 R104 R108 R109 R112 R113 R116 R118 R120 R123 R131 R132 R134 R136 R137 R140 R141 R142 R144 R145 R146 R147 P15。未確認は 108 行で、`in-force` の 156 行の 69% である(半分を超える)。対は、planner が script で、元の行の「check that fails when it is broken」の欄だけから、次の規則で写した。バッククォートで囲まれた語が `checks` の行の `name` と文字どおり同じなら、その名前を `checks` に入れる。同じ欄に、綴りの違う名前(`tools/` が前に付く、`conformance/x` と書く、`gate` の付かない gate の名前など)、検査の一覧に無い検査の形の名前、tool の族だけの名前、バッククォートの無い tool の名前、別の id の行を指すだけの文、検査を置かないと言う文のどれかがあれば、その行は `unsure` である。文字どおりの名前が 1 つも無い行も `unsure` である。綴りを寄せる判断はしていない。`none` は 0 行である。元の記録が review だけに残すと言うのは決まりの一部分(6 項目)で、その決まりの行は検査の欄を持つので、行の全体を `none` にできる id は無かった。R82(review だけに残すのは 6 項目で、その一覧は閉じている、という裁定)は `checks` のままである。記録の行は、一覧が閉じていることを止める検査として `arch stoppers` を文字どおり名指し、review だけに残る 6 項目を挙げる節は R82 を挙げないので、行の全体が review だけだとは読まなかった。未確認の 108 には、検査の欄の語の読み違え(`arch check` だけを名指すのに `conformance` の語が module 名としてあった R97、`check-workflows` と `gate results` を名指すのに `tools/gate` が folder 名の R72)を含む。迷えば未確認に倒す裁定のとおりで、この unit では直さない。
- command: `node --input-type=module -e 'import {readFileSync} from "node:fs";import {checkRows} from "./tools/checks.table.ts";const ids=new Set(checkRows.map((r)=>r.id)),c=JSON.parse(readFileSync("arch/v3/stoppers.json","utf8")).checks;console.log(c.length,ids.size,c.filter((x)=>ids.has(x.name)).length)'`
  expected: planner の commit を積んだ木で、`checks` の行の数、`tools/checks.table.ts` の id の数、両方にある名前の数が分かる。
  measured: 71 21 0。重なりは 0 件である。判定 2 の「名前が `tools/checks.table.ts` の行の id である」側は、いまの表のどの行にも使われず、通るのは planner の test の control だけである。
- command: `sh -c 'git grep -n -i "stoppers" -- tools tests scripts .github .githooks AGENTS.md basis-paths.tsv package.json; test $? -eq 1'`
  expected: 実際の base(planner の commit を積む前)で exit 0。planner の commit を積んだ木では、test の file だけに当たる(exit 1)。
  measured: base で exit 0。planner の commit を積んだ木では、当たるのは `tools/arch/src/__tests__/stoppers-table.test.ts` の 56 行だけで、exit 1。stopper の表を読む tool も検査も、まだ無い。tool の一覧と検査の一覧に、同じことをする行は無い。
- command: `git grep -n -i "stoppers" -- docs/rules`
  expected: ルール文書が stopper の一覧を名指すのは、出典として引く文だけで、この unit が直すルール文書は無い。
  measured: 1 行(`docs/rules/process/common/standards/test-structure.md` の、出典として引く文)。
- command: `sh -c 'cd arch/v3 && sha256sum --strict -c design-files.sha256'`
  expected: 行 `rule-ids.json` は OK である。
  measured: 行 `work-units.json` だけが FAILED で、ほかは OK(終了コードは 1)。行 `work-units.json` は、この unit が直さない。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";const read=p=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map(l=>l.split("\t")[0]);for(const p of ["docs/handoffs/S0-1b-G.md","records/S0-1b-G.json","arch/v3/stoppers.json","arch/v3/stoppers-open.json","arch/v3/rule-ids.json","arch/v3/design-files.sha256","tools/README.md","tools/arch/src/commands.table.ts","tools/arch/src/main.ts","tools/arch/src/x.ts","tools/arch/src/__tests__/stoppers-table.test.ts","docs/known-gaps/rule-ids-unread.md","docs/known-gaps/stoppers-pairs-unread.md","docs/known-gaps/stoppers-open-return.md","docs/known-gaps.md"]){const match=x=>globMatches(x,p);console.log(p,classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some(match)?"allowed":"frozen",g.some(match)?"config":"-")}'`
  expected: この unit が変える path は全部、凍結の許可内で、kind が stopper の PR が変えてよい class である。AI tool 設定の対象は無い。最後の `docs/known-gaps.md` は、この unit が変えない path で、比べるために並べた。
  measured: brief は brief/basis/allowed、記録は record/generated/allowed、`arch/v3/` の 4 つは design/basis/allowed、`tools/README.md` と `tools/arch/src/commands.table.ts` と test は stopper/basis/allowed、`tools/arch/src/` のほかの file は stopper/implementation/allowed。config は 0 件。known gap の 3 つの file(消す 1 つと足す 2 つ)は stopper/basis/allowed で、config ではない。`docs/known-gaps.md` も stopper/basis/allowed である(変えないのは、項目 11 による)。known gap の 4 行は、dev の 04ded4b4760507d473b6c85f3f4c8328403f5c98 に S0-1b-F の PR の head(6a00716c9b808924e613207b7b1b793c3a6c1b35)の変更を当てた木で測った(その木で、前の 11 行は上と同じだった)。同じ木に planner の commit と試作を積み、全差分の path と変更の種類(消す 1 つは `D`、足す 2 つは `A`)を入力にして `gate freeze`、`gate pr-scope`、`gate brief-scope`、`gate brief-form` を回すと、4 つとも green だった。
- command: `git ls-files docs/known-gaps`
  expected: 実際の base を checkout した木で、`docs/known-gaps/rule-ids-unread.md` が出て、`docs/known-gaps/stoppers-pairs-unread.md` と `docs/known-gaps/stoppers-open-return.md` は出ない。ほかの PR が先に `docs/known-gaps/` に別の file を足していても、この事実は変わらない。
  measured: dev の 04ded4b では `docs/known-gaps/gate-stage-exit.md` の 1 行だけである。S0-1b-F の PR の head(6a00716)は、まだ brief の版 4 の形で、`docs/known-gaps.md` に番号つきの項目を足しており、`docs/known-gaps/rule-ids-unread.md` を持たない。その file を足すと言うのは、S0-1b-F の brief の版 6(Issue 252)である。この項目の known gap の事実と、項目 8 の条件 3 から 6 は、04ded4b に PR の head の `arch/v3` と brief と記録の変更を当て、`docs/known-gaps.md` は dev のままにし、仮の文面の `docs/known-gaps/rule-ids-unread.md`(3 行)を置いた木で測った。その木で 2 行(`gate-stage-exit.md` と `rule-ids-unread.md`)。実際の file の文面は、S0-1b-F の merge の後に読む(項目 12)。
- command: `sh -c 'git grep -n -c "docs/known-gaps/<slug>.md" -- docs/known-gaps.md; git grep -n "rule-ids-unread\|stoppers-pairs-unread\|stoppers-open-return" -- . ":!docs/handoffs" ":!records" ":!docs/known-gaps"; test $? -eq 1'`
  expected: exit 0 で、出力は 1 行(`docs/known-gaps.md` の前置きが、新しい known gap は 1 つの file `docs/known-gaps/<slug>.md` で足し、閉じる変更がその file を消すと言う行の数)だけである。3 つの file の名前は、brief と記録と `docs/known-gaps/` のほかのどこにも無く、消す file を指す tool、test、ルール文書は無い。
  measured: exit 0 で、出力は `docs/known-gaps.md:1` の 1 行。planner の commit を積んだ木でも、試作を積んだ木でも同じだった。`arch/v3/rule-ids.json` の `rule` の文、`tools/README.md`、planner の test、ルール文書は、消す file を名指さない。
- command: `sh -c 'git grep -n -i -E "known-gaps/" -- tools tests scripts .github .githooks'`
  expected: `docs/known-gaps/` の file の形(1 行目、slug)や、消した file を指す参照を見る検査は無い。当たるのは、path の class と凍結の許可の実装と test だけである。
  measured: 6 行(`tools/shared/src/path-class.ts` の 1 行、その test の 3 行、`tools/gate/src/__tests__/freeze.test.ts` の 2 行)。known gap の file の形と、消した file を指す参照を見る検査は無い(ST-77 の brief は、gap の file の形の検査と索引の file を範囲の外に置いた)。
- command: `wc -l arch/v3/stoppers.json arch/v3/stoppers-open.json tools/arch/src/__tests__/stoppers-table.test.ts`
  expected: planner の commit を積んだ木で、planner が足した 3 つの file の行数が分かる。PR の大きさ(記録と brief を除く、足した行と消した行の計)は 1,800 行を超えない。
  measured: 240、12、273 で、計 525 行。試作では、この 3 つと実装(`tools/arch/src/` の 107 行)と `arch/v3` と `tools/README.md` の直し(7 行)で 639 行だった。implementer の test(200 行ほど)を足しても、850 行ほどの見込みである。known gap の 3 つの file を入れた試作(足す 2 つが 3 行ずつ、消す 1 つは仮の 3 行)の差分は、brief と記録を除いて 648 行(足した 643 行、消した 5 行)だった。

## 8. Done when

`$BASE` は実際の base、`$TIP` は確かめる head の、完全な commit id である。どの条件も、`$TIP` を checkout した clean な作業木の根で、`npm ci` のあとに回す。どの command も、取得か実行に失敗すると exit 2 で終わる(条件 1 は test の file か vitest が無いとき、条件 2 は list が無いとき、条件 5 と 6 は git の実行が失敗するとき)。この brief が宣言する例外は 0 件である。
条件 1 が回す test が、項目 1 の判定 1 から 3、3 つの plant、緑の 1 行、表 `commands` の行、`rule` の文を確かめる。
known gap の file は、条件 3 と 4 が、`docs/known-gaps/rule-ids-unread.md` が消え、新しい 2 つの file が足され、`docs/known-gaps.md` と `docs/known-gaps/` のほかの file が変わらないことを見る。条件 5 と 6 が見るのは、checkout した head の commit `HEAD` に、消す file が無いこと、新しい 2 つの file の 1 行目の形、名前(1 つ目は `arch/v3/stoppers.json` と `unsure` と `108`、2 つ目は `arch/v3/stoppers-open.json`)が出ることだけで、名前を並べただけの本文も通る。項目 1 が 2 つの file に求める 2 つずつの記述がそろっていて、項目 1 の文と食い違わないことと、implementer が書いた閉じる条件が、その file が述べる未達を全部閉じることは、機械では確かめず、reviewer の `full` の round が、その file を読んで確かめる。この unit が完了するのは、条件 1 から 6 が全部 exit 0 で、かつ、`full` の round がその記述を確かめたときである。

1. command: `sh -c 'test -r tools/arch/src/__tests__/stoppers-table.test.ts || exit 2; test -r node_modules/vitest/vitest.mjs || exit 2; node node_modules/vitest/vitest.mjs run --config vitest.v3.config.mts tools/arch/src/__tests__/stoppers-table.test.ts'`
   expected: exit 0 で、planner が先に書いた test が全部通る。
   fails when: `arch stoppers` を足さない(planner の commit の木)。または、一覧にあって表に行の無い id を指摘しない。または、表に行があって一覧に無い id を指摘しない。または、`units` を unit の表と照らさない。または、unit を 1 つも名指さない検査を通す。または、`tools/checks.table.ts` にある検査にも unit を求める。または、読めない表を指摘(exit 1)にする。または、`checks` も印も持たない `in-force` の行を通す。または、3 つのうち 2 つを持つ行を通す。または、空の `checks` を検査の名前として通す。または、検査の一覧にも `tools/checks.table.ts` にも無い名前を通す。または、`tools/checks.table.ts` の id を検査の名前として認めない。または、固定した集合に無い id の `unsure` か `none` を通す。または、固定した集合にある id の行が印を持たなくても通す。または、`in-force` でない行の印を通す。または、緑のときに未確認の数の 1 行を出さない。または、その行の数を `in-force` の行で数えない。または、固定した集合が読めないときに exit 2 で終わらない。または、`rule` の文を直さない。または、実物の表から行を 1 つ消す。または、実物の集合に id を足す。または、集合の id を、この unit の 108 個に無い id と入れ替える。
   when: before the push
2. command: `sh -c 'cd arch/v3 || exit 2; test -r design-files.sha256 || exit 2; test "$(grep -c -E "  rule-ids\.json\$" design-files.sha256)" = 1 || exit 1; test "$(grep -c -E "  stoppers\.json\$" design-files.sha256)" = 1 || exit 1; test "$(grep -c -E "  stoppers-open\.json\$" design-files.sha256)" = 1 || exit 1; grep -E "  (rule-ids|stoppers|stoppers-open)\.json\$" design-files.sha256 | sha256sum --strict --status -c -'`
   expected: exit 0 で、`arch/v3/design-files.sha256` が行 `rule-ids.json` と `stoppers.json` と `stoppers-open.json` を 1 つずつ持ち、値がその file の sha256 と一致する。
   fails when: 行 `stoppers.json` を足さない。または、行 `stoppers-open.json` を足さない。または、行 `stoppers.json` を足さずに、行 `rule-ids.json` を 2 つにする。または、`rule` の文を直して、行 `rule-ids.json` の値を base のままにする。
   when: before the push
3. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";try{const {briefScope}=await import("./tools/gate/src/brief-scope.ts"),[base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8"}),p=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<p.length-1;i+=2)changes.push({status:p[i],path:p[i+1]});const e=briefScope({unit:"S0-1b-G",briefScope:{text:git("show",tip+":docs/handoffs/S0-1b-G.md"),changes}});for(const f of e)console.error(f.rule,f.path);process.exitCode=e.length===0?0:1}catch{process.exit(2)}' "$BASE" "$TIP"`
   expected: exit 0 で、push する head までの全差分が項目 4 に収まる。
   fails when: `tools/checks.table.ts` に変更を混ぜる。または、`tools/arch/src/check.ts` に変更を混ぜる。または、`docs/known-gaps/rule-ids-unread.md` を消さない。または、その file を消さずに直す。または、新しい known gap の file のどちらかを足さない。または、known gap の file を、項目 4 に無い名前でもう 1 つ足す。または、`docs/known-gaps.md` に番号つきの項目を足す。または、`docs/known-gaps/gate-stage-exit.md` を変える。
   when: before the push
4. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";try{const {briefScope}=await import("./tools/gate/src/brief-scope.ts"),[base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8"}),p=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<p.length-1;i+=2)changes.push({status:p[i],path:p[i+1]});const e=briefScope({unit:"S0-1b-G",briefScope:{text:git("show",tip+":docs/handoffs/S0-1b-G.md"),changes}});for(const f of e)console.error(f.rule,f.path);process.exitCode=e.length===0?0:1}catch{process.exit(2)}' "$BASE" "$TIP"`
   expected: exit 0 で、PR の最後の head までの全差分が項目 4 に収まる。
   fails when: PR の最後の head の差分に、記録の file `records/S0-1b-G.json` が無い。
   when: on the PR
5. command: `node -e 'const {spawnSync}=require("node:child_process"),git=(...a)=>spawnSync("git",a,{encoding:"utf8"}),ls=git("ls-tree","-r","--name-only","-z","HEAD","--","docs/known-gaps");if(ls.status!==0)process.exit(2);const has=new Set(ls.stdout.split("\0")),d="docs/known-gaps/";const ok=(p,w)=>{if(!has.has(d+p))return false;const s=git("show","HEAD:"+d+p);if(s.status!==0)process.exit(2);return /^# \S.*\n/.test(s.stdout)&&w.every(x=>s.stdout.includes(x))};process.exitCode=Number(!(!has.has(d+"rule-ids-unread.md")&&ok("stoppers-pairs-unread.md",["arch/v3/stoppers.json","unsure","108"])&&ok("stoppers-open-return.md",["arch/v3/stoppers-open.json"])))'`
   expected: exit 0 で、push する head に `docs/known-gaps/rule-ids-unread.md` が無く、新しい 2 つの known gap の file があり、どちらも 1 行目が `# ` に題が続く行で、名指すべき名前を持つ。
   fails when: `docs/known-gaps/rule-ids-unread.md` を消さない。または、新しい file のどちらかを足さない。または、どちらかの 1 行目を `## ` で始める。または、1 つ目の 1 行目の `#` のあとの空白を除く。または、1 つ目の 1 行目を空行にする。または、1 つ目が `arch/v3/stoppers.json` か `unsure` か `108` を持たない。または、2 つ目が `arch/v3/stoppers-open.json` を持たない。または、2 つ目を入れ子の path `docs/known-gaps/a/` に置く(試作の head で、どれも exit 1 だった。名前を並べただけの本文は exit 0 だった)。
   when: before the push
6. command: `node -e 'const {spawnSync}=require("node:child_process"),git=(...a)=>spawnSync("git",a,{encoding:"utf8"}),ls=git("ls-tree","-r","--name-only","-z","HEAD","--","docs/known-gaps");if(ls.status!==0)process.exit(2);const has=new Set(ls.stdout.split("\0")),d="docs/known-gaps/";const ok=(p,w)=>{if(!has.has(d+p))return false;const s=git("show","HEAD:"+d+p);if(s.status!==0)process.exit(2);return /^# \S.*\n/.test(s.stdout)&&w.every(x=>s.stdout.includes(x))};process.exitCode=Number(!(!has.has(d+"rule-ids-unread.md")&&ok("stoppers-pairs-unread.md",["arch/v3/stoppers.json","unsure","108"])&&ok("stoppers-open-return.md",["arch/v3/stoppers-open.json"])))'`
   expected: exit 0 で、PR の最後の head でも、条件 5 と同じことが成り立つ。
   fails when: 最初の push のあとの commit で、消した file を戻す。または、新しい file のどちらかを消す。または、どちらかの 1 行目を `## ` で始める。または、1 つ目の file から `108` を消す(どれも、試作の head に 1 つ commit を積んだ head で exit 1 だった)。
   when: on the PR

## 10. Left to the implementer

- 次の事柄は implementer が決めてよい。項目 1、4、8、11、12 が固定したことは、この裁量に入らない。
- `tools/arch/src/` に足す file の名前と分け方、指摘の id と文(破れた値を名指すことは変えない)、項目 1 の 1 行のほかの出力(その行のほかに `unsure` の語を含む行は出さない)。
- implementer が足す test の題と置き方。planner の test の file には足さない。
- 新しい 2 つの known gap の file の題(1 行目の `# ` のあとの文)と文面(閉じる条件の文言を含む)。閉じる条件は implementer が書き、file が述べる未達を全部閉じるものにする(一部だけを閉じる条件を書かない)。path は項目 4 のとおりで、変えない。implementer がこの unit の作業で測った、表と固定した集合と `arch stoppers` についての限りは、同じ未達を述べる方の file の中に足してよい。known gap の file を 3 つ目は足さない。
- 項目 1 が挙げない誤り(同じ id の行が 2 つある、同じ名前の検査が 2 つある、`state` が 3 つの値のどれでもない、`by` が `replaced` でない行にある、印の値が `true` でない、固定した集合に同じ id が 2 つある、知らない key がある)を、指摘(exit 1)にするか、回せない(exit 2)にするか。どちらでも、実物の表と集合では緑のままにする。

## 11. Not in this unit

- known gap: 対の中身の正しさは、この unit では言わない。`checks` を持つ 48 行は、設計の記録の検査の欄にある名前を写しただけで、その検査がその決まりを本当に止めるかは判定しない(名前の list が全部であることも言わない)。`unsure` の行(この unit の時点で 108 行)は、この unit では読み直さない。減らす unit は、Stage 1 の最初の列に入る。検査の一覧に無い名前に unit を当てることも、この unit ではしない。この未達は、`docs/known-gaps/stoppers-pairs-unread.md` に書く。
- known gap: 固定した集合から一度外した id を集合に戻すことは、止まらない。test が見るのは、集合がこの unit の list に収まることだけである。この未達は、`docs/known-gaps/stoppers-open-return.md` に書く。
- `docs/known-gaps.md` を変えること(番号つきの項目を足すことを含む)。`docs/known-gaps/` に、項目 4 が名指す 3 つのほかの file を足すこと、すでにあるほかの file を変えること、消すこと。S0-1b-F が足した `docs/known-gaps/rule-ids-unread.md` は、この unit が消す(Issue 295 の進行役の判断。閉じる変更がその file を消す、という `docs/known-gaps.md` の前置きのとおりである)。直して残すことはしない。この unit の未達は、上の 2 つの file に書く。閉じる条件は implementer が書き、file が述べる未達を全部閉じるものにする(一部だけを閉じる条件を書かない)。
- `arch stoppers` を、CI、local pass、commit の hook が回すようにすること。回すのは `v3:test` の test だけである。`.github/`、`tools/gate/`、`tools/quiet/`、`package.json` は変えない。
- 表 `arch/v3/stoppers.json` と固定した集合 `arch/v3/stoppers-open.json` と planner の test を、implementer が変えること。一覧の id を足す、消す、直すこと。
- `tools/checks.table.ts`、`tools/arch/src/check.ts`、plant の変更(`arch check` の検査は足さない)。`arch/v3/work-units.json` の変更。`arch/v3/design-files.sha256` の、行 `work-units.json` の直し。
- 段の出口の一覧の文を、`rule-ids.json` と表を名指す形に直すこと(Issue 207 の改訂が持つ)。
- S0-1b-H(Issue 221)は同じ file を触る見込みがある。先に merge された方が先で、この unit は待たない。
- `arch/v3/design-files.sha256` の行の計算し直しと、`arch sync` での `tools/README.md` の書き直しは、どの unit が先に入っても止まらずに行う。

## 12. Stops

- 項目 7 の事実が変わった、または確かめられないときは止まり、planner に報告する。planner の commit の表か固定した集合の sha256 が合わないときを含む。
- 表か固定した集合か planner の test を直す必要が出た、または表が test と矛盾して見えるときは、どれも変えずに止まり、planner に報告する。対の読み直しが要ると分かったときも、ここで止まる。
- 実際の base に `docs/known-gaps/rule-ids-unread.md` が無い、新しい 2 つの file と同じ path の file が先にある、または、`docs/known-gaps/rule-ids-unread.md` が、項目 1 が挙げる未達のほかの、この unit が閉じない限りを述べているときは、消さず、足さずに止まり、planner に報告する。
- PR の大きさが 1,800 行を超えると分かったときは止まり、planner を通じて strategist に返す。
- 項目 4 の範囲の外の変更が要る、既存の test の意味を保てない、test と決まりが矛盾して見える、条件の command が回せない、のどれかのときは、test も決まりも変えずに止まり、planner に報告する。
- base を取り直したときに、項目 11 が言う計算し直しと書き直しのほかの衝突があるときは、自分で選ばずに止まり、planner に報告する。
