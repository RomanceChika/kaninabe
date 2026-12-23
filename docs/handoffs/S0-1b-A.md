# Brief S0-1b-A: unit の表を取り込み、arch に work-units を足す

Version 7.

Cast: default

Started: 2026-12-23T02:04Z

Kind: stopper

## 1. Goal

- merge のあと、`arch/v3/work-units.json` が unit の表としてあり、1 行に 1 つの unit を持つ。表の値は、設計の記録の 2026-12-07 版の unit の data に、次の直しだけを入れたものである。行 S0-1b を、行 S0-1b-A、S0-1b-B0、S0-1b-B、S0-1b-C、S0-1b-D、S0-1b-E、S0-1b-F、S0-1b-G に置き換える。行 ST-17 の host を S0-1b-A にする。S0-4a の deps に S0-1b-B を足す。ST-24 の deps の S0-1b を S0-1b-A に替える。merge 済みの S0-2b1 から S0-2b4c と、ST-30 以降の unit の行を足す。`otherPlaces` に `tools/shared` を足す。行 S0-2b と行 ST-26 は残す。
- 分けた行の deps は、S0-1b-F と S0-1b-G が S0-1b-A を持ち、S0-1b-D が S0-1b-B と S0-1b-C を持つ。S0-1b-B、S0-1b-C、S0-1b-E の deps は S0-1b-A を持たない。
- 行 S0-1b-A から S0-1b-G と行 S0-1b-B0 の code、tests、docs の行数は仮置きである。それぞれの unit の brief が、実測で確定する。
- `arch/v3/gate-data.json` の同梱の行の表が、行 ST-17 の host を S0-1b-A とし、S0-1b を名指さない。`architecture.json` は、その `arch/v3/gate-data.json` から `arch sync` が書く内容と一致する。
- `arch/v3/design-files.sha256` が、`arch/v3/work-units.json` の行を持ち、全部の行の値が file と一致する。
- `arch work-units` は、`arch/v3/work-units.json` に、依存の輪、行の無い deps、行の無い host、木にも `otherPlaces` にも無い place、1,800 行を超える PR(release が 3.0 で size class が normal で `splitDue` を持たない行と、その行に載る行の、code と test の行の合計)のどれかがあれば、指摘を出して exit 1 である。`arch/v3/gate-data.json` の同梱の行の表の行に、`arch/v3/work-units.json` に同じ id の行が無いものか、host がその行の host と違うものがあるときも、指摘を出して exit 1 である。実際の表では exit 0 である。
- `tools/README.md` の一覧が `arch work-units` を載せる。
- `docs/known-gaps.md` が、次の 3 つを、末尾に足した 1 つの新しい項目として持つ。項目の番号は固定しない。merge の時点の次の空き番号(実際の base の最後の番号の次)である。`arch work-units` を CI も hook もまだ回さないこと。表の行と実際の merge の一致を機械が見ないこと。行 ST-17 が束ねる 3 つの検査(`arch work-units`、`arch stoppers`、`check-workflows`)は、それぞれを足す unit(S0-1b-A、S0-1b-G、S0-1b-E)が持ち、行 ST-17 はこの 3 つの unit の完了で満たされること。

## 2. Base

- dev: c6112e8b33c39ececb43dced1e4d016cd3ca3104
- needs: none

## 3. Read

- docs/rules/process/common/standards/brief-writing.md
- docs/rules/process/common/development-flow.md
- docs/rules/process/common/standards/push-and-merge.md
- docs/rules/process/common/standards/test-structure.md
- docs/rules/process/common/standards/review-viewpoints.md
- docs/rules/process/common/standards/ai-tool-config.md
- docs/rules/process/common/tooling/standards/tool-interface.md
- docs/rules/architecture/system/common/ARCH-0002-sources-of-the-framework.md
- docs/rules/architecture/system/common/ARCH-0003-kaninabe-repository-structure.md
- docs/rules/architecture/system/common/ARCH-0004-git-boundary.md
- docs/known-gaps.md
- architecture.json
- tools/arch/src/main.ts
- tools/arch/src/commands.table.ts
- tools/arch/src/check.ts
- tools/arch/src/node-io.ts
- tools/arch/src/tables.ts
- tools/arch/src/__tests__/plants.ts
- tools/checks.table.ts
- tools/shared/src/commands.ts
- tools/shared/src/schemas.ts
- tools/gate/src/collect/size.ts
- tools/gate/src/riders.ts
- arch/v3/gate-data.json
- given: `arch/v3/work-units.json`(unit の表。`arch work-units` が読む data の形と、実際の値を決める)、行 ST-17 の host を直した `arch/v3/gate-data.json`、それを `arch sync` で写した `architecture.json`、この 2 つの design の file の行を持つ `arch/v3/design-files.sha256`。planner が brief と一緒に実際の base に積む。given の全体と、表の行ごとの対応表(`$ROWMAP`)と、証拠の file(`$EVIDENCE`)は、planner の引き渡し用 directory にある。手元の file を読めない reviewer には、review の依頼の comment に、対応表の全文と、given の表を元の byte 列に戻せる形(gzip して Base64 で表したもの)と、それぞれの SHA-256 と byte 数を載せる

## 4. Scope

