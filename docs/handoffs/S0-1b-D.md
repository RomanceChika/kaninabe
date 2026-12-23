# Brief S0-1b-D: v3 の木の lint を、CI の job `v3-tree` と local pass が回す

Version 3.

Cast: default

Started: 2026-12-23T21:19Z

Kind: stopper

## 1. Goal

- `.github/workflows/ci.yml` の job `v3-tree` は、step `npm run v3:typecheck` のすぐ後に、step `npm run v3:lint` を 1 つ持つ。`ci.yml` の変更は、この 1 行を足すことだけである(event、required check の名前、`permissions`、secret の参照、job の数、既存の step は変わらない)。
- その step は、`fail` の設定で赤になる入力を 1 つ持つ木で失敗し、その入力の path を出力が名指す。赤にならない入力を足した木と、手を加えない木では成功する。赤になる入力は、複雑度 11 の関数と、型の注釈が `boolean` の引数の 2 つで確かめる。
- local pass の表(`tools/gate/src/local-pass/rows.ts` の `ROWS`)は、行 `typecheck` のすぐ後に、id が `lint` で command が `npm run v3:lint` の行を 1 つ持つ。`gate local-pass run` は、lint が赤の head に local の記録を残さない。
- `tests/pr-gate/v3-lint-step.test.mjs` は、実物の `ci.yml` の job `v3-tree` から lint の step を取り出し、その `run` の文を木の写しの根で実際に回して、2 点目のことを別々の case で確かめる。step が無いとき、step の `run` の文が失敗を成功に変えるとき(`|| true` など)は、この test が赤になる。step の `continue-on-error` と `if` は、この test ではなく `tests/pr-gate/workflow-guard.test.mjs` が見る。
- `tools/gate/src/local-pass/__tests__/list.test.ts` は、表の id と command の並びに行 `lint` を持ち、job から lint の step を除いた workflow と、2 つ持つ workflow を赤にする。`tests/pr-gate/workflow-guard.test.mjs` は、job `v3-tree` の step の表に lint の step を持つ。
- `docs/known-gaps.md` の項目 109 の最初の行は、job `v3-tree` と local pass が lint を回すこと、commit の hook の行は回さないこと、job `v3-tree` 自体は required check ではないこと、手を加えない木の lint が赤なら `tests/pr-gate/v3-lint-step.test.mjs` を通じて required check の `checks` が赤になることを言う。項目 109 のほかの行と、ほかの項目は変わらない。
- `docs/rules/process/common/development-flow.md` の「push の前の local の検査。」の行は、local pass の list に lint を挙げる。この文書のほかの行は変わらない。
- `tools/outside.table.ts` の行 `v3:lint` の `when` は `ci` と `hand` である。
- `tools/README.md` は、表から `arch sync` が書いたものと同じである。
- `arch/v3/work-units.json` の行 `S0-1b-D` の `code`、`tests`、`docs` は、この PR の差分から数えた数である。表のほかの値は変わらない。

## 2. Base

- dev: d76c6df127d589ee6e60ff1ce6586674d18e60be
- needs: none

## 3. Read

- docs/rules/process/common/standards/brief-writing.md
- docs/rules/process/common/development-flow.md
- docs/rules/process/common/standards/review-viewpoints.md
- docs/rules/process/common/standards/ai-tool-config.md
- docs/rules/process/common/standards/push-and-merge.md
- docs/rules/process/common/standards/test-structure.md
- docs/rules/process/common/tooling/standards/tool-interface.md
- docs/rules/meta/playbooks/rule-update.md
- .github/workflows/ci.yml
- tests/pr-gate/workflow-guard.test.mjs
- tests/pr-gate/privileged-workflows.test.mjs
- scripts/required-contexts.tsv
- scripts/privileged-workflows.tsv
- tools/gate/src/local-pass/rows.ts
- tools/gate/src/local-pass/__tests__/list.test.ts
- tools/quiet/src/rows.table.ts
- tools/lint-limits.table.ts
- tools/arch/src/eslint.config.mjs
- tools/outside.table.ts
- arch/v3/work-units.json
- docs/known-gaps.md
- given: none

## 4. Scope

