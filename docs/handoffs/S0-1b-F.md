# Brief S0-1b-F: 設計の記録の id の一覧を arch/v3/rule-ids.json として取り込む

Version 6.

Started: 2026-12-23T14:47Z

Kind: stopper

## 1. Goal

- merge のあと、`arch/v3/rule-ids.json` があり、その byte 列は、設計の記録の id の一覧の file(SHA-256 は d5398111c23d9ce5f31cfa0e56df4c1dcc80fdf0d7180be02fb23f0c7fe0822c)と同じである。値は直さない。
- `arch/v3/design-files.sha256` が `arch/v3/rule-ids.json` の行を持ち、全部の行の値が file と一致する。
- `docs/known-gaps/rule-ids-unread.md` が、新しい 1 つの file としてあり、その 1 行目は `# ` に題が続く行である。`docs/known-gaps.md` と、`docs/known-gaps/` のほかの file は、base と同じである。その file は、次の 4 つを述べる。`arch/v3/rule-ids.json` の `ids` と `rule` の文を読む tool も test もまだ無く、読む検査(`arch stoppers`)は S0-1b-G が足すこと。`arch/v3/rule-ids.json` の byte の変更は、検査 `design-hash`(`tools/arch/src/design-hash.ts`)が `arch/v3/design-files.sha256` の行と比べて見るが、`ids` と `rule` の文の中身を読む検査は無いこと。`arch/v3/rule-ids.json` の `rule` の文が名指す `arch/v3/stoppers.md` は設計の記録の path で、その文書はこの repository に無く、文章のままでは取り込まれないこと。S0-1b-G が、判定に使う表と読む検査を足すときに、`rule` の文と `arch/v3/design-files.sha256` の行を直すか、直さない理由を決め、この穴を閉じる変更で `docs/known-gaps/rule-ids-unread.md` を消すこと。

## 2. Base

- dev: 60187e99c00c6a05f3b94fb45471b705ad09dff0
- needs: none (S0-1b-A is merged in this base)

## 3. Read

- docs/rules/process/common/standards/brief-writing.md
- docs/rules/process/common/development-flow.md
- docs/rules/process/common/standards/push-and-merge.md
- docs/rules/process/common/standards/review-viewpoints.md
- docs/rules/architecture/system/common/ARCH-0002-sources-of-the-framework.md
- docs/known-gaps.md
- docs/handoffs/S0-1b-A.md
- arch/v3/design-files.sha256
- arch/v3/work-units.json
- given: `arch/v3/rule-ids.json`(設計の記録の file をそのまま写したもの。id の一覧の値と形を決める)と、その行を末尾に足した `arch/v3/design-files.sha256`。planner が brief と一緒に実際の base に積む。given と、証拠の file(`$EVIDENCE`)は、planner の引き渡し用 directory にある

## 4. Scope

- may change: none
- must not change: `tools/`, `tests/`, `scripts/`, `docs/rules/`, `.github/`, `.githooks/`, `legacy/`, `framework/`, `architecture.json`, `basis-paths.tsv`, `bindings.yaml`, `package.json`, `arch/v3/gate-data.json`, `arch/v3/work-units.json`, `docs/known-gaps.md`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/S0-1b-F.md | add | planner が積む brief |
| arch/v3/rule-ids.json | add | given。id の一覧 |
| arch/v3/design-files.sha256 | edit | given。足した file の行 |
| docs/known-gaps/rule-ids-unread.md | add | 新しい known gap の 1 file(slug は planner が決めた) |
| records/S0-1b-F.json | add | review 記録 |

## 6. Procedure

- 変更を実装する
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base を checkout した木で回して、実際の base の完全な id と一致する(given を積んだ列を受け取った implementer は、base を checkout してから項目 7 を測る)。
  measured: 60187e99c00c6a05f3b94fb45471b705ad09dff0。
- command: `node --version`
  expected: Node 24 系である(`package.json` の `engines` は 24 以上を求める)。
  measured: v24.24.0。項目 7 と項目 8 の測定は、全部この版で行った。
- command: `git --version`
  expected: git の版が分かる。
  measured: git version 2.43.0。
- command: `cat "$EVIDENCE"` (`$EVIDENCE` は、planner の引き渡し用 directory にある証拠の file の path)
  expected: 出力は証拠の file(SHA-256 は 182c0300a641f9a1e09a833aebb5316337e5131c60108f430cd18b33366cc53e)と一致する。証拠に記録した元の測定(設計の記録の id の一覧の SHA-256 と形、設計の記録の `design-files.sha256` の行、stopper の一覧と裁定の file との突き合わせ)は planner だけが行い、implementer は測り直さない。
  measured: 一覧は 1,669 byte、167 行で、`ids` は 162 個(P1 から P15 と R1 から R147、重複も欠番も無い)。stopper の一覧に出る id と過不足が無い。裁定の file に出て一覧に無い id は無い。
