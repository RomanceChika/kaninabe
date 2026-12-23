# Brief S0-1b-L: v3 の木の lint に、型の断定と any と non-null の断定を禁じる行を足し、木の既存の箇所を直す

Version 7.

Cast: default

Started: 2026-12-23T17:50Z

Kind: stopper

## 1. Goal

- merge のあと、`npm run v3:lint` は、4 つの木(`tools/`、`compiler/`、`packages/`、`conformance/`)の `.ts`、`.mts`、`.mjs` の file のどれかに、型の断定(`x as T` と `<T>x`。`as const` は除く)、`any` の型、non-null の断定(`x!`)のどれかがあれば、exit 1 で終わる。`satisfies` は許す。行の中の無効化の comment を置いても赤のままである。
- この禁止は、lint の上限の表(`tools/lint-limits.table.ts`)の 1 つの行(rule は `type-assertion`、effect は `fail`、ground を持つ)が持ち、ESLint の設定(`tools/arch/src/eslint.config.mjs`)がその行から取る。禁止は 3 つの規則(`@typescript-eslint` の `consistent-type-assertions`(option `assertionStyle: "never"`)、`no-explicit-any`、`no-non-null-assertion`)で行い、行を除いて設定を作ると、この禁止は設定から消える。4 つの木の追跡する `.ts`、`.mts`、`.mjs` の file の全部に、設定がこの 3 つの規則を error として当てる。設定に、file や folder ごとの例外も、baseline も、許可の一覧も、別の経路の規則も足さない。`tools/arch/src/eslint.cautions.config.mjs` はこの行を持たない。禁止の範囲は、`__tests__/` の下と外、`.ts`、`.mts`、`.mjs` の全部である。definite assignment(`let x!: T`、`class A { b!: T }`)は、この unit の禁止の外である(項目 11)。
- 表の新しい行に、通る入力と赤になる入力の rule case(規則の名と message を確かめる)がある。赤になる入力は、型の断定、`<T>x`、`as unknown as T`、`any`、non-null の断定を、それぞれ含む。通る入力は、`as const` と `satisfies` を含む。
- merge のあとの v3 の木に、上の形の箇所が 1 つも無い。直しは、型の断定に頼らない書き方(型の絞り込み、検証、`satisfies`、型の注釈)で行い、外から見える挙動(出力、exit status、指摘の rule と文)を変えない。既存の test は、題も確かめる内容も変えずに緑のままで(例外は、表の行と `fail` の規則の一覧を固定している S0-1b-B の 2 つの test(`tools/arch/src/lint/__tests__/limits.test.ts` の、`fail` の行を数える test と、`fail` の規則の名を並べる test)で、新しい行に合わせた題と期待に直してよい)、`tools/` の coverage は 100% のままである。`v3:typecheck` も通る。
- `tools/arch/src/lint/carry-run.json` は、持ち込む予定の木の上の、ある時点の 1 回の run の記録であり、この unit は測り直さず、変えない。
- `arch/v3/work-units.json` に、この unit の行(id `S0-1b-L`)と、S0-4a の fixture の plant を lint で赤に戻す unit の行(id `S0-1b-M`、deps は `S0-4a` と `S0-1b-L`)がある。

## 2. Base

- dev: c6f65710c25180f04026494b2537c8b9d4c93afa
- needs: S0-1b-B

## 3. Read

- docs/rules/process/common/standards/brief-writing.md
- docs/rules/process/common/development-flow.md
- docs/rules/process/common/standards/push-and-merge.md
- docs/rules/process/common/standards/test-structure.md
- docs/rules/process/common/standards/review-viewpoints.md
- docs/rules/process/common/tooling/standards/tool-interface.md
- docs/rules/architecture/system/common/ARCH-0003-kaninabe-repository-structure.md
- docs/handoffs/S0-1b-B.md
- docs/handoffs/S0-1b-C.md
- tools/lint-limits.table.ts
- tools/arch/src/lint/rules.ts
- tools/arch/src/lint/__tests__/limits.test.ts
- tools/arch/src/eslint.config.mjs
- tools/arch/src/lint/ground.ts
- given: none