- may change: none
- must not change: none
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/S0-1b-D.md | add | この brief |
| records/S0-1b-D.json | add | review の記録 |
| .github/workflows/ci.yml | edit | job `v3-tree` に step `npm run v3:lint` を 1 行足す。場所は step `npm run v3:typecheck` のすぐ後 |
| tools/gate/src/local-pass/rows.ts | edit | 表 `ROWS` に行 `lint` を足す。場所は行 `typecheck` のすぐ後 |
| tools/gate/src/local-pass/__tests__/list.test.ts | edit | 表の id と command の並びを固定し、job の step を表に閉じている test。行を足すと期待値が要る |
| tests/pr-gate/workflow-guard.test.mjs | edit | 実物の `ci.yml` の job と step を固定している test。step を足すと、step の表の行が要る |
| tests/pr-gate/v3-lint-step.test.mjs | add | 実物の `ci.yml` の lint の step を、木の写しで実際に回す test。`npm run test:bin` が回す |
| docs/known-gaps.md | edit | 項目 109 の最初の行だけ。この unit が閉じる文を直す |
| docs/rules/process/common/development-flow.md | edit | 「push の前の local の検査。」の行だけ。local pass の list を挙げている |
| tools/outside.table.ts | edit | 行 `v3:lint` の `when` だけ |
| tools/README.md | edit | `arch sync` が書く file。上の表の変更で変わる |
| arch/v3/work-units.json | edit | 行 `S0-1b-D` の `code`、`tests`、`docs` の値だけ |

## 6. Procedure

- 変更を実装する
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ
- ルール文書を直す

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base の完全な id と一致する。
  measured: d76c6df127d589ee6e60ff1ce6586674d18e60be。S0-1b-L(PR 274)の merge の commit である。
- command: `node --version`
  expected: Node 24 系である。
  measured: v24.24.0。
- command: `git --version`
  expected: git の版が分かる。項目 8 の git の command は、この版で測った。
  measured: git version 2.43.0。
- command: `node -e 'for(const n of ["eslint","typescript-eslint"])console.log(n,require("./node_modules/"+n+"/package.json").version)'`
  expected: `npm ci` のあとで、lockfile が解決している eslint と typescript-eslint の版が分かる。
  measured: eslint 9.39.5、typescript-eslint 8.70.1。
- command: `npm run v3:lint`
  expected: exit 0
  measured: exit 0。base の木に、`fail` の設定の違反は 0 件である(quiet の行は `v3:lint: ok` と出す)。この unit が直す違反は無い。
- command: `sh -c 'git grep -n "v3:lint" -- .github .githooks tests tools/gate/src tools/checks.table.ts; test $? -eq 1'`
  expected: exit 0
  measured: exit 0。workflow、hook、`tests/` の test、gate の表(local pass と commit の hook)、検査の一覧のどれも `v3:lint` を名指さない。lint の step を回す test も無い。
- command: `git grep -n -E 'run: npm run v3:(typecheck|test)$' -- .github/workflows/ci.yml`
  expected: job `v3-tree` の step `npm run v3:typecheck` と step `npm run v3:test` が、隣り合う 2 行である。
  measured: 2 行(346 行目と 347 行目)。
- command: `git grep -n -E 'no row and no fixed step explains|in the order of the brief' -- tools/gate/src/local-pass/__tests__/list.test.ts`
  expected: list.test.ts は、job `v3-tree` の step を、決まった step と local pass の表の command に閉じていて、表の id と command の並びを固定している。
  measured: 2 行(26 行目と 44 行目)。表の行のうち `frozen` と `scripts` のほかの行は、command が job の step にちょうど 1 つ要る。
- command: `git grep -n -F '["npm run v3:typecheck", null, null, null]' -- tests/pr-gate/workflow-guard.test.mjs`
  expected: workflow-guard.test.mjs は、job `v3-tree` の step を、表で固定している。
  measured: 1 行(804 行目)。
