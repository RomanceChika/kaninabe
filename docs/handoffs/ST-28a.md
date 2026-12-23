# Brief ST-28a: program product-ci が、変更された path を product.md の roots から check に分類し、workflow の写しを byte 単位で照合する

Version 7.

Cast: default

Started: 2026-12-23T15:05Z

Kind: stopper

## 1. Goal

- program `product-ci` が tools の program に加わり、tool の一覧に載る。command は、分類と、写しの照合の 2 つである。どちらも、判定できないときは exit 2 で終わり、通ったことにしない。分類が判定できないときは、入力が読めない、product の root に `product.md` が無い、`roots` を読めない、下の原則が「exit 2 か 5 つ全部のどちらか」と言う所で implementer が exit 2 と決めたもの、のどれかである。写しの照合は `product.md` も `roots` も読まない。読むのは product の root の下の `.github/workflows/` と `kaninabe/` だけで、`product.md` が無い product でも、`roots` を読めない product でも、答えは変わらない。写しの照合が判定できないときは、入力が読めないときと、項目 10 の境目のうち implementer が exit 2 と決めたものである。
- 分類は、変更された path の一覧と product の root を受け、要る check の集まりを答える。check は、`verify`、鮮度、型、lint、unit test の 5 つで閉じている。原則は 1 つである。正規の綴りで、読めた `roots` に確かに当てはまる path だけを分類する。それ以外の path は安全な側(5 つ全部か exit 2)に倒し、読めない `roots` は exit 2 である。知らない path が「check 無し」にも一部の check にもなることは無い。
- 5 つ全部より少ない check を答えてよい path の形は、次の 3 つで閉じている。(a) `roots` の `specs` の内にあり、ほかのどの root の内にも無い path は、`verify` と鮮度を要る。(b) `roots` の `app` の内にあり、ほかのどの root の内にも無い path は、型と lint と unit test を要る。(c) どの root の内にも無く、`.md` で終わる path は、check を要らない。ただし、product の root の直下の `product.md` は、`roots` の値がどうであっても、3 つの形のどれにも当てない(答えは 5 つ全部である)。3 つの形のどれにも当たらない正規の相対 path が一覧に 1 つでもあれば、答えは 5 つ全部である。一覧が空でなく、全部の path が 3 つの形のどれかに当たるときに、答えは、一覧の path が要る check の和である。
- 3 つの形を当てるのは、正規の相対 path と、読めた `roots` だけである。正規の相対 path は、`/` で分けた部分のどれも、空でも `.` でも `..` でもない path である(絶対 path と空の path は、これに当たらない)。path が root の内にあるとは、path を `/` で分けた部分の並びが、その root の値を `/` で分けた部分の並びで始まることである(部分は byte 単位で比べる)。読めた `roots` は、次の 3 つを全部満たす `roots` である: 省略できない 4 つの名前(`specs`、`book`、`generated`、`migrations`)が全部ある、名前がどれも知っている 7 つ(その 4 つと、省略できる `app`、`knowledge`、`previews`)のどれかである、値がどれも正規の相対 path である。1 つでも満たさない `roots` は、読めない `roots` として exit 2 である。`app` を持たない `roots` は読めた `roots` で、そのときは形 (b) に当たる path が無い(形 (a) にも (c) にも当たらない path は、どの形にも当たらず、答えは 5 つ全部である)。正規の相対 path でない path が一覧にあるときと、一覧が空のときは、答えは exit 2 か 5 つ全部のどちらかである(空の一覧は、差分の取得の失敗と区別できないので、check 無しと答えない。この 2 つの所で、どちらにするかは項目 10 が任せる)。
- `roots` の `app` の内側に `generated` を置く product(この木の `product.md` がその形である)で、`generated` の内の path が 1 つだけの一覧の答えは、5 つ全部である(`app` と `generated` の 2 つの root の内にあり、形 (b) に当たらない)。
- 写しの照合は、product の root を受け、product の `.github/workflows/` にある写しを、product の中の framework の mount(`kaninabe/`)にある template と byte 単位で比べる。全部が同じなら exit 0、違う写しか無い写しがあれば、それを 1 つ残らず名指して exit 1 である。照合する template と写しの先の組の一覧は、program が 1 か所に持つ。この unit の時点の一覧は、既存の `templates/workflows/pr-gate.product.yml`(写しの先は `.github/workflows/pr-gate.yml`)の 1 組である。
- 次の事例が fixture と test にある。分類: 文書だけの変更(check 無し)、仕様の変更(`verify` と鮮度)、実装の変更(型、lint、unit test)、知らない path(5 つ全部)、`app` の内側の `generated` の下の path(5 つ全部)。写しの照合: 同じ写し(exit 0)、`product.md` の無い product での同じ写し(exit 0)、1 byte 違う写し(exit 1)、無い写し(exit 1)。
- program は process を起動せず、時計も network も読まない。変更された path の一覧は、呼ぶ側が渡す。一覧の path は product の root からの相対で、rename は古い側と新しい側の両方を、削除は消された path を含む(`development-flow.md` の「変更の種類と検査(product)」の `git diff --no-renames --name-only` と同じ取り方である)。program は、一覧がこの取り方で作られたかを確かめない。
- program の code(test を除く)が import するのは、Node の標準の部品と、npm の依存を持たない `tools/` の中の file だけである。`npm` の install をしていない木(`node_modules` が無い木)で、Node 24 だけで、2 つの command が答えを出す(product の CI は、install の前に program を起動する)。

