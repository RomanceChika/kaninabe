# Brief S0-1b-E: arch check-workflows が、追跡された workflow の file のうち、job か step に continue-on-error を持つものを名指す

Version 6.

Cast: default

Started: 2026-12-23T14:40Z

Kind: stopper

## 1. Goal

- `arch check-workflows` が arch の command に加わる。起動した場所(git の作業木の根)で追跡されている、`.github/workflows/` の下の、名前が `.yml` か `.yaml` で終わる全部の file を data として読み(実行しない)、job か step が key `continue-on-error` を持つ file を、1 つ残らず名指す。key の値は見ない(値が `false` でも名指す)。
- file を通すのは、その file の全部を読み切って、どの job にも、どの step にも、その key が無いと決められたときだけである。決められない file(追跡されているのに作業木に無い file、YAML として読めない file、検査が読める形の外の書き方を持つ file)は、通さずに名指す。
- 出力は stdout である。名指す file ごとに 1 行を出し、行は rule の名前、半角の空白 1 つ、作業木の根からの path で始まり、そのあとは行末か `:` である。rule の名前は、key を持つ file が `workflow-continue-on-error`、決められない file が `workflow-unreadable` である。最後の 1 行は要約で、file を名指す行ではない。名指す file が無ければ exit 0、あれば exit 1 である。
- `.github/workflows/` の下に、名前が `.yml` か `.yaml` で終わる追跡された file が 1 つも無いときは、exit 2 である(判定するものが無い場所で起動したことを、通ったことにしない)。
- この repository の実際の workflow の file では、exit 0 である。
- この検査は、いまの `scripts/check-workflows.mjs`(required check の名前と、特権の event の workflow の検査)とは別の検査として足す。その script を import も起動もせず、置き換えない。その script と、それを回す `pr-gate` と、`tests/pr-gate/` の test は変わらない。
- この unit が `tools/arch/src/` に足す、または直す `.ts` の file は、cyclomatic complexity が 10 を超える関数(`switch` は 1 回と数える)と、型の注釈が `boolean` である引数を持たない(S0-1b-C が木から除き、S0-1b-B が `fail` にする 2 つの上限である)。検査を無効にする comment も足さない。
- `tools/README.md` の一覧が `arch check-workflows` を載せる。
- `docs/known-gaps/check-workflows-continue-on-error-only.md`(known gap は 1 件 1 file で、名は小文字・数字・`-` の slug、1 行目は `# <題>`。merge の時点の `docs/known-gaps.md` の冒頭の決まりによる)が、次のことを持つ。番号は取らない。CI も local-pass も commit の hook も `arch check-workflows` を回さないこと。この検査が見るのは `continue-on-error` だけで、設計の記録が `check-workflows` に求めるほかのこと(検査を飛ばす flag が無いこと、`dev` と夜間の workflow が全部の検査を回すこと、`pr-gate` と PR の CI の形)は見ず、行 ST-17 の `check-workflows` はこの unit だけでは満たされないこと。名前の似た `scripts/check-workflows.mjs` と並んで在り、まとめるのは Stage 0 のあとであること。読むのは作業木の file だけで、`.github/workflows/` の外の file(workflow が呼ぶ action や、ほかの repository の workflow)と、`.github/workflows/` の下の、名前が `.yml` でも `.yaml` でも終わらない file は読まないこと。検査が `workflow-unreadable` にする書き方。

## 2. Base

- dev: aca5d8fa0023ceaf511d4f47b029aea93c9a62d4
- needs: S0-1b-A

## 3. Read

- docs/rules/process/common/standards/brief-writing.md
- docs/rules/process/common/development-flow.md
- docs/rules/process/common/standards/push-and-merge.md
- docs/rules/process/common/standards/test-structure.md
- docs/rules/process/common/standards/review-viewpoints.md
- docs/rules/process/common/tooling/standards/tool-interface.md
- docs/rules/architecture/system/common/ARCH-0002-sources-of-the-framework.md
- docs/rules/architecture/system/common/ARCH-0004-git-boundary.md
- docs/known-gaps.md
- docs/known-gaps/check-workflows-continue-on-error-only.md
- docs/handoffs/S0-1a.md
- tools/arch/src/main.ts
- tools/arch/src/commands.table.ts
- tools/arch/src/node-io.ts
- tools/arch/src/__tests__/main.test.ts
- tools/shared/src/commands.ts
- tools/git-boundaries.table.ts
- tools/README.md
- scripts/check-workflows.mjs
- .github/workflows/ci.yml
- .github/workflows/pr-gate.yml
- .github/workflows/tag.yml
- given: none

