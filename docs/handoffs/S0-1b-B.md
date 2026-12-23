# Brief S0-1b-B: v3 の lint の上限の表と、表から値を取る ESLint の設定と、上限ごとの rule case と、持ち込む予定の木の上の run の記録を置く

Version 4.

Cast: default

Started: 2026-12-23T04:43Z

Kind: stopper

## 1. Goal

- v3 の lint の上限は、`tools/lint-limits.table.ts` の 1 つの typed な表が持つ。行は rule、value、effect(`fail`、`caution`、`measure` のどれか)、ground を持つ。行は given の 7 行である。effect が `fail` の行は、複雑度が 10 を超える関数(`switch` は 1 回と数える)と、型の注釈 `boolean` を持つ引数(既定値つきを含む)である。effect が `caution` の行は、code の行で 300 行を超える file、code の行で 60 行を超える関数、3 を超える深さ、3 を超える引数、test の中の 4 を超える callback の入れ子である。
- 行と ESLint の規則の対応は、次のとおりである。`complexity` は規則 `complexity`(option `variant: "modified"`)、`boolean-parameter` は規則 `no-restricted-syntax` の 2 つの選択子(`:function > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]` と `:function > AssignmentPattern > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]`。S0-1b-C の完了の条件と同じ)、`file-code-lines` は `max-lines`、`function-code-lines` は `max-lines-per-function`(どちらも、空行と comment の行を数えない)、`depth` は `max-depth`、`parameters` は `max-params`、`test-callback-depth` は `max-nested-callbacks`(`__tests__/` の下の file だけに当てる)である。
- `tools/arch/src/eslint.config.mjs` は effect が `fail` の行だけを error の規則に、`tools/arch/src/eslint.cautions.config.mjs` は effect が `caution` の行だけを warning の規則にする。どちらの設定も、上限の数値を自分では持たず、表の行から取る。表に無い規則は持たない。読む file は、`.ts`、`.mts`、`.mjs` である。どちらの設定も、4 つの木(`tools/`、`compiler/`、`packages/`、`conformance/`)の file を 1 つも読み飛ばさず、file や folder ごとに規則や値を変えない(`test-callback-depth` の行を `__tests__/` の下だけに当てることのほか)。
- `npm run v3:lint` は、quiet の行 `v3:lint` を通して、command `npx eslint --no-inline-config --max-warnings 0 -c tools/arch/src/eslint.config.mjs tools compiler packages conformance` を走らせる。4 つの木の下の、どの深さの `.ts`、`.mts`、`.mjs` の file に違反があっても exit 1 で、行の中の無効化の comment を置いても違反は残る。S0-1b-C の merge のあとの木では exit 0 である。`v3:lint` は、追加の引数を 1 つも受け取らない。引数を渡すと、lint を走らせずに、`quiet: <最初の引数> cannot be changed for v3:lint` の 1 行を出して exit 2 で終わる。木は、ESLint の baseline の file(`eslint-suppressions.json`)を持たない。
- `caution` の設定で回した ESLint は、当たった場所を一覧に出し、違反があっても exit 0 で終わる。
- 表の行ごとに、通る入力の test と、赤になる(`caution` では一覧に出る)入力の test があり、後者は規則の名と message を確かめる。effect が `fail` の行の ground が空であれば、実物の表を読む test が赤になり、その失敗の message が、その行の rule の名を持つ。
- 根の `package.json` の devDependencies に eslint と typescript-eslint があり、lockfile が解決する版は base のまま(eslint 9.39.5、typescript-eslint 8.70.1)である。
- `tools/arch/src/lint/carry-run.json` は、持ち込む予定の木(設計の記録の carry の行が名指す、いまの 9 つの path)の上で、2 つの設定を 1 回走らせた結果の記録である。path ごとに、読んだ file の数(その path の下の、追跡する `.ts`、`.mts`、`.mjs` の file の数と同じ)と、規則ごとの件数を持ち、走らせた eslint と typescript-eslint の版と、走らせた時の `framework` の tree の id を持つ。凍結した木の file は 1 つも変えない。
- `docs/known-gaps.md` が、次のことを 1 つの項目として持つ。CI、local-pass、commit の hook が `v3:lint` を回さないこと。boolean の引数の行が、型の注釈 `boolean` を持つ引数だけを見て、ほかの形(既定値だけで boolean になる引数、型の注釈が無く文脈から boolean になる引数、body の無い宣言の引数、boolean を含む union、parameter property、分割代入の引数、rest の引数、boolean の別名)を見ないことと、その形ごとの実測の件数(型の注釈が無く文脈から boolean になる引数は、`__tests__/` の外の件数も)。根に追跡しない `eslint-suppressions.json` がある手元の木では、ESLint がそれを当てて違反を隠し、`v3:lint` がそれを断らないこと。`caution` の run に script が無く、一覧を保存し答える者がまだ無いこと。表を見る検査がまだ無いこと。run の記録を、持ち込む予定の木が変わったときに測り直すものが無いこと。
- この unit の merge のあとも、CI の job `v3-tree` が回す `npm run v3:typecheck`、`npm run v3:test`、`npm run v3:arch` は通る。

## 2. Base

- dev: e7239bfbbddeadd0d111d5401a84281ca84a5a9b
- needs: S0-1b-C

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
- docs/handoffs/S0-1b-B0.md
- docs/handoffs/S0-1b-C.md
- basis-paths.tsv
- tests/basis-paths/classify-paths.test.mjs
- package.json
- vitest.v3.config.mts
- tools/tsconfig.json
- tools/outside.table.ts
- tools/checks.table.ts
- tools/shared/src/commands.ts
- tools/quiet/src/rows.table.ts
- tools/quiet/src/args.ts
- tools/quiet/src/main.ts
- tools/quiet/src/parsers/registry.ts
- tools/quiet/src/__tests__/rows.test.ts
- tools/__tests__/typecheck-cover.test.ts
- tools/arch/src/script-direct.ts
- tools/gate/ai-tool-config.tsv
- given: `tools/lint-limits.table.ts`(lint の上限の表。行の型と、7 つの行の rule、value、effect、ground を決める)。planner が brief と一緒に実際の base に積む。review の依頼には、手元の file を読めない役のために、表の全文(28 行、2,474 byte)と SHA-256 と byte 数を、元の byte 列に戻せる形で載せる

## 4. Scope