## 4. Scope

- may change: `tools/`
- must not change: `framework/`, `legacy/`, `.github/`, `.githooks/`, `scripts/`, `docs/rules/`, `basis-paths.tsv`, `architecture.json`, `bindings.yaml`, `tools/checks.table.ts`, `tools/git-boundaries.table.ts`, `tools/arch/src/eslint.cautions.config.mjs`, `tools/arch/src/lint/carry-run.json`, `compiler/`, `packages/`, `conformance/`, `**/.*`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/S0-1b-L.md | add | planner が積む brief |
| arch/v3/work-units.json | edit | この unit の行(S0-1b-L)と、plant の戻しの unit の行(S0-1b-M)を足す |
| tools/lint-limits.table.ts | edit | 新しい行を 1 つ足す |
| records/S0-1b-L.json | add | この unit の review 記録 |

## 6. Procedure

- 変更を実装する
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base の完全な id と一致する。
  measured: c6f65710c25180f04026494b2537c8b9d4c93afa(S0-1b-B の merge の commit)。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts","**/*.mts","**/*.mjs"],languageOptions:{parser:ts.parser},plugins:{"@typescript-eslint":ts.plugin},rules:{"@typescript-eslint/no-explicit-any":"error","@typescript-eslint/no-non-null-assertion":"error","@typescript-eslint/consistent-type-assertions":["error",{assertionStyle:"never"}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);const c={};for(const f of r)for(const m of f.messages){if(!String(m.ruleId).startsWith("@typescript-eslint/")){console.error("other diagnostic",m.ruleId);process.exit(2)}const k=m.ruleId+(f.filePath.includes("__tests__")?" test":" src");c[k]=(c[k]??0)+1}console.log(JSON.stringify(c));process.exitCode=Number(Object.keys(c).length===0)'`
  expected: exit 0 で、base の木に、直す箇所がある(この 3 つの規則は `as const` を許す)。
  measured: 310 file で、型の断定が test の下に 130 件と test の外に 52 件、non-null の断定が test の下に 39 件と test の外に 8 件(合計 229 か所、197 行、68 file)、`any` は 0 件(c6f6571 で測った)。
- command: `git grep -n -i -E "eslint-disable|eslint-enable|(v8|c8|istanbul) ignore" -- tools compiler packages conformance ':!tools/arch/src/lint/__tests__/limits.test.ts'`
  expected: exit 1 で、v3 の木に、検査を無効にする comment も、coverage から外す comment も無い(S0-1b-B の test が、無効化の comment を入力の文字列として持つ 1 つの file を除く)。
  measured: 出力なし(exit 1)。S0-1b-B の merge の commit(c6f6571)で測った。
- command: `git grep -n -i -E "consistent-type-assertions|no-explicit-any|no-non-null-assertion|assertionStyle" -- tools compiler packages conformance`
  expected: exit 1 で、v3 の木に、型の断定を禁じる設定も検査も、まだ無い。
  measured: 出力なし(exit 1)。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";const read=p=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map(l=>l.split("\t")[0]);for(const p of ["docs/handoffs/S0-1b-L.md","records/S0-1b-L.json","arch/v3/work-units.json","tools/lint-limits.table.ts","tools/arch/src/lint/rules.ts","tools/arch/src/lint/__tests__/limits.test.ts","tools/gate/src/x.ts","tools/gate/src/__tests__/x.test.ts"]){const match=x=>globMatches(x,p);console.log(p,classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some(match)?"allowed":"frozen",g.some(match)?"config":"-")}'`
  expected: exit 0 で、brief は brief で basis、記録は record で generated、work-units は design で basis、表と `__tests__` の下の file は basis、`tools/*/src/` の下の test でない file は implementation で、全部が凍結の許可内で、AI tool 設定の対象は無い。
  measured: S0-1b-B の merge の commit(c6f6571)で、8 件がこの組(表は stopper で basis、`rules.ts` と `tools/gate/src/x.ts` は implementation)で、allowed が 8 件、config は 0 件。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts","**/*.mts","**/*.mjs"],languageOptions:{parser:ts.parser},plugins:{"@typescript-eslint":ts.plugin},rules:{"@typescript-eslint/no-non-null-assertion":"error","@typescript-eslint/consistent-type-assertions":["error",{assertionStyle:"never"}]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);const c={};for(const f of r)for(const m of f.messages){if(!String(m.ruleId).startsWith("@typescript-eslint/")){console.error("other diagnostic",m.ruleId);process.exit(2)}const k=f.filePath.slice(process.cwd().length+1).split("/").slice(0,2).join("/");c[k]=(c[k]??0)+1}console.log(JSON.stringify(c))'`
  expected: exit 0 で、直す箇所の置き場が分かる。
  measured: 全部が `tools/` の下で、`tools/gate` が 167、`tools/metrics` が 32、`tools/arch` が 8、`tools/__tests__` が 6、`tools/shared` が 6、`tools/fixtures` が 5、`tools/quiet` が 4、`tools/coverage` が 1。compiler、packages、conformance は 0 件。