- command: `sha256sum "$EVIDENCE"`
  expected: 出力の最初の欄が 182c0300a641f9a1e09a833aebb5316337e5131c60108f430cd18b33366cc53e と一致する。
  measured: 一致した。
- command: `gh api "repos/{owner}/{repo}/issues/comments/7976169431" --jq .body`
  expected: strategist の裁定が、S0-1b-F を id の一覧の取り込み(約 167 行)とし、stopper の判定に使う表と `arch stoppers` を S0-1b-G とし、2 つを S0-1b-A のあとの別の unit とすると書いてある。検査は、それを足す unit が持つとも書いてある。
  measured: 4 の点と 1 の点が、そう書いている(issue 198 の 2026-12-23T02:17Z の comment)。この unit は検査を足さない。版 2 では、planner の手元の `gh` が login できず、同じ comment を同じ API の URL から login なしで読んで確かめた。
- command: `gh api "repos/{owner}/{repo}/issues/comments/7975429867" --jq .body`
  expected: strategist の裁定が、取り込みを file ごとに別の unit に分け、size class を変えないと書いてある。stopper の一覧は、判定に使う部分を表にするとも書いてある。
  measured: 2 の点と 1 の点が、そう書いている(issue 198 の 2026-12-23T01:47Z の comment)。1 の点は、stopper の一覧を文章のままルール文書にする案を採らないと書いている。版 2 での読み方は、上の事実と同じである。
- command: `node -e 'const u=JSON.parse(require("node:fs").readFileSync("arch/v3/work-units.json","utf8")).units.filter(x=>["S0-1b-F","S0-1b-G"].includes(x.id));console.log(JSON.stringify(u))'`
  expected: unit の表の行 S0-1b-F が、kind は stopper、code と tests は 0、deps は S0-1b-A である。行 S0-1b-G の deps が S0-1b-F を持つ。
  measured: 行 S0-1b-F は code 0、tests 0、docs 167、deps は S0-1b-A。行 S0-1b-G は code 100、tests 150、deps は S0-1b-A と S0-1b-F。この unit の実測は、given の 2 つの file で 168 行(一覧が 167 行、`design-files.sha256` が 1 行)と、`docs/known-gaps/` の 1 file である。
- command: `git ls-files arch/v3 docs/handoffs/S0-1b-F.md records/S0-1b-F.json docs/known-gaps/rule-ids-unread.md`
  expected: 実際の base を checkout した木で、`arch/v3/rule-ids.json` と、brief と記録の file と、`docs/known-gaps/rule-ids-unread.md` は、まだ無い(given を積んだ木では、一覧と brief が出る)。
  measured: `arch/v3/` の 7 件(design-files.sha256、gate-data.json、interfaces.md、module-tree-check.py、module-tree.json、rider-paths.json、work-units.json)だけ。
- command: `sh -c 'cd arch/v3 && sha256sum --strict -c design-files.sha256'`
  expected: exit 0 で、実際の base を checkout した木の `arch/v3/design-files.sha256` の行が全部、file と一致する。
  measured: 6 行が全部 OK(given を積んだ木では 7 行)。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";const read=p=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map(l=>l.split("\t")[0]);for(const p of ["docs/handoffs/S0-1b-F.md","records/S0-1b-F.json","arch/v3/rule-ids.json","arch/v3/design-files.sha256","docs/known-gaps/rule-ids-unread.md"]){const match=x=>globMatches(x,p);console.log(p,classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some(match)?"allowed":"frozen",g.some(match)?"config":"-")}'`
  expected: この unit が変える path は全部、凍結の許可内で、kind が stopper の PR が変えてよい class である。AI tool 設定の対象は無い。implementation の class の path は無い。
  measured: brief は brief/basis/allowed、記録は record/generated/allowed、`arch/v3/` の 2 つは design/basis/allowed、`docs/known-gaps/rule-ids-unread.md` は stopper/basis/allowed。config は 0 件。
- command: `git grep -n -i "rule-ids" -- tools tests scripts .github docs/rules AGENTS.md basis-paths.tsv`
  expected: exit 1 で、id の一覧を読む tool も検査も、名指すルール文書も、まだ無い。この unit は検査も tool も足さない。
  measured: 出力なし、exit 1。