## 4. Scope

- may change: `tools/arch/src/`
- must not change: `tools/arch/src/cli.ts`, `tools/arch/src/node-io.ts`, `tools/arch/src/check.ts`, `tools/arch/src/git-boundary.ts`, `tools/arch/src/imports.ts`, `tools/arch/src/work-units.ts`, `tools/arch/src/sync.ts`, `tools/arch/src/readme.ts`, `tools/arch/src/tables.ts`, `tools/arch/src/edges.ts`, `tools/arch/src/finding.ts`, `tools/arch/src/tool-checks.ts`, `tools/arch/src/script-direct.ts`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/S0-1b-E.md | add | この brief |
| records/S0-1b-E.json | add | review の記録 |
| tools/arch/src/commands.table.ts | edit | arch の command の定義の表。`check-workflows` の行を 1 つ足す |
| tools/arch/src/main.ts | edit | 表の行ごとに handler を 1 つ持つ。行を足すと handler が要る |
| tools/README.md | edit | 表から `arch sync` が書く一覧 |
| docs/known-gaps/check-workflows-continue-on-error-only.md | add | この検査の限りを 1 件足す(1 件 1 file) |

## 6. Procedure

- 変更を実装する
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base の完全な id と一致する。
  measured: aca5d8fa0023ceaf511d4f47b029aea93c9a62d4。S0-2d-1(PR 240)の merge 後。
- command: `node --version`
  expected: Node 24 系である。
  measured: v24.24.0。
- command: `git --version`
  expected: git の版が分かる。項目 8 の条件 2 から 6 の `git init -q` と `git add -A`、条件 7 から 9 の `git diff` は、この版で測った。
  measured: git version 2.43.0。
- command: `node -e 'for(const n of ["eslint","typescript-eslint"])console.log(n,require("./node_modules/"+n+"/package.json").version)'`
  expected: `npm ci` のあとで、lockfile が解決している eslint と typescript-eslint の版が分かる。項目 8 の条件 7 は、この版で回す。
  measured: eslint 9.39.5、typescript-eslint 8.70.1。
- command: `out="$(git ls-files -- docs/handoffs/S0-1b-E.md records/S0-1b-E.json)" && test -z "$out"`
  expected: exit 0
  measured: exit 0。足す先(brief、記録)に、追跡されている file が無い。一覧の取得が失敗すれば exit 0 にならない。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";import assert from "node:assert/strict";const read=(p)=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map((l)=>l.split("\t")[0]);assert.ok(g.length>0);const got=Object.fromEntries(process.argv.slice(1).map((p)=>[p,[classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some((x)=>globMatches(x,p))?"allowed":"frozen",g.some((x)=>globMatches(x,p))?"config":"-"].join(" ")]));assert.deepEqual(got,{"docs/handoffs/S0-1b-E.md":"brief basis allowed -","records/S0-1b-E.json":"record generated allowed -","tools/arch/src/commands.table.ts":"stopper basis allowed -","tools/arch/src/main.ts":"stopper implementation allowed -","tools/arch/src/workflows.ts":"stopper implementation allowed -","tools/arch/src/__tests__/workflows.test.ts":"stopper basis allowed -","tools/arch/src/__tests__/workflows/plant.yml":"stopper basis allowed -","tools/README.md":"stopper basis allowed -","docs/known-gaps.md":"stopper basis allowed -","docs/known-gaps/check-workflows-continue-on-error-only.md":"stopper basis allowed -"})' docs/handoffs/S0-1b-E.md records/S0-1b-E.json tools/arch/src/commands.table.ts tools/arch/src/main.ts tools/arch/src/workflows.ts tools/arch/src/__tests__/workflows.test.ts tools/arch/src/__tests__/workflows/plant.yml tools/README.md docs/known-gaps.md docs/known-gaps/check-workflows-continue-on-error-only.md`
  expected: exit 0
  measured: exit 0。brief は brief/basis、記録は record/generated。`commands.table.ts`、`__tests__/` の下の test と fixture、`tools/README.md`、`docs/known-gaps.md`、新しく足す `docs/known-gaps/check-workflows-continue-on-error-only.md`(base に在るのは前者だけ。分類は path の形から決まる)は stopper/basis。`main.ts` と、`tools/arch/src/` に足す実装の file は stopper/implementation。10 件とも凍結の許可の中で、AI tool 設定の対象でない(`workflows.ts`、`workflows.test.ts`、`workflows/plant.yml` は、class を測るための仮の名前で、名前は項目 10 が任せる)。kind は stopper である。