- may change: `tools/arch/src/lint/`, `tools/quiet/src/`
- must not change: `tools/quiet/src/cli.ts`, `tools/quiet/src/main.ts`, `tools/quiet/src/commands.table.ts`, `tools/gate/`, `tools/shared/`, `tools/metrics/`, `tools/checks.table.ts`, `tools/git-boundaries.table.ts`, `basis-paths.tsv`, `bindings.yaml`, `architecture.json`, `arch/`, `docs/rules/`, `.github/`, `.githooks/`, `scripts/`, `tests/`, `legacy/`, `framework/`, `compiler/`, `packages/`, `conformance/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/S0-1b-B.md | add | planner が積む brief |
| tools/lint-limits.table.ts | add | given。lint の上限の表。1 byte も変えない |
| tools/arch/src/eslint.config.mjs | add | `fail` の設定。`v3:lint` と、後の unit が同じ path を読む |
| tools/arch/src/eslint.cautions.config.mjs | add | `caution` の設定。失敗しない 2 つ目の run が読む |
| tools/arch/src/lint/carry-run.json | add | 持ち込む予定の木の上の 1 回の run の記録。項目 8 の条件が、この path と欄を読む |
| tools/tsconfig.json | edit | 根の表を type check の範囲に足す 1 か所 |
| tools/__tests__/typecheck-cover.test.ts | edit | type check の範囲の test が、根の表を名で挙げている |
| tools/outside.table.ts | edit | 根の script `v3:lint` の行 |
| tools/README.md | edit | 定義の表から `arch sync` が書き直す一覧 |
| package.json | edit | script `v3:lint` と、devDependencies の eslint と typescript-eslint |
| package-lock.json | edit | 根の devDependencies の変更に伴う lockfile |
| docs/known-gaps.md | edit | 足す 1 つの項目 |
| tests/basis-paths/classify-paths.test.mjs | edit | 逆向きの見張りの、例外の list に足す 1 行。足すのは、その 1 行だけ |
| records/S0-1b-B.json | add | review 記録 |

## 5. Commits

- 最初に、brief と given(`tools/lint-limits.table.ts`)を、planner が基準の commit として積む。implementer は、受け取った列をそのまま先頭に使う。
- 続く基準の commit に、test(`__tests__/` の下)、`tools/tsconfig.json`、`docs/known-gaps.md` を積む。
- 実装の commit に、`tools/arch/src/` と `tools/quiet/src/` の下の、test でない file を積む(2 つの設定、`tools/arch/src/lint/` の code と run の記録、`tools/quiet/src/` の test でない file)。
- そのあとの基準の commit に、`package.json`、`package-lock.json`、`tools/outside.table.ts`、`tools/README.md` を一緒に積む(script の key とその行は同じ commit に積む。tool-interface.md の「定義」)。この commit を実装の commit のあとに置くのは、定義の表と根の `package.json` を stage した commit では commit の hook が arch と型を回すからである(development-flow.md の「commit の前の検査。」と「順番(関門が見るもの)。」の、あとから基準を直すときの形)。
- `tests/basis-paths/classify-paths.test.mjs` の例外の 1 行は、run の記録(`tools/arch/src/lint/carry-run.json`)を足した実装の commit よりあとの基準の commit に積む(development-flow.md の「順番(関門が見るもの)。」の、あとから基準を直すときの形)。同じ test は、当たる path の無い例外も赤にするので、記録の file より前の commit には積まない。
- records の generated だけの commit は、基準の commit と実装の commit と分ける。

## 6. Procedure

- 変更を実装する
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base の完全な id と一致する。
  measured: `e7239bfbbddeadd0d111d5401a84281ca84a5a9b`
- command: `git ls-files docs/handoffs/S0-1b-C.md`
  expected: 実際の base では、S0-1b-C の brief の path が出る(S0-1b-C が先に merge されている)。
  measured: `docs/handoffs/S0-1b-C.md`。e7239bf は S0-1b-C の merge の commit である。この項目の実測は、どれもこの commit のものである。
- command: `node --version`
  expected: Node 24 系である。
  measured: `v24.24.0`
- command: `node -e 'for(const n of ["eslint","typescript-eslint","typescript","vitest"])console.log(n,require("./node_modules/"+n+"/package.json").version)'`
  expected: lockfile が解決している eslint と typescript-eslint の版が分かる。この unit はこの版を使い、新しい版を入れない。
  measured: eslint 9.39.5、typescript-eslint 8.70.1、typescript 5.9.3、vitest 4.1.12。`npm ci --ignore-scripts` を済ませた木で測った(項目 7 のほかの事実も同じ)。eslint と typescript-eslint は、凍結した木の workspace(`framework/lint-config`)の依存として、根の `node_modules` に入っている。
- command: `node -e 'const p=require("./package.json");console.log(Object.keys(p.devDependencies).join(" "));console.log(Object.keys(p.scripts).filter(s=>s.startsWith("v3:")).join(" "))'`
  expected: 根の devDependencies に eslint と typescript-eslint が無く、script `v3:lint` が無い。
  measured: devDependencies は @vitest/coverage-v8、typescript、vitest、zod。v3 の script は v3:arch、v3:test、v3:typecheck。
- command: `git ls-files docs/handoffs/S0-1b-B.md records/S0-1b-B.json tools/lint-limits.table.ts tools/arch/src/eslint.config.mjs tools/arch/src/eslint.cautions.config.mjs tools/arch/src/lint`
  expected: no output
  measured: 出力なし。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";const read=p=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map(l=>l.split("\t")[0]);for(const p of ["docs/handoffs/S0-1b-B.md","records/S0-1b-B.json","tools/lint-limits.table.ts","tools/arch/src/eslint.config.mjs","tools/arch/src/eslint.cautions.config.mjs","tools/arch/src/lint/rules.ts","tools/arch/src/lint/carry-run.json","tools/arch/src/lint/__tests__/limits.test.ts","tools/quiet/src/rows.table.ts","tools/quiet/src/args.ts","tools/quiet/src/__tests__/rows.test.ts","tools/__tests__/typecheck-cover.test.ts","tools/tsconfig.json","tools/outside.table.ts","tools/README.md","package.json","package-lock.json","docs/known-gaps.md","tests/basis-paths/classify-paths.test.mjs","eslint.config.mjs"]){const match=x=>globMatches(x,p);console.log(p,classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some(match)?"allowed":"frozen",g.some(match)?"config":"-")}'`
  expected: brief は brief で basis、記録は record で generated、ほかは stopper。`tools/*/src/` の下の test でない file は implementation で、表、test、`tools/tsconfig.json`、`tools/outside.table.ts`、`tools/README.md`、`package.json`、`package-lock.json`、`docs/known-gaps.md` は basis。根の `eslint.config.mjs` だけが凍結で、ほかは凍結の許可内。AI tool 設定の対象は `package.json` だけである。
  measured: 20 件が上記の組。implementation は 2 つの設定、`tools/arch/src/lint/rules.ts`、`tools/arch/src/lint/carry-run.json`、`tools/quiet/src/rows.table.ts`、`tools/quiet/src/args.ts` の 6 件。`tests/basis-paths/classify-paths.test.mjs` は stopper で basis。allowed 19 件、frozen は根の `eslint.config.mjs` の 1 件、config は `package.json` の 1 件。`tools/arch/src/lint/` の下の `rules.ts` と test の名前は、class を測るための例である。
- command: `grep -cP '^basis\ttools/lint-limits\.table\.ts\t' basis-paths.tsv`
  expected: `1`。S0-1b-B0 が足した行があり、表は行に当たって basis である。
  measured: `1`
- command: `grep -n -E "LOOKS_LIKE =|EXCEPTIONS = \[|matches no guarded path" tests/basis-paths/classify-paths.test.mjs`
  expected: 逆向きの見張りの test が、basis でない class の path のうち、test か data に見えるもの(`.json` で終わる path を含む)を赤にし、例外を理由つきで名指す list を持ち、当たる path の無い例外も赤にすることが分かる。`tools/arch/src/lint/carry-run.json` は implementation で `.json` なので、例外の行が要る。
  measured: 1069 行目、1070 行目、1084 行目の 3 件。例外は 3 行(workflow、workflow の template、`records/` の下の記録)。記録の file を足した木では、例外の行が無いとこの test は赤で、その path だけに当たる 1 行を足すと通った。記録の file が無い木に同じ 1 行を足すと、当たる path の無い例外として赤だった。
- command: `sh -c "grep -oE '^[0-9]+\\. ' docs/known-gaps.md | tail -1"`
  expected: 割り当て済みの最後の番号が分かる。この unit は、実際の base の最後の番号の次を 1 つ割り当てる。参照する番号は無い。
  measured: `106. `
- command: `git grep -n -i -E "eslint|v3:lint" -- tools/README.md tools/checks.table.ts tools/outside.table.ts tools/quiet/src/rows.table.ts "tools/*/src/commands.table.ts" tools/gate/src/local-pass/rows.ts tools/gate/src/pre-commit/rows.ts .githooks`
  expected: v3 の木を lint する tool も検査も行も無い。
  measured: 凍結した木の lint の行(`lint:spec-tools`)の 2 件だけ(`tools/README.md` と `tools/outside.table.ts`)。
- command: `git ls-files "eslint.config.*" "tools/**/eslint.config.*" "compiler/**/eslint.config.*" "packages/**/eslint.config.*" "conformance/**/eslint.config.*"`
  expected: no output
  measured: 出力なし。ESLint の設定は、凍結した木(`framework/` と `legacy/spec-tools`)にだけある。
- command: `git grep -n -i -E "eslint|v3:lint" -- .github/workflows/ci.yml`
  expected: exit 1
  measured: exit 1。CI の workflow は ESLint も `v3:lint` も名指さない(凍結した木の lint は `npm run lint:framework` と `npm run lint:spec-tools` の名で回る)。
- command: `git grep -l -E "max-lines-per-function|max-depth|max-params|max-nested-callbacks|max-lines|complexity" -- "*.mjs" "*.mts" "*.ts" "*.js" ":!framework" ":!legacy"`
  expected: exit 1
  measured: exit 1。大きさと複雑度の規則を設定する code は、凍結した木(`framework/` と `legacy/`)の外に無い。
- command: `git grep -n -E "max-lines-per-function|max-depth|max-params|max-nested-callbacks|max-lines|cyclomatic" -- docs/rules`
  expected: ルール文書が、大きさの規則を述べる箇所が分かる。どれも凍結した木と製品の木の規則で、`tools/`、`compiler/`、`packages/`、`conformance/` を対象にしない。この unit の検査と重ならず、この unit はこれらの文書を変えない。
  measured: 9 行。enforcement-matrix.md の 156 から 159 行目(関数 180 行、深さ 4、引数 7 と、その対象外。製品と `framework` の `src/` の規則)と 317 行目(`legacy/spec-tools` の規則)、file-size.md の 25 と 26 行目(300 行の宣言。空行と comment を数える)、naming-and-placement.md の 210 行目、scripts-code-quality.md の 36 行目(`legacy/spec-tools` の 300 行の信号)。
- command: `git grep -c "holds exactly the eight rows" -- tools/quiet/src/__tests__/rows.test.ts`
  expected: quiet の行の test が、行の数と順を固定している。行を足すときは、この test を先に直す。
  measured: `tools/quiet/src/__tests__/rows.test.ts:1`。同じ test は、名前が `v3:` で始まる根の script の全部に行があることと、`v3:test` のほかの行が断る引数を持たないことも確かめる。
- command: `grep -n "startsWith" tools/quiet/src/args.ts`
  expected: quiet が断る引数の当て方が分かる。断るのは、行の `fixed` の名前そのもの、名前に `=` が続くもの、名前に `.` が続くものだけで、追加の引数を全部断る行の形は、まだ無い。
  measured: 7 行目の 1 件。
- command: `grep -n "cannot be changed for" tools/quiet/src/main.ts`
  expected: quiet が引数を断るときに出す文が分かる。この file は、この unit で変えない(項目 4)。
  measured: 137 行目の 1 件。文は `quiet: <引数> cannot be changed for <行の名前>` で、そのあと exit 2 で終わる。