- command: `git grep -n -E '^(gate|secrets|checks|db)[[:space:]]|needs: \[plan, framework|run: npm run test:bin' -- scripts/required-contexts.tsv .github/workflows/ci.yml`
  expected: required check は `gate`、`secrets`、`checks`、`db` の 4 つで、job `checks` は job `v3-tree` を待たない。`tests/` の下の `.test.mjs` は `npm run test:bin` が回し、それを job `bin` が回し、job `checks` が `bin` を待つ。
  measured: 6 行(`scripts/required-contexts.tsv` の 4 行目から 7 行目、`ci.yml` の 210 行目と 290 行目)。workflow-guard.test.mjs と、足す test が緑であることは required check の `checks` が判定するので、項目 8 には載せない。job `v3-tree` 自体は required check ではなく、その job の赤だけでは merge は止まらない。ただし、足す test は `npm run test:bin`、job `bin`、`checks` の順で回り、手を加えない木の写しで lint の step を回すので、木の lint が赤なら、この test を通じて `checks` が赤になる。
- command: `git grep -n -E '^\.github/workflows/' -- scripts/privileged-workflows.tsv`
  expected: 特権の event の workflow の表に `ci.yml` は無い。`ci.yml` の event は `push`、`pull_request`、`schedule` で、どれも特権の event ではない。
  measured: 2 行(`pr-gate.yml` と `tag.yml`)。
- command: `git grep -n -E 'typecheck、test、arch|v3:lint' -- docs/rules docs/known-gaps.md AGENTS.md README.md tools/outside.table.ts tools/README.md tools/quiet/src/rows.table.ts package.json`
  expected: lint をどこが回すかを述べる文と、local pass の list を挙げる文の全部が分かる。この unit が直すのは、`docs/known-gaps.md`、development-flow.md、`tools/outside.table.ts`、`tools/README.md` の 4 行である。
  measured: 6 行。`docs/known-gaps.md` の 129 行目(項目 109)、development-flow.md の 144 行目、`package.json` の 41 行目、`tools/README.md` の 127 行目、`tools/outside.table.ts` の 276 行目、`tools/quiet/src/rows.table.ts` の 26 行目。`package.json` と quiet の行は変えない。
- command: `git grep -n -F 'No workflow, no row of the local pass and no row of the commit hook runs it (S0-1b-D).' -- docs/known-gaps.md`
  expected: 項目 109 の最初の行が、lint を回す関門が無いことを、この unit の名前を付けて言っている。
  measured: 1 行(129 行目)。
- command: `node --input-type=module -e 'import {readFileSync} from "node:fs";import assert from "node:assert/strict";const n=readFileSync("docs/known-gaps.md","utf8").split("\n").map((l)=>/^([0-9]+)\. /.exec(l)?.[1]).filter(Boolean).map(Number);assert.ok(n.length>0);console.log(n.length,Math.max(...n))'`
  expected: `docs/known-gaps.md` の割り当て済みの番号の数と、最後の番号が分かる。この unit は番号を足さない。
  measured: 109 個で、最後は 110。
- command: `git grep -n -F '"id":"S0-1b-D"' -- arch/v3/work-units.json`
  expected: unit の表に行 `S0-1b-D` が 1 つある。
  measured: 1 行(11 行目)。`code`、`tests`、`docs` は 0 で、`place` は `.github` である。
- command: `git ls-files docs/handoffs/S0-1b-D.md records/S0-1b-D.json tests/pr-gate/v3-lint-step.test.mjs`
  expected: no output
  measured: 出力なし。足す 3 つの file は base に無い。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";import assert from "node:assert/strict";const read=(p)=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map((l)=>l.split("\t")[0]);assert.ok(g.length>0);const want={"docs/handoffs/S0-1b-D.md":"brief basis allowed -","records/S0-1b-D.json":"record generated allowed -",".github/workflows/ci.yml":"stopper implementation allowed config","tools/gate/src/local-pass/rows.ts":"stopper implementation allowed -","tools/gate/src/local-pass/__tests__/list.test.ts":"stopper basis allowed -","tests/pr-gate/workflow-guard.test.mjs":"stopper basis allowed -","tests/pr-gate/v3-lint-step.test.mjs":"stopper basis allowed -","docs/known-gaps.md":"stopper basis allowed -","docs/rules/process/common/development-flow.md":"rules-doc basis allowed config","tools/outside.table.ts":"stopper basis allowed -","tools/README.md":"stopper basis allowed -","arch/v3/work-units.json":"design basis allowed -"};assert.deepEqual(Object.fromEntries(Object.keys(want).map((p)=>[p,[classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some((x)=>globMatches(x,p))?"allowed":"frozen",g.some((x)=>globMatches(x,p))?"config":"-"].join(" ")])),want)'`
  expected: exit 0
  measured: exit 0。12 件の class は command の中の表のとおりで、どれも凍結の許可の中にある。implementation は `ci.yml` と `tools/gate/src/local-pass/rows.ts` の 2 件である。`ci.yml` と development-flow.md は AI tool 設定の対象である。