- command: `git ls-files -- .github/workflows`
  expected: 追跡されている workflow の file の一覧が分かる。項目 1 の「実際の workflow の file では exit 0」は、この一覧の全部について言う。
  measured: `.github/workflows/ci.yml`、`.github/workflows/pr-gate.yml`、`.github/workflows/tag.yml` の 3 つ。
- command: `out="$(git grep -n -e continue-on-error -- .github; test $? -le 1)" && test -z "$out"`
  expected: exit 0
  measured: exit 0。`.github/` の下の追跡された file に、語 `continue-on-error` が 1 つも無い(comment にも無い)。検索が失敗したときは exit 0 にならない。
- command: `git ls-files --error-unmatch tools/README.md tools/checks.table.ts tools/outside.table.ts docs/rules >/dev/null && out="$(git grep -n -i -e continue-on-error -- tools/README.md tools/checks.table.ts tools/outside.table.ts docs/rules; test $? -le 1)" && test -z "$out"`
  expected: exit 0
  measured: exit 0。3 つの file と `docs/rules` が追跡されていて、tool の一覧、検査の一覧、ルール文書に、`continue-on-error` を見る tool や検査の記述が無い。
- command: `git grep -l -e continue-on-error -- tests scripts tools legacy framework bin .githooks templates`
  expected: 語 `continue-on-error` を持つ、検査と test の file の一覧が分かる。
  measured: `tests/pr-gate/product-template.test.mjs`、`tests/pr-gate/wiring.test.mjs`、`tests/pr-gate/workflow-guard.test.mjs` の 3 つ。どれも、名指した workflow の file(`ci.yml`、`pr-gate.yml`、product の template)の形を固定する test で、追跡された全部の workflow の file を回る検査ではない。`scripts/check-workflows.mjs` は、この語を持たない。
- command: `node tools/arch/src/cli.ts check-workflows`
  expected: exit 2
  measured: exit 2。usage の 4 行が出る。command `check-workflows` は、まだ無い。
- command: `node --input-type=module -e 'import {commands} from "./tools/arch/src/commands.table.ts";console.log(commands.map((c)=>c.name).join(" "))'`
  expected: arch の command の名前の一覧が分かる。この unit は行を 1 つ足し、ほかの行を変えない。
  measured: `check sync frozen work-units`。
- command: `node --input-type=module -e 'import {createRequire} from "node:module";import assert from "node:assert/strict";const r=createRequire(process.cwd()+"/"),d=(p)=>Object.keys({...r(p).dependencies,...r(p).devDependencies}).filter((n)=>/yaml/i.test(n));assert.deepEqual([d("./tools/package.json"),d("./package.json")],[[],[]])'`
  expected: exit 0
  measured: exit 0。`tools/package.json` と根の `package.json` は、YAML を読む依存を持たない。項目 11 は、依存を足さないことを前提にする。
- command: `git grep -n -e schedule: -e cron: -- .github/workflows`
  expected: 夜間の実行を持つ workflow の file と行が分かる。項目 11 は、夜間の実行がすでに在ることを前提にする。
  measured: `.github/workflows/ci.yml` の 10 行目(`schedule:`)と 11 行目(`cron:`)の 2 行。夜間の実行は `ci.yml` が持つ。夜間だけの workflow の file は無い。
- command: `out="$(git ls-files -- tools/select)" && test -z "$out"`
  expected: exit 0
  measured: exit 0。`tools/select` の下に、追跡されている file が無い。一覧の取得が失敗すれば exit 0 にならない。