- command: `git grep -c "\"git-boundaries.table.ts\", \"__tests__\"" -- tools/__tests__/typecheck-cover.test.ts tools/tsconfig.json`
  expected: type check の範囲は、根の表を名で挙げる。根に表を足すときは、この 2 つの file を直す。
  measured: `tools/__tests__/typecheck-cover.test.ts:1` と `tools/tsconfig.json:1`。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const sel=[":function > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]",":function > AssignmentPattern > Identifier[typeAnnotation.typeAnnotation.type=TSBooleanKeyword]"];const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts","**/*.mts","**/*.mjs"],languageOptions:{parser:ts.parser},rules:{complexity:["error",{max:10,variant:"modified"}],"no-restricted-syntax":["error",...sel.map(selector=>({selector,message:"boolean parameter"}))]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);const n={};for(const f of r)for(const m of f.messages)n[m.ruleId]=(n[m.ruleId]??0)+1;console.log(r.length,JSON.stringify(n))'`
  expected: S0-1b-C の merge のあとの実際の base では、`fail` の 2 つの行に当たる場所が無い(規則ごとの件数の object が空である)。件数が 0 でなければ、この unit は着工しない(項目 12)。
  measured: e7239bf では、291 file(どれも `.ts`)で、規則ごとの件数の object は空である(`291 {}`)。S0-1b-C が 20 件を直したあとの木である。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const c={skipBlankLines:true,skipComments:true};const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts","**/*.mts","**/*.mjs"],languageOptions:{parser:ts.parser},rules:{"max-lines":["warn",{max:300,...c}],"max-lines-per-function":["warn",{max:60,...c}],"max-depth":["warn",3],"max-params":["warn",3]}},{files:["**/__tests__/**"],rules:{"max-nested-callbacks":["warn",4]}}]});const r=await e.lintFiles(["tools","compiler","packages","conformance"]);const n={};for(const f of r)for(const m of f.messages)n[m.ruleId]=(n[m.ruleId]??0)+1;console.log(r.length,JSON.stringify(n))'`
  expected: base の v3 の木が、`caution` の 5 つの行にいくつ当たるかが分かる。件数は S0-1b-C の merge で動いてよい。
  measured: 291 file で、引数 80 件、関数の行数 44 件、file の行数 9 件、深さ 0 件、test の callback の入れ子 0 件の、合わせて 133 件。
- command: `node --input-type=module -e 'import {ESLint} from "eslint";import ts from "typescript-eslint";const B="TSBooleanKeyword",P=":function > ",D=":function > AssignmentPattern",U="[typeAnnotation.typeAnnotation.type=TSUnionType]:has(TSTypeAnnotation > TSUnionType > "+B+")",rows=[["annotated",P+"Identifier[typeAnnotation]"],["annotated with a default",D+" > Identifier.left[typeAnnotation]"],["annotated boolean",P+"Identifier[typeAnnotation.typeAnnotation.type="+B+"]"],["annotated boolean with a default",D+" > Identifier[typeAnnotation.typeAnnotation.type="+B+"]"],["boolean by default only",D+":matches([right.value=true],[right.value=false]) > Identifier.left:not([typeAnnotation])"],["union with boolean",P+"Identifier"+U],["union with boolean and a default",D+" > Identifier"+U],["parameter property","TSParameterProperty Identifier[typeAnnotation.typeAnnotation.type="+B+"]"],["declaration without a body",":matches(TSMethodSignature,TSFunctionType,TSDeclareFunction,TSEmptyBodyFunctionExpression,TSCallSignatureDeclaration,TSConstructSignatureDeclaration,TSConstructorType) > Identifier[typeAnnotation.typeAnnotation.type="+B+"]"],["destructured",P+":matches(ObjectPattern,ArrayPattern) "+B],["rest",P+"RestElement "+B]];const e=new ESLint({overrideConfigFile:true,allowInlineConfig:false,overrideConfig:[{files:["**/*.ts","**/*.mts","**/*.mjs"],languageOptions:{parser:ts.parser},rules:{"no-restricted-syntax":["error",...rows.map(([message,selector])=>({selector,message}))]}}]});const n=Object.fromEntries(rows.map(([m])=>[m,0])),under={};const r=await e.lintFiles(["tools","compiler","packages","conformance"]);for(const f of r)for(const m of f.messages){n[m.message]++;if(m.message==="boolean by default only")under[String(f.filePath.includes("/__tests__/"))]=(under[String(f.filePath.includes("/__tests__/"))]??0)+1}console.log(r.length,JSON.stringify(n),JSON.stringify(under))'`
  expected: v3 の木の引数の形ごとの数が、構文で分かる。型の注釈を持つ引数のうち、`boolean` と書いたものが、`fail` の行が止める場所である。そのあとに出る形は、`fail` の行が見ない形で、その件数を `docs/known-gaps.md` の項目に書く。S0-1b-C の merge のあとは、`boolean` と書いた引数は 0 で、ほかの数は動いてよい。
  measured: 291 file。型の注釈を持つ引数は 1,919(既定値なし 1,817、既定値つき 102)。そのうち `boolean` と書いたものは 0。見ない形は、既定値だけで boolean になる引数 9(9 件とも `__tests__/` の下)、boolean を含む union 0、parameter property 0、body の無い宣言の引数 5、分割代入の引数 0、rest の引数 0。型の注釈が無く文脈から boolean になる引数と、boolean の別名は、構文では数えられない(次の事実が、型の情報で数える)。
- command: `node --input-type=module -e 'import ts from "typescript";import {execFileSync} from "node:child_process";const files=execFileSync("git",["ls-files","tools","compiler","packages","conformance"],{encoding:"utf8"}).trim().split("\n").filter(f=>f.endsWith(".ts")),program=ts.createProgram(files,{strict:true,noEmit:true,allowImportingTsExtensions:true,module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,target:ts.ScriptTarget.ESNext,skipLibCheck:true,resolveJsonModule:true}),checker=program.getTypeChecker(),n={};for(const f of files){const sf=program.getSourceFile(f),visit=node=>{if(ts.isParameter(node)&&node.parent.body&&/^(boolean|true|false)( \| undefined)?$/.test(checker.typeToString(checker.getTypeAtLocation(node)))){const kind=(node.type?node.type.kind===ts.SyntaxKind.BooleanKeyword?"annotated":"other-annotation":node.initializer?"default-only":"no-annotation")+(f.includes("/__tests__/")?" test":" source");n[kind]=(n[kind]??0)+1;console.log(kind+" "+f+":"+(sf.getLineAndCharacterOfPosition(node.getStart(sf)).line+1))}ts.forEachChild(node,visit)};visit(sf)}console.log(JSON.stringify(n))'`
  expected: 型の情報で見て boolean(`boolean`、`true`、`false`、それらと `undefined` の union)になる、本体のある関数の引数の件数が、形ごとに分かる。command は S0-1b-C の brief の項目 7 のものと同じで、同じ木では同じ数になる。`fail` の行が見ない形のうち、型の注釈が無く文脈から boolean になる引数(`no-annotation`。`source` は `__tests__/` の外)と、別名の型などの `boolean` でない注釈で boolean になる引数(`other-annotation`)の件数を、`docs/known-gaps.md` の項目に書く。S0-1b-C の merge のあとは、`annotated` は出力に無く、ほかの数は動いてよい。
  measured: `no-annotation test` 14、`default-only test` 9、`no-annotation source` 4。`annotated` は出力に無い。型の注釈が無く文脈から boolean になる引数は 18 件で、そのうち `__tests__/` の外の 4 件は、tools/gate/src の judge.ts の 57 行目、local-pass/local.ts の 42 行目、node-io.ts の 8 行目、pre-commit/hook.ts の 29 行目である。`other-annotation` は 0 件。
- command: `node --input-type=module -e 'import {Linter} from "eslint";const l=new Linter();const run=code=>l.verify(code,[{rules:{complexity:["error",{max:10,variant:"modified"}]}}]).map(m=>m.message);const sw="function f(x){switch(x){"+Array.from({length:30},(_,i)=>"case "+i+": return "+i+";").join("")+"default: return -1;}}";const ifs="function g(x){"+Array.from({length:10},(_,i)=>"if(x==="+i+")return "+i+";").join("")+"return -1;}";console.log(JSON.stringify([run(sw),run(ifs)]))'`
  expected: この版の ESLint の規則 `complexity` は、option `variant: "modified"` で `switch` を 1 回と数える。
  measured: `[[],["Function 'g' has a complexity of 11. Maximum allowed is 10."]]`。30 の `case` を持つ `switch` は指摘が無く、10 の `if` は複雑度 11 で指摘される。
- command: `node -e 'const {execFileSync}=require("node:child_process");for(const p of process.argv.slice(1)){const f=execFileSync("git",["ls-files","--",p],{encoding:"utf8"}).split("\n").filter(Boolean),k={};for(const x of f.filter(x=>/\.(ts|mts|mjs)$/.test(x))){const e=x.split(".").pop();k[e]=(k[e]??0)+1}console.log(p,f.length,JSON.stringify(k))}' framework/adapters/postgrest framework/adapters/supabase-session framework/adapters/log-axiom framework/runtime/testing/local framework/runtime/testing/pg framework/runtime/testing/contract framework/runtime/src/domain/markdown.ts framework/runtime/src/domain/markdown-view.ts framework/lint-config`
  expected: 持ち込む予定の 9 つの path が、どれも追跡する file を持ち、`.ts`、`.mts`、`.mjs` の file を持つ。
  measured: 追跡する file は 29、36、11、11、6、13、1、1、60。そのうち `.ts`、`.mts`、`.mjs` の file は 24、31、6、11、6、13、1、1、59 の、合わせて 152(`.ts` 56、`.mts` 35、`.mjs` 61)。
