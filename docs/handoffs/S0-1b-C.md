# Brief S0-1b-C: v3 の木の、複雑度が 10 を超える関数と boolean の引数を、挙動を変えずに直す

Version 6.

Cast: default

Started: 2026-12-23T04:50Z

Kind: stopper

## 1. Goal

- merge のあと、v3 の木(`tools`、`compiler`、`packages`、`conformance` の下の `.ts` の file)に、cyclomatic complexity が 10 を超える関数が無い(`switch` は 1 回と数える)。
- 同じ木に、型の注釈が `boolean` である引数(既定値つきと `?` つきを含む)を持つ、本体のある関数が無い(関数の宣言、関数式、arrow 関数、class の method と constructor)。型の注釈の無い引数と、型だけの宣言の引数は、この unit の対象ではない(項目 11 が範囲と件数を言う)。
- どちらも、baseline も、file ごとの例外も、検査を無効にする comment も足さずに満たす。
- 外から見える挙動(出力、exit status、指摘の rule と文、停止の理由)は変わらない。既存の test は、題も確かめる内容も変えずに、すべて緑のままである。`tools/` の coverage は 100% のままである。
- lint の上限の表、ESLint の設定、rule case は、この unit で足さない(S0-1b-B)。この unit の完了は、項目 8 の一時的な設定で確かめる。
- この unit は、S0-1b-B より先に merge される。複雑度の上限(10、`switch` は 1 回)と boolean の引数の選択子は、条件 1 と条件 2 の command に固定した値であり、S0-1b-B が `fail` の検査を有効にする時点で、この unit の merge のあとの木が、baseline 無しでそのまま通る。

## 2. Base

- dev: 9f0f626f7e991b0b6c3d52b848bd1c54a0bfb9fc
- needs: none

## 3. Read

- docs/rules/process/common/standards/brief-writing.md
- docs/rules/process/common/development-flow.md
- docs/rules/process/common/standards/push-and-merge.md
- docs/rules/process/common/standards/test-structure.md
- docs/rules/process/common/standards/review-viewpoints.md
- docs/rules/process/common/tooling/standards/tool-interface.md
- docs/rules/architecture/system/common/ARCH-0003-kaninabe-repository-structure.md
- docs/rules/architecture/system/common/ARCH-0004-git-boundary.md
- docs/known-gaps.md
- vitest.v3.config.mts
- tools/checks.table.ts
- tools/git-boundaries.table.ts
- given: none

## 4. Scope

- may change: `tools/gate/src/**`, `tools/arch/src/git-boundary.ts`, `tools/arch/src/imports.ts`, `tools/arch/src/work-units.ts`, `tools/metrics/src/main.ts`
- must not change: `tools/gate/src/**/__tests__/**`, `tools/gate/src/commands.table.ts`, `tools/gate/src/cli.ts`, `tools/gate/src/pre-commit/rows.ts`, `tools/gate/src/local-pass/rows.ts`, `**/.*`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/S0-1b-C.md | add | planner が積む brief |
| tools/gate/src/__tests__/judge-repo.ts | edit | test の補助。複雑度が 10 を超える関数を 1 つ持つ |
| tools/gate/src/__tests__/st98-fixture.ts | edit | test の fixture。複雑度が 10 を超える関数を 1 つ持つ |
| tools/gate/src/collect/__tests__/commit-object.test.ts | edit | test の file。複雑度が 10 を超える補助の関数を 1 つ持つ。test の題と確かめる内容は変えない |
| tools/gate/src/collect/__tests__/repo.ts | edit | test の補助。複雑度が 10 を超える関数を 1 つ持つ |
| records/S0-1b-C.json | add | この unit の review 記録 |

## 5. Commits

- 最初の基準の commit は brief。
- 続く基準の commit は、項目 4 の `named` の `__tests__` の下の 4 つの file の直し。
- 基準の記録のあとに、implementation の commit として `tools/*/src/` の下の test でない file の直しを積む。
- records の generated だけの commit は、基準と実装の commit と分ける。

## 6. Procedure

- 変更を実装する
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base の完全な id と一致する。
  measured: 9f0f626f7e991b0b6c3d52b848bd1c54a0bfb9fc。
- command: `node --version`
  expected: Node 24 の系統である。
  measured: v24.24.0。
- command: `git --version`
  expected: git の版が分かる。
  measured: git version 2.43.0。
- command: `node -e 'for(const n of ["eslint","typescript-eslint","typescript","vitest"])console.log(n,require("./node_modules/"+n+"/package.json").version)'`
  expected: `npm ci` のあとで、lockfile が解決している eslint と typescript-eslint の版が分かる。項目 7 と項目 8 の一時的な設定は、この版で回す。
  measured: eslint 9.39.5、typescript-eslint 8.70.1、typescript 5.9.3、vitest 4.1.12。