- command: `node -e 'const r=require("./arch/v3/work-units.json");console.log(JSON.stringify(r.units.find((u)=>u.id==="S0-1b-E").deps))'`
  expected: 表の行 S0-1b-E の `deps` が分かる。項目 2 の `needs` と違っていても、この unit は表を直さない(項目 11)。
  measured: `["S0-1a"]`。
- command: `node --input-type=module -e 'import {readFileSync} from "node:fs";import assert from "node:assert/strict";const n=readFileSync("docs/known-gaps.md","utf8").split("\n").map((l)=>/^([0-9]+)\. /.exec(l)?.[1]).filter(Boolean).map(Number);assert.ok(n.length>0);console.log(n.length,Math.max(...n))'`
  expected: `docs/known-gaps.md` の割り当て済みの番号の数と、最後の番号が分かる。
  measured: 105 個で、最後は 106。
- command: `node node_modules/vitest/vitest.mjs run --config vitest.v3.config.mts tools/arch/`
  expected: exit 0
  measured: exit 0。11 file、296 passed。

## 8. Done when

`$BASE` は実際の base、`$TIP` は、条件 9 では PR の最後の head、ほかの条件では push する head の完全な commit id である。条件 1 から 7 は、`$TIP` を checkout した clean な作業木の根で回す。条件 2 から 6 は、一時の folder に `git init` した作業木を作り、workflow の file を置いて追跡させ、その根で `arch check-workflows` を起動する。条件 2 と 3 と 5 は、終了コードと、stdout の最後の 1 行(要約)を除いた行の、rule と path の組の全部を、期待と比べる。条件 4 は、同じ行を、rule が 2 つのどちらであるかを問わずに、path の全部で比べる(どちらの rule で名指すかは、項目 10 が任せる)。条件 6 は、終了コードと、stdout に、2 つの rule の名前のどちらかと半角の空白で始まる行が無いことだけを比べる(exit 2 のときの出力の文は、項目 10 が任せる)。条件 2 から 9 は、取得か実行に失敗したとき(一時の作業木を作れない、command を起動できない、git か lint が動かない、brief を読めない)は exit 2 で終わり、期待と違うときは exit 1 で終わる。条件 1 は検査そのものの起動で、exit 1 は名指す file があること、exit 2 は判定できなかったことである。

1. command: `node tools/arch/src/cli.ts check-workflows`
   expected: exit 0
   fails when: command の行と handler を足さない(base では exit 2)。`.github/workflows/ci.yml` の step に `continue-on-error` を足す(exit 1)。
   when: before the push
2. command: `node --input-type=module -e 'import {spawnSync} from "node:child_process";import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";import {tmpdir} from "node:os";import path from "node:path";const stop=(x)=>{console.error(String(x));process.exit(2)},cli=path.resolve("tools/arch/src/cli.ts"),dir=".github/workflows/",repo=(files,gone=[])=>{try{const d=mkdtempSync(path.join(tmpdir(),"wf-"));process.on("exit",()=>rmSync(d,{recursive:true,force:true}));for(const [p,t] of Object.entries(files)){mkdirSync(path.dirname(path.join(d,p)),{recursive:true});writeFileSync(path.join(d,p),t)}for(const a of [["init","-q"],["add","-A"]])if(spawnSync("git",a,{cwd:d}).status!==0)throw new Error("git "+a[0]);for(const p of gone)rmSync(path.join(d,p));return d}catch(x){return stop(x)}},out=(d)=>{const r=spawnSync(process.execPath,[cli,"check-workflows"],{encoding:"utf8",cwd:d});if(r.error||r.status===null)stop(r.error??"signal");return r},run=(d)=>{const r=out(d);return [r.status,r.stdout.split("\n").slice(0,-2).map((x)=>(/^[a-z-]+ [^ :]+(?=:|$)/.exec(x)??[x])[0]).sort()]},judge=(got,want)=>{if(JSON.stringify(got)!==JSON.stringify(want)){console.error(JSON.stringify(got));process.exitCode=1}},wf=(job,step)=>"on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n"+job+"    steps:\n      - run: |\n          echo\n"+step,ok=wf("    timeout-minutes: 5\n","        timeout-minutes: 5\n"),key="continue-on-error",coe="workflow-"+key+" "+dir;judge(run(repo({[dir+"job.yml"]:wf("    "+key+": true\n",""),[dir+"step.yml"]:wf("","        "+key+": false\n"),[dir+"first.yml"]:wf("","      - "+key+": true\n        run: echo\n"),[dir+"ext.yaml"]:wf("    "+key+": true\n",""),[dir+"sub/deep.yml"]:wf("    "+key+": true\n",""),[dir+"ok.yml"]:ok})),[1,[coe+"ext.yaml",coe+"first.yml",coe+"job.yml",coe+"step.yml",coe+"sub/deep.yml"]])'`
   expected: exit 0
   fails when: job の key だけを見る、または step の key だけを見る。値が `true` のときだけ名指す。`run:` の block の本文の終わりを、step の key の桁でなく `-` の桁で決める(本文の次の行の key を読み飛ばす)。字下げのあとに key が続く行だけを正規表現で見る(`- ` に続く、step の最初の key を見ない)。拡張子が `.yml` の file だけを見る。`.github/workflows/` の直下の file だけを見る。最初の 1 つの file だけを名指す。要約の行を出さない。
   when: before the push