## 8. Done when

`$BASE` は実際の base、`$TIP` は、条件 12 では PR の最後の head、ほかの条件では push する head の完全な commit id である。どの条件も、`$TIP` を checkout した clean な作業木の根で、`npm ci` を済ませたあとに回す。取得か実行の失敗は、合格の exit 0 とも不合格の exit 1 とも別の exit 2 になる(条件 9 は `arch check` の終了コードで、実行できないときは 2 である)。条件 3 と 4 は、`$TIP` の木の写し(一時の directory。作業木は変えない。写しは `.git` を持たず、根の `node_modules` を link で持つ)を作る。条件 3 は、写しの `ci.yml` の job `v3-tree` から、`- run: ` で始まり文字列 `lint` を持つ step を取り出し、その `run` の文を写しの根で `sh -e` で 4 回回す(手を加えない写し、複雑度 10 の関数の file を 1 つ足した写し、複雑度 11 の関数の file を 1 つ足した写し、型の注釈が `boolean` の引数を持つ file を 1 つ足した写し)。合格は、順に、成功、成功、失敗して足した path を出力が名指す、同じ、のときだけで、標準エラーにその 4 つの結果を出す。sh を起動できない、signal で終わる、終了コードが 126 以上、のどれかは exit 2 である。条件 4 は、写しの `ci.yml` に手を加えて、写しの根で `node --test tests/pr-gate/v3-lint-step.test.mjs` を回す。手を加えない写しでこの test が通らないとき、lint の step の行が `ci.yml` に 1 つでないときは exit 2 である(それは required check と条件 1 が判定する)。条件 4 は、足す test が、型の注釈が `boolean` の引数の case と、複雑度 10 の関数が成功する case を持つかを判定しない。この 2 つの case が test にあることは、`full` の review が読む。条件 1、6、7、10 が exit 2 になるのは、git の取得の失敗、読む file か行が `$BASE` か `$TIP` に無いこと、JSON として読めないことである。条件 5 の合格は、vitest が signal なしに終了コード 0 で終わり、かつ結果の file で対象の test が全部成功しているときだけである。条件 5 が exit 2 になるのは、vitest を起動できない、vitest が signal で終わる、結果の file を読めない、test が 1 つも回らない、のどれかである。結果の file で全部の test が成功していても、vitest の終了コードが 0 でなければ exit 1 である。条件 11 と 12 が exit 2 になるのは、git の取得、`brief-scope.ts` の読み込み、判定の途中の例外である。測った所要は、条件 3 が約 15 秒、条件 4 が約 30 秒である。