- command: `git ls-files "eslint.config.*" "tools/**/eslint.config.*" tools/lint-limits.table.ts`
  expected: no output で、base に v3 の木の lint の設定も上限の表も無い(S0-1b-B がまだ merge されていない)。この unit の違反は、command に書いた一時的な設定で数える。
  measured: 出力なし(exit 0)。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{complexity:["error",{max:10,variant:"modified"}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);let n=0;for(const f of r)for(const m of f.messages){n++;console.log(f.filePath.slice(process.cwd().length+1)+":"+m.line+" "+m.message)}console.log(r.length+" files, "+n+" findings");process.exitCode=Number(n!==0)'`
  expected: exit 1 で、base の v3 の木に、複雑度が 10 を超える関数(`switch` は 1 回と数える。行の中の設定の comment は読まない)がある。出た行が、この unit が直す関数の全部である。
  measured: 288 file、19 件。test でない file が 15 件で、tools/arch/src の git-boundary.ts(13 行目、複雑度 11)と imports.ts(21、14)と work-units.ts(97、32。`judgeWorkUnits`)、tools/gate/src の ai-tool-config.ts(16、11)、brief-form.ts(29、17 と 85、21 と 138、14)、brief-run/arguments.ts(10、28)、brief-scope.ts(25、26 と 53、12)、casts.ts(45、13)、collect/commit-object.ts(42、14)、identity.ts(32、11)、record.ts(51、11)、tools/metrics/src/main.ts(32、19)。`__tests__` の下が 4 件で、tools/gate/src/__tests__ の judge-repo.ts(87、11)と st98-fixture.ts(89、18)、tools/gate/src/collect/__tests__ の commit-object.test.ts(33、11)と repo.ts(145、11)。compiler、packages、conformance は 0 件。直す file は 16 で、brief-form.ts が 3 件、brief-scope.ts が 2 件、ほかの 14 の file が 1 件ずつである。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{complexity:["error",{max:10,variant:"modified"}],"max-lines-per-function":["error",{max:0}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);let n=0,sum=0;for(const f of r){const over=new Set(f.messages.filter(m=>m.ruleId==="complexity").map(m=>m.line));for(const m of f.messages)if(m.ruleId!=="complexity"&&over.has(m.line)){const lines=m.endLine-m.line+1;n++;sum+=lines;console.log(f.filePath.slice(process.cwd().length+1)+":"+m.line+" "+lines)}}console.log(n+" functions, "+sum+" lines")'`
  expected: 上の 19 の関数の、それぞれの行数(関数の最初の行から最後の行まで)と合計が分かる。全部を書き直しても、追加と削除の合計は合計の 2 倍ほどで、条件 11 の 1,800 行に届かない。
  measured: 19 関数、499 行(2 倍は 998)。大きい順に st98-fixture.ts 77、work-units.ts 53、brief-form.ts の 85 行目 42、metrics の main.ts 36、collect/commit-object.ts 30、brief-form.ts の 138 行目 27、brief-scope.ts の 25 行目 26、brief-run/arguments.ts 25。残りの 11 は 23 以下である。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{"no-restricted-syntax":["error",{selector:":function > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",message:"boolean parameter"},{selector:":function > AssignmentPattern > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",message:"boolean parameter"}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);let n=0;for(const f of r)for(const m of f.messages){n++;console.log(f.filePath.slice(process.cwd().length+1)+":"+m.line+" "+m.message)}console.log(r.length+" files, "+n+" findings");process.exitCode=Number(n!==0)'`
  expected: exit 1 で、base の v3 の木に、型の注釈が `boolean` である引数を持つ、本体のある関数がある。出た行が、この unit が直す引数の全部である。
  measured: 288 file、2 件。tools/gate/src/pr-scope.ts の 73 行目と、tools/gate/src/pre-commit/run.ts の 79 行目。どちらも export しない関数で、呼び出しは同じ file の中の 2 か所ずつ。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const b="[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",forms={"default-only":":function > AssignmentPattern[right.raw=/^(true|false)$/] > Identifier.left:not([typeAnnotation])","union":":function > Identifier > TSTypeAnnotation > TSUnionType > TSBooleanKeyword","parameter-property":"TSParameterProperty TSBooleanKeyword","destructured":":function > ObjectPattern > TSTypeAnnotation TSBooleanKeyword","rest":":function > RestElement TSBooleanKeyword","method-signature":"TSMethodSignature > Identifier"+b,"function-type":"TSFunctionType > Identifier"+b,"no-body":":matches(TSDeclareFunction, TSEmptyBodyFunctionExpression, TSCallSignatureDeclaration, TSConstructSignatureDeclaration) > Identifier"+b};const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{"no-restricted-syntax":["error",...Object.entries(forms).map(([message,selector])=>({selector,message}))]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);const n=Object.fromEntries(Object.keys(forms).map(k=>[k,0]));for(const f of r)for(const m of f.messages){n[m.message]++;console.log(m.message+" "+f.filePath.slice(process.cwd().length+1)+":"+m.line)}console.log(JSON.stringify(n))'`
  expected: exit 0 で、条件 2 の選択子が拾わない形の boolean の引数の、base の件数が、形ごとに分かる(構文だけで数えられる形)。この unit は、これらを直さない(項目 11)。
  measured: 既定値だけで boolean になる引数(`default-only`)が 8 件で、全部が `__tests__` の下にある(judge-repo.ts の 53 行目と、commit-object.test.ts の 33 行目と 40 行目は、この unit が直す file の中にある)。型だけの宣言は、interface の method(`method-signature`)が 3 件(tools/gate/src の local-pass/local.ts の 20 行目、main.ts の 25 行目、pre-commit/hook.ts の 20 行目)、関数の型(`function-type`)が 2 件(commit-object.test.ts の 28 行目)。`boolean` を含む union、parameter property、分割代入、rest、本体の無い宣言は 0 件。
- command: `node --input-type=module -e 'import ts from "typescript";import {execFileSync} from "node:child_process";const files=execFileSync("git",["ls-files","tools","compiler","packages","conformance"],{encoding:"utf8"}).trim().split("\n").filter(f=>f.endsWith(".ts")),program=ts.createProgram(files,{strict:true,noEmit:true,allowImportingTsExtensions:true,module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,target:ts.ScriptTarget.ESNext,skipLibCheck:true,resolveJsonModule:true}),checker=program.getTypeChecker(),n={};for(const f of files){const sf=program.getSourceFile(f),visit=node=>{if(ts.isParameter(node)&&node.parent.body&&/^(boolean|true|false)( \| undefined)?$/.test(checker.typeToString(checker.getTypeAtLocation(node)))){const kind=(node.type?node.type.kind===ts.SyntaxKind.BooleanKeyword?"annotated":"other-annotation":node.initializer?"default-only":"no-annotation")+(f.includes("/__tests__/")?" test":" source");n[kind]=(n[kind]??0)+1;console.log(kind+" "+f+":"+(sf.getLineAndCharacterOfPosition(node.getStart(sf)).line+1))}ts.forEachChild(node,visit)};visit(sf)}console.log(JSON.stringify(n))'`
  expected: exit 0 で、型の情報で見て boolean(`boolean`、`true`、`false`、それらと `undefined` の union)になる、本体のある関数の引数の、base の件数が分かる。型の注釈が `boolean` のもの(`annotated`)は、上の 2 件と一致する。別名の型などの、`boolean` でない注釈で boolean になる引数(`other-annotation`)は、出力に無い。
  measured: `annotated source` 2、`default-only test` 8、`no-annotation test` 13、`no-annotation source` 4。注釈の無い引数のうち `__tests__` の外にある 4 件は、tools/gate/src の judge.ts の 57 行目、local-pass/local.ts の 42 行目、node-io.ts の 8 行目、pre-commit/hook.ts の 29 行目で、上の interface の method を実装する関数の引数である。`other-annotation` は 0 件。
- command: `git grep -n -i -E "eslint-disable|eslint-enable|(v8|c8|istanbul) ignore" -- tools compiler packages conformance`
  expected: exit 1 で、v3 の木に、検査を無効にする comment も、coverage から外す comment も無い。
  measured: 出力なし(exit 1)。
- command: `git ls-files docs/handoffs/S0-1b-C.md records/S0-1b-C.json`
  expected: no output で、追加先に既存の file が無い。
  measured: 出力なし。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";const read=p=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map(l=>l.split("\t")[0]);for(const p of ["docs/handoffs/S0-1b-C.md","records/S0-1b-C.json","tools/arch/src/git-boundary.ts","tools/arch/src/imports.ts","tools/arch/src/work-units.ts","tools/gate/src/ai-tool-config.ts","tools/gate/src/brief-form.ts","tools/gate/src/brief-run/arguments.ts","tools/gate/src/brief-scope.ts","tools/gate/src/casts.ts","tools/gate/src/collect/commit-object.ts","tools/gate/src/identity.ts","tools/gate/src/pr-scope.ts","tools/gate/src/pre-commit/run.ts","tools/gate/src/record.ts","tools/metrics/src/main.ts","tools/gate/src/__tests__/judge-repo.ts","tools/gate/src/__tests__/st98-fixture.ts","tools/gate/src/collect/__tests__/commit-object.test.ts","tools/gate/src/collect/__tests__/repo.ts"]){const match=x=>globMatches(x,p);console.log(p,classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some(match)?"allowed":"frozen",g.some(match)?"config":"-")}'`
  expected: brief は brief で basis、記録は record で generated、ほかは stopper。`__tests__` の下の file は basis、`tools/*/src/` の下の test でない file は implementation。全部が凍結の許可内で、AI tool 設定の対象は無い。
  measured: 20 件が上記の組。basis は brief と `__tests__` の下の 4 件、implementation は 14 件、generated は記録の 1 件。allowed 20 件、config 0 件。
- command: `grep -c -E "\b(it|test|describe)\(|expect\(" tools/gate/src/__tests__/judge-repo.ts tools/gate/src/__tests__/st98-fixture.ts tools/gate/src/collect/__tests__/repo.ts tools/gate/src/collect/__tests__/commit-object.test.ts`
  expected: `__tests__` の下の 4 つの file のうち、test の題と期待を持つのは commit-object.test.ts だけである。
  measured: judge-repo.ts 0、st98-fixture.ts 0、repo.ts 0、commit-object.test.ts 46。
- command: `grep -n -E "^(const world = |\};$)" tools/gate/src/collect/__tests__/commit-object.test.ts | head -n 2 | cut -c1-20`
  expected: commit-object.test.ts の補助 `world` が 28 行目で始まり、42 行目で閉じる。複雑度が 10 を超える関数(33 行目)は、その中にある。条件 4 は、この行の範囲(前の空行の 26 行目から 42 行目まで)を使う。
  measured: `28:const world = ():` と `42:};`。
- command: `git ls-files tools/gate/src/pre-commit/rows.ts tools/gate/src/local-pass/rows.ts`
  expected: 項目 4 の `must not change` が名指す 2 つの表の file が、base に在る。
  measured: 2 file。
- command: `node --input-type=module -e 'import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from "node:fs";import {execFileSync} from "node:child_process";import {tmpdir} from "node:os";import path from "node:path";import {main} from "./tools/metrics/src/main.ts";const dir=mkdtempSync(path.join(tmpdir(),"s0-1b-c-"));try{execFileSync("git",["init","-q",dir]);mkdirSync(path.join(dir,"records"));copyFileSync("records/ST-100.json",path.join(dir,"records/a.json"));writeFileSync(path.join(dir,"records/b.json"),"{");let err="";const code=main([],{cwd:dir,out(){},err(text){err+=text}});console.log(code,err.trim());process.exitCode=Number(code!==2||err!=="metrics: record id or unit differs from its file name\n")}finally{rmSync(dir,{recursive:true,force:true})}'`
  expected: exit 0 で、base の `metrics` は、名前の順で先の記録の id が file の名前と違い、後の記録が読めないとき、先の記録の理由(id の違い)で止まる。入力は、一時的な repository に、records/ST-100.json を a.json として写し、読めない b.json を足したものである。
  measured: `2 metrics: record id or unit differs from its file name`。
- command: `git grep -lE "tools/(arch/src/(git-boundary|imports|work-units)|gate/src/(ai-tool-config|brief-form|brief-run/arguments|brief-scope|casts|collect/commit-object|identity|pr-scope|pre-commit/run|record)|metrics/src/main)\.ts" -- . ":!docs/handoffs" ":!tools/gate/src" ":!tools/arch/src" ":!tools/metrics/src"`
  expected: 直す file の path を名指す文書と data の一覧が分かる。この unit は file の名前を変えず、file を消さないので、どれも変えない。
  measured: 5 file。docs/known-gaps.md、ARCH-0003、feedback-loop.md、team-organisation.md、tools/gate/fixtures/replay-s0-1a/input.json。tools/arch/src/work-units.ts の path を名指す file は、この中に無い。
- command: `grep -oE "^[0-9]+\." docs/known-gaps.md`
  expected: 割り当て済みの番号が分かる。この unit は番号を足さず、どの番号も参照しない。
  measured: 行頭の番号は 1 から 53 と 55 から 104。
- command: `git ls-files arch/v3/work-units.json tools/arch/src/main.ts tools/arch/src/__tests__/work-units.test.ts tools/arch/src/__tests__/main.test.ts`
  expected: `arch work-units` が読む実際の表、`judgeWorkUnits` を呼んで指摘の行を出す file、`judgeWorkUnits` と `arch work-units` の test の 2 つの file が、base に在る。4 つとも項目 4 の範囲の外で、この unit は変えない。
  measured: 4 file。
- command: `node tools/arch/src/cli.ts check`
  expected: exit 0 で、base で arch の検査が通る。
  measured: arch check: green。
- command: `npm run v3:typecheck`
  expected: exit 0 で、base で v3 の木の type check が通る。
  measured: v3:typecheck: ok。
- command: `npm run v3:test`
  expected: exit 0 で、base で v3 の test が全部通り、`tools/` の coverage が 100% である。
  measured: `v3:test: ok, 3137 passed, 0 failed`。coverage は Statements 100%(3440/3440)で、4 つの閾値を通る。項目 8 の `$TESTS` は、この passed の数である。

## 8. Done when

$BASE は実際の base、$TIP は各時点の head の完全な commit id である。$TESTS は、実際の base で項目 7 の `npm run v3:test` が言った passed の数である(測った base では 3137)。対象の木を checkout し、`npm ci` を済ませてから回す。条件 6、条件 7、条件 8 は、それぞれ v3 の test の全部を 1 回回す(測った環境で、ほかの負荷が無いとき 1 回 200 秒ほど)。条件 1 と条件 13、条件 2 と条件 14 の command は、項目 7 の同じ command と 1 字も違わない。条件 9 の command も、項目 7 の同じ command と同じである。条件 7 と条件 8 は、変更の無い作業木に $TIP を checkout して回す(command は、`__tests__` の下の 4 つの file か `tools` を一時的に別の版に置き換えて test を回し、終わりに $TIP の中身に戻す)。条件 7 と条件 8 を `gate brief-run` で回すときは、`--timeout` に既定の 600 より十分に大きい秒数を渡し(ほかの負荷があると 1 回が 380 秒かかった実測があり、期限で切れると command の終わりの `git restore` が走らず、base の中身が作業木に残る)、切れたときは、ほかの操作の前に `git restore --source="$TIP" --worktree -- tools` で作業木を $TIP の中身に戻す。

1. command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{complexity:["error",{max:10,variant:"modified"}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);let n=0;for(const f of r)for(const m of f.messages){n++;console.log(f.filePath.slice(process.cwd().length+1)+":"+m.line+" "+m.message)}console.log(r.length+" files, "+n+" findings");process.exitCode=Number(n!==0)'`
   expected: exit 0 で、v3 の木に、複雑度が 10 を超える関数が 1 つも無い(0 findings)。
   fails when: 項目 7 が挙げた 16 の file のどれか 1 つに、挙げた関数を 1 つでも直さずに残す。
   when: before the push
2. command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{"no-restricted-syntax":["error",{selector:":function > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",message:"boolean parameter"},{selector:":function > AssignmentPattern > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",message:"boolean parameter"}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);let n=0;for(const f of r)for(const m of f.messages){n++;console.log(f.filePath.slice(process.cwd().length+1)+":"+m.line+" "+m.message)}console.log(r.length+" files, "+n+" findings");process.exitCode=Number(n!==0)'`
   expected: exit 0 で、v3 の木に、型の注釈が `boolean` である引数を持つ、本体のある関数が 1 つも無い(0 findings)。
   fails when: 項目 7 が挙げた 2 つの file のどちらかに、挙げた引数を残す。
   when: before the push
3. command: `git grep -n -i -E "eslint-disable|eslint-enable|(v8|c8|istanbul) ignore" -- tools compiler packages conformance`
   expected: exit 1 で、出力がない。
   fails when: 検査を無効にする comment(`eslint-disable`)か、coverage から外す comment(`v8 ignore`、`istanbul ignore`、`c8 ignore`)を足す。
   when: before the push
4. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),out=execFileSync("git",["diff","--no-renames","-U0",base,tip,"--","tools/gate/src/collect/__tests__/commit-object.test.ts"],{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),outside=[...out.matchAll(/^@@ -(\d+)(?:,(\d+))? /gm)].filter(([,start,count="1"])=>Number(start)<26||Number(start)+Math.max(Number(count),1)-1>42);for(const [hunk] of outside)console.log(hunk);process.exitCode=Number(outside.length!==0)' "$BASE" "$TIP"`
   expected: exit 0 で、出力がない。commit-object.test.ts の差分の全部が、base の 26 行目から 42 行目(補助 `world` と、その前の空行)の中にある。git が差分を出せないとき(無い commit の id など)は、exit 0 にならない。
   fails when: 補助 `world` の外の行を変える、足す、消す。たとえば、`it.each` の題の行を書き換える、複数行の期待の値の 1 行を書き換える、test を 1 つ消す。
   when: before the push
5. command: `npm run v3:typecheck`
   expected: exit 0 で、v3 の木の type check が通る。
   fails when: 関数の引数を変えて、呼び出しの直しが漏れる。
   when: before the push
6. command: `npm run v3:test | grep -F "v3:test: ok, $TESTS passed, 0 failed"`
   expected: exit 0 で、v3 の test が全部通り、`tools/` の coverage が 100% のままで、passed の数が base と同じである。
   fails when: 分けた関数が判定を 1 つ落とす(たとえば、`metrics` の over-target の判定の片方を落とす。tools/arch/src/work-units.ts で、同じ PR に入る行のあいだの依存を PR の輪の辺に数えない判定を落とす)。分けた関数に、どの test も届かない分岐を残す(coverage が 100% を割る)。test を 1 つ消す(passed の数が変わる)。誤りが複数ある入力での指摘の順と停止の理由だけを変える誤りの一部と、`arch work-units` の指摘の順と文だけを変える誤りの一部は、この条件では赤にならない(項目 9 の 1 点目)。
   when: before the push
7. command: `test -z "$(git status --porcelain)" && test "$(git rev-parse HEAD)" = "$TIP" && { git restore --source="$BASE" --worktree -- tools/gate/src/__tests__/judge-repo.ts tools/gate/src/__tests__/st98-fixture.ts tools/gate/src/collect/__tests__/commit-object.test.ts tools/gate/src/collect/__tests__/repo.ts && npm run v3:test | grep -F "v3:test: ok, $TESTS passed, 0 failed"; s=$?; git restore --source="$TIP" --worktree -- tools/gate/src/__tests__/judge-repo.ts tools/gate/src/__tests__/st98-fixture.ts tools/gate/src/collect/__tests__/commit-object.test.ts tools/gate/src/collect/__tests__/repo.ts && exit $s; }`
   expected: exit 0 で、`__tests__` の下の 4 つの file を base の中身に戻した木(古い補助と、新しい実装)で、v3 の test が全部通り、coverage が 100% で、passed の数が base と同じである。
   fails when: 実装に足した関数を、直した補助だけが呼ぶ(古い補助では届かず、coverage が 100% を割る)。作業木に変更がある、または HEAD が $TIP でない。
   when: before the push
8. command: `test -z "$(git status --porcelain)" && test "$(git rev-parse HEAD)" = "$TIP" && { git restore --source="$BASE" --worktree -- tools && git restore --source="$TIP" --worktree -- tools/gate/src/__tests__/judge-repo.ts tools/gate/src/__tests__/st98-fixture.ts tools/gate/src/collect/__tests__/commit-object.test.ts tools/gate/src/collect/__tests__/repo.ts && npm run v3:test | grep -F "v3:test: ok, $TESTS passed, 0 failed"; s=$?; git restore --source="$TIP" --worktree -- tools && exit $s; }`
   expected: exit 0 で、`tools` を base の中身に戻し、`__tests__` の下の 4 つの file だけを $TIP の中身にした木(新しい補助と、古い実装)で、v3 の test が全部通り、coverage が 100% で、passed の数が base と同じである。
   fails when: 直した補助が、この PR の実装が足した export に頼る(古い実装では import できない)。
   when: before the push
9. command: `node --input-type=module -e 'import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from "node:fs";import {execFileSync} from "node:child_process";import {tmpdir} from "node:os";import path from "node:path";import {main} from "./tools/metrics/src/main.ts";const dir=mkdtempSync(path.join(tmpdir(),"s0-1b-c-"));try{execFileSync("git",["init","-q",dir]);mkdirSync(path.join(dir,"records"));copyFileSync("records/ST-100.json",path.join(dir,"records/a.json"));writeFileSync(path.join(dir,"records/b.json"),"{");let err="";const code=main([],{cwd:dir,out(){},err(text){err+=text}});console.log(code,err.trim());process.exitCode=Number(code!==2||err!=="metrics: record id or unit differs from its file name\n")}finally{rmSync(dir,{recursive:true,force:true})}'`
   expected: exit 0 で、`metrics` が、項目 7 の同じ入力に、base と同じ理由(先の記録の id の違い)と exit status 2 で止まる。
   fails when: `metrics` の report を、記録を全部読む段と id を照合する段に分ける(後の記録が読めないことで先に止まり、停止の理由が変わる)。
   when: before the push
10. command: `node tools/arch/src/cli.ts check`
   expected: exit 0 で、arch check: green。
   fails when: 直した file が、境界の表に宣言の無い process の起動を持つ。
   when: before the push
11. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";import assert from "node:assert/strict";const [base,tip]=process.argv.slice(1),out=execFileSync("git",["diff","--numstat","--no-renames",base,tip,"--",".",":!records",":!docs/handoffs"],{encoding:"utf8",stdio:["ignore","pipe","inherit"]}).trim().split("\n").filter(Boolean),sum=out.reduce((n,l)=>{const [a,d]=l.split("\t");return n+Number(a)+Number(d)},0);assert.ok(sum<=1800,String(sum))' "$BASE" "$TIP"`
   expected: exit 0 で、records と docs/handoffs を除く追加と削除の行数の合計が 1800 以下である。
   fails when: 1 つの PR が 1800 行を超える。
   when: before the push
12. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-C.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-C",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0 で、push する head までの全差分が項目 4 に収まる。
   fails when: 項目 4 に無い file(たとえば `__tests__` の下の、`named` に無い test の file。tools/arch/src/__tests__/work-units.test.ts も、その 1 つである)を変える。`must not change` の file(たとえば `tools/gate/src/pre-commit/rows.ts`)を変える。
   when: before the push
13. command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{complexity:["error",{max:10,variant:"modified"}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);let n=0;for(const f of r)for(const m of f.messages){n++;console.log(f.filePath.slice(process.cwd().length+1)+":"+m.line+" "+m.message)}console.log(r.length+" files, "+n+" findings");process.exitCode=Number(n!==0)'`
   expected: exit 0 で、PR の最後の head の v3 の木に、複雑度が 10 を超える関数が 1 つも無い(0 findings)。
   fails when: 最初の push のあとの直しか、積み直しで取り込んだほかの unit の変更が、複雑度が 10 を超える関数を持つ。
   when: on the PR
14. command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts"],languageOptions:{parser:ts.parser},rules:{"no-restricted-syntax":["error",{selector:":function > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",message:"boolean parameter"},{selector:":function > AssignmentPattern > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",message:"boolean parameter"}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);let n=0;for(const f of r)for(const m of f.messages){n++;console.log(f.filePath.slice(process.cwd().length+1)+":"+m.line+" "+m.message)}console.log(r.length+" files, "+n+" findings");process.exitCode=Number(n!==0)'`
   expected: exit 0 で、PR の最後の head の v3 の木に、型の注釈が `boolean` である引数を持つ、本体のある関数が 1 つも無い(0 findings)。
   fails when: 最初の push のあとの直しか、積み直しで取り込んだほかの unit の変更が、型の注釈が `boolean` である引数を持つ。
   when: on the PR
15. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-C.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-C",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0 で、PR の最後の head までの全差分が項目 4 に収まる。
   fails when: 記録の file が差分に無い。
   when: on the PR

## 9. Review points

- 直した関数ごとに、分ける前と後で、同じ入力に同じ結果(返す値、指摘の rule と path と文、出力、exit status、停止の理由)を返すか。条件の順を入れ替えたことで、複数の誤りを持つ入力に対して最初に出る指摘、指摘の順、止まる場所が変わっていないか。これは、直した関数の全部について、必ず読んで確かめる。既存の test は、誤りが複数ある入力での順と停止の理由を、全部は見ない: planner は、`metrics` の report を読む段と照合する段に分けた変異と、tools/arch/src/git-boundary.ts の重複の指摘と、追跡されていない path の指摘の順を変えた変異の 2 つで、条件 6 が緑のままであることを確かめた。条件 9 が見るのは、`metrics` の 1 つの入力だけである。git-boundary.ts の、重複の指摘を含む順は、表を差し替えずには command で確かめられない。tools/arch/src/work-units.ts の指摘の順と文は、条件も既存の test も全部は見ない(どこまで見るかは、この brief では決めない): planner は、unit-dep-missing と unit-host-missing の指摘の順を入れ替え、pr-size の指摘の文を変えた変異と、行を id の順に並べ替えてから判定する変異の 2 つで、条件 6 が緑のままであることを確かめた。次の点で、差分を読んで確かめる。
- tools/arch/src/work-units.ts の直しで、`judgeWorkUnits` が返す指摘の、id、unit、文、順(id の並びと、同じ id の中での表の行の順、rider の指摘での rider の行の順)が、どの表でも直す前と同じか。重複した id の行の扱い(最初の行だけを残して判定する)、host の連なりの行き先(host の無い行、無い行、輪)、place の判定(` + ` で分けた place のそれぞれを、木の module、module の unit、`otherPlaces` と比べる)、行の deps の輪と PR の輪(host をたどった先の行を PR として数え、同じ PR に入る行のあいだの依存を辺にしない)、PR の大きさの数え方と除く行が、直す前と同じか。`workUnitsSchema`、export している型と `PR_LINE_LIMIT` を変えていないか。
- 複雑度を下げるために、判定を落としたり、まとめたりしていないか。分岐を data の表に移したときは、表の行が元の分岐の全部を持つか。
- 分けた関数の名前が、その関数が決めることを言っているか。大きさだけで分けた関数(名前が番号や `-rest` のような、役割を言わないもの)が無いか。
- boolean の引数を外した 2 つの関数で、呼び出しの意味が呼び出しの側から読めるか。別の名前の boolean を object に包んだだけで、同じ flag を残していないか。型の注釈を消して既定値だけにする、別名の型や union に書き換えるなど、条件 2 の選択子が拾わない形に移しただけで、boolean の引数を残していないか。
- export している名前、引数、返す型が変わっていないか。変えたときは、PR の本文がその理由を言い、呼び出し元の全部が直っているか。
- `__tests__` の下の 4 つの file の直しが、補助の関数と fixture の組み立ての形に限られ、作る repository、commit、入力の中身が、直す前と同じか。条件 4 は commit-object.test.ts の `world` の外の行だけを見て、条件 7 と条件 8 は、古い補助と新しい補助が、古い実装と新しい実装の両方で同じ数の test を通すことだけを見る。補助が作る中身を弱めて、どちらの実装でも通るままにした変更(たとえば、ある分岐に届く入力を作らなくなり、別の test がその分岐に届いている)は、どの条件も見ないので、judge-repo.ts、st98-fixture.ts、repo.ts と、commit-object.test.ts の `world` の差分を読んで確かめる。
- `tools/` の coverage を保つために、test を足したり、coverage から外す設定を足したりしていないか(comment は条件 3 が見る)。分けた結果として届かなくなった分岐を、消さずに残していないか。
- 検査を無効にする comment、baseline の file、file ごとの例外の list を足していないか。条件 1 と条件 2 の一時的な設定を、file として repository に足していないか。
- 新しい file を足したときは、その置き場と名前が ARCH-0003 と tool-interface.md に合い、`tools/gate/src/` の下だけにあるか。
- 条件 1 と条件 2 が見るのは、command に書いた 2 つの規則だけである。項目 11 が外した形(型だけの宣言の引数、型の注釈の無い引数、型の断定など)を、この PR が直していないか、直したなら挙動を変えていないか。
- from のある版で、変更が版の段落、項目 7 の measured、項目 8 の fails when、項目 9 に限られるか。

## 10. Left to the implementer

- 関数の分け方と、分けた関数の名前、置き場(同じ file の中か、`tools/gate/src/` の下の新しい file)。決めたことを PR の本文に書く。
- tools/arch/src/work-units.ts の `judgeWorkUnits` の分け方(指摘の id ごとの関数に分けるなど)。分けた関数は、同じ file の中に置く(項目 4 が、tools/arch/src/ の下に新しい file を許さない)。
- boolean の引数の置き換え方(関数を 2 つに分ける、呼び出しの側で値を決めてから渡す、名前のついた値の型にするなど)。決めたことを PR の本文に書く。
- `__tests__` の下の 4 つの file の補助の関数の分け方。
- implementation の commit を 1 つにするか、program ごとに分けるか。

## 11. Not in this unit

- lint の上限の表(`tools/lint-limits.table.ts`)、ESLint の設定、rule case、根の script と devDependencies の変更(S0-1b-B)。CI の lint の step(S0-1b-D)。
- 型の断定(`as`)、non-null の断定、`any` を直すこと。
- 関数の行数、深さ、引数の数、file の行数を直すこと(caution で、失敗しない)。
- 条件 2 の選択子が拾わない形の boolean の引数を直すこと。形と base の件数は、項目 7 の実測のとおりである: 既定値だけで boolean になる引数(8 件、全部が `__tests__` の下)、型の注釈が無く文脈から boolean になる引数(17 件、うち `__tests__` の外が 4 件)、型だけの宣言の引数(interface の method が 3 件、関数の型が 2 件)、`boolean` を含む union・parameter property・分割代入・rest・別名の型の引数(どれも 0 件)。
- 上の範囲の差を `docs/known-gaps.md` に載せること。docs/handoffs/S0-1a.md が `Fail` に挙げる「a boolean parameter」に対して、この unit と S0-1b-B の選択子が見るのは、型の注釈が `boolean` である引数だけである。この差は、S0-1b-B が `docs/known-gaps.md` に足す 1 つの項目が、外した形と、項目 7 の実測の件数とともに持つ。この unit は `docs/known-gaps.md` を変えない。
- gate、arch、metrics の挙動の変更。test の題と期待の変更、test の追加と削除。
- `arch work-units` の判定を足す、減らす、変えること(指摘の id、文、順を含む)。arch/v3/work-units.json、tools/arch/src/main.ts、tools/arch/src/__tests__/work-units.test.ts、tools/arch/src/__tests__/main.test.ts の変更。
- 凍結した木(`legacy/`、`framework/`)の変更。`docs/known-gaps.md`、`tools/checks.table.ts`、`tools/README.md`、`basis-paths.tsv`、`.github/**` の変更。

## 12. Stops

- 項目 7 の事実が変わった、または確かめられないときは planner に報告し、strategist の判断を待つ。条件 1 か条件 2 の command が、項目 7 が挙げていない関数を出したときも同じである。実際の base に v3 の木の lint の設定か上限の表がある(S0-1b-B が先に merge された)ときも、commit-object.test.ts の `world` の行の範囲が項目 7 と違うときも、同じである。
- 条件 7 か条件 8 が赤で、補助と実装の片方だけを base に戻すと test が通らないときは、補助か実装を合わせて直さずに止まり、planner に報告する。
- 挙動を変えないと複雑度を 10 以下にできない、または boolean の引数を外せない関数があるときは、baseline も例外も足さずに止まり、planner に報告する。
- 既存の test の題か期待を変えないと通らない、test を足さないと coverage が 100% にならない、または test と決まりが矛盾して見えるときは、test も決まりも変えずに止まり planner に報告する。
- 項目 4 の範囲外の変更(export している interface の変更に伴う、ほかの program の直しを含む)が要るときは、変えずに planner に報告する。
- 条件 11 の 1,800 行に収まらない、または項目 8 を実行できないときは、完了扱いにせず planner に報告する。