3. command: `node --input-type=module -e 'import {spawnSync} from "node:child_process";import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";import {tmpdir} from "node:os";import path from "node:path";const stop=(x)=>{console.error(String(x));process.exit(2)},cli=path.resolve("tools/arch/src/cli.ts"),dir=".github/workflows/",repo=(files,gone=[])=>{try{const d=mkdtempSync(path.join(tmpdir(),"wf-"));process.on("exit",()=>rmSync(d,{recursive:true,force:true}));for(const [p,t] of Object.entries(files)){mkdirSync(path.dirname(path.join(d,p)),{recursive:true});writeFileSync(path.join(d,p),t)}for(const a of [["init","-q"],["add","-A"]])if(spawnSync("git",a,{cwd:d}).status!==0)throw new Error("git "+a[0]);for(const p of gone)rmSync(path.join(d,p));return d}catch(x){return stop(x)}},out=(d)=>{const r=spawnSync(process.execPath,[cli,"check-workflows"],{encoding:"utf8",cwd:d});if(r.error||r.status===null)stop(r.error??"signal");return r},run=(d)=>{const r=out(d);return [r.status,r.stdout.split("\n").slice(0,-2).map((x)=>(/^[a-z-]+ [^ :]+(?=:|$)/.exec(x)??[x])[0]).sort()]},judge=(got,want)=>{if(JSON.stringify(got)!==JSON.stringify(want)){console.error(JSON.stringify(got));process.exitCode=1}},wf=(job,step)=>"on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n"+job+"    steps:\n      - run: |\n          echo\n"+step,ok=wf("    timeout-minutes: 5\n","        timeout-minutes: 5\n"),key="continue-on-error",coe="workflow-"+key+" "+dir;judge(run(repo({[dir+"ok.yml"]:ok,[dir+"word.yml"]:"# "+key+": true\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest # "+key+": true\n    steps:\n      - run: |\n          "+key+": true\n        timeout-minutes: 5\n"})),[0,[]])'`
   expected: exit 0
   fails when: comment か `run:` の block の本文に語 `continue-on-error` があるだけの file を名指す(file の中の語を探すだけの検査)。key を持たない file を名指す。
   when: before the push