## 2. Base

- dev: aca5d8fa0023ceaf511d4f47b029aea93c9a62d4
- needs: S0-1a

## 3. Read

- docs/rules/principles/common/PRIN-0013-made-from-a-source.md
- docs/rules/architecture/system/common/ARCH-0002-sources-of-the-framework.md
- docs/rules/architecture/system/common/ARCH-0004-git-boundary.md
- docs/rules/process/common/tooling/standards/tool-interface.md
- docs/rules/process/common/tooling/standards/scripts-code-quality.md
- docs/rules/process/common/standards/test-structure.md
- docs/rules/process/common/standards/brief-writing.md
- docs/rules/process/common/standards/push-and-merge.md
- docs/rules/process/common/development-flow.md
- product.md
- legacy/spec-tools/lib/model/product/types.ts
- legacy/spec-tools/lib/model/product/parse-product.ts
- basis-paths.tsv
- templates/workflows/pr-gate.product.yml
- tools/shared/src/commands.ts
- tools/arch/src/tables.ts
- tools/arch/src/__tests__/tool-checks.test.ts
- tools/coverage/src/commands.table.ts
- tools/coverage/src/cli.ts
- tools/coverage/src/main.ts
- tools/README.md
- vitest.v3.config.mts
- given: none

## 4. Scope

- may change: `tools/product-ci/`
- must not change: none
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/ST-28a.md | add | この brief |
| records/ST-28a.json | add | review の記録 |
| tools/arch/src/tables.ts | edit | tools の program を登録する一覧(class は implementation)。載らない program は `arch check` が赤にするので、`product-ci` を足す。実装の commit に積み、`tools/README.md` とは同じ commit にしない |
| tools/arch/src/__tests__/tool-checks.test.ts | edit | 上の一覧の値を固定している test(class は basis) |
| tools/README.md | edit | 定義の表から `arch sync` が書く一覧(class は basis)。同じ commit に積む相手は、program の定義の表 `tools/product-ci/src/commands.table.ts` である(基準の commit)。`tools/arch/src/tables.ts` ではない |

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
- command: `git ls-files --error-unmatch tools/arch/src/cli.ts tools/arch/src/commands.table.ts docs/handoffs/S0-1a.md >/dev/null`
  expected: exit 0
  measured: exit 0。`needs` の S0-1a(tools の骨組みと `arch`)は base に入っている。