- command: `grep -c "docs/known-gaps/<slug>.md" docs/known-gaps.md`
  expected: 1 以上で、`docs/known-gaps.md` の冒頭の段落が、新しい known gap は番号つきの項目ではなく 1 つの file `docs/known-gaps/<slug>.md` で足すと述べている(slug は小文字と数字と `-`、1 行目は `# <title>`、索引の file は置かず、閉じる変更がその file を消す)。この unit は、番号つきの項目を足さず、番号を取らない。
  measured: 1(5 行目の段落)。この base の番号つきの項目の最後は 111 で、この unit は変えない。
- command: `git ls-files docs/known-gaps`
  expected: `docs/known-gaps/rule-ids-unread.md` が出ない。ほかの PR が先に `docs/known-gaps/` に別の file を足していても、この事実は変わらない(止まらずに積み直す)。同じ path の file が先にあるときは、事実が変わったときである。
  measured: 出力なし(この base に `docs/known-gaps/` の file は 1 つも無い)。
- command: `git grep -n "design-hash" -- tools/checks.table.ts tools/arch/src/design-hash.ts`
  expected: exit 0 で、検査 `design-hash` が検査の一覧の行と、`tools/arch/src/design-hash.ts` にある(`arch/v3/design-files.sha256` の行を file の sha256 と比べる検査)。
  measured: 3 行(`tools/checks.table.ts` の 35 行目と、`tools/arch/src/design-hash.ts` の 25 行目と 32 行目)、exit 0。
- command: `grep -n "^104\." docs/known-gaps.md`
  expected: 項目 104 が、行 ST-17 は S0-1b-A、S0-1b-G、S0-1b-E の完了で満たされると述べている。この unit は、項目 104 を変えない。
  measured: 121 行目。行 ST-17 についての文は、その下の 122 行目にある。

## 8. Done when

`$BASE` は実際の base、`$GIVEN` は planner が brief と given を積んだ基準の commit、`$TIP` は確かめる head(条件 6 では push する head、条件 7 では PR の最後の head)の、完全な commit id である。条件 1 と 2 は、`$GIVEN` を checkout した木の根で回し、planner が確かめ、implementer は同じ commit で確かめ直す。条件 3 から 6 は、push する head を checkout し、追加した file も commit してから、木の根で回す(条件 5 と 10 は、checkout した head の commit `HEAD` を `$BASE` と比べ、commit していない変更は見ない)。条件 7 から 10 は、PR の最後の head を checkout した木の根で回す(条件 8 から 10 は、条件 3 から 5 と同じ command で、最初の push のあとに given か足した file が変わっていないことを見る)。どの command も、取得か実行に失敗したときは exit 2 で終わり、合格(exit 0)とも、誤った変更(exit 1)とも別の結果になる。exit 2 になるのは、次のときである。読む file が無い(条件 1 から 4 と 8 と 9。条件 2 と 4 と 9 では、表の file と、表の行が名指す file)。`$BASE` か `$TIP` を commit として読めない、`$BASE` に `docs/known-gaps.md` が無い、`$TIP` に brief が無い、git の実行か tool の module の読み込みが失敗する(条件 5 から 7 と 10)。

項目 1 の 3 つ目の文が `docs/known-gaps/rule-ids-unread.md` に求める 4 つの記述の内容は、機械では確かめない。条件 5 と 10 が見るのは、その file が新しい 1 つの file であること、1 行目の形、3 つの名前(`arch/v3/rule-ids.json`、`arch/v3/stoppers.md`、S0-1b-G)が出ることだけで、3 つの名前を並べただけの本文も通る。4 つの記述がそろっていて、項目 1 の文と食い違わないことは、reviewer の `full` の round が、その file を読んで確かめる。この unit が完了するのは、条件 1 から 10 が全部 exit 0 で、かつ、`full` の round がその 4 つの記述を確かめたときである。

1. command: `sh -c 'test -r arch/v3/rule-ids.json || exit 2; test "$(sha256sum < arch/v3/rule-ids.json | cut -d" " -f1)" = d5398111c23d9ce5f31cfa0e56df4c1dcc80fdf0d7180be02fb23f0c7fe0822c'`
   expected: exit 0
   fails when: 一覧の id を 1 つ消す、または `rule` の文を 1 字直す(どちらも exit 1 だった)。base の木では exit 2 だった。
   when: planning