- may change: `tools/arch/`, `tools/__tests__/`, `tools/checks.table.ts`
- must not change: `tools/arch/src/git-boundary.ts`, `tools/gate/`, `tools/shared/`, `tools/metrics/`, `tools/quiet/`, `tools/outside.table.ts`, `tools/git-boundaries.table.ts`, `tools/tsconfig.json`, `basis-paths.tsv`, `bindings.yaml`, `package.json`, `docs/rules/`, `.github/`, `.githooks/`, `scripts/`, `tests/`, `legacy/`, `framework/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/S0-1b-A.md | add | planner が積む brief |
| arch/v3/work-units.json | add | given。unit の表 |
| arch/v3/design-files.sha256 | edit | given。足した表の行と、直した `arch/v3/gate-data.json` の行 |
| arch/v3/gate-data.json | edit | given。同梱の行の表の、行 ST-17 の host |
| architecture.json | edit | given。`arch sync` が `arch/v3/gate-data.json` から書く生成物 |
| tools/arch/src/commands.table.ts | edit | command `work-units` の定義の行 |
| tools/README.md | edit | 定義の表から `arch sync` が書き直す一覧 |
| docs/known-gaps.md | edit | 末尾に足す新しい項目(番号は次の空き番号) |
| records/S0-1b-A.json | add | review 記録 |

## 5. Commits

- 最初に、brief と given(`arch/v3/work-units.json`、`arch/v3/gate-data.json`、`architecture.json`、`arch/v3/design-files.sha256`)を、planner が基準の commit として積む。
- 続く基準の commit に、test、定義の表(`tools/arch/src/commands.table.ts`。変えるときは `tools/checks.table.ts` も)、`tools/README.md`、`docs/known-gaps.md` を積む。
- 実装の commit に、`tools/arch/src/` の下の test でない file を積む。
- records の generated だけの commit は、基準と実装の commit と分ける。

## 6. Procedure

- 変更を実装する
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base の完全な id と一致する。
  measured: `c6112e8b33c39ececb43dced1e4d016cd3ca3104`
- command: `node --version`
  expected: Node 24 系である。
  measured: v24.24.0。
- command: `git --version`
  expected: git の版が分かる。
  measured: git version 2.43.0。
- command: `cat "$EVIDENCE"` (`$EVIDENCE` は、planner の引き渡し用 directory にある証拠の file の path)
  expected: 出力は証拠の file(SHA-256 は 4d2b5c5408de00d5c19445ac2dedf00c9e6ab4776200d609c7d2b6f665d36f24)と一致する。証拠に記録した元の測定(設計の記録の版、given の表に入れた直し、足した行ごとの merge 済みの PR と commit と行数、同梱の行の表の直し)は planner だけが行い、implementer は測り直さない。
  measured: 設計の記録の unit の data は 448 行の unit(整形した JSON で 7,082 行、SHA-256 は 22162426d7a5cd56c05236bd95fe0f23069026cd9025e9da33fc41d586e3615f)。given の表は 509 行の unit で、515 行、86,593 byte。足した行は S0-2b1 から S0-2b4c の 7 行と、ST-30 から ST-100 の 47 行で、行ごとの根拠は PR 80 から 86 と、PR 90 から 194 のうちの 47 件。元の測定は base が 8939cde27ce49d80fc26bbf7f85d1d61aa4536c0 のときのもので、c6112e8b33c39ececb43dced1e4d016cd3ca3104 で測り直して同じ値だった(証拠の file の 8)。
- command: `sha256sum "$EVIDENCE"`
  expected: 出力の最初の欄が 4d2b5c5408de00d5c19445ac2dedf00c9e6ab4776200d609c7d2b6f665d36f24 と一致する。
  measured: 一致した。
- command: `sha256sum "$ROWMAP"` (`$ROWMAP` は、planner の引き渡し用 directory にある、given の表の行ごとの対応表の file の path)
  expected: 出力の最初の欄が de1da199685300202c42259f079e7ab72eb55e93a67977e89899ba56a67f8328 と一致する。対応表は、given の表の行のうち、設計の記録の行のままでない行を全部挙げる(足した行は PR の番号、merge commit の完全な id、表の値。分けた行、変えた行、足した place)。変えていない行は、数と SHA-256 で述べる。項目 8 の条件 8 と条件 9 が、この file を読む。
  measured: 一致した。11,239 byte。足した行が 54、分けた行が 8、変えた行が 3、足した place が 1、変えていない行が 444 で、行の合計は 509。
- command: `sh -c 'gh api --paginate "repos/{owner}/{repo}/pulls?state=closed&base=dev&per_page=100" --jq ".[]|select(.merged_at!=null)|[.number,.merge_commit_sha]|@tsv" | awk -F"\t" "FNR==NR{m[\$1 FS \$2]=1;next} \$1==\"add\"{c++;if(!((\$3 FS \$4) in m))n++} END{print c+0,n+0;exit !(c==54&&n==0)}" - "$ROWMAP"'`
  expected: exit 0 で、対応表の足した 54 行の、PR の番号と merge commit の組が全部、この repository の merge 済みの PR の番号と merge commit の組にある。
  measured: `54 0` で exit 0。ST-30 の行の commit を ST-31 の commit に替えた対応表では `54 1` で exit 1 だった。
- command: `sh -c 'git log --format=%s c6112e8b33c39ececb43dced1e4d016cd3ca3104 | grep -oE "(S0-2b[0-9][a-c]?|ST-[0-9]+[a-z]?)" | sort -u -V | paste -sd" "'`
  expected: given の表に足した 54 の unit の id が全部、`dev` の commit の題に出る。
  measured: S0-2b1、S0-2b2、S0-2b3a、S0-2b3b、S0-2b4a、S0-2b4b、S0-2b4c、ST-26a、ST-26b、ST-27、ST-29 と、ST-30 から ST-100 のうちの 47 件の、合わせて 58 件。ST-26a と ST-26b は given の表に足していない(ST-27 と ST-29 は設計の記録に行がある)。
- command: `gh api "repos/{owner}/{repo}/issues/201" --jq .body`
  expected: S0-4a は、lint profile を持つ unit の merge のあとに着工すると書いてある。given の表の S0-4a の deps の根拠である。
  measured: 本文の「戦略担当の裁定」の 2 つ目が、そう書いている。lint profile を持つ unit を S0-1b-B とし、ST-24 の deps を S0-1b-A とするのは、issue 198 の comment(id は 7975429867。あとの事実で読む)の 3 つ目の点である。
- command: `gh api "repos/{owner}/{repo}/issues/comments/7975084377" --jq .body`
  expected: strategist の裁定が、S0-1b を S0-1b-A、S0-1b-B0、S0-1b-B、S0-1b-C、S0-1b-D、S0-1b-E に分け、取り込む表を、設計の記録の 2026-12-07 版に S0-2b1 から S0-2b4c と ST-30 以降の行を足したものとし、S0-4a は S0-1b-B のあと、ST-24 は S0-1b-A のあとに着工すると書いてある。
  measured: そう書いている(issue 198 の 2026-12-23T01:33Z の comment)。S0-1b-B0 は、`tools/` の直下に新しい表を置く前に通すとある。最後の文は、範囲が重なる PR 159 と重なる file を項目 7 で測るよう求める。開いている PR との重なりは、その時点の観測なので、`docs/rules/process/common/standards/brief-writing.md` の「実際の base と引き渡し」に従い、項目 7 ではなく planner の引き渡しの報告に、調べた時刻とともに載せる。
- command: `gh api "repos/{owner}/{repo}/issues/comments/7975429867" --jq .body`
  expected: strategist の裁定が、分けた unit を unit の表の行にし、S0-4a の deps を S0-1b-B、ST-24 の deps を S0-1b-A とし、取り込みの unit の size class を変えない(上限を弱めない)と書いてある。
  measured: 2 と 3 の点が、そう書いている(issue 198 の 2026-12-23T01:47Z の comment)。
- command: `gh api "repos/{owner}/{repo}/issues/comments/7976169431" --jq .body`
  expected: strategist の答えが、行 ST-17 の host を当面 S0-1b-A とし、分けた行の行数を仮置きでよいとし、S0-1b-F と S0-1b-G を S0-1b-A のあとの別の unit とし、`arch/v3/gate-data.json` の行 ST-17 の host の直しを S0-1b-A の範囲に入れると書いてある。
  measured: 1、2、4、6 の点が、そう書いている(issue 198 の 2026-12-23T02:17Z の comment)。3 の点は、merge 済みの行の行数を merge commit の差分で測り、行 S0-2b と行 ST-26 を残すと書いている。
- command: `gh api "repos/{owner}/{repo}/issues/comments/7977031328" --jq .body`
  expected: strategist の裁定が、次の 4 つを書いてある。分けた行の deps(S0-1b-F と S0-1b-G は S0-1b-A のあと、S0-1b-D は S0-1b-B と S0-1b-C のあと、S0-1b-B と S0-1b-C と S0-1b-E は S0-1b-A に依らない)。同梱の行の表の host と unit の表の突き合わせを S0-1b-A の goal に入れること(行数の上限か凍結の権限に収まらないと実測で分かったら、goal から外して `docs/known-gaps.md` に載せ、strategist に返す)。行 ST-17 が 3 つの unit の完了で満たされるという文を、表の欄ではなく `docs/known-gaps.md` の項目に載せること(comment は項目 100 と書く。次の事実の裁定により、merge の時点の次の空き番号と読む)。設計の記録が見積もりの class について挙げる検査を、`arch work-units` は見ないこと。
  measured: 1 から 4 の点が、そう書いている(issue 212 の 2026-12-23T02:52Z の comment)。
- command: `gh api "repos/{owner}/{repo}/issues/comments/7979670715" --jq .body`
  expected: strategist の裁定が、`docs/known-gaps.md` の番号は merge する PR が merge の時点の次の空き番号を取ること、brief には番号を固定して書かず、項目 7 で実際の base の最後の番号を command で測ること、S0-1b-A の「項目 100」を merge の時点の次の空き番号と読み替えることを書いてある。
  measured: そう書いている(issue 212 の 2026-12-23T04:42Z の comment)。複数の PR が同じ番号を使おうとしたときは、後に merge する PR が積み直して番号を振り直すとある。
- command: `git ls-files arch/v3`
  expected: base の `arch/v3/` の file が分かる。`arch/v3/work-units.json` はまだ無い。
  measured: design-files.sha256、gate-data.json、interfaces.md、module-tree-check.py、module-tree.json、rider-paths.json の 6 件。
- command: `sh -c 'cd arch/v3 && sha256sum -c design-files.sha256'`
  expected: exit 0 で、`arch/v3/design-files.sha256` の行が全部、file と一致する。
  measured: 5 行が全部 OK。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";const read=p=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map(l=>l.split("\t")[0]);for(const p of ["docs/handoffs/S0-1b-A.md","records/S0-1b-A.json","arch/v3/work-units.json","arch/v3/design-files.sha256","arch/v3/gate-data.json","architecture.json","tools/arch/src/commands.table.ts","tools/arch/src/main.ts","tools/arch/src/__tests__/main.test.ts","tools/__tests__/checks-table.test.ts","tools/checks.table.ts","tools/README.md","docs/known-gaps.md"]){const match=x=>globMatches(x,p);console.log(p,classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some(match)?"allowed":"frozen",g.some(match)?"config":"-")}'`
  expected: brief は brief で basis、記録は record で generated、`arch/v3/` の 3 つは design で basis、ほかは stopper。`tools/arch/src/` の下の test でない file は implementation で、定義の表 `commands.table.ts` とそのほかは basis。全部が凍結の許可内で、AI tool 設定の対象は `architecture.json` だけである。
  measured: 13 件が上記の組。implementation は `tools/arch/src/main.ts` の 1 件。allowed が 13 件、config は `architecture.json` の 1 件。