1. command: `node --input-type=module -e 'import {execFileSync as x} from "node:child_process";let code=2;try{const [base,tip]=process.argv.slice(1),f=".github/workflows/ci.yml",o={encoding:"utf8",stdio:["ignore","pipe","ignore"]};x("git",["cat-file","-e",tip+":"+f],o);const d=x("git",["diff","--no-renames","-U1",base,tip,"--",f],o).split("\n").filter(function(l){return /^[-+ ]/.test(l)&&!/^(---|\+\+\+) [ab]\//.test(l)});code=d.join("\n")===["       - run: npm run v3:typecheck","+      - run: npm run v3:lint","       - run: npm run v3:test"].join("\n")?0:1}catch{}process.exit(code)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: step を足さない。または、step を job の終わりに足す。または、step に `continue-on-error: true` か `if` の行を付ける。または、`ci.yml` のほかの行を 1 つでも変える。
   when: before the push
2. command: `node --input-type=module -e 'let code=2;try{const {ROWS}=await import("./tools/gate/src/local-pass/rows.ts"),ids=ROWS.map(function(r){return r.id}),i=ids.indexOf("lint");code=ids.filter(function(n){return n==="lint"}).length===1&&ids[i-1]==="typecheck"&&ROWS[i].argv.join(" ")==="npm run v3:lint"&&ROWS.filter(function(r){return r.argv.join(" ").includes("lint")}).length===1?0:1}catch{}process.exit(code)'`
   expected: exit 0
   fails when: 表に行を足さない。または、行を表の終わりに足す。または、行の command を `npx eslint` で始まる別の command にする。
   when: before the push
3. command: `node --input-type=module -e 'import {execFileSync as x,spawnSync as sp} from "node:child_process";import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,symlinkSync} from "node:fs";import {tmpdir} from "node:os";import {join,resolve} from "node:path";const tip=process.argv[1],tmp=mkdtempSync(join(tmpdir(),"s01bd-"));let code=2;try{const d=join(tmp,"tree");mkdirSync(d);x("git",["archive","-o",join(tmp,"t.tar"),tip],{stdio:"ignore"});x("tar",["-xf",join(tmp,"t.tar"),"-C",d]);symlinkSync(resolve("node_modules"),join(d,"node_modules"));const L=readFileSync(join(d,".github/workflows/ci.yml"),"utf8").split("\n"),a=L.indexOf("  v3-tree:");if(a<0)throw 0;let b=L.findIndex(function(l,i){return i>a&&/^  [^ #]/.test(l)});if(b<0)b=L.length;const S=L.slice(a,b).filter(function(l){return l.startsWith("      - run: ")&&l.includes("lint")}).map(function(l){return l.slice(13)}),run=function(){const r=sp("sh",["-e","-c",S[0]],{cwd:d,encoding:"utf8"});if(r.error||r.status===null||r.status>125)throw 0;return r},plant=function(p,text){writeFileSync(join(d,p),text);const r=run();rmSync(join(d,p));return r.status===0?"green":(r.stdout+r.stderr).includes(p)?"red":"unnamed"},fn=function(n){return "export const f = (x: number): number => {\n"+Array.from({length:n},function(_,i){return "  if (x === "+i+") return "+i+";"}).join("\n")+"\n  return -1;\n};\n"};if(S.length!==1)code=1;else{const got=[run().status===0?"green":"red",plant("tools/s01bd-plant.ts",fn(9)),plant("tools/s01bd-plant.ts",fn(10)),plant("packages/s01bd-plant.ts","export const f = (on: boolean): number => (on ? 1 : 0);\n")].join(" ");console.error(got);code=got==="green green red red"?0:1}}catch{}finally{rmSync(tmp,{recursive:true,force:true})}process.exit(code)' "$TIP"`
   expected: exit 0
   fails when: step を足さない。または、step の `run` を `npm run v3:lint || true` にする(赤の入力で失敗しない)。または、step の `run` を、cautions の設定を読む command にする(赤の入力で失敗しない)。または、`fail` の設定の違反を 1 つ持つ file を木に足す(手を加えない写しが失敗する)。
   when: before the push
4. command: `node --input-type=module -e 'import {execFileSync as x,spawnSync as sp} from "node:child_process";import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,symlinkSync} from "node:fs";import {tmpdir} from "node:os";import {join,resolve} from "node:path";const tip=process.argv[1],tmp=mkdtempSync(join(tmpdir(),"s01bd-"));let code=2;try{const d=join(tmp,"tree"),w=join(d,".github/workflows/ci.yml"),s="      - run: npm run v3:lint\n";mkdirSync(d);x("git",["archive","-o",join(tmp,"t.tar"),tip],{stdio:"ignore"});x("tar",["-xf",join(tmp,"t.tar"),"-C",d]);symlinkSync(resolve("node_modules"),join(d,"node_modules"));const real=readFileSync(w,"utf8"),ok=function(){const r=sp(process.execPath,["--test","tests/pr-gate/v3-lint-step.test.mjs"],{cwd:d,stdio:"ignore"});if(r.error||r.status===null||r.status>1)throw 0;return r.status===0};if(real.split(s).length!==2||!ok())throw 0;const missed=[];for(const [name,to] of [["always-green","      - run: npm run v3:lint || true\n"],["dropped",""]]){writeFileSync(w,real.replace(s,to));if(ok())missed.push(name)}console.error(missed.join(","));code=missed.length===0?0:1}catch{}finally{rmSync(tmp,{recursive:true,force:true})}process.exit(code)' "$TIP"`
   expected: exit 0
   fails when: 足す test が、step の `run` の文を `ci.yml` から読まずに、`npm run v3:lint` を自分で書いて回す。または、足す test が、手を加えない木で成功することだけを確かめ、赤の入力を回さない。偽の `ci.yml` は 2 種類で、どちらでも test が赤になるときだけ合格である: lint の step の `run` を `npm run v3:lint || true` にする、lint の step の行を消す。
   when: before the push
5. command: `node --input-type=module -e 'import {spawnSync} from "node:child_process";import {mkdtempSync,readFileSync,rmSync} from "node:fs";import {tmpdir} from "node:os";import {join} from "node:path";const t=mkdtempSync(join(tmpdir(),"s01bd-"));let code=2;try{const o=join(t,"o.json");const r=spawnSync("npx",["vitest","run","-c","vitest.v3.config.mts","--reporter=json","--outputFile="+o,"tools/gate/src/local-pass/__tests__/list.test.ts"],{stdio:"ignore"});if(r.error||r.signal||r.status===null||r.status>125)throw 0;const j=JSON.parse(readFileSync(o,"utf8"));if(j.numTotalTests>0)code=r.status===0&&j.numFailedTests===0&&j.numPassedTests===j.numTotalTests&&j.testResults.some(function(f){return f.assertionResults.some(function(c){return c.title==="the command npm run v3:lint removed fails"})})?0:1}catch{}finally{rmSync(t,{recursive:true,force:true})}process.exit(code)'`
   expected: exit 0
   fails when: `ci.yml` に step を足し、表に行を足さない。または、表に行を足し、list.test.ts の id と command の並びの期待値を直さない。または、list.test.ts の、command を 1 つずつ除く case の list に `npm run v3:lint` を足さない。または、list.test.ts が、case の外で、捕まえない error を起こす(case は全部成功し、vitest は終了コード 1 で終わる)。
   when: before the push
6. command: `node --input-type=module -e 'import {execFileSync as x} from "node:child_process";let code=2;try{const [base,tip]=process.argv.slice(1),f="docs/known-gaps.md",o={encoding:"utf8",stdio:["ignore","pipe","ignore"]},was=x("git",["show",base+":"+f],o).split("\n"),now=x("git",["show",tip+":"+f],o).split("\n"),i=was.findIndex(function(l){return l.startsWith("109. ")});if(i<0)throw 0;const rest=was.length===now.length&&was.every(function(l,k){return k===i||l===now[k]}),l=now[i]??"";code=rest&&l.startsWith("109. ")&&!l.includes("No workflow")&&!l.includes("not yet run by a gate")&&["v3-tree","local pass","commit hook","required check","\u0060checks\u0060","tests/pr-gate/v3-lint-step.test.mjs","eslint-suppressions.json"].every(function(w){return l.includes(w)})?0:1}catch{}process.exit(code)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: 項目 109 を直さない。または、job `v3-tree` は required check ではないとだけ書き、`tests/pr-gate/v3-lint-step.test.mjs` を通じて `checks` が赤になることを書かない。または、項目 109 の最初の行から、追跡しない `eslint-suppressions.json` の文を消す。または、項目 109 の cautions の行を消す。または、項目を 1 つ足す。
   when: before the push