- command: `git rev-parse HEAD:framework`
  expected: 凍結した木 `framework` の tree の id が分かる。run の記録は、走らせた時のこの id を持つ。
  measured: `7513a4a6338fa066c4ab9c4ae5c219fbcbd26f9a`
- command: `grep -n -E "NEVER_COUNTED =|DOCUMENT_CLASSES =|SIZE_LIMIT =" tools/gate/src/collect/size.ts tools/gate/src/pr-scope.ts`
  expected: 関門が PR の大きさをどう数えるかが分かる。
  measured: size.ts の 11 行目と 12 行目、pr-scope.ts の 21 行目。`package-lock.json`、brief、記録は数えず、上限は 1800。planner が given の木の上で書いた試作(引き渡さない)は、lockfile、brief、記録を除いて 340 行(そのうち run の記録が 94 行)で、lockfile は 109 行(追加 18、削除 91)だった。試作では、設定が import する file に置いた関数のうち設定が呼ばないものは、test が呼んでいても文の coverage が 100% にならず、設定が import しない file に移すと 100% になった。
- command: `npx vitest run --config vitest.v3.config.mts --coverage.enabled=false --reporter=json --outputFile=.build/logs/lint-ground-case.json tools/arch`
  expected: exit 0
  measured: exit 0。`tools/arch` の test だけを、coverage を測らずに回し、結果を JSON の file に書ける(11 file、296 test、失敗 0。3 秒)。JSON は、test の数(`numTotalTests`)と、file ごとの `assertionResults`(test ごとの `fullName`、`status`、`failureMessages`)を持つ。項目 8 の条件 17 が、この形を使う。
- command: `sh -c 'r=$(pwd) && d=$(mktemp -d) && cd "$d" && printf "export default [{ rules: { \"no-var\": \"error\" } }];\n" > eslint.config.mjs && printf "var a = 1;\n" > a.js && { node "$r/node_modules/eslint/bin/eslint.js" a.js > /dev/null; echo "without the file: exit $?"; printf "{\"a.js\":{\"no-var\":{\"count\":1}}}\n" > eslint-suppressions.json; node "$r/node_modules/eslint/bin/eslint.js" a.js > /dev/null; echo "with the file: exit $?"; cd "$r" && rm -r "$d"; }'`
  expected: この版の ESLint は、走らせた directory に `eslint-suppressions.json` があると、引数で頼まれなくてもそれを当てて、載っている違反を出さない。
  measured: `without the file: exit 1` と `with the file: exit 0` の 2 行。規則 `no-var` の違反が 1 つある file は、baseline の file が無いと exit 1 で、その違反を載せた baseline の file を置くと exit 0 だった。
- command: `sh -c 'for d in tools/gate/src/__tests__ compiler/base/src/artifact packages/adapters/postgrest/src conformance/src/__tests__; do echo "$d $(git ls-files -- "$d" | wc -l) $(git ls-files -- "$d/zz-lint-case.*" | wc -l)"; done'`
  expected: 項目 8 の条件 21 が違反の file を一時的に置く 4 つの folder が、どれも追跡する file を持ち、`zz-lint-case` という名の file を持たない。
  measured: 4 行。追跡する file の数は 44、1、1、2 で、`zz-lint-case` という名の file は、どれも 0。
- command: `npm run v3:typecheck`
  expected: exit 0
  measured: exit 0。
- command: `npm run v3:arch`
  expected: exit 0
  measured: exit 0。
- command: `cat "$EVIDENCE"` (`$EVIDENCE` は、planner の引き渡し用 directory にある証拠の file の path)
  expected: 出力は証拠の file(SHA-256 は 3ee4ef27b042196695e42851e09d45c3bcd06b1f9fa2a210e0a260d08169e7fa)と一致する。証拠に記録した元の測定(given の表の行ごとの、設計の記録の出どころ)は planner だけが行い、implementer は測り直さない。
  measured: 表の 7 行の rule、value、effect は、設計の記録の決定のとおりである。行ごとの出どころと、持ち込む予定の 9 つの path の出どころは、証拠の file にある。
- command: `sha256sum "$EVIDENCE"`
  expected: 出力の最初の欄が 3ee4ef27b042196695e42851e09d45c3bcd06b1f9fa2a210e0a260d08169e7fa と一致する。
  measured: `3ee4ef27b042196695e42851e09d45c3bcd06b1f9fa2a210e0a260d08169e7fa`

## 8. Done when

`$BASE` は実際の base(head を積んだ `dev` の commit)の完全な id である。`$TIP` は、条件 1 から 27 では push する head、条件 28 と 29 では PR の最後の head の完全な id である。given の `tools/lint-limits.table.ts` の blob id は `14f1a5969f6f24c50c9f3df9a57b64b0df921bd0` である。条件 2 から 25 は、push する head を checkout し、`npm ci --ignore-scripts` を済ませ、追加した file も commit した、`git status --porcelain` が何も出さない木で回す。条件 3 は `gate brief-run --timeout 1800` で回す。条件 6 から 8 と条件 11 から 16 は、同じ program を使う。program は、ESLint の API を、`-c <設定> --no-inline-config` と同じ設定で呼び、作った入力を、名指した file 名で lint して、出た指摘の `規則の名:重さ`(error は 2、warning は 1)の list が、期待と同じであることを確かめる。引数は 5 つ組の繰り返しで、設定(`fail` か `caution`)、comma で区切った file 名、入力の種類、数(種類が `text` のときは入力そのもの)、期待する list(指摘が無いときは `-`)である。入力の種類は、`branches`(`if` を数だけ持つ関数。複雑度は数に 1 を足した値)、`cases`(`case` を数だけ持つ `switch`)、`lines`(code が数だけの行の file に、空行と comment の行を足したもの)、`body`(code が数だけの行の関数に、空行と comment の行を足したもの)、`nested`(数だけ入れ子にした `if`)、`params`(引数を数だけ持つ関数)、`callbacks`(数だけ入れ子にした callback)である。最初の引数が `lowered` のときは、表の value を一時的に下げてから確かめ、終わりに表を元に戻す(10 は 7、300 は 297、60 は 57、3 は 1、4 は 1)。条件 9 と条件 10 も、同じ program を使う。program は、設定を同じ形で読み、4 つの木の追跡する `.ts`、`.mts`、`.mjs` の file の全部と、引数で足した file 名のそれぞれについて、設定がその file を読むこと、その file に効く規則の `規則の名:重さ` の list が期待と同じであること、規則と option の組が file の間で 1 通りであること(`__tests__/` の下と、そのほかで、それぞれ 1 通り)を確かめる。引数は、設定の path、`__tests__/` の外の file に期待する list、`__tests__/` の下の file に期待する list、足す file 名である。条件 17 は、vitest の JSON の結果を読む。given の表のままで `tools/arch` の test が全部通ることを先に確かめ、`fail` の行の ground を 1 行ずつ空にして、同じ数の test が走り、どの test の file も読み込まれ、失敗した test のどれかの message がその行の rule の名を持つことを確かめる。表を一時的に書き換えて、終わりに元に戻す。条件 21 は、違反の無い木で `npm run v3:lint` が exit 0 であることを先に確かめ、引数の 4 つの file(`zz-lint-case`)を 1 つずつ木に置いて、exit 1 と、log に出た error の規則の名が `complexity` と `no-restricted-syntax` の 2 つであることを確かめる。file は、複雑度が 11 で、型の注釈 `boolean` の引数を 1 つ持つ関数と、無効化の comment を持つ。置いた file は、終わりに消す。

1. command: `sh -c 'test "$(git rev-parse "$TIP:tools/lint-limits.table.ts")" = 14f1a5969f6f24c50c9f3df9a57b64b0df921bd0'`
   expected: exit 0
   fails when: head の `tools/lint-limits.table.ts` が given の file でない(版 1 の表を置いた head は exit 1 だった)。
   when: before the push
2. command: `npm run v3:typecheck`
   expected: exit 0
   fails when: 表を足して、`tools/tsconfig.json` の範囲に足さない(exit 1 だった)。
   when: before the push
3. command: `npm run v3:test`
   expected: exit 0
   fails when: 表を足して、`tools/__tests__/typecheck-cover.test.ts` を直さない(exit 1 だった)。`tools/arch/src/lint/` の code に、test が通らない行を残したときも、coverage が 100% を割って exit 1 だった。
   when: before the push
4. command: `npm run v3:arch`
   expected: exit 0
   fails when: `tools/outside.table.ts` に行を足して、`arch sync` で `tools/README.md` を書き直さない(`tools-readme-drift` の指摘で exit 1 だった)。
   when: before the push