4. command: `node --input-type=module -e 'import {spawnSync} from "node:child_process";import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";import {tmpdir} from "node:os";import path from "node:path";const stop=(x)=>{console.error(String(x));process.exit(2)},cli=path.resolve("tools/arch/src/cli.ts"),dir=".github/workflows/",repo=(files,gone=[])=>{try{const d=mkdtempSync(path.join(tmpdir(),"wf-"));process.on("exit",()=>rmSync(d,{recursive:true,force:true}));for(const [p,t] of Object.entries(files)){mkdirSync(path.dirname(path.join(d,p)),{recursive:true});writeFileSync(path.join(d,p),t)}for(const a of [["init","-q"],["add","-A"]])if(spawnSync("git",a,{cwd:d}).status!==0)throw new Error("git "+a[0]);for(const p of gone)rmSync(path.join(d,p));return d}catch(x){return stop(x)}},out=(d)=>{const r=spawnSync(process.execPath,[cli,"check-workflows"],{encoding:"utf8",cwd:d});if(r.error||r.status===null)stop(r.error??"signal");return r},run=(d)=>{const r=out(d);return [r.status,r.stdout.split("\n").slice(0,-2).map((x)=>(/^[a-z-]+ [^ :]+(?=:|$)/.exec(x)??[x])[0]).sort()]},judge=(got,want)=>{if(JSON.stringify(got)!==JSON.stringify(want)){console.error(JSON.stringify(got));process.exitCode=1}},wf=(job,step)=>"on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n"+job+"    steps:\n      - run: |\n          echo\n"+step,ok=wf("    timeout-minutes: 5\n","        timeout-minutes: 5\n"),key="continue-on-error",coe="workflow-"+key+" "+dir;const [s,rows]=run(repo({[dir+"quoted.yml"]:wf("","        \""+key+"\": true\n"),[dir+"flow.yml"]:wf("","      - {run: echo, "+key+": true}\n"),[dir+"hash.yml"]:wf("","      - {name: \x27a # b\x27, "+key+": true, run: echo}\n"),[dir+"escape.yml"]:wf("","        \"continue-on\\u002derror\": true\n"),[dir+"alias.yml"]:"on: push\ndefs:\n  x:\n    - &s\n      run: echo\n      "+key+": true\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - *s\n",[dir+"merge.yml"]:"on: push\ndefs: &c\n  "+key+": true\njobs:\n  a:\n    <<: *c\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo\n",[dir+"ok.yml"]:ok}));judge([s,rows.map((x)=>x.replace(/^workflow-(?:continue-on-error|unreadable) /,"")).sort()],[1,[dir+"alias.yml",dir+"escape.yml",dir+"flow.yml",dir+"hash.yml",dir+"merge.yml",dir+"quoted.yml"]])'`
   expected: exit 0
   fails when: 字下げのあとに裸の key が続く行だけを正規表現で見る(引用符つきの key、flow の mapping の中の key、escape で書いた key を名指さない)。anchor と alias と merge key を、たどらずに読み飛ばして通す。行を正規表現で読み、引用符の中の ` #` から行末までを comment として消す(そのあとに続く key を名指さない)。2 つの rule のどちらでもない名前で名指す。
   when: before the push
5. command: `node --input-type=module -e 'import {spawnSync} from "node:child_process";import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";import {tmpdir} from "node:os";import path from "node:path";const stop=(x)=>{console.error(String(x));process.exit(2)},cli=path.resolve("tools/arch/src/cli.ts"),dir=".github/workflows/",repo=(files,gone=[])=>{try{const d=mkdtempSync(path.join(tmpdir(),"wf-"));process.on("exit",()=>rmSync(d,{recursive:true,force:true}));for(const [p,t] of Object.entries(files)){mkdirSync(path.dirname(path.join(d,p)),{recursive:true});writeFileSync(path.join(d,p),t)}for(const a of [["init","-q"],["add","-A"]])if(spawnSync("git",a,{cwd:d}).status!==0)throw new Error("git "+a[0]);for(const p of gone)rmSync(path.join(d,p));return d}catch(x){return stop(x)}},out=(d)=>{const r=spawnSync(process.execPath,[cli,"check-workflows"],{encoding:"utf8",cwd:d});if(r.error||r.status===null)stop(r.error??"signal");return r},run=(d)=>{const r=out(d);return [r.status,r.stdout.split("\n").slice(0,-2).map((x)=>(/^[a-z-]+ [^ :]+(?=:|$)/.exec(x)??[x])[0]).sort()]},judge=(got,want)=>{if(JSON.stringify(got)!==JSON.stringify(want)){console.error(JSON.stringify(got));process.exitCode=1}},wf=(job,step)=>"on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n"+job+"    steps:\n      - run: |\n          echo\n"+step,ok=wf("    timeout-minutes: 5\n","        timeout-minutes: 5\n"),key="continue-on-error",coe="workflow-"+key+" "+dir;judge(run(repo({[dir+"gone.yml"]:ok,[dir+"broken.yml"]:"on: push\njobs:\n  a:\n    name: \"x\n",[dir+"nested.yml"]:"on: push\njobs:\n  a:\n    name: a: b\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo\n",[dir+"ok.yml"]:ok},[dir+"gone.yml"])),[1,["workflow-unreadable "+dir+"broken.yml","workflow-unreadable "+dir+"gone.yml","workflow-unreadable "+dir+"nested.yml"]])'`
   expected: exit 0
   fails when: 読めない file を、名指さずに読み飛ばす。追跡されているのに作業木に無い file を、対象から外す。YAML として読めないことを、行の中の引用符の数だけで決める(引用符は閉じているが構造の壊れた file を通す)。
   when: before the push