- command: `out="$(git ls-files -- tools/product-ci docs/handoffs/ST-28a.md records/ST-28a.json)" && test -z "$out"`
  expected: exit 0
  measured: exit 0。足す先(program の folder、brief、記録)に、追跡されている file が無い。一覧の取得が失敗すれば exit 0 にならない。
- command: `node --input-type=module -e 'import {classify,pathTableOf} from "./tools/shared/src/path-class.ts";import {basisClass,parseBasisPaths} from "./tools/shared/src/basis-paths.ts";import {globMatches} from "./tools/gate/src/glob.ts";import {readFileSync} from "node:fs";import assert from "node:assert/strict";const read=(p)=>readFileSync(p,"utf8"),a=JSON.parse(read("architecture.json")),b=parseBasisPaths(read("basis-paths.tsv")),f=a.gate.freeze,g=read("tools/gate/ai-tool-config.tsv").trimEnd().split("\n").map((l)=>l.split("\t")[0]);assert.ok(g.length>0);const got=Object.fromEntries(process.argv.slice(1).map((p)=>[p,[classify(p,pathTableOf(a)).class,basisClass(b,p),f.allowRootFiles.includes(p)||f.allow.some((x)=>globMatches(x,p))?"allowed":"frozen",g.some((x)=>globMatches(x,p))?"config":"-"].join(" ")]));assert.deepEqual(got,{"docs/handoffs/ST-28a.md":"brief basis allowed -","records/ST-28a.json":"record generated allowed -","tools/product-ci/src/commands.table.ts":"stopper basis allowed -","tools/product-ci/src/cli.ts":"stopper implementation allowed -","tools/product-ci/src/main.ts":"stopper implementation allowed -","tools/product-ci/src/__tests__/scope.test.ts":"stopper basis allowed -","tools/product-ci/src/__tests__/fixtures/docs-only/product.md":"stopper basis allowed -","tools/product-ci/src/__tests__/fixtures/copy-same/.github/workflows/pr-gate.yml":"stopper basis allowed -","tools/product-ci/src/__tests__/fixtures/copy-same/kaninabe/templates/workflows/pr-gate.product.yml":"stopper basis allowed -","tools/arch/src/tables.ts":"stopper implementation allowed -","tools/arch/src/__tests__/tool-checks.test.ts":"stopper basis allowed -","tools/README.md":"stopper basis allowed -"})' docs/handoffs/ST-28a.md records/ST-28a.json tools/product-ci/src/commands.table.ts tools/product-ci/src/cli.ts tools/product-ci/src/main.ts tools/product-ci/src/__tests__/scope.test.ts tools/product-ci/src/__tests__/fixtures/docs-only/product.md tools/product-ci/src/__tests__/fixtures/copy-same/.github/workflows/pr-gate.yml tools/product-ci/src/__tests__/fixtures/copy-same/kaninabe/templates/workflows/pr-gate.product.yml tools/arch/src/tables.ts tools/arch/src/__tests__/tool-checks.test.ts tools/README.md`
  expected: exit 0
  measured: exit 0。brief は brief/basis、記録は record/generated。`tools/product-ci/src/` の下は、定義の表と `__tests__/` の下(fixture の `product.md`、写しと template の file を含む)が stopper/basis、ほかが stopper/implementation。`tools/arch/src/tables.ts` は stopper/implementation、その test と `tools/README.md` は stopper/basis。同じ commit に積めるのは class が同じ path どうしで、`tools/README.md` と定義の表 `commands.table.ts` と `tool-checks.test.ts` は basis どうし、`tools/arch/src/tables.ts` は implementation なので `tools/README.md` と同じ commit に入らない。12 件とも凍結の許可の中で、AI tool 設定の対象でない。path の名前は class を測るための例で、file の名前を決めるものではない。