5. command: `node -e 'const p=require("./package.json"),l=require("./package-lock.json").packages;if(p.scripts["v3:lint"]!=="node tools/quiet/src/cli.ts v3:lint")throw new Error("script");for(const [n,v] of [["eslint","9.39.5"],["typescript-eslint","8.70.1"]]){if(!p.devDependencies[n])throw new Error("dev "+n);if(l[""].devDependencies[n]!==p.devDependencies[n])throw new Error("lock "+n);if(l["node_modules/"+n].version!==v)throw new Error("version "+n)}'`
   expected: exit 0
   fails when: script `v3:lint` を足さない、または eslint か typescript-eslint を根の devDependencies に足さない(base の `package.json` は exit 1 だった)。
   when: before the push
6. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' fail tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts branches 9 - fail tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts branches 10 complexity:2`
   expected: exit 0
   fails when: `fail` の設定が、複雑度の行を表の値で規則にしない、または 4 つの木と 3 つの種類の file の全部に当てない(値に 9 を使った設定、`.ts` だけを読む設定、`tools/arch/src/` の下の `.ts` だけを読む設定は、どれも exit 1 だった)。
   when: before the push
7. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' fail tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts cases 30 -`
   expected: exit 0
   fails when: 複雑度の規則が、`switch` の `case` を 1 つずつ数える(option `variant` を外した設定は exit 1 だった)。
   when: before the push
8. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' fail tools/a.ts,compiler/a.mts,packages/a/src/a.ts,conformance/a.ts text 'export const f = (on: boolean, off: boolean = false): number => (on || off ? 1 : 0);\n' no-restricted-syntax:2,no-restricted-syntax:2 fail tools/a.ts,compiler/a.mts,packages/a/src/a.ts,conformance/a.ts text 'export const f = (mode: "on" | "off", o: { readonly on: boolean }, quiet = false, maybe: boolean | undefined = undefined): number => (mode === "on" || o.on || quiet || maybe ? 1 : 0);\n' -`
   expected: exit 0
   fails when: boolean の引数の行を規則にしない、または型の注釈 `boolean` を持たない引数まで赤にする(選択子を別のものに替えた設定と、既定値だけで boolean になる引数に当たる選択子を足した設定は、どちらも exit 1 だった)。
   when: before the push
9. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {execFileSync} from "node:child_process";import assert from "node:assert/strict";const [config,plain,tests,...more]=process.argv.slice(1),trees=["tools","compiler","packages","conformance"],tracked=execFileSync("git",["ls-files","--",...trees],{encoding:"utf8"}).split("\n").filter(f=>/\.(ts|mts|mjs)$/.test(f)),e=new ESLint({overrideConfigFile:config,allowInlineConfig:false}),seen={plain:new Set(),tests:new Set()};for(const t of trees)assert.ok(tracked.some(f=>f.startsWith(t+"/")),"tracked files under "+t);for(const f of [...tracked,...more]){const c=await e.calculateConfigForFile(f),kind=f.includes("/__tests__/")?"tests":"plain";assert.ok(c!==undefined,"not read: "+f);assert.deepEqual(Object.entries(c.rules??{}).filter(([,v])=>v[0]!==0).map(([k,v])=>k+":"+v[0]).sort(),(kind==="tests"?tests:plain).split(",").sort(),f);seen[kind].add(JSON.stringify(c.rules))}assert.deepEqual([seen.plain.size,seen.tests.size],[1,1],"one set of rules and options for each kind");console.log(tracked.length+" tracked files, "+more.length+" more names")' tools/arch/src/eslint.config.mjs complexity:2,no-restricted-syntax:2 complexity:2,no-restricted-syntax:2 tools/a.ts tools/a.mts tools/a.mjs compiler/a/src/a.ts compiler/a/src/a.mts compiler/a/src/a.mjs packages/a/src/a.ts packages/a/src/a.mts packages/a/src/a.mjs conformance/a.ts conformance/a.mts conformance/a.mjs tools/a/src/__tests__/a.test.ts compiler/a/src/__tests__/a.test.mts packages/a/src/__tests__/a.test.mjs conformance/__tests__/a.test.ts`
   expected: exit 0
   fails when: `fail` の設定が、4 つの木の追跡する file のどれかを読まない、file や folder ごとに規則や値を変える、表の `fail` の行に無い規則を持つ、または 3 つの種類の file の全部に当てない(先頭に `tools/gate/src/**` の ignores を足した設定、`tools/gate/**` だけ複雑度の値を 20 にする block を足した設定、規則 `no-var` を足した設定、`.ts` だけを読む設定は、どれも exit 1 だった)。
   when: before the push
10. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {execFileSync} from "node:child_process";import assert from "node:assert/strict";const [config,plain,tests,...more]=process.argv.slice(1),trees=["tools","compiler","packages","conformance"],tracked=execFileSync("git",["ls-files","--",...trees],{encoding:"utf8"}).split("\n").filter(f=>/\.(ts|mts|mjs)$/.test(f)),e=new ESLint({overrideConfigFile:config,allowInlineConfig:false}),seen={plain:new Set(),tests:new Set()};for(const t of trees)assert.ok(tracked.some(f=>f.startsWith(t+"/")),"tracked files under "+t);for(const f of [...tracked,...more]){const c=await e.calculateConfigForFile(f),kind=f.includes("/__tests__/")?"tests":"plain";assert.ok(c!==undefined,"not read: "+f);assert.deepEqual(Object.entries(c.rules??{}).filter(([,v])=>v[0]!==0).map(([k,v])=>k+":"+v[0]).sort(),(kind==="tests"?tests:plain).split(",").sort(),f);seen[kind].add(JSON.stringify(c.rules))}assert.deepEqual([seen.plain.size,seen.tests.size],[1,1],"one set of rules and options for each kind");console.log(tracked.length+" tracked files, "+more.length+" more names")' tools/arch/src/eslint.cautions.config.mjs max-depth:1,max-lines:1,max-lines-per-function:1,max-params:1 max-depth:1,max-lines:1,max-lines-per-function:1,max-nested-callbacks:1,max-params:1 tools/a.ts tools/a.mts tools/a.mjs compiler/a/src/a.ts compiler/a/src/a.mts compiler/a/src/a.mjs packages/a/src/a.ts packages/a/src/a.mts packages/a/src/a.mjs conformance/a.ts conformance/a.mts conformance/a.mjs tools/a/src/__tests__/a.test.ts compiler/a/src/__tests__/a.test.mts packages/a/src/__tests__/a.test.mjs conformance/__tests__/a.test.ts`
   expected: exit 0
   fails when: `caution` の設定が、4 つの木の追跡する file のどれかを読まない、file や folder ごとに規則や値を変える、表の `caution` の行に無い規則を持つ、行の規則を欠く、warning でなく error にする、または callback の入れ子の規則を test の外にも当てる(先頭に `tools/gate/src/**` の ignores を足した設定、`tools/gate/**` だけ引数の値を 9 にする block を足した設定、規則 `no-var` を足した設定、引数の規則だけの設定、規則を error にした設定、callback の入れ子の規則を全部の file に当てた設定は、どれも exit 1 だった)。
   when: before the push
11. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts lines 300 - caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts lines 301 max-lines:1`
   expected: exit 0
   fails when: file の行数の行を規則にしない、または空行と comment の行を数える(引数の規則だけの設定と、`max-lines` の `skipBlankLines` と `skipComments` を外した設定は、どちらも exit 1 だった)。
   when: before the push
12. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts body 60 - caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts body 61 max-lines-per-function:1`
   expected: exit 0
   fails when: 関数の行数の行を規則にしない、または空行と comment の行を数える(引数の規則だけの設定と、`max-lines-per-function` の `skipBlankLines` と `skipComments` を外した設定は、どちらも exit 1 だった)。
   when: before the push
13. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts nested 3 - caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts nested 4 max-depth:1`
   expected: exit 0
   fails when: 深さの行を規則にしない、または表の値と違う値を使う(引数の規則だけの設定と、値に 4 を使った設定は、どちらも exit 1 だった)。
   when: before the push
14. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts params 3 - caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts params 4 max-params:1`
   expected: exit 0
   fails when: 引数の行を規則にしない、または表の値と違う値を使う(値に 4 を使った設定と、規則を error にした設定は、どちらも exit 1 だった)。
   when: before the push
15. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' caution tools/a/src/__tests__/a.test.ts,compiler/a/src/__tests__/a.test.ts,packages/a/src/__tests__/a.test.ts,conformance/__tests__/a.test.ts callbacks 4 - caution tools/a/src/__tests__/a.test.ts,compiler/a/src/__tests__/a.test.ts,packages/a/src/__tests__/a.test.ts,conformance/__tests__/a.test.ts callbacks 5 max-nested-callbacks:1 caution tools/a.ts,compiler/a.mts,packages/a/src/a.mjs,conformance/a.ts callbacks 5 -`
   expected: exit 0
   fails when: test の callback の入れ子の行を規則にしない、表の値と違う値を使う、または test の外の file にも当てる(引数の規則だけの設定、値に 5 を使った設定、全部の file に当てた設定は、どれも exit 1 だった)。
   when: before the push
16. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {readFileSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const args=process.argv.slice(1),lowered=args[0]==="lowered",groups=args.slice(Number(lowered)),table="tools/lint-limits.table.ts",kept=readFileSync(table,"utf8"),rep=(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(""),make={branches:k=>"export const f = (x) => {\n"+rep(k,i=>"  if (x === "+i+") return "+i+";\n")+"  return -1;\n};\n",cases:k=>"export const f = (x) => {\n  switch (x) {\n"+rep(k,i=>"    case "+i+": return "+i+";\n")+"    default: return -1;\n  }\n};\n",lines:k=>rep(k,i=>"export const v"+i+" = "+i+";\n")+"\n// a comment\n\n",body:k=>"export const f = () => {\n"+rep(k-3,i=>"  const v"+i+" = "+i+";\n")+"\n  // a comment\n  return 0;\n};\n",nested:k=>"export const f = (x) => {\n"+"if (x) {\n".repeat(k)+"return 1;\n"+"}\n".repeat(k)+"return 0;\n};\n",params:k=>"export const f = ("+rep(k,i=>"p"+i+", ")+") => "+k+";\n",callbacks:k=>"run(() => {\n".repeat(k)+"});\n".repeat(k)},config={fail:"tools/arch/src/eslint.config.mjs",caution:"tools/arch/src/eslint.cautions.config.mjs"};assert.ok(groups.length>0&&groups.length%5===0,"groups of five");if(lowered)writeFileSync(table,kept.replace(/value: (\d+)/g,(_,v)=>"value: "+Math.max(Number(v)-3,Math.min(Number(v),1))));try{for(let g=0;g<groups.length;g+=5){const [which,files,kind,n,want]=groups.slice(g,g+5),code=kind==="text"?n.replaceAll("\\n","\n"):make[kind](Number(n));for(const filePath of files.split(",")){const [r]=await new ESLint({overrideConfigFile:config[which],allowInlineConfig:false}).lintText(code,{filePath});assert.deepEqual(r.messages.map(m=>m.ruleId+":"+m.severity),want==="-"?[]:want.split(","),[which,filePath,kind,n].join(" "))}}}finally{if(lowered)writeFileSync(table,kept)}' lowered fail tools/a.ts branches 6 - fail tools/a.ts branches 7 complexity:2 caution tools/a.ts lines 297 - caution tools/a.ts lines 298 max-lines:1 caution tools/a.ts body 57 - caution tools/a.ts body 58 max-lines-per-function:1 caution tools/a.ts nested 1 - caution tools/a.ts nested 2 max-depth:1 caution tools/a.ts params 1 - caution tools/a.ts params 2 max-params:1 caution tools/a/src/__tests__/a.test.ts callbacks 1 - caution tools/a/src/__tests__/a.test.ts callbacks 2 max-nested-callbacks:1`
   expected: exit 0
   fails when: 設定が、数値を表から取らずに自分で持つ(複雑度の 10 を直に書いた設定と、引数の 3 を直に書いた設定は、どちらも exit 1 だった。同じ 2 つの設定は、条件 6 と条件 14 では exit 0 だった)。
   when: before the push
17. command: `node --input-type=module -e 'import {spawnSync} from "node:child_process";import {readFileSync,rmSync,writeFileSync} from "node:fs";import assert from "node:assert/strict";const table="tools/lint-limits.table.ts",out=".build/logs/lint-ground-case.json",kept=readFileSync(table,"utf8"),restore=()=>writeFileSync(table,kept);for(const s of ["SIGINT","SIGTERM","SIGHUP"])process.on(s,()=>{restore();process.exit(1)});const run=()=>{rmSync(out,{force:true});const r=spawnSync("npx",["vitest","run","--config","vitest.v3.config.mts","--coverage.enabled=false","--reporter=json","--outputFile="+out,"tools/arch"],{stdio:"ignore"});assert.equal(r.error,undefined);assert.equal(r.signal,null);return {status:r.status,json:JSON.parse(readFileSync(out,"utf8"))}};try{const whole=run();assert.deepEqual([whole.status,whole.json.numFailedTests,whole.json.numFailedTestSuites],[0,0,0],"the given table");assert.ok(whole.json.numTotalTests>0,"tests ran");for(const rule of process.argv.slice(1)){const at=kept.indexOf("rule: \""+rule+"\", "),line=kept.slice(at,kept.indexOf("\n",at)),emptied=line.replace(/ground: ".*" \}/,"ground: \"\" }");assert.ok(at>=0&&line.includes("effect: \"fail\"")&&emptied!==line,"a failing row "+rule);writeFileSync(table,kept.replace(line,emptied));const got=run();restore();const failed=got.json.testResults.flatMap(f=>f.assertionResults).filter(t=>t.status==="failed"),naming=failed.filter(t=>t.failureMessages.join("\n").includes(rule));assert.equal(got.status,1,rule);assert.equal(got.json.numTotalTests,whole.json.numTotalTests,"the same tests ran");assert.ok(got.json.testResults.every(f=>f.assertionResults.length>0),"every test file loaded");assert.ok(naming.length>=1,"a failed test names the row "+rule);console.log(rule+": "+naming.map(t=>t.fullName).join("; "))}}finally{restore()}' complexity boolean-parameter`
   expected: exit 0
   fails when: 実物の表の `fail` の行の ground が空のときに、その行の rule の名を message に持って赤になる test が無い(その test を外した木、その test の代わりに test の file の読み込みで例外を投げる木、その test を rule の名を出さない真偽だけの比較に替えた木は、どれも exit 1 だった。2 つ目の木は、版 2 の同じ目的の条件では exit 0 だった)。
   when: before the push
18. command: `node --input-type=module -e 'import {execFileSync,spawnSync} from "node:child_process";import assert from "node:assert/strict";const trees=["tools","compiler","packages","conformance"],tracked=execFileSync("git",["ls-files","--",...trees],{encoding:"utf8"}).split("\n").filter(f=>/\.(ts|mts|mjs)$/.test(f)),r=spawnSync("node",["node_modules/eslint/bin/eslint.js","--no-inline-config","-c","tools/arch/src/eslint.cautions.config.mjs","-f","json",...trees],{encoding:"utf8",maxBuffer:268435456});assert.equal(r.error,undefined);assert.equal(r.status,0,"exit "+r.status+" "+r.stderr);const results=JSON.parse(r.stdout),n={};for(const f of results)for(const m of f.messages)n[m.ruleId+":"+m.severity]=(n[m.ruleId+":"+m.severity]??0)+1;assert.equal(results.length,tracked.length,"files read");assert.ok(Object.keys(n).length>0,"places listed");assert.deepEqual(Object.keys(n).filter(k=>!process.argv.slice(1).includes(k)),[],"only the caution rules, as warnings");console.log(results.length+" files, "+JSON.stringify(n))' max-lines:1 max-lines-per-function:1 max-depth:1 max-params:1 max-nested-callbacks:1`
   expected: exit 0
   fails when: `caution` の設定で回した ESLint が、実際の木で失敗する、場所を 1 つも出さない、または木の一部を読まない(規則を error にした設定、規則を 1 つも持たない設定、先頭に `tools/gate/src/**` の ignores を足した設定は、どれも exit 1 だった)。
   when: before the push
19. command: `node --input-type=module -e 'import {rows} from "./tools/quiet/src/rows.table.ts";import assert from "node:assert/strict";const found=rows.filter(r=>r.name==="v3:lint");assert.equal(found.length,1,"one row");assert.equal([found[0].command,...found[0].args].join(" "),process.argv[1])' "npx eslint --no-inline-config --max-warnings 0 -c tools/arch/src/eslint.config.mjs tools compiler packages conformance"`
   expected: exit 0
   fails when: quiet の行 `v3:lint` の command が、項目 1 の command と違う(`--ignore-pattern` を足した行、`--rule` を足した行、`--max-warnings 0` を外した行は、どれも exit 1 だった)。
   when: before the push
20. command: `sh -c 'test ! -e eslint-suppressions.json && npm run v3:lint'`
   expected: exit 0
   fails when: v3 の木に `fail` の違反が残る、または根に baseline の file がある(S0-1b-C の試作の一部だけを載せた木は、残った違反で exit 1 だった。違反の無い木の根に `eslint-suppressions.json` を置いても exit 1 だった。exit 0 は、違反のある file を空にした試しの木で確かめた。S0-1b-C の merge のあとの実際の base では、planner が積み直すときに確かめる)。
   when: before the push
21. command: `node --input-type=module -e 'import {spawnSync} from "node:child_process";import {existsSync,readFileSync,rmSync,writeFileSync} from "node:fs";import {resolve} from "node:path";import assert from "node:assert/strict";const files=process.argv.slice(1),code="/* eslint-disable */\n// eslint-disable-next-line complexity, no-restricted-syntax\nexport const f = (x: number, on: boolean): number => (on || x === 0 || x === 1 || x === 2 || x === 3 || x === 4 || x === 5 || x === 6 || x === 7 || x === 8 ? 1 : 0);\n",clean=()=>{for(const f of files)rmSync(f,{force:true})},run=()=>{const r=spawnSync("npm",["run","v3:lint"],{stdio:"ignore"});assert.equal(r.error,undefined);assert.equal(r.signal,null);return r.status};assert.ok(files.length>0&&files.every(f=>!existsSync(f)),"the case files do not exist yet");for(const s of ["SIGINT","SIGTERM","SIGHUP"])process.on(s,()=>{clean();process.exit(1)});try{assert.equal(run(),0,"the tree without a case file");for(const f of files){writeFileSync(f,code);assert.equal(run(),1,f);const log=readFileSync(".build/logs/v3-lint.log","utf8").split("\n"),rules=log.filter(l=>/^\s*\d+:\d+\s+error\s/.test(l)).map(l=>l.trim().split(/\s+/).at(-1)).sort();assert.ok(log.some(l=>l.trim()===resolve(f)),"named in the log: "+f);assert.deepEqual(rules,["complexity","no-restricted-syntax"],f);rmSync(f);console.log(f+": "+rules.join(", "))}}finally{clean()}' tools/gate/src/__tests__/zz-lint-case.ts compiler/base/src/artifact/zz-lint-case.mts packages/adapters/postgrest/src/zz-lint-case.ts conformance/src/__tests__/zz-lint-case.ts`
   expected: exit 0
   fails when: `npm run v3:lint` が、4 つの木のどれかの深い場所の file を lint しない、2 つの規則のどちらかを当てない、または行の中の無効化の comment を効かせる(command を何もしない program に替えた行、`--no-inline-config` を外した行、`conformance` を外した行、`--rule no-restricted-syntax:off` を足した行、`--ignore-pattern` で `__tests__` の下を外した行、先頭に `tools/gate/src/**` の ignores を足した設定は、どれも exit 1 だった)。
   when: before the push
22. command: `sh -c 'for a in --max-warnings=100 -c --config=tools/arch/src/eslint.cautions.config.mjs --inline-config --no-inline-config=false --rule --ignore-pattern --suppress-all --suppress-rule --suppressions-location --stdin --env-info --help --version --fix tools; do out=$(npm run --silent v3:lint -- $a 2> /dev/null < /dev/null); test $? -eq 2 || exit 1; test "$out" = "quiet: $a cannot be changed for v3:lint" || exit 1; done; test ! -e eslint-suppressions.json'`
   expected: exit 0
   fails when: quiet の行 `v3:lint` が、追加の引数を受け取る(名前の list で断る行(版 2 の 6 つの名前に `--suppress-all`、`--suppress-rule`、`--suppressions-location` を足した list)と、何も断らない行は、どちらも exit 1 だった。前者は `--no-inline-config=false` を断らなかった)。
   when: before the push
23. command: `sh -c 'git grep -n "v3:lint" -- .github .githooks tools/gate/src/local-pass tools/gate/src/pre-commit; test $? -eq 1'`
   expected: exit 0
   fails when: `v3:lint` を、CI、hook、local-pass の list、commit の hook の表に載せる(`tools/gate/src/local-pass/rows.ts` に `v3:lint` を名指す行を足した木は exit 1 だった)。git が失敗したときも通らない(git の作業木の外で回した同じ command は exit 1 だった)。
   when: before the push
24. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";import assert from "node:assert/strict";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),last=Number(git("show",base+":docs/known-gaps.md").match(/^[0-9]+\. /gm).at(-1).split(".")[0]),lines=git("diff","--no-renames","-U0",base,tip,"--","docs/known-gaps.md").split("\n").filter(l=>/^[+-]/.test(l)&&!/^(\+\+\+|---) /.test(l)),added=lines.filter(l=>l.startsWith("+")),items=added.filter(l=>/^\+[0-9]+\. /.test(l)),text=added.join("\n");assert.equal(lines.length-added.length,0,"removed lines");assert.deepEqual(items.map(l=>Number(l.slice(1).split(".")[0])),[last+1],"one new item");for(const w of ["v3:lint","eslint.cautions.config.mjs","carry-run.json","eslint-suppressions.json","boolean"])assert.ok(text.includes(w),w)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: `docs/known-gaps.md` に項目を足さない、2 つ足す、番号が base の最後の番号の次でない、base にある行を変える、または足した項目が run の記録の file か baseline の file を名指さない(その 6 つの head は、どれも exit 1 だった)。
   when: before the push
25. command: `node --input-type=module -e 'import {ESLint} from "eslint";import {execFileSync} from "node:child_process";import {readFileSync} from "node:fs";import assert from "node:assert/strict";const want=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8"}),json=p=>JSON.parse(readFileSync(p,"utf8")),rec=json("tools/arch/src/lint/carry-run.json"),count=async(config,path)=>{const r=await new ESLint({overrideConfigFile:config,allowInlineConfig:false}).lintFiles([path]),n={};for(const f of r)for(const m of f.messages){const k=m.ruleId??"fatal";n[k]=(n[k]??0)+1}return {files:r.length,rules:n}};assert.equal(rec.eslint,json("node_modules/eslint/package.json").version);assert.equal(rec.typescriptEslint,json("node_modules/typescript-eslint/package.json").version);assert.equal(rec.frameworkTree,git("rev-parse","HEAD:framework").trim());assert.deepEqual(rec.paths.map(p=>p.path),want);for(const p of rec.paths){const tracked=git("ls-files","--",p.path).split("\n").filter(f=>/\.(ts|mts|mjs)$/.test(f)).length,f=await count("tools/arch/src/eslint.config.mjs",p.path),c=await count("tools/arch/src/eslint.cautions.config.mjs",p.path);assert.ok(tracked>0,"tracked files under "+p.path);assert.equal(p.files,tracked,"the tracked files of "+p.path);assert.deepEqual({files:p.files,fail:p.fail,caution:p.caution},{files:f.files,fail:f.rules,caution:c.rules},p.path)}console.log(rec.paths.reduce((n,p)=>n+p.files,0)+" files")' framework/adapters/postgrest framework/adapters/supabase-session framework/adapters/log-axiom framework/runtime/testing/local framework/runtime/testing/pg framework/runtime/testing/contract framework/runtime/src/domain/markdown.ts framework/runtime/src/domain/markdown-view.ts framework/lint-config`
   expected: exit 0
   fails when: run の記録が、いまの 2 つの設定で同じ 9 つの path の追跡する file を走らせた結果と違う(件数を 1 つ変えた記録、`frameworkTree` を変えた記録、path を 1 つ欠いた記録、`fail` か `caution` の設定を別のものに替えた木は、どれも exit 1 だった。追跡しない `.mjs` の file を 1 つ `framework/adapters/postgrest/dist/` に置いたままの木で作った記録は、file の数が 25 で、追跡する 24 と違い、exit 1 だった)。
   when: before the push
26. command: `node --input-type=module -e 'import {execFileSync} from "node:child_process";import assert from "node:assert/strict";const [base,tip]=process.argv.slice(1),out=execFileSync("git",["diff","--numstat","--no-renames",base,tip,"--",".",":!records",":!docs/handoffs",":!package-lock.json"],{encoding:"utf8",stdio:["ignore","pipe","inherit"]}).trim().split("\n").filter(Boolean),sum=out.reduce((n,l)=>{const [a,d]=l.split("\t");return n+Number(a)+Number(d)},0);assert.ok(sum<=1800,String(sum))' "$BASE" "$TIP"`
   expected: exit 0
   fails when: 記録、brief、lockfile を除く追加と削除の合計が 1800 行を超える(上限を 100 に替えた同じ command は、試作の差分で exit 1 だった)。
   when: before the push
27. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-B.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-B",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: push する head までの全差分が項目 4 に収まらない(`tools/gate/src/judge.ts` に変更を混ぜた head は exit 1 だった)。
   when: before the push
28. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/S0-1b-B.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"S0-1b-B",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: PR の最後の head までの全差分が項目 4 に収まらない(記録の file が差分に無い head は exit 1 だった)。
   when: on the PR
29. command: `sh -c 'test "$(git rev-parse "$TIP:tools/lint-limits.table.ts")" = 14f1a5969f6f24c50c9f3df9a57b64b0df921bd0'`
   expected: exit 0
   fails when: 最後の head の `tools/lint-limits.table.ts` が given の file でない(版 1 の表を置いた head は exit 1 だった)。
   when: on the PR

## 9. Review points

- 両方の reviewer は、`package.json` を code として読み、答えの中で、code として読んだ file として名指す(記録の `config` の欄のため)。足したのが script の 1 行と devDependencies の 2 行だけで、install の時に動く script を足していないか。lockfile の変更は、根の devDependencies の 2 行と、その 2 つが直接の依存になったことに伴う印の変更だけで、解決する版、address、integrity が 1 つも変わっていないか。
- 2 つの設定は、数値を自分では持たず、表の行から作っているか。表に無い規則、file や folder ごとの上書き(`test-callback-depth` の行を `__tests__/` の下だけに当てることのほか)、ignore の行、baseline の file(`eslint-suppressions.json`)が無いか。`fail` の設定は `fail` の行だけを、`caution` の設定は `caution` の行だけを持つか。行と規則の対応は、項目 1 のとおりか。
- 表の行ごとに、通る入力と赤になる入力の test があり、赤の側は規則の名と message を確かめているか。境目の入力(複雑度 10 と 11、300 行と 301 行、60 行と 61 行、深さ 3 と 4、引数 3 と 4、test の callback の入れ子 4 と 5)で確かめているか。空行と comment の行を数えないことを、入力で確かめているか。
- 複雑度の規則は `switch` を 1 回と数えるか(`case` の多い `switch` が通る入力の test)。
- boolean の引数の規則は、型の注釈が `boolean` の引数(既定値つきを含む)だけを赤にし、literal の union、options の object の欄、既定値だけで boolean になる引数、boolean を含む union を赤にしないか。選択子は、項目 1 の 2 つだけか。
- test は、実物の表を読み、`fail` の行の ground が空のときに、その行の rule の名を message に出して赤になるか(条件 17 が、`fail` の 2 つの行を 1 つずつ空にして確かめる。終了コードだけでは見ない)。その赤を、空の ground の行を入力にした test が確かめているか。test は、実際の木の全部を lint していないか(実際の木を見るのは `npm run v3:lint` で、test の時間を延ばさない)。
- quiet の行 `v3:lint` の command は、項目 1 の command と同じか。行は、追加の引数を 1 つも受け取らず、渡された最初の引数を名指して断るか。受け取らないことの表し方は、ほかの行(`v3:test` の `fixed` など)の挙動を変えていないか。`tools/quiet/src/main.ts` は変わっていないか。`tools/quiet/src/__tests__/` の test は、行の数と順、`v3:lint` が引数を断ること、ほかの行が引数を渡すことを固定しているか。
- `tools/outside.table.ts` の `v3:lint` の行の `when` は、CI と hook がまだ回さないという事実と合っているか(`hand` だけ)。args は、引数を取らないことと合っているか。
- `tools/arch/src/lint/carry-run.json` は、実際の 1 回の run の出力から作られているか(条件 25 が、同じ run をやり直して比べ、file の数を追跡する file の数と比べる)。追跡しない file(build の成果物の `dist/` など)が 9 つの path の下に残る木で作っていないか。欄は、`node`、`eslint`、`typescriptEslint`、`frameworkTree`、`paths`(9 つの path を項目 8 の条件 25 の順に並べ、それぞれ `path`、`files`、`fail`、`caution` を持つ。`fail` と `caution` は、ESLint の規則の名ごとの件数で、parse できなかった file は `fatal` と数える)だけか。凍結した木の file を 1 つも変えていないか。
- `docs/known-gaps.md` に足した項目は 1 つで、項目 1 の最後から 2 つ目の文が挙げることを全部言っているか。boolean の引数の行が見ない形の件数は、実際の base で項目 7 の 2 つの command(構文で数えるものと、型の情報で数えるもの)を回した値か。型の注釈が無く文脈から boolean になる引数は、`__tests__/` の外の件数も言っているか。S0-1b-C の merge のあとの木について、「まだ通らない」と書いていないか。
- given の表は、公開してよい語だけを持つか。`fail` の行の ground は、外の出典の名か、測った分布を言っているか(boolean の引数の行は、測った分布を持つ)。行の value と effect は、項目 1 のとおりか。
- `tests/basis-paths/classify-paths.test.mjs` の変更は、例外の list に足した 1 行だけか。その行は `tools/arch/src/lint/carry-run.json` の 1 つの path だけに当たり、glob や folder で広げていないか。理由の文は、項目 10 のとおりか。見張りの対象を決める正規表現と、ほかの例外の行は変わっていないか。
- commit の順は、項目 5 のとおりか。script の key と `tools/outside.table.ts` の行と `tools/README.md` が同じ commit にあるか。
- from のある版で、変更が版の段落、項目 7 の measured、項目 8 の fails when、項目 9 に限られるか。

## 10. Left to the implementer

- boolean の引数の規則の message の文。項目 1 の選択子と、項目 8 の例は守る。決めたことを PR の本文に書く。
- `tools/arch/src/lint/` の下の file の名前と分け方(`carry-run.json` のほか)、rule case の test の置き方と、入力の作り方。
- quiet の行の parser(いまある parser を使うか、足すか)と、行が追加の引数を 1 つも受け取らないことを、`tools/quiet/src/` の中でどう表すか。`tools/quiet/src/main.ts` は変えず、断るときの文は main.ts のいまの文のままである。決めたことを PR の本文に書く。
- eslint と typescript-eslint の devDependencies の範囲の書き方。lockfile が解決する版は変えない。
- `tools/outside.table.ts` の `v3:lint` の行の summary の文。args は、引数を取らない形にする。
- `tools/arch/src/lint/carry-run.json` を作る command(repository に tool を足さずに、1 回の command で作る。追跡しない file が 9 つの path の下に無い木で作る。使った command を PR の本文に書く)。欄の名と並べ方は、項目 9 のとおりで、変えない。
- `tests/basis-paths/classify-paths.test.mjs` の例外の list に足す 1 行の、正規表現の書き方と、理由の英語の文面。行は 1 つで、当たる path は `tools/arch/src/lint/carry-run.json` だけである(glob や folder で広げない)。理由は、「実装のあとに、2 つの設定の run の出力から作る記録なので、basis には置けない」と言う。
- `docs/known-gaps.md` の項目の文面と番号(実際の base で割り当て済みの最後の番号の次)。実測で分かった限りを、この項目に足してよい。新しい番号は 1 つだけである。

## 11. Not in this unit

- v3 の木にある `fail` の違反を直すこと(S0-1b-C。この unit の前に merge される)。この unit は、`tools/gate/`、`tools/shared/`、`tools/metrics/` の code を変えない。baseline、ignore、file ごとの例外は作らない。
- `v3:lint` を、CI(`.github/**`)、local-pass の list、commit の hook の表に載せること(S0-1b-D)。
- `arch check` の検査を足すこと(ground が空の `fail` の行、設定が表から作ったものと同じであること、baseline の file が無いこと)。S0-1b-A のあとの別の unit(仮の id は S0-1b-H)が持つ。`tools/checks.table.ts` は変えない。
- `caution` の run を、根の script や quiet の行にすること。一覧をだれが保存し、だれが答えるかを決めること。持ち主の unit は、まだ無い(strategist が起こす)。
- 型の注釈 `boolean` を持つ引数のほかの形を、boolean の引数の規則で見ること(既定値だけで boolean になる引数、型の注釈が無く文脈から boolean になる引数、body の無い宣言の引数、boolean を含む union、parameter property、分割代入の引数、rest の引数、boolean の別名)。形と件数は、`docs/known-gaps.md` の項目に載せる(S0-1b-C の brief の項目 11 が、この unit の項目が持つと言っている差である)。持ち主の unit は、まだ無い。
- `v3:lint` に引数を渡して、一部の file だけを lint すること、出力の形を変えること。手で一部だけを見るときは、ESLint を `-c tools/arch/src/eslint.config.mjs` で直接呼ぶ。quiet が先頭の `--` 1 つを引数として数えない、いまの挙動を変えることも、この unit はしない。
- 根に追跡しない `eslint-suppressions.json` がある手元の木で、`v3:lint` がそれを断ること。`docs/known-gaps.md` の項目に載せる。baseline の file が木に無いことを見る検査は、上の `arch check` の unit が持つ。
- test の外の callback の入れ子の上限と、入れ子の三項演算子の禁止。設計の下書きにだけあり、決定に無い。
- 型の断定(`as`)、`any`、non-null の断定の規則(S0-4a の brief が、出典を確かめる)。
- 表の `measure` の行(cognitive complexity)。clone と使われていない export の検査。大きさだけで分けた file、file の class と名前を見る規則。持ち主の unit は、まだ無い。
- `.ts`、`.mts`、`.mjs` のほかの種類の file(`.cts`、`.tsx`、`.js`、`.cjs` など)を読むこと。いまの 4 つの木にも、持ち込む予定の 9 つの path にも、その種類の file は無い。
- 持ち込む予定の木の違反を直すこと。持ち込んだあとで、その木に頼る unit が直す。run の記録を、あとで測り直す仕組み。
- given の表の中身を、この PR の中で implementer が直すこと。
- plan-work の段 `findings`。この unit の権限は `docs/rules/` に届かない。

## 12. Stops

- 実際の base に S0-1b-C が merge されていない、または項目 7 の `fail` の 2 つの規則の件数が 0 でないときは、着工せずに planner に報告する。
- 項目 7 の事実が変わった、または確かめられないときは、止まって planner に報告し、strategist の判断を待つ。証拠の file が無い、または SHA-256 が違うときも同じである。
- given の `tools/lint-limits.table.ts` の blob id が項目 8 の頭の文の値と違う、または表の行や値を変えたいときは、自分で直さずに planner に報告する。条件 16 か条件 17 が途中で止まって、表が書き換わったままのときは、`git checkout -- tools/lint-limits.table.ts` で戻してから、やり直す。条件 21 が途中で止まって(timeout や signal を含む)、`zz-lint-case` という名の file が木に残ったときは、条件 21 の引数の 4 つの path の file を消してから、やり直す。そのあとの `npm run v3:lint` が、lock の file(`.build/logs/v3-lint.lock`)が残っていると言って exit 2 で終わるときは、quiet が動いていないことを確かめて、その file を消す。条件 22 のあとで根に `eslint-suppressions.json` があるときは、消してから、ほかの条件を回す。
- 表の行を、項目 1 の対応のとおりに、lockfile が解決している版の ESLint と typescript-eslint の規則で表せない、または eslint と typescript-eslint のほかの依存が要る、lockfile が解決する版を変える必要があるときは、止まって planner に報告する。
- 項目 5 の commit の順で commit の hook か関門が通らないときは、順を自分で変えずに planner に報告する。
- 項目 4 の範囲外の変更が要る、条件 20 が v3 の木の違反で赤になる、または test と決まりが矛盾して見えるときは、木の違反も test も決まりも直さずに止まり planner に報告する。
- 条件 26 の 1,800 行に収まらない、項目 8 を実行できない、または `tools/` の coverage が 100% を保てないときは、完了扱いにせず planner に報告する。