6. command: `node --input-type=module -e 'import {spawnSync} from "node:child_process";import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";import {tmpdir} from "node:os";import path from "node:path";const stop=(x)=>{console.error(String(x));process.exit(2)},cli=path.resolve("tools/arch/src/cli.ts"),dir=".github/workflows/",repo=(files,gone=[])=>{try{const d=mkdtempSync(path.join(tmpdir(),"wf-"));process.on("exit",()=>rmSync(d,{recursive:true,force:true}));for(const [p,t] of Object.entries(files)){mkdirSync(path.dirname(path.join(d,p)),{recursive:true});writeFileSync(path.join(d,p),t)}for(const a of [["init","-q"],["add","-A"]])if(spawnSync("git",a,{cwd:d}).status!==0)throw new Error("git "+a[0]);for(const p of gone)rmSync(path.join(d,p));return d}catch(x){return stop(x)}},out=(d)=>{const r=spawnSync(process.execPath,[cli,"check-workflows"],{encoding:"utf8",cwd:d});if(r.error||r.status===null)stop(r.error??"signal");return r},run=(d)=>{const r=out(d);return [r.status,r.stdout.split("\n").slice(0,-2).map((x)=>(/^[a-z-]+ [^ :]+(?=:|$)/.exec(x)??[x])[0]).sort()]},judge=(got,want)=>{if(JSON.stringify(got)!==JSON.stringify(want)){console.error(JSON.stringify(got));process.exitCode=1}},wf=(job,step)=>"on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n"+job+"    steps:\n      - run: |\n          echo\n"+step,ok=wf("    timeout-minutes: 5\n","        timeout-minutes: 5\n"),key="continue-on-error",coe="workflow-"+key+" "+dir;const r=out(repo({"README.md":"x\n"}));judge([r.status,r.stdout.split("\n").filter((x)=>/^workflow-(?:continue-on-error|unreadable) /.test(x)).length],[2,0])'`
   expected: exit 0
   fails when: 追跡された workflow の file が 1 つも無いときに、名指す file が無いものとして exit 0 にする。
   when: before the push
7. command: `node --input-type=module -e 'try{const {ESLint}=await import("eslint"),ts=(await import("typescript-eslint")).default,{execFileSync}=await import("node:child_process"),[base,tip]=process.argv.slice(1),files=execFileSync("git",["diff","--no-renames","--name-only","--diff-filter=AM","-z",base,tip,"--","tools/arch/src"],{encoding:"utf8",stdio:["ignore","pipe","inherit"]}).split("\0").filter((p)=>p.endsWith(".ts"));if(files.length===0)throw new Error("no changed source");const b="Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{complexity:["error",{max:10,variant:"modified"}],"no-restricted-syntax":["error",{selector:":function > "+b,message:"boolean parameter"},{selector:":function > AssignmentPattern > "+b,message:"boolean parameter"}]}}]}),r=await e.lintFiles(files);if(r.length!==files.length)throw new Error("not every changed source was linted");let n=0;for(const f of r)for(const m of f.messages){n++;console.log(f.filePath.slice(process.cwd().length+1)+":"+m.line+" "+m.message)}process.exitCode=Number(n!==0)}catch(x){console.error(String(x));process.exitCode=2}' "$BASE" "$TIP"`
   expected: exit 0
   fails when: `tools/arch/src/` に足す file に、複雑度が 11 の関数を置く。型の注釈が `boolean` の引数を持つ関数を置く。
   when: before the push
8. command: `node --input-type=module -e 'try{const {briefScope}=await import("./tools/gate/src/brief-scope.ts"),{execFileSync}=await import("node:child_process"),[base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-E.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-E",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)}catch(x){console.error(String(x));process.exitCode=2}' "$BASE" "$TIP"`
   expected: exit 0
   fails when: `scripts/check-workflows.mjs` に変更を混ぜる。`tools/arch/src/check.ts` に変更を混ぜる。
   when: before the push