## 8. Done when

$BASE は実際の base、$TIP は各時点の head の完全な commit id である。$TESTS は、実際の base で `npm run v3:test` が言った passed の数に、この PR が足した rule case の数を加えた数である(足した数は PR の本文に書く)。対象の木を checkout し、`npm ci` を済ませてから回す。条件 2 と条件 3 の node の command は、取得や実行の失敗を exit 2、判定の赤を exit 1 で終える。ほかの command(npm、git、grep、vitest)は、失敗でも exit 0 にならない。

1. command: `npm run v3:lint`
   expected: exit 0 で、v3 の木に、型の断定も `any` も non-null の断定も無い。
   fails when: 直す箇所を 1 つでも残す(たとえば `__tests__/` の下の 169 件を残す)。
   when: before the push
2. command: `node --input-type=module -e 'try{const {ESLint}=await import("eslint");const {execFileSync}=await import("node:child_process");const ok=(c,m)=>{if(!c){console.error(m);process.exit(1)}};const e=new ESLint({overrideConfigFile:"tools/arch/src/eslint.config.mjs",allowInlineConfig:false});const names=["@typescript-eslint/consistent-type-assertions","@typescript-eslint/no-explicit-any","@typescript-eslint/no-non-null-assertion"],files=execFileSync("git",["ls-files","tools","compiler","packages","conformance"],{encoding:"utf8"}).trim().split("\n").filter(f=>/\.(ts|mts|mjs)$/.test(f));for(const f of files){const c=await e.calculateConfigForFile(f);ok(c!==undefined,"ignored: "+f);for(const n of names)ok(c.rules?.[n]?.[0]===2||c.rules?.[n]?.[0]==="error","not error: "+n+" "+f);ok(c.rules[names[0]]?.[1]?.assertionStyle==="never"&&!c.rules[names[1]]?.[1]?.ignoreRestArgs,"weak option: "+f)}const bad=["export const a = (x: unknown): string => x as string;\n","export const a = (x: unknown): string => <string>x;\n","export const a = (x: unknown): string => x as unknown as string;\n","export const a = (x: any): number => 1;\n","export const a = (x: string | undefined): string => x!;\n","/* eslint-disable */\nexport const a = (x: unknown): string => x as string;\n"],good=["export const a = [1] as const;\n","export const a = { b: 1 } satisfies { b: number };\n"],paths=[];for(const d of ["tools/arch/src","tools/gate/src","tools/metrics/src","compiler/x/src","packages/x/src","conformance/x"])for(const t of ["","__tests__/"])for(const x of ["ts","mts"])paths.push(d+"/"+t+"case."+x);for(const f of paths){for(const c of bad)ok((await e.lintText(c,{filePath:f}))[0].messages.some(i=>names.includes(i.ruleId)),"not red: "+f+" "+JSON.stringify(c));for(const c of good)ok((await e.lintText(c,{filePath:f}))[0].messages.length===0,"red: "+f+" "+JSON.stringify(c))}const m=(await e.lintText("export const a = (x) => x;\n",{filePath:"tools/arch/src/case.mjs"}))[0].messages;ok(m.length===0,"mjs red")}catch(err){console.error(err);process.exit(2)}'`
   expected: exit 0 で、4 つの木の追跡する `.ts`、`.mts`、`.mjs` の全部に、設定が 3 つの規則を error として当て(無視する file も、規則を外す block も無い)、6 つの木の置き場 × `__tests__/` の内と外 × `.ts`、`.mts` の path で、6 つの赤の入力(型の断定、`<T>x`、`as unknown as T`、`any`、non-null の断定、無効化の comment つきの型の断定)が規則の名つきで赤になり、2 つの通る入力(`as const`、`satisfies`)が通る。
   fails when: 型の断定、`<T>x`、`as unknown as T`、`any`、non-null の断定のどれかを許す。`as const` か `satisfies` を禁じる。無効化の comment で赤が消える。設定が `__tests__/` の下か、1 つの folder の下か、1 つの file か、`.mjs` だけ規則を外すか弱める(file ごとの block を足す、`ignores` で外す、option を `assertionStyle: "as"` や `ignoreRestArgs` に変える)。
   when: before the push