- command: `git ls-files --error-unmatch tools/README.md tools/checks.table.ts tools/outside.table.ts >/dev/null && out="$(git grep -n -i -E 'product[- ]ci|checks? (that )?a change needs|copied workflow|copy of a workflow|byte for byte' -- tools/README.md tools/checks.table.ts tools/outside.table.ts; test $? -le 1)" && test -z "$out"`
  expected: exit 0
  measured: exit 0。tool の一覧と検査の一覧に、product の変更を check に分類する tool も、写しを照合する tool も無い(検索が失敗したときは exit 0 にならない)。`scripts/classify-paths.sh` は、path を基準・生成物・実装に分ける別の tool である。
- command: `git grep -n -E 'cmp|変更の種類と検査' -- docs/rules/process/common`
  expected: 出た行は、product の CI が写しを比べることと、変更の種類から段を決めることを述べる文である。この repository の tool や検査で、それを行うものを名指す行は無い。
  measured: 6 行。`development-flow.md` が 5 行(218、294、315、317、366 行目)、`move-pin.md` が 1 行。315 行目と 317 行目は写しを比べる step を product のものと言い、366 行目の節は種類の表から段を決めると言う。218 行目、294 行目、`move-pin.md` の行は、その節を名指すだけである。この program の形との食い違いは、項目 11 のとおり ST-28b で直す。
- command: `node --input-type=module -e 'import {tables} from "./tools/arch/src/tables.ts";import assert from "node:assert/strict";assert.deepEqual(Object.keys(tables.programs).sort(),["arch","coverage","gate","metrics","quiet"])'`
  expected: exit 0
  measured: exit 0。tools の program は 5 つで、`product-ci` は無い。scratch で、`tools/product-ci/src/` に定義の表と `cli.ts` を足して測った: `arch sync` が `tools/README.md` に `product-ci` を書くのは、`tables.ts` が program を載せた木でだけである。その `tools/README.md` と定義の表だけを持ち、`tables.ts` の登録と `cli.ts` が無い木(基準の commit の木)では、`arch check` は `tools-readme-drift` の 1 件を出す。登録と `cli.ts` がそろった木では `arch check` は緑である。`cli.ts` があって登録が無い木では `commands-impl` が出る。
- command: `test "$(grep -c -F 'expect(tables.programs).toEqual(' tools/arch/src/__tests__/tool-checks.test.ts)" = 1`
  expected: exit 0
  measured: exit 0。program の一覧の値を固定する test の行は 1 つである。
- command: `node --input-type=module -e 'import {readFileSync} from "node:fs";import assert from "node:assert/strict";const us=JSON.parse(readFileSync("arch/v3/work-units.json","utf8")).units,u=us.find((x)=>x.id==="ST-28");assert.deepEqual([u.kind,u.place,u.deps,u.stage],["stopper","tools/product-ci",["S0-1a"],0])'`
  expected: exit 0
  measured: exit 0。unit の表の ST-28 の行は、kind が stopper、place が `tools/product-ci`、deps が S0-1a である。表に ST-28a の行は無い(この unit は表を変えない)。
- command: `test "$(grep -c -E '^  (specs: docs/specs|app: app)$' product.md)" = 2`
  expected: exit 0
  measured: exit 0。この木の `product.md` は `roots` に `specs` と `app` を 1 行ずつ持つ。
- command: `test "$(grep -c -E '^  (generated: app/src/domain/generated|book: docs/book|migrations: supabase/migrations)$' product.md)" = 3`
  expected: exit 0
  measured: exit 0。この木の `product.md` の `roots` は、ほかに `generated`、`book`、`migrations` を持ち、`generated` は `app` の内側にある。`generated` の下の path は、`app` の下でもある。