9. command: `node --input-type=module -e 'try{const {briefScope}=await import("./tools/gate/src/brief-scope.ts"),{execFileSync}=await import("node:child_process"),[base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-E.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-E",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)}catch(x){console.error(String(x));process.exitCode=2}' "$BASE" "$TIP"`
   expected: exit 0
   fails when: PR の最後の head の差分に、記録の file `records/S0-1b-E.json` が無い。
   when: on the PR

## 10. Left to the implementer

- workflow の file を読む方法と、検査が読める形の範囲(どの書き方を `workflow-unreadable` にするか)。項目 1 の 2 番目の文と、「実際の workflow の file では exit 0」と、項目 8 の条件 2 から 5 の全部を満たす範囲で決める。
- 項目 8 の条件 4 の書き方(引用符つきの key、flow の mapping の中の key、引用符の中に ` #` を持つ flow の mapping の中の key、escape で書いた key、anchor と alias と merge key)で job か step に key を持たせた file を、2 つの rule のどちらで名指すか。名指すことは任せない。
- comment と `run:` の block の本文のほかの、job の key でも step の key でもない場所(ほかの mapping の key、値の文字列)に語 `continue-on-error` があるだけの file を、名指すかどうか。名指さないのは、検査が読める形の中で、その語が job の key でも step の key でもないと決められたときだけである。決められないときは `workflow-unreadable` で名指し、`workflow-continue-on-error` では名指さない。comment と `run:` の block の本文に語があるだけの file を通すことは任せない(項目 8 の条件 3)。
- 1 つの file が 2 つの rule の両方に当たるときに出す行。
- 名指す行の path のあとの文と、要約の行の文と、exit 2 のときの出力の文。
- command の表の行の summary の文。
- `tools/arch/src/` に足す source と test の file の名前と分け方、test の入力(赤になる workflow と、通る対)の置き方と名前。
- 項目 8 の条件は、入力の族(job と step の裸の key、語があるだけの file、YAML の別の書き方で書いた key、読めない file、workflow の file が無い作業木)ごとに 1 つで、族の中の書き方を並べ尽くさない。同じ族のほかの書き方(ほかの escape、ほかの壊れ方など)を、test の入力にどこまで並べるか。項目 1 は、条件が並べていない書き方にも成り立つ。test は、基準の commit の review が読む。
- `docs/known-gaps/check-workflows-continue-on-error-only.md` に、implementer が測った限りを足してよい。

## 11. Not in this unit

- `.github/` を変えない。CI の job、commit の hook、local-pass、`tools/quiet` の行、根の `package.json` の script のどれにも、この検査を足さない。
- `scripts/` と `tests/` を変えない。`scripts/check-workflows.mjs` の置き換えと、2 つの検査をまとめることは、Stage 0 のあとである。
- 設計の記録が `check-workflows` に求めるほかの検査(検査を飛ばす flag、`dev` と夜間の workflow が全部の検査を回すこと、`pr-gate` が PR の head を checkout しないこと、PR の CI の権限と secret)は足さない。この unit は、検査をどこにも配線せず、夜間の実行(`.github/workflows/ci.yml` の `schedule`)が全部の検査を回すかどうかも判定しない。`tools/select` はまだ無い。`pr-gate` が PR の head を checkout しないことと、PR の CI の権限と secret は、いまの script と test が持つ。
- `arch check` の検査の行(`tools/checks.table.ts`)にはしない。
- 依存を足さない。`package.json` と lockfile は変えない。
- PR の head の workflow を、base の checkout から git の object として読む形にはしない(作業木の file を読む)。
- `arch/v3/work-units.json` の行 S0-1b-E の行数と `deps` は直さない(`deps` は項目 2 の `needs` と違う。表を直すかどうかは strategist が決める)。
- `docs/rules/` は変えない。

## 12. Stops

- 項目 7 の事実が変わった、または確かめられない。
- 実際の workflow の file のどれかを、依存を足さずには読み切れない。または、項目 1 の 2 番目の文と「実際の workflow の file では exit 0」が両立しない。
- 項目 4 の範囲の外の file を変えないと、項目 8 の条件か、CI の検査が通らない。
- brief と記録を除く差分が、足す行と消す行を合わせて 400 行を超える。
- brief も、項目 3 の file も決めておらず、項目 10 にも載っていないことを決める必要がある。