3. command: `node --input-type=module -e 'try{const {lintLimits}=await import("./tools/lint-limits.table.ts");const {blocksOf}=await import("./tools/arch/src/lint/rules.ts");const ok=(c,m)=>{if(!c){console.error(m);process.exit(1)}};const names=(rows,effect,severity)=>new Set(blocksOf(rows,effect,severity).flatMap(b=>Object.keys(b.rules))),three=["@typescript-eslint/consistent-type-assertions","@typescript-eslint/no-explicit-any","@typescript-eslint/no-non-null-assertion"],row=lintLimits.filter(r=>r.rule==="type-assertion");ok(row.length===1,"rows");ok(row[0].effect==="fail","effect");ok(row[0].ground.length>0,"ground");const without=lintLimits.filter(r=>r.rule!=="type-assertion");for(const n of three){ok(names(lintLimits,"fail","error").has(n),"missing "+n);ok(!names(without,"fail","error").has(n),"hard-coded "+n);ok(!names(lintLimits,"caution","warn").has(n),"in cautions "+n)}}catch(err){console.error(err);process.exit(2)}'`
   expected: exit 0 で、表に rule が `type-assertion` の行がちょうど 1 つあり、effect が `fail` で ground が空でなく、`rules.ts` が `fail` の設定の block をその行から作り、その行を除くと 3 つの規則が消え、`caution` の block は 3 つの規則を持たない。
   fails when: 3 つの規則を、表の行を通さずに `rules.ts` に直書きする。行の effect が `fail` でない。`caution` の block に規則を足す。
   when: before the push
4. command: `npx vitest run -c vitest.v3.config.mts tools/arch/src/lint`
   expected: exit 0 で、新しい行の rule case と、直した 2 つの test が通る。
   fails when: 新しい行の規則の写しを `rules.ts` から外す(rule case が赤の入力を見逃して赤になる)。
   when: before the push
5. command: `npm run v3:test | grep -F "v3:test: ok, $TESTS passed, 0 failed"`
   expected: exit 0 で、v3 の test が全部通り、coverage が 100% のままで、passed の数が $TESTS と同じである。
   fails when: 型の断定を外した結果、判定が変わる。届かなくなった分岐を残す(coverage が 100% を割る)。test を消す。
   when: before the push
6. command: `npm run v3:typecheck`
   expected: exit 0 で、v3 の木の type check が通る。
   fails when: 型の断定を外した箇所の型が合わない。
   when: before the push
7. command: `git grep -n -i -E "eslint-disable|eslint-enable|(v8|c8|istanbul) ignore" -- tools compiler packages conformance ':!tools/arch/src/lint/__tests__/limits.test.ts'`
   expected: exit 1 で、出力がない。
   fails when: 検査を無効にする comment か、coverage から外す comment を足す。
   when: before the push