- command: `sh -c "grep -c \"^const UNMATCHED_DIRS = .*'arch/'\" tests/basis-paths/classify-paths.test.mjs"`
  expected: `1`。`arch/` の下の path は、`basis-paths.tsv` に行が無いまま basis に落ちてよい組である。`arch/v3/work-units.json` は、`basis-paths.tsv` の行を要らない。
  measured: `1`
- command: `grep -n "lint-limits" basis-paths.tsv`
  expected: base の `basis-paths.tsv` が、S0-1b-B0 の merge で入った `tools/lint-limits.table.ts` の 1 行を持つ。この unit は `basis-paths.tsv` を変えず、この行は、この unit が変える path の class を変えない。
  measured: 19 行目の 1 行で、class は basis。上の 13 件の path の class は、この行が入る前の base(8939cde27ce49d80fc26bbf7f85d1d61aa4536c0)で測った組と同じだった。
- command: `grep -oE "^[0-9]+\." docs/known-gaps.md`
  expected: 実際の base で割り当て済みの番号と、最後の番号が分かる。この unit は、足す項目の番号を固定しない。番号は、実際の base の最後の番号の次である。ほかの PR が先に項目を足して最後の番号が動いても、この事実は変わらない(止まらずに、足す項目の番号を付け直す)。
  measured: 行頭の番号は 1 から 53 と 55 から 99 の 98 件で、最後の番号は 99。54 の再利用はしない。この base では、足す項目の番号は 100 になる。
- command: `node tools/arch/src/cli.ts check`
  expected: exit 0
  measured: `arch check: green`。given を積んだ木でも green だった。base の木で `arch/v3/gate-data.json` だけを given のものにすると、`generated-drift` の指摘で exit 1 だった。
- command: `grep -n -E "^export (const main =|interface Io |const nodeIo =)|^  (tracked|read|write|out)\(" tools/arch/src/main.ts tools/arch/src/node-io.ts`
  expected: `arch` の入口 `main` と、外との出入りの型 `Io`(`tracked`、`read`、`write`、`out`)と、実物の `nodeIo` が export されている。項目 8 の条件 11 から 21 は、この 3 つを使う。
  measured: 7 行。`tools/arch/src/main.ts` の 14 行目(`Io`)、16 行目と 18 行目から 20 行目(4 つの口)、77 行目(`main`)と、`tools/arch/src/node-io.ts` の 7 行目(`nodeIo`)。
- command: `node -e 'const fs=require("node:fs"),j=p=>JSON.parse(fs.readFileSync(p,"utf8"));console.log(j("arch/v3/gate-data.json").riders.rows.length,j("architecture.json").gate.riders.rows.length)'`
  expected: 同梱の行の表の行の数が分かる。`arch/v3/gate-data.json` と `architecture.json` で同じ数である。
  measured: `57 57`。given の表では、この 57 行の全部に同じ id の行があり、host も同じである(項目 8 の条件 6)。given の表で host を持つ行は 58 行で、残りの 1 行は行 ST-26(host は S0-2b)である。
- command: `node --input-type=module -e 'import {commands} from "./tools/arch/src/commands.table.ts";console.log(commands.map(c=>c.name).join(" "))'`
  expected: arch の command に `work-units` が無い。
  measured: check sync frozen。
- command: `git grep -n -i -E "arch work-units|work-units\.json" -- tools/README.md tools/checks.table.ts tools/outside.table.ts docs/rules AGENTS.md`
  expected: exit 1 で、同じ data を読む tool も検査も、この表を名指すルール文書も無い。
  measured: 出力なし。