7. command: `node --input-type=module -e 'import {execFileSync as x} from "node:child_process";let code=2;try{const [base,tip]=process.argv.slice(1),f="docs/rules/process/common/development-flow.md",o={encoding:"utf8",stdio:["ignore","pipe","ignore"]},was=x("git",["show",base+":"+f],o).split("\n"),now=x("git",["show",tip+":"+f],o).split("\n"),h="- **push の前の local の検査。**",i=was.findIndex(function(l){return l.startsWith(h)});if(i<0)throw 0;const rest=was.length===now.length&&was.every(function(l,k){return k===i||l===now[k]}),l=now[i]??"";code=rest&&l.startsWith(h)&&l.includes("typecheck")&&l.includes("lint")?0:1}catch{}process.exit(code)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: development-flow.md を直さない。または、「push の前の local の検査。」のほかの行を変える。
   when: before the push
8. command: `node --input-type=module -e 'let code=2;try{const {outside}=await import("./tools/outside.table.ts"),r=outside.filter(function(t){return t.name==="v3:lint"});code=r.length===1&&[...r[0].when].sort().join(",")==="ci,hand"?0:1}catch{}process.exit(code)'`
   expected: exit 0
   fails when: `tools/outside.table.ts` の行 `v3:lint` の `when` を `hand` だけのままにする。
   when: before the push
9. command: `node tools/arch/src/cli.ts check`
   expected: exit 0
   fails when: `tools/outside.table.ts` を直し、`arch sync` を回さない(`tools/README.md` が古い)。
   when: before the push
10. command: `node --input-type=module -e 'import {execFileSync as x} from "node:child_process";let code=2;try{const [base,tip]=process.argv.slice(1),f="arch/v3/work-units.json",o={encoding:"utf8",stdio:["ignore","pipe","ignore"]},rd=function(c){return JSON.parse(x("git",["show",c+":"+f],o))},id="S0-1b-D",K=["code","tests","docs"],row=function(t){const r=t.units.filter(function(u){return u.id===id});if(r.length!==1)throw 0;return r[0]},flat=function(t){return JSON.stringify(t,function(k,v){return v&&v.id===id?Object.fromEntries(Object.entries(v).filter(function(e){return !K.includes(e[0])})):v})},was=rd(base),now=rd(tip),n=row(now);row(was);code=flat(was)===flat(now)&&K.every(function(k){return Number.isInteger(n[k])&&n[k]>=0})&&n.code+n.tests>0?0:1}catch{}process.exit(code)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: 行 `S0-1b-D` の `code` と `tests` を 0 のままにする。または、行 `S0-1b-D` の `deps` か `place` を変える。または、ほかの行の値を変える。
   when: before the push
11. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";try{const {briefScope}=await import("./tools/gate/src/brief-scope.ts"),[base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8"}),p=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<p.length-1;i+=2)changes.push({status:p[i],path:p[i+1]});const e=briefScope({unit:"S0-1b-D",briefScope:{text:git("show",tip+":docs/handoffs/S0-1b-D.md"),changes}});for(const f of e)console.error(f.rule,f.path);process.exitCode=e.length===0?0:1}catch{process.exit(2)}' "$BASE" "$TIP"`
   expected: exit 0
   fails when: `tools/gate/src/pre-commit/rows.ts`、`scripts/required-contexts.tsv`、`tests/pr-gate/privileged-workflows.test.mjs`、`.github/workflows/pr-gate.yml` のどれかに変更を混ぜる。
   when: before the push
12. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";try{const {briefScope}=await import("./tools/gate/src/brief-scope.ts"),[base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8"}),p=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<p.length-1;i+=2)changes.push({status:p[i],path:p[i+1]});const e=briefScope({unit:"S0-1b-D",briefScope:{text:git("show",tip+":docs/handoffs/S0-1b-D.md"),changes}});for(const f of e)console.error(f.rule,f.path);process.exitCode=e.length===0?0:1}catch{process.exit(2)}' "$BASE" "$TIP"`
   expected: exit 0
   fails when: PR の最後の head の差分に、記録の file `records/S0-1b-D.json` が無い。
   when: on the PR

## 10. Left to the implementer