8. command: `node tools/arch/src/cli.ts check`
   expected: exit 0 で、arch check: green。
   fails when: 新しい行か work-units の行が、arch の検査(`arch work-units` を含む)を赤にする。
   when: before the push
9. command: `node --input-type=module -e 'try{const {readFileSync}=await import("node:fs");const rows=JSON.parse(readFileSync("arch/v3/work-units.json","utf8")).units,ok=(c,m)=>{if(!c){console.error(m);process.exit(1)}},l=rows.filter(r=>r.id==="S0-1b-L"),m=rows.filter(r=>r.id==="S0-1b-M");ok(l.length===1,"S0-1b-L rows");ok(m.length===1,"S0-1b-M rows");ok(JSON.stringify([...m[0].deps].sort())===JSON.stringify(["S0-1b-L","S0-4a"]),"S0-1b-M deps");ok(JSON.stringify(l[0].deps)===JSON.stringify(["S0-1b-B"]),"S0-1b-L deps")}catch(err){console.error(err);process.exit(2)}'`
   expected: exit 0 で、work-units の表に、S0-1b-L の行がちょうど 1 つ(deps は `S0-1b-B`)、S0-1b-M の行がちょうど 1 つ(deps は `S0-4a` と `S0-1b-L` の 2 つ)ある。
   fails when: どちらかの行が無い、重複する、S0-1b-M の deps の片方を落とす、S0-1b-L の deps を変える。
   when: before the push
10. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-L.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-L",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0 で、push する head までの全差分が項目 4 に収まる。
   fails when: 項目 4 に無い file を変える。`must not change` の file を変える。
   when: before the push
11. command: `npm run v3:lint`
   expected: exit 0 で、PR の最後の head の v3 の木に、型の断定も `any` も non-null の断定も無い。
   fails when: 最初の push のあとの直しか、積み直しで取り込んだほかの unit の変更が、型の断定を足す。
   when: on the PR
12. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-L.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-L",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0 で、PR の最後の head までの全差分が項目 4 に収まる。
   fails when: 記録の file が差分に無い。
   when: on the PR

## 10. Left to the implementer

- 新しい行の value と ground の文、`rules.ts` の中の、行を 3 つの規則に写す形。決めたことを PR の本文に書く。
- 既存の箇所の、型の断定に頼らない書き方(型の絞り込み、検証、型の注釈、`satisfies` など)の選び方。
- 直しを行う file の順と、commit の分け方。

## 11. Not in this unit

- S0-4a の fixture の plant を lint で赤にする戻し(この PR では行わない。S0-4a の merge のあとの戻しは unit S0-1b-M が行う。この PR は、その行を work-units に足す)。
- definite assignment(`let x!: T`、`class A { b!: T }`)を禁じること。`tools/arch/src/lint/carry-run.json` の測り直しと、`docs/known-gaps.md` の変更。
- CI、local-pass、commit の hook に `v3:lint` を載せること(S0-1b-D)。
- 上限の表の既存の 7 行の変更、`caution` の設定の変更。
- 凍結した木(`framework/`、`legacy/`)の変更。
- 挙動の変更、test の題と期待の変更、test の追加と削除(足す rule case と、項目 1 が例外とした S0-1b-B の 2 つの test の直しを除く)。

## 12. Stops

- 項目 7 の事実が変わった、または確かめられないときは、planner に報告し、strategist の判断を待つ。
- 挙動を変えないと、または型や関数を設計し直さないと、型の断定を外せない箇所があるときは、baseline も例外も許可の一覧も足さずに止まり、planner に報告する。
- 既存の test(項目 1 が例外とした 2 つの test を除く)の題か期待を変えないと通らない、test を足さないと coverage が 100% にならない、または test と決まりが矛盾して見えるときは、止まって planner に報告する。
- 項目 4 の範囲外の変更が要るとき、または PR が 1 つの PR の大きさの上限(1,800 行。pr-gate が見る)に収まらない見込みになったときは、続けずに planner に報告する。