- command: `test "$(grep -c -E "^  '(specs|book|generated|migrations)',$" legacy/spec-tools/lib/model/product/types.ts)" = 4 && test "$(grep -c -F "export const OPTIONAL_ROOT_NAMES: readonly ProductRootName[] = ['app', 'knowledge', 'previews'];" legacy/spec-tools/lib/model/product/types.ts)" = 1`
  expected: exit 0
  measured: exit 0。`roots` の省略できない名前は `specs`、`book`、`generated`、`migrations` の 4 つ、省略できる名前は `app`、`knowledge`、`previews` の 3 つである(`types.ts` の `REQUIRED_ROOT_NAMES` と `OPTIONAL_ROOT_NAMES`)。`parse-product.ts` は、4 つのどれかが欠けた `roots` と、7 つのほかの名前を持つ `roots` を error にし、省略できる名前が無い `roots` を「持たない product」として読む。値の綴りは項目 1 の「正規の相対 path」より狭い(部分の先頭の文字、`.` で始まる名前、仕組みの木の名前などを拒む)。
- command: `test "$(git grep -c -E '差分は .git diff --no-renames --name-only..rename を新しい path だけで分類しない。消された path も数える.' -- docs/rules/process/common/development-flow.md | cut -d: -f2)" = 1`
  expected: exit 0
  measured: exit 0。「変更の種類と検査(product)」は、差分を `--no-renames` で取り、rename の古い側と消された path も数えると言う。
- command: `node --input-type=module -e 'import {readFileSync} from "node:fs";import assert from "node:assert/strict";let n=0;for(const p of process.argv.slice(1))for(const m of readFileSync(p,"utf8").matchAll(/^import[^\n]*? from "([^"]+)";$/gm)){n++;assert.ok(m[1].startsWith("./")||m[1].startsWith("../")||m[1].startsWith("node:"),p+" "+m[1])}assert.ok(n>0)' tools/shared/src/commands.ts tools/coverage/src/commands.table.ts tools/coverage/src/cli.ts tools/coverage/src/main.ts tools/coverage/src/list.ts`
  expected: exit 0
  measured: exit 0。定義の表から program を作る部品(`tools/shared/src/commands.ts`)と、それで作られた program `coverage` の file は、相対の file と Node の標準の部品だけを import する(`tools/shared/src/commands.ts` は import を持たない)。`node_modules` の無い clone で `node tools/coverage/src/cli.ts` は usage を出して exit 2 で終わった(起動できる)。`tools/arch` と `tools/quiet` は npm の依存を import するので、その木では起動できない。
- command: `git ls-files --error-unmatch templates/workflows/pr-gate.product.yml >/dev/null && test "$(git grep -c -E 'product はこれを .\.github/workflows/pr-gate\.yml. に 1 byte も変えずに写し' -- docs/rules/process/common/development-flow.md | cut -d: -f2)" = 1`
  expected: exit 0
  measured: exit 0。template は追跡されていて、写しの先を `.github/workflows/pr-gate.yml` と言う文は `development-flow.md` に 1 行ある。
- command: `node node_modules/vitest/vitest.mjs run --config vitest.v3.config.mts tools/arch/`
  expected: exit 0
  measured: exit 0。11 file、296 passed、4 秒。`tools/arch/` の既存の test は base で緑である。

## 8. Done when

`$BASE` は実際の base、`$TIP` は、条件 1 では push する head、条件 2 では PR の最後の head の完全な commit id である。どちらの command も、brief か差分の取得に失敗したとき、または判定の code を読めないときは exit 2 で終わる(範囲に収まらないときの exit 1 と分ける)。項目 1 の文は、基準の commit の fixture と test が判定し、review が読む。この項目が持つのは、全部の差分を項目 4 と比べる固定の枠の 2 つである。

1. command: `node --input-type=module -e 'const [base,tip]=process.argv.slice(1);let briefScope,text,pairs;try{({briefScope}=await import("./tools/gate/src/brief-scope.ts"));const {execFileSync}=await import("node:child_process");const git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]});text=git("show",tip+":docs/handoffs/ST-28a.md");pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0")}catch{process.exit(2)}const changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"ST-28a",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: `templates/workflows/pr-gate.product.yml` に変更を混ぜる。`tools/shared/src/commands.ts` に変更を混ぜる。
   when: before the push
2. command: `node --input-type=module -e 'const [base,tip]=process.argv.slice(1);let briefScope,text,pairs;try{({briefScope}=await import("./tools/gate/src/brief-scope.ts"));const {execFileSync}=await import("node:child_process");const git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]});text=git("show",tip+":docs/handoffs/ST-28a.md");pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0")}catch{process.exit(2)}const changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"ST-28a",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: exit 0
   fails when: PR の最後の head の差分に、記録の file `records/ST-28a.json` が無い。
   when: on the PR