2. command: `sh -c 'cd arch/v3 || exit 2; test -r design-files.sha256 || exit 2; for f in $(cut -d" " -f3 design-files.sha256); do test -r "$f" || exit 2; done; sha256sum --strict --status -c design-files.sha256 && test "$(cut -d" " -f3 design-files.sha256 | LC_ALL=C sort | paste -sd" ")" = "gate-data.json interfaces.md module-tree-check.py module-tree.json rider-paths.json rule-ids.json work-units.json"'`
   expected: exit 0
   fails when: `arch/v3/design-files.sha256` に `rule-ids.json` の行を足さない(base の file のままで exit 1 だった)。行の値を 1 字変える(exit 1 だった)。行が名指す file を消して行を残すと exit 2 だった。
   when: planning
3. command: `sh -c 'test -r arch/v3/rule-ids.json || exit 2; test "$(sha256sum < arch/v3/rule-ids.json | cut -d" " -f1)" = d5398111c23d9ce5f31cfa0e56df4c1dcc80fdf0d7180be02fb23f0c7fe0822c'`
   expected: exit 0
   fails when: push する head で、一覧の id を 1 つ消す、または `rule` の文を 1 字直す(どちらも exit 1 だった)。
   when: before the push
4. command: `sh -c 'cd arch/v3 || exit 2; test -r design-files.sha256 || exit 2; for f in $(cut -d" " -f3 design-files.sha256); do test -r "$f" || exit 2; done; sha256sum --strict --status -c design-files.sha256 && test "$(cut -d" " -f3 design-files.sha256 | LC_ALL=C sort | paste -sd" ")" = "gate-data.json interfaces.md module-tree-check.py module-tree.json rider-paths.json rule-ids.json work-units.json"'`
   expected: exit 0
   fails when: push する head で、`arch/v3/` の file の 1 byte を変えて、行を直さない(exit 1 だった)。
   when: before the push
5. command: `node -e 'const {spawnSync}=require("node:child_process"),base=process.argv[1],p="docs/known-gaps/rule-ids-unread.md",git=(...a)=>spawnSync("git",a,{encoding:"utf8"});if(git("cat-file","-e",base+"^{commit}").status!==0||git("cat-file","-e",base+":docs/known-gaps.md").status!==0)process.exit(2);const d=git("diff","--no-renames","--name-status","-z",base,"HEAD","--","docs/known-gaps.md","docs/known-gaps");if(d.status!==0)process.exit(2);if(d.stdout!=="A\0"+p+"\0")process.exit(1);const s=git("show","HEAD:"+p);if(s.status!==0)process.exit(2);process.exitCode=Number(!(/^# \S.*\n/.test(s.stdout)&&["arch/v3/rule-ids.json","arch/v3/stoppers.md","S0-1b-G"].every(w=>s.stdout.includes(w))))' "$BASE"`
   expected: exit 0
   fails when: `docs/known-gaps/rule-ids-unread.md` を足さない(given の commit の木では exit 1 だった)。その file が `arch/v3/rule-ids.json` か `arch/v3/stoppers.md` か S0-1b-G を名指さない(どれも exit 1 だった)。1 行目が `# ` で始まらない(`# ` を除く、`## ` にする、`#` のあとの空白を除く、1 行目を空行にする。どれも exit 1 だった)。file を slug の形に合わない名前 `docs/known-gaps/Rule_Ids.md`、入れ子の path `docs/known-gaps/arch/rule-ids-unread.md`、`.md` でない名前に置く(どれも exit 1 だった)。known gap の file を 2 つ足す(exit 1 だった)。`docs/known-gaps.md` に番号つきの項目を足す、すでにある項目 1 の本文を変える、file を足さずに番号つきの項目だけを足す(どれも exit 1 だった)。base にすでにある `docs/known-gaps/` のほかの file を変えるか消す(その file を持つ base を作って確かめ、どちらも exit 1 だった)。`$BASE` が commit として読めない、または `$BASE` に `docs/known-gaps.md` が無いと exit 2 だった。
   when: before the push
6. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1);let errors;try{const {briefScope}=await import("./tools/gate/src/brief-scope.ts"),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]});git("cat-file","-e",base+"^{commit}");git("cat-file","-e",tip+"^{commit}");const text=git("show",tip+":docs/handoffs/S0-1b-F.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});errors=briefScope({unit:"S0-1b-F",briefScope:{text,changes}})}catch{process.exit(2)}for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: push する head までの差分に、項目 4 の外の path(たとえば `tools/arch/src/main.ts`)が入る(exit 1 だった)。`$BASE` か `$TIP` が commit として読めない、または `$TIP` に brief が無いと exit 2 だった。
   when: before the push
7. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1);let errors;try{const {briefScope}=await import("./tools/gate/src/brief-scope.ts"),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]});git("cat-file","-e",base+"^{commit}");git("cat-file","-e",tip+"^{commit}");const text=git("show",tip+":docs/handoffs/S0-1b-F.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});errors=briefScope({unit:"S0-1b-F",briefScope:{text,changes}})}catch{process.exit(2)}for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: PR の最後の head までの差分に、記録の file が無い(exit 1 だった)。
   when: on the PR
8. command: `sh -c 'test -r arch/v3/rule-ids.json || exit 2; test "$(sha256sum < arch/v3/rule-ids.json | cut -d" " -f1)" = d5398111c23d9ce5f31cfa0e56df4c1dcc80fdf0d7180be02fb23f0c7fe0822c'`
   expected: exit 0
   fails when: 最初の push のあとの commit で、一覧の id を 1 つ消す(PR の最後の head で exit 1 だった)。
   when: on the PR
9. command: `sh -c 'cd arch/v3 || exit 2; test -r design-files.sha256 || exit 2; for f in $(cut -d" " -f3 design-files.sha256); do test -r "$f" || exit 2; done; sha256sum --strict --status -c design-files.sha256 && test "$(cut -d" " -f3 design-files.sha256 | LC_ALL=C sort | paste -sd" ")" = "gate-data.json interfaces.md module-tree-check.py module-tree.json rider-paths.json rule-ids.json work-units.json"'`
   expected: exit 0
   fails when: 最初の push のあとの commit で、`arch/v3/design-files.sha256` の行の値を 1 字変える(PR の最後の head で exit 1 だった)。
   when: on the PR
10. command: `node -e 'const {spawnSync}=require("node:child_process"),base=process.argv[1],p="docs/known-gaps/rule-ids-unread.md",git=(...a)=>spawnSync("git",a,{encoding:"utf8"});if(git("cat-file","-e",base+"^{commit}").status!==0||git("cat-file","-e",base+":docs/known-gaps.md").status!==0)process.exit(2);const d=git("diff","--no-renames","--name-status","-z",base,"HEAD","--","docs/known-gaps.md","docs/known-gaps");if(d.status!==0)process.exit(2);if(d.stdout!=="A\0"+p+"\0")process.exit(1);const s=git("show","HEAD:"+p);if(s.status!==0)process.exit(2);process.exitCode=Number(!(/^# \S.*\n/.test(s.stdout)&&["arch/v3/rule-ids.json","arch/v3/stoppers.md","S0-1b-G"].every(w=>s.stdout.includes(w))))' "$BASE"`
   expected: exit 0
   fails when: 最初の push のあとの commit で、足した file から S0-1b-G の名指しを消す、または known gap の file をもう 1 つ足す(どちらも PR の最後の head で exit 1 だった)。最初の push のあとの commit で、`docs/known-gaps.md` に番号つきの項目を足す、または足した file の 1 行目を `## ` で始める(どちらも PR の最後の head で exit 1 だった)。
   when: on the PR

## 10. Left to the implementer

- `docs/known-gaps/rule-ids-unread.md` の題(1 行目の `# ` のあとの文)と文面。path は項目 4 のとおりで、変えない。
- implementer がこの unit の作業で測った、`arch/v3/rule-ids.json` についての限りは、同じ 1 file の中に足してよい。known gap の file をもう 1 つ足さず、`docs/known-gaps.md` は変えない。

## 11. Not in this unit

- `arch stoppers` と、stopper の判定に使う部分の表を足すこと。S0-1b-G が行う。
- code、test、検査、plant、`arch` の command、`tools/checks.table.ts` の行を足すこと。
- 設計の記録の stopper の一覧の文書を取り込むこと。
- `arch/v3/rule-ids.json` の値か `rule` の文を直すこと。id を足すこと。
- `arch/v3/design-files.sha256` を機械で確かめる検査を足すこと。
- `arch/v3/work-units.json` の行の行数を直すこと。
- `docs/known-gaps.md` を変えること(番号つきの項目を足すことを含む)。`docs/known-gaps/` に、項目 4 が名指す 1 file のほかの file を足すこと、すでにある file を変えること。

## 12. Stops

- 項目 7 の事実が変わった、または確かめられないときは planner に報告し、strategist の判断を待つ。
- 手元の given の SHA-256 が、引き渡しの報告の値と違うときは、当てずに止まり planner に報告する。
- given の file の変更が要る(reviewer が値か `rule` の文の直しを求めるときを含む)ときは、自分で直さずに止まり planner に報告する。
- 関門か CI が、code も test も足さないこの PR を赤にするときは、関門も範囲も変えずに止まり planner に報告する。
- 項目 4 の範囲外の変更が要る、または test と規則が矛盾して見えるときは、test も仕様も変えずに止まり planner に報告する。
- 項目 8 を実行できないときは完了扱いにせず planner に報告する。