- command: `grep -n -E "DOCUMENT_CLASSES =|NEVER_COUNTED =|SIZE_LIMIT =" tools/gate/src/collect/size.ts tools/gate/src/pr-scope.ts`
  expected: 関門が PR の大きさをどう数えるかが分かる。size class が normal の PR では、design の class の行も数え、上限は 1800 である。
  measured: size.ts の 11 行目と 12 行目、pr-scope.ts の 21 行目。given のうち数える 3 つの file の差分は 522 行(表が 515 行、`design-files.sha256` が 3 行、`arch/v3/gate-data.json` が 4 行)で、この unit の code と test に残るのは 1,278 行である。`architecture.json` の 4 行は数えない。planner が given の木の上で書いた試作(引き渡さない)は、同梱の行の表との突き合わせを含めて 190 行(code が 106 行、test が 83 行、`tools/README.md` が 1 行)で、given と合わせて 712 行だった(証拠の file の 6)。
- command: `git grep -n "S0-1b" -- arch/v3/gate-data.json arch/v3/rider-paths.json architecture.json`
  expected: 同梱の行の表が、ST-17 の host として S0-1b を名指すことが分かる。given は、`arch/v3/gate-data.json` と `architecture.json` の、この 2 行ずつの id を S0-1b-A に替える。`arch/v3/rider-paths.json` は変えない。
  measured: `arch/v3/gate-data.json` の 108 行目と 112 行目、`architecture.json` の 691 行目と 695 行目。`arch/v3/rider-paths.json` には無い。
- command: `git grep -n -E "S0-1b|row\.host" -- tools tests scripts .github docs/rules basis-paths.tsv bindings.yaml`
  expected: 行 ST-17 の host の値に頼る code、test、決まりが無い。関門は、同梱の行の host を、その行の path を host の PR に許すためだけに読む。
  measured: 2 行。`tools/gate/src/__tests__/pr-scope.test.ts` の 176 行目(test の中で作る入力で、実際の表を読まない)と、`tools/gate/src/riders.ts` の 27 行目(行の host と PR の unit の比較)。
- command: `npm run v3:typecheck`
  expected: exit 0
  measured: v3:typecheck: ok、0.4 秒。
- command: `npm run v3:test`
  expected: exit 0
  measured: v3:test: ok、2950 passed、0 failed、152.0 秒。`tools/` の coverage は 100% である。

## 8. Done when

`$BASE` は実際の base、`$GIVEN` は planner が brief と given を積んだ基準の commit、`$TIP` は各時点の head の、完全な commit id である。`$ROWMAP` は、項目 7 が定める対応表の file の path である。条件 1 から 9 は `$GIVEN` を checkout した木で回し、planner が確かめ、implementer は同じ commit で確かめ直す。条件 10 から 28 は、push する head を checkout し、`npm ci` を済ませ、追加した file も commit してから回す。条件 24 は `gate brief-run --timeout 1800` で回す。

`arch work-units` の出力は、指摘 1 件につき 1 行である。指摘の行は `<指摘の id> <unit の id>` で始まり、そのあとは行末か、`:` と文である(`arch check` の指摘の行と同じ並び)。最後の 1 行は `arch work-units:` で始まる要約で、指摘の行ではない。条件が名指す指摘の id は、次の 8 つである。`unit-cycle` は行の deps の輪で、輪の上の行(deps をたどって自分自身に戻れる行)を全部言う。1 つの行につき 1 行で、その行がいくつの輪の上にあっても 1 行である。`pr-cycle` は PR の単位の輪で、輪の上の PR を全部、その PR の host を持たない行で言う。1 つの PR につき 1 行である。PR の単位の輪は、PR(host を持たない行と、その行に載る行)を 1 つの点とし、ある PR の行の deps が別の PR の行を指すことを辺として見た輪で、同じ PR の行のあいだの deps は辺にしない。`unit-dep-missing` は行の無い deps で、その deps を持つ行を言う。`unit-host-missing` は行の無い host で、その host を持つ行を言う。`unit-place-missing` は木にも `otherPlaces` にも無い place で、その place を持つ行を言う。`pr-size` は 1,800 行を超える PR で、その PR の、host を持たない行を言う。`rider-host` は、同梱の行の表の行と host が違うことで、その同梱の行の id を言う。`rider-row-missing` は、同梱の行の表の行に、同じ id の行が無いことで、その同梱の行の id を言う。この 8 つの id と、指摘の行の形と、id ごとにどの行を言うかは、strategist の裁定には無く、planner が決めた。

条件 11 から 21 は、`arch/v3/work-units.json` の 1 つの行の 1 か所だけを置き換えた text を、読み取りを差し替えて書き込みを止めた `Io` で `main` に渡す。command の後ろの引数は、行の id、置き換える前の文字列、置き換えたあとの文字列で、そのあとに、出るはずの指摘の全部を `<指摘の id> <unit の id>` の組で並べる。command は、次の全部が成り立つときだけ exit 0 である。その id の行がちょうど 1 つあり、置き換える前の文字列をちょうど 1 回持つ(置き換えが、ちょうど 1 か所に当たる)。handler が、表を `Io` の `read` で 1 回以上読む。指摘の行の数が、挙げた組の数と同じで、同じ組で始まる指摘の行が 2 つ無く、挙げた組のどれにも、その組で始まる指摘の行がある(出る指摘は、挙げた組とちょうど同じである)。`main` の終了コードは、組を 1 つでも挙げれば 1、1 つも挙げなければ(条件 18)0 である。command は、見た値(置き換えが当たった行の数、読んだ回数、終了コード、出た組)を標準エラーに出す。条件 10 は、何も読まずに 0 を返す handler でも通る。そこを見るのが条件 11 から 21 で、その handler でも、表が given と違えばいつも同じ 1 つの指摘を出す handler でも、表を `Io` を通さずに読む handler でも、11 個とも exit 1 だった。

1. command: `sh -c 'test "$(git rev-parse "$GIVEN:arch/v3/work-units.json")" = bb270c911065f7538c17c75d37aa25f23c7b4ee4'`
   expected: exit 0
   fails when: given の commit の `arch/v3/work-units.json` が、planner の書いた file でない(base を `$GIVEN` に渡すと exit 1 だった)。
   when: planning
2. command: `sh -c 'cd arch/v3 && sha256sum --strict -c design-files.sha256 >/dev/null && test "$(cut -d" " -f3 design-files.sha256 | LC_ALL=C sort | paste -sd" ")" = "gate-data.json interfaces.md module-tree-check.py module-tree.json rider-paths.json work-units.json"'`
   expected: exit 0
   fails when: `arch/v3/work-units.json` の 1 byte を変えて、`arch/v3/design-files.sha256` の行を直さない(exit 1 だった)。`arch/v3/design-files.sha256` に、file と一致しない 7 行目を足す(一致する行は 6 つのままで、exit 1 だった)。`arch/v3/design-files.sha256` から `work-units.json` の行を除く(exit 1 だった)。`sha256sum` の終了コードが 0 であることと、行が名指す file がこの 6 つであることを見る。
   when: planning