- 足す test の中身: 木の写しの作り方、足す file の名前と中身、case の題。ただし、test は、lint の step の `run` の文を実物の `ci.yml` の job `v3-tree` から読み(自分で command を書かない)、木の写し(一時の directory)の根でその文を回し、作業木を変えず、git の履歴にも index にも頼らない(項目 8 の条件 4 が test を回す写しは `.git` を持たない)。`node_modules` は、test の file の場所から見た根のものを使う。
- workflow-guard.test.mjs の、壊した `ci.yml` を並べる list に、lint の step の case(失敗を許す、step を消す、など)を足すか。足すときの題。
- list.test.ts の題の文。ただし、lint の step を除く case の題は、既存の題の形のまま `the command npm run v3:lint removed fails` になる(項目 8 の条件 5 が、この題の case が回ったことを見る)。
- `docs/known-gaps.md` の項目 109 の最初の行の文。ただし、行は 1 行のままで、項目 8 の条件 6 が見る語(`v3-tree`、`local pass`、`commit hook`、`required check`、backquote で挟んだ `checks`、`tests/pr-gate/v3-lint-step.test.mjs`、`eslint-suppressions.json`)を持つ。行は、job `v3-tree` 自体は required check ではないことと、手を加えない木の lint が赤ならその test を通じて `checks` が赤になることの両方を言い、lint の違反が merge を止めないとは読めない文にする。実測で分かった限りを、この行に足してよい。項目を足すこと、項目 109 のほかの行を変えることはしない。
- development-flow.md の「push の前の local の検査。」の行の、list の中での lint の書き方。
- `arch/v3/work-units.json` の行 `S0-1b-D` の `code`、`tests`、`docs` の値。この PR の差分の、足した行と消した行から数える。数え方を PR の本文に書く。

## 11. Not in this unit

- lint の違反を直すこと。測った base の違反は 0 件である(S0-1b-L の PR 274 が直した)。実際の base で `npm run v3:lint` が赤のときは、直さずに止まる(項目 12)。
- job `v3-tree` の step を触るほかの 2 つの unit との順を決めること。ST-112(Issue 233。frozen の step。ST-111 の PR 257 の merge の後)と、ST-118(Issue 254。夜間の赤の fixture の step)である。この unit と、その 2 つは、互いを待たない。先に merge された方が先で、後の方は、先の方が入った `dev` に base を取り直し、step の並びの衝突だけを解く。
- commit の hook の表(`tools/gate/src/pre-commit/rows.ts`)に lint の行を足すこと。
- job `v3-tree` を required check にすること、job `checks` に job `v3-tree` を待たせること(`scripts/required-contexts.tsv`、ruleset、`ci.yml` の `needs`)。lint の違反が `checks` を赤にするのは、足す test を通じてだけである。
- `ci.yml` の job `v3-tree` の上の comment(328 行目から 330 行目)に lint を足すこと。この comment は contract-change の step も挙げておらず、job の中身を網羅した list ではない。`ci.yml` の変更は、step の 1 行に固定する(項目 1、項目 8 の条件 1)。
- cautions の設定を回す script、cautions の list の保存、`tools/arch/src/lint/carry-run.json` の再実行、追跡しない `eslint-suppressions.json` を断ること、boolean の引数の行が見ない形。項目 109 のこれらの文は変えない。
- quiet の行 `v3:lint`、`package.json`、ESLint の設定、上限の表、`tools/gate/fixtures/` の変更。新しい workflow の file、新しい job、`pr-gate.yml` と `tag.yml` の変更。
- 指摘の台帳(`docs/rules/process/common/finding-ledger.md`)の書き込み。この unit は `.github/**` を変えるので、development-flow.md の「何から守るか」の決まり(`.github/**` を変える PR に、別の目的の変更を混ぜない)により、この PR に入れない。

## 12. Stops

- 項目 7 の事実が変わった、または確かめられないときは、planner に報告し、strategist の判断を待つ。実際の base で `npm run v3:lint` が exit 0 でないとき(測った base の後に新しい違反が `dev` に入った base)を含む。
- 項目 4 の範囲の外の変更が要る、既存の test の意味を保てない、または test と決まりが矛盾して見えるときは、test も決まりも変えずに止まり、planner に報告する。
- step が、secret、書き込みの権限、新しい event、`env`、`shell` のどれかを要るときは、足さずに止まり、planner に報告する。
- ST-112 か ST-118 が先に merge され、base を取り直したときに、step の並びのほかの衝突(同じ行の中身の食い違い)があるときは、自分で選ばずに止まり、planner に報告する。