## 10. Left to the implementer

- `tools/product-ci/` の中の file の分け方と名前、export の名前、照合する組の一覧の置き方。fixture は `tools/product-ci/src/__tests__/` の下に置き、その中の名前と分け方は任せる。
- command の名前、引数(変更された path の一覧と product の root の渡し方を含む)、出力の行の形、5 つの check を表す語の綴り、exit 2 のときに stderr に出す理由の文、定義の表の行の `summary` と `when`。決めた interface は、あとの unit の template が呼ぶ形なので、PR の本文に全部書く。
- `product.md` の `roots` のうち、program が読める書き方の範囲。読める範囲の外の書き方は、推し量らずに exit 2 にする。
- 分類の境目は、implementer が test で確かめる。項目 1 が「exit 2 か 5 つ全部のどちらか」と言う所は、どちらにするかを決める(それより少ない答えにしない)。
- 写しの照合の境目の扱い: 写しか template が directory か symlink のとき、読めないとき、mount が無いとき。同じと言えないものを exit 0 にしない向きで決め、test で確かめる。
- 決めたことは、PR の本文に書く。

## 11. Not in this unit

- CI の template、guard の template と guard の判定、「切り替え」の判定。それは後の unit(ST-28b と ST-28c)である。
- ルール文書の変更。`development-flow.md` の文のうち、この program の形と食い違うもの(写しを比べる step を product のものと言う文、「変更の種類と検査(product)」の表)は、ST-28b で直す。
- program を workflow や hook から呼ぶ配線と、git から差分を取ること。
- `templates/` の下、`.github/` の下、`scripts/` の下、`basis-paths.tsv`、`architecture.json`、`docs/known-gaps.md` の変更。
- product の repository への変更(S0-P)。
- `db` と `full` の段を分類に足すこと。
- 形 (b) か (c) に当たるが、`verify` か鮮度の入力でもある path を、PR で見ること。この種類の path は PR では見ず、dev での全部の run が見る。答えを広げるかは strategist が決める。
- product の `records/` の下の path の特別扱い。この unit の分類は、root の外のほかの path と同じに扱う(`.md` でなければ 5 つ全部)。記録だけの push を check 無しにするかは、ST-28b かその後で決める。

## 12. Stops

- 項目 7 の事実が変わった、または確かめられないときは、planner に報告し、strategist の判断を待つ。
- 項目 4 の範囲の外の変更が要るとき(`tools/shared/`、`tools/git-boundaries.table.ts`、`tools/arch/src/__tests__/fixtures.ts`、`tests/`、`basis-paths.tsv`、`vitest.v3.config.mts`、根の `package.json` など)は、変えずに止まり、planner に報告する。process を起動する file が要るとき、`tools/product-ci/src/` の外に file が要るときも同じである。
- fixture の file が、この repository のほかの検査(文書の test、workflow の検査、走査)に拾われて赤になり、`tools/product-ci/` の中で避けられないときは、その検査を変えずに止まり、planner に報告する。
- 既存の test の意味を保てない、または test と決まりが矛盾して見えるときは、test も決まりも変えずに止まり、planner に報告する。
- 項目 1 も項目 3 の file も項目 10 も決めていない振る舞いに当たったときは、自分で埋めずに止まり、planner に報告する。
- 記録と brief を除く差分が、関門の大きさの上限(1,800 行)を超える見込みになったとき、または項目 8 の条件を実行できないときは、完了にせず planner に報告する。