3. command: `node -e 'const t=JSON.parse(require("node:fs").readFileSync("arch/v3/work-units.json","utf8")),m=new Map(t.units.map(u=>[u.id,u])),has=(id,d)=>m.get(id).deps.includes(d),want=["S0-1b-A","S0-1b-B0","S0-1b-B","S0-1b-C","S0-1b-D","S0-1b-E","S0-1b-F","S0-1b-G","S0-2b","S0-2b1","S0-2b2","S0-2b3a","S0-2b3b","S0-2b4a","S0-2b4b","S0-2b4c","ST-26","ST-30","ST-100"];process.exitCode=Number(m.size!==t.units.length||m.has("S0-1b")||want.some(id=>!m.has(id))||m.get("ST-17").host!=="S0-1b-A"||!has("S0-1b-F","S0-1b-A")||!has("S0-1b-G","S0-1b-A")||!has("S0-1b-G","S0-1b-F")||!has("S0-1b-D","S0-1b-B")||!has("S0-1b-D","S0-1b-C")||["S0-1b-B0","S0-1b-B","S0-1b-C","S0-1b-E"].some(id=>has(id,"S0-1b-A"))||!t.otherPlaces.includes("tools/shared")||!has("S0-4a","S0-1b-B")||!has("ST-24","S0-1b-A")||has("ST-24","S0-1b"))'`
   expected: exit 0
   fails when: S0-1b-F の deps を S0-1a だけにする(exit 1 だった)。
   when: planning
4. command: `node -e 'const s=require("node:fs").readFileSync("arch/v3/work-units.json","utf8"),t=JSON.parse(s);process.exitCode=Number(s.split("\n").length-1!==t.units.length+6)'`
   expected: exit 0
   fails when: 表を、1 つの欄を 1 行に書く整形した JSON に書き直す(7,916 行になり、exit 1 だった)。
   when: planning
5. command: `python3 -c 'import subprocess as s,sys; d=s.check_output(["git","diff","--no-renames","--name-status","-z",*sys.argv[1:]]).split(b"\0"); sys.exit(dict(zip(d[1::2],d[::2]))!={b"arch/v3/work-units.json":b"A",b"arch/v3/design-files.sha256":b"M",b"arch/v3/gate-data.json":b"M",b"architecture.json":b"M",b"docs/handoffs/S0-1b-A.md":b"A"})' "$BASE" "$GIVEN"`
   expected: exit 0
   fails when: given の commit までの差分が、brief の追加と、given の 4 つの file の追加と変更だけでない(base を `$GIVEN` に渡した空の差分は exit 1 だった)。
   when: planning
6. command: `node -e 'const fs=require("node:fs"),j=p=>JSON.parse(fs.readFileSync(p,"utf8")),m=new Map(j("arch/v3/work-units.json").units.map(u=>[u.id,u.host]));process.exitCode=Number([j("arch/v3/gate-data.json").riders,j("architecture.json").gate.riders].some(r=>r.rule.includes("(S0-1b)")||r.rows.some(x=>m.get(x.row)!==x.host)))'`
   expected: exit 0
   fails when: `arch/v3/gate-data.json` の行 ST-17 の host を S0-1b のままにする(exit 1 だった)。
   when: planning
7. command: `node tools/arch/src/cli.ts check`
   expected: exit 0
   fails when: `arch/v3/gate-data.json` を直して、`arch sync` で `architecture.json` を書き直さない(`generated-drift` の指摘で exit 1 だった)。
   when: planning
8. command: `node -e 'const fs=require("node:fs"),h=s=>require("node:crypto").createHash("sha256").update(s).digest("hex"),t=JSON.parse(fs.readFileSync("arch/v3/work-units.json","utf8")),L=fs.readFileSync(process.argv[1],"utf8").split("\n").map(l=>l.split("\t")),of=k=>L.filter(l=>l[0]===k),j=JSON.stringify,split=of("split").map(l=>l[1]),add=new Map(of("add").map(l=>[l[1],j({id:l[1],release:"3.0",stage:0,kind:l[9],place:l[4],code:+l[5],tests:+l[6],carried:0,docs:+l[7],deps:l[10]==="-"?[]:l[10].split(" "),sizeClass:l[8]})])),chg=new Map(of("change").map(l=>[l[1],l])),same=[],units=[];let bad=0,n=0;for(const u of t.units){const s=j(u),c=chg.get(u.id);if(split.includes(s)){if(n++===0)units.push(JSON.parse(of("replace")[0][1]))}else if(add.has(u.id)){bad+=add.get(u.id)!==s;add.delete(u.id)}else if(c){bad+=j(u[c[2]])!==c[4];units.push({...u,[c[2]]:JSON.parse(c[3])})}else{same.push(s);units.push(u)}}const src=j({rule:t.rule,otherPlaces:t.otherPlaces.filter(p=>!of("place").some(l=>l[1]===p)),units},null,1)+"\n",m=of("same")[0];console.error(bad,add.size,n,same.length,h(src));process.exitCode=Number(!(bad===0&&add.size===0&&n===split.length&&same.length===+m[1]&&h(same.join("\n")+"\n")===m[2]&&h(src)==="22162426d7a5cd56c05236bd95fe0f23069026cd9025e9da33fc41d586e3615f"))' "$ROWMAP"`
   expected: exit 0
   fails when: given の表が、対応表の挙げる直しのほかに、設計の記録の版と違う。対応表の直し(足した行、分けた行、変えた行、足した place)を表から戻した text の SHA-256 が、設計の記録の版の SHA-256 と一致することを見る。表の、変えていない行 S0-1a の code を 820 から 821 にする(exit 1 だった)。表の、足した行 ST-30 の code を 4 から 5 にする(exit 1 だった)。表から行 ST-95 を除く(exit 1 だった)。対応表から ST-95 の行を除く(exit 1 だった)。
   when: planning
9. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";import {readFileSync} from "node:fs";import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";const git=(...a)=>execFileSync("git",a,{encoding:"utf8",maxBuffer:1<<28}).trimEnd(),read=p=>readFileSync(p,"utf8"),t=pathTableOf(JSON.parse(read("architecture.json"))),b=parseBasisPaths(read("basis-paths.tsv")),DOCS=["design","book","plan","rules-doc","spec","data"],placeOf=p=>{const m=t.modules.filter(x=>p===x.dir||p.startsWith(x.dir+"/")).sort((x,y)=>y.dir.length-x.dir.length)[0],k=p.match(/^tools\/([^/]+)\//);return m?m.name:k?"tools/"+k[1]:p.startsWith("docs/rules/")?"docs/rules":p.startsWith(".github/")?".github":"root"};let bad=0,n=0;for(const l of read(process.argv[1]).split("\n")){const [tag,unit,,sha,...want]=l.split("\t");if(tag!=="add")continue;n++;const ps=git("rev-list","--parents","-n","1",sha).split(" "),c=[0,0,0],pl=new Map();git("merge-base","--is-ancestor",sha,"HEAD");for(const d of git("diff","--numstat","--no-renames",ps[1],sha).split("\n")){const [a,x,p]=d.split("\t"),cls=classify(p,t).class;if(p==="records/"+unit+".json"||p==="package-lock.json"||p==="architecture.json"||cls==="generated"||cls==="brief")continue;const k=a==="-"?0:Number(a)+Number(x);c[DOCS.includes(cls)?2:basisClass(b,p)==="implementation"?0:1]+=k;pl.set(placeOf(p),(pl.get(placeOf(p))??0)+k)}const got=[[...pl].sort((x,y)=>y[1]-x[1]||(x[0]<y[0]?-1:1))[0]?.[0]??"root",c[0],c[1],c[2],c[0]+c[1]===0&&c[2]>0?"documents":"normal"];if(ps.length!==2||!git("log","-1","--format=%s",sha).includes(unit)||got.join()!==want.slice(0,5).join()){bad++;console.error(unit,...got)}}process.exitCode=Number(bad>0||n!==54)' "$ROWMAP"`
   expected: exit 0
   fails when: 対応表の足した行の place、code、tests、docs、size class が、その行の merge commit の差分から測り直した値と違う。対応表の ST-30 の code を 5 にする(exit 1 だった)。対応表の ST-30 の commit を ST-31 の commit にする(exit 1 だった)。対応表から ST-95 の行を除く(exit 1 だった)。
   when: planning
10. command: `node tools/arch/src/cli.ts work-units`
   expected: exit 0
   fails when: command の行と handler を足さない(base では usage を出して exit 2 だった)。
   when: before the push
11. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'S0-1b-A' '"deps":["S0-1a"]' '"deps":["S0-1a","S0-1b-A"]' 'unit-cycle S0-1b-A'`
   expected: exit 0
   fails when: 自分自身への依存を、輪として赤にしない(exit 1 だった)。行の deps の輪の指摘を出さない(exit 1 だった)。自分自身に依る行を、PR の単位の輪としても出す(exit 1 だった)。
   when: before the push
12. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'S0-1b-A' '"deps":["S0-1a"]' '"deps":["S0-1a","S0-1b-G"]' 'unit-cycle S0-1b-A' 'unit-cycle S0-1b-F' 'unit-cycle S0-1b-G' 'pr-cycle S0-1b-A' 'pr-cycle S0-1b-F' 'pr-cycle S0-1b-G'`
   expected: exit 0
   fails when: 行の deps の輪の指摘を出さない(exit 1 だった)。輪の上の行のうち、最初に見つけた 1 つだけを言う(exit 1 だった)。最後の 1 つだけを言う(exit 1 だった)。行の deps に輪があるときに、PR の単位の輪の指摘を出さない(exit 1 だった)。行 S0-1b-A と行 S0-1b-G が輪になり、行 S0-1b-F もその輪の上にある入力である(行 S0-1b-G は行 S0-1b-F に依り、行 S0-1b-F は行 S0-1b-A に依る)。3 つの行はどれも host を持たないので、PR の単位でも同じ 3 つが輪の上にある。
   when: before the push
13. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'ST-17' '"deps":[]' '"deps":["S0-1b-F"]' 'pr-cycle S0-1b-A' 'pr-cycle S0-1b-F'`
   expected: exit 0
   fails when: PR の単位の輪の指摘を出さない(exit 1 だった)。輪の上の PR のうち、最初に見つけた 1 つだけを言う(exit 1 だった)。最後の 1 つだけを言う(exit 1 だった)。行 ST-17 は行 S0-1b-A の PR に載り、行 S0-1b-F は行 S0-1b-A に依るので、行の deps には輪が無く、PR の単位にだけ輪がある入力である。行 S0-1b-G の PR は、輪の上の PR に依るが、輪の上には無い。
   when: before the push
14. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'S0-1b-A' '"deps":["S0-1a"]' '"deps":["S0-1x"]' 'unit-dep-missing S0-1b-A'`
   expected: exit 0
   fails when: 行の無い deps の指摘を出さない(exit 1 だった)。指摘が、deps を持つ行ではなく、無い id を unit として言う(exit 1 だった)。
   when: before the push
15. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'S0-1b-B0' '"sizeClass":"normal"' '"sizeClass":"normal","host":"S0-1x"' 'unit-host-missing S0-1b-B0'`
   expected: exit 0
   fails when: 行の無い host の指摘を出さない(exit 1 だった)。
   when: before the push
16. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'S0-1b-A' '"place":"tools/arch"' '"place":"tools/none"' 'unit-place-missing S0-1b-A'`
   expected: exit 0
   fails when: 木にも `otherPlaces` にも無い place の指摘を出さない(exit 1 だった)。
   when: before the push
17. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'S0-1b-A' '"code":80' '"code":1701' 'pr-size S0-1b-A'`
   expected: exit 0
   fails when: 1,800 行を超える PR の指摘を出さない(exit 1 だった)。上限を 1,801 にする(exit 1 だった)。code の行だけを数える(exit 1 だった)。行 S0-1b-A の PR の code と test の合計が、ちょうど 1,801 になる入力である(code が 1,701、tests が 100、載る行 ST-17 が 0)。
   when: before the push
18. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'S0-1b-A' '"code":80' '"code":1700'`
   expected: exit 0
   fails when: ちょうど 1,800 行の PR を赤にする(exit 1 だった)。表を読まずに 0 を返す(exit 1 だった)。条件 17 の入力より 1 行少なく、合計がちょうど 1,800 になる入力で、指摘の行が 1 つも出ないことを見る。
   when: before the push
19. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'ST-17' '"code":0' '"code":1621' 'pr-size S0-1b-A'`
   expected: exit 0
   fails when: PR の合計に、host を持たない行だけを数えて、その行に載る行を入れない(exit 1 だった)。指摘が、host を持たない行ではなく、載る行を unit として言う(exit 1 だった)。行 S0-1b-A の PR の合計が、載る行 ST-17 の code を入れて、ちょうど 1,801 になる入力である(行 S0-1b-A の code と tests が 180、行 ST-17 の code が 1,621)。
   when: before the push
20. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'ST-17' '"host":"S0-1b-A"' '"host":"S0-1b-B0"' 'rider-host ST-17'`
   expected: exit 0
   fails when: 同梱の行の表の host と、表の host の比較をしない(exit 1 だった)。行 ST-17 の host を、行のある別の unit にした入力である。
   when: before the push
21. command: `node --input-type=module -e 'import {main} from "./tools/arch/src/main.ts";import {nodeIo} from "./tools/arch/src/node-io.ts";const [id,from,to,...want]=process.argv.slice(1),io=nodeIo("."),T="arch/v3/work-units.json",head="{\"id\":"+JSON.stringify(id)+",",rows=io.read(T).split("\n"),hit=rows.filter(l=>l.startsWith(head)&&l.split(from).length===2),text=rows.map(l=>l===hit[0]?l.replace(from,to):l).join("\n"),out=[];let reads=0;const code=main(["work-units"],{...io,read:p=>p===T?(reads++,text):io.read(p),write(){},out:l=>out.push(l)}),got=out.filter(l=>!l.startsWith("arch work-units:")).map(l=>l.split(":")[0]),ok=hit.length===1&&from!==to&&reads>0&&code===Number(want.length>0)&&got.length===want.length&&new Set(got).size===got.length&&want.every(w=>got.includes(w));console.error(JSON.stringify({applied:hit.length,reads,code,got}));process.exitCode=Number(!ok)' 'ST-17' '"id":"ST-17"' '"id":"ST-17x"' 'rider-row-missing ST-17'`
   expected: exit 0
   fails when: 同梱の行の表の行に、同じ id の行が無い場合の指摘を出さない(exit 1 だった)。その場合を、host が違う場合と同じ `rider-host` の id で出す(exit 1 だった)。行 ST-17 の id を変えて、同梱の行 ST-17 に当たる行を表から無くした入力である。
   when: before the push
22. command: `npm run v3:arch`
   expected: exit 0
   fails when: `tools/arch/src/commands.table.ts` に行を足して、`arch sync` で `tools/README.md` を書き直さない(`tools-readme-drift` の指摘で exit 1 だった)。
   when: before the push
23. command: `npm run v3:typecheck`
   expected: exit 0
   fails when: `tools/arch/src/commands.table.ts` に行を足して、handler を足さない(`tools/arch/src/main.ts` の型の誤りで exit 1 だった)。
   when: before the push
24. command: `npm run v3:test`
   expected: exit 0
   fails when: `tools/arch/src/` に、test が通らない関数を 1 つ足す(coverage が 100% を割り、exit 1 だった)。
   when: before the push
25. command: `node -e 'const {execFileSync}=require("node:child_process"),nums=s=>[...s.matchAll(/^(\d+)\. /gm)].map(m=>Number(m[1])),s=require("node:fs").readFileSync("docs/known-gaps.md","utf8"),b=nums(execFileSync("git",["show",process.argv[1]+":docs/known-gaps.md"],{encoding:"utf8"})),n=nums(s),t=s.split(/^\d+\. /m).pop();process.exitCode=Number(!(n.length===b.length+1&&n.at(-1)===Math.max(...b)+1&&["arch work-units","ST-17","S0-1b-G","S0-1b-E"].every(w=>t.includes(w))))' "$BASE"`
   expected: exit 0
   fails when: 末尾に足す項目を、`arch work-units` も行 ST-17 も名指さない 1 行で書く(exit 1 だった)。項目を足さない(base の file のままで exit 1 だった)。ほかの PR が先に項目 100 を足した base の上で、足す項目の番号を 100 のままにする(exit 1 だった。101 に付け直すと exit 0 だった)。
   when: before the push
26. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),out=execFileSync("git",["diff","--numstat","--no-renames",base,tip,"--",".",":!records",":!docs/handoffs",":!package-lock.json",":!architecture.json"],{encoding:"utf8",stdio:["ignore","pipe","inherit"]}).trim().split("\n").filter(Boolean),sum=out.reduce((n,l)=>{const [a,d]=l.split("\t");return n+Number(a)+Number(d)},0);process.exitCode=Number(sum>1800)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: 記録、brief、lockfile、`architecture.json` を除く追加と削除の合計が 1,800 行を超える(合計が 1,801 行の head は exit 1 だった)。
   when: before the push
27. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-A.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-A",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: `tools/gate/src/judge.ts` に変更を混ぜる(exit 1 だった)。
   when: before the push
28. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-A.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-A",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: 記録の file が、PR の最後の head までの差分に無い(exit 1 だった)。
   when: on the PR

## 9. Review points

- `arch work-units` の指摘(項目 8 の頭の 8 つの id)のそれぞれに、test に、赤になる例と、その最も近い通る例があるか。赤の例は 1 か所だけを変えた入力か。指摘の行は、項目 8 の頭の形(`<指摘の id> <unit の id>` で始まる)で、言う unit は、項目 8 の頭が id ごとに決めた行か(条件 11 から 21 は、実際の表の 11 個の入力でしか見ない)。輪のほかの指摘は、1 つの行に同じ種類の対象が 2 つ以上あるとき(行の無い deps が 2 つある、` + ` でつないだ place のうち 2 つが無い、など)に、(指摘の id、unit の id、対象)ごとに 1 行を出しているか。この数え方は、strategist の裁定には無く、planner が決めた(条件は、1 つの行に対象が 1 つの入力でしか見ない。対象が 2 つの入力を、test の例で見る)。
- 大きさの判定は、PR(host を持たない行と、その行に載る行)の code と test の行の合計で数え、release が 3.0 で size class が normal の行だけに当て、`splitDue` を持つ行を通しているか。size class が documents、data、carry の行と、release が 3.1 の行を赤にしていないか。1,800 ちょうどは通り、1,801 は赤かdocs の行を、PR の合計に足していないか(docs は数えない。条件は見ない。docs の行を足すと 1,800 を超える入力を、test の例で見る)。release と `splitDue` で行を通す場合は、条件 10 が実際の表で見る(実際の表で合計が 1,800 を超える PR は 10 で、8 つが `splitDue` を持ち、2 つが release 3.1 である。どちらの免除を外しても、条件 10 が赤になる)。条件は、size class で行を通す場合を見ない(この 10 の PR の size class は全部 normal である)。test の対の例で見る。
- 輪の判定は、行の deps でも、host を使った PR の単位でも見ているか。自分自身への依存を輪として赤にするか。同じ PR に載る行のあいだの依存を、PR の単位の輪にしていないか。輪の上の行(PR の単位では、輪の上の PR)を全部、1 つにつき 1 行で言うか。輪が途中で分かれてまた合わさる入力でも、輪の上の行を漏らさないか。輪の上の行に依るだけで輪の上に無い行を、言っていないか。条件 13 は、deps を持つ側が別の PR に載る行の場合だけを見る。条件は、deps の先が別の PR に載る行の場合を見ない。test の例で見る。test は、行 E-02 の deps に B-03 を足した入力で、`pr-cycle E-02` と `pr-cycle B-03` の 2 行が出て、`unit-cycle` が出ない例を持つか(行 B-03 は、行 E-02 の PR に載る行 B-01 に依る。deps の先が載る行である辺を捨てる実装は、この入力で指摘を出さず、条件 10 から 21 を全部通る)。
- place の判定は、木の module か module と unit の名前(`architecture.json`)と、表の `otherPlaces` だけを通し、` + ` でつないだ複数の場所を、場所ごとに見ているか(条件は、つないだ場所を見ない。2 つ目より後ろの場所だけが無い入力を、test の例で見る)。
- 同梱の行の表との突き合わせは、`arch/v3/gate-data.json` の行に、表に同じ id の行が無い場合と、host が違う場合の両方を赤にしているか。2 つの場合を別の id(`rider-row-missing` と `rider-host`)で出しているか。表で host を持つ行が同梱の行の表に無いこと(行 ST-26)を、赤にしていないか。
- 読めない file と JSON でない file で exit 2 になり、exit 0 にならないか。`tools/arch/src/main.ts` の終了コードの決まり(0、1、2)と同じか。git も process も起動していないか(ARCH-0004)。
- 表の形(欄の名前と型、同じ id の 2 行)を読む code は、形の崩れた行を黙って通していないか。
- `tools/arch/src/commands.table.ts` の行の `when` は、CI と hook がまだ回さないという事実と合っているか。
- `docs/known-gaps.md` の末尾に足した項目は、番号が実際の base の最後の番号の次で、CI、local-pass、commit の hook が `arch work-units` をまだ回さないことと、表の行と実際の merge の一致を機械が見ないことと、行 ST-17 が 3 つの検査を足す unit(S0-1b-A、S0-1b-G、S0-1b-E)の完了で満たされることを、3 つとも言っているか(条件 25 は、番号と、語があることしか見ない)。
- given の表は、公開してよい語だけを持つか。足した行と直した行は、項目 1 の直しと、証拠の file が言う根拠のとおりか。それ以外の行は、設計の記録の版から変わっていないか(条件 8 が、対応表の直しを戻した text の SHA-256 で見る。設計の記録の版の SHA-256 そのものは、証拠の file の 1 と planner の報告で確かめる)。足した行の kind と deps は、対応表が言う読み(記録の file の kind、brief の `needs` の行)のとおりか(条件 9 は place と行数と size class しか測り直さない)。
- 行 ST-17 の host は S0-1b-A か。行 S0-1b-A から S0-1b-G と行 S0-1b-B0 の id と deps は、strategist の裁定(項目 7 の 4 つの comment)のとおりか: S0-1b-F と S0-1b-G は S0-1b-A のあと、S0-1b-D は S0-1b-B と S0-1b-C のあと、S0-1b-B と S0-1b-C と S0-1b-E は S0-1b-A に依らない。裁定に無い deps は 2 つで、planner の読みである(S0-1b-G の S0-1b-F と、S0-1b-B の S0-1b-B0。根拠は証拠の file の 4)。この 8 行の行数は仮置きで、この PR では確定しない。
- `arch/v3/gate-data.json` の差分は、108 行目と 112 行目の id の置き換えだけか。`architecture.json` の差分は、`arch sync` がそこから書く 2 行だけか。
- 2 つの reviewer は、`full` の round で、`architecture.json` を AI tool 設定の path として名指して読んだか。
- from のある版で、変更が版の段落、項目 7 の measured、項目 8 の fails when、項目 9 に限られるか。

## 10. Left to the implementer

- 指摘の行の、id と unit のあとの文。項目 8 の頭の 8 つのほかの指摘(表の形の崩れなど)の id。赤の例と対の例の置き方(`tools/checks.table.ts` の行にするか、command の test に持つか)。
- 表の形を読む型と、その置き場(`tools/arch/src/` の下)。
- 形の崩れた入力のうち、指摘(exit 1)にするものと、実行できない(exit 2)にするものの線引き。読めない file と JSON でない file は exit 2 である。
- host を持つ行に載る行(host の host)の、PR の大きさと輪の判定での数え方。実際の表が exit 0 になる読みにする。
- `docs/known-gaps.md` の末尾に足す項目の文面。実測で分かった限りを、この項目に足してよい。この 1 つのほかに、新しい番号は足さない。

## 11. Not in this unit

- rule の id の表の取り込み(S0-1b-F)と、stoppers の表と `arch stoppers`(S0-1b-G)。行 ST-17 が束ねる検査のうち、`arch stoppers` と `check-workflows` は、それを足す unit が持つ。
- 行 S0-1b-A から S0-1b-G と行 S0-1b-B0 の行数を、実測で確定すること。
- `arch work-units` を、CI(`.github/**`)、local-pass の list、commit の hook の表、根の script に載せること。
- `arch work-units` が、stage が開いたかどうかで大きさの判定を変えること。表の行と、実際の merge 済みの PR の一致を見ること。
- `arch work-units` が、見積もりの class ごとに unit があり cost が 0 でないことを見ること。設計の記録は、見積もりに漏れを作らない決まり(R52)の検査としてこれを `arch work-units` に挙げるが、unit の表の欄と検査を決めた裁定(R121 の 1 つ目)の list に無いので、見ない。
- `arch/v3/rider-paths.json`、`arch/v3/module-tree.json`、`arch/v3/interfaces.md` の変更。`arch/v3/gate-data.json` と `architecture.json` の、行 ST-17 の host のほかの変更。
- given の表の中身を、この PR の中で implementer が直すこと。
- lint の上限の表、ESLint の設定、既存の木の直し、`check-workflows`(S0-1b-B0 から S0-1b-E)。

## 12. Stops

- 関門の `pr-scope` が size の指摘を出す、または条件 26 の 1,800 行に収まらないと分かったときは、given の表を外したり分けたりせずに止まり、planner に報告して strategist の判断を待つ。
- 項目 7 の事実が変わった、または確かめられないときは planner に報告し、strategist の判断を待つ。証拠の file か対応表の file が無い、または SHA-256 が違うときも同じである。`docs/known-gaps.md` の最後の番号がほかの PR の merge で動いただけのときは、止まらない。足す項目の番号を、積み直した先の base の最後の番号の次に付け直す。
- 同梱の行の表との突き合わせを入れると、条件 26 の 1,800 行か項目 4 の範囲に収まらないと分かったときは、突き合わせを自分で外さずに止まり、planner に報告して strategist の判断を待つ。
- 条件 11 から 21 を、書かれた command のままでは満たせないとき(表を別の path から読む、`Io` の `read` を通さずに読む、項目 8 の頭の指摘の id か指摘の行の形を変える、などの設計にしたいとき)は、command を変えずに止まり planner に報告する。
- 実際の表で `arch work-units` が exit 0 にならない、または given の表か `arch/v3/gate-data.json` の値を変えたいときは、自分で直さずに planner に報告する。
- 項目 4 の範囲外の変更が要る、新しい依存が要る、または test と決まりが矛盾して見えるときは、test も決まりも変えずに止まり planner に報告する。
- 項目 8 を実行できない、または `tools/` の coverage が 100% を保てないときは、完了扱いにせず planner に報告する。
