# Brief GT-1: gate の kind `carry` と `wiring` の範囲の規則を足し、`gate carry` で移動の同一性を判定する

Version 6.

Cast: default

Started: 2026-12-23T10:05Z

Kind: stopper

## 1. Goal

- kind `carry` の PR は、差分に出る path が、一覧に載った移動先の追加と、その unit の brief と記録だけであり、一覧の 1 つの移動の移動先の file が全部そろい、その各 file の中身(mode を含む)が base の移動元と 1 byte も違わないときに限り、`gate judge` が通す。移動元は残す(消さない)。移動先を 1 行でも編集した PR、移動元を変えた PR、base にある登録済みの移動先を更新した PR、一部の file だけ足した PR、一覧に無い path を含む PR、移動元の読めない PR は、赤にする。
- kind `wiring` の PR は、差分に出る path が registry の path と、その unit の brief と記録だけのとき通す。ほかの path を含む PR は赤にする。段の行(`gate-data.json` と `architecture.json` にあり、`freeze.allow` と同じ file にある)の編集は、この unit では許さない。
- `gate carry` が gate の command に加わる。git の読みは ARCH-0004 の GitRead だけを通す。carry の判定の結果は `gate judge` の合否に反映される。
- kind `sample`、`docs`、`legacy-removal` は許す path の出典がまだ無いので、`kind-not-built` のままにする。この扱いと、wiring が段の行を編集できないことを、`docs/known-gaps.md` に 1 項として載せ、`development-flow.md` の kind の範囲の規則の文を、実際に揃える。
- 判定は base の側の入力だけで決まる。候補の code は実行せず、中身は data として比べる。

## 2. Base

- dev: 248d4013bd2410fa5f7928b53b9f3aa64bcdfe12
- needs: S0-2c-1

## 3. Read

- docs/rules/principles/common/PRIN-0013-made-from-a-source.md
- docs/rules/architecture/system/common/ARCH-0004-git-boundary.md
- docs/rules/process/common/standards/brief-writing.md
- docs/rules/meta/playbooks/rule-update.md
- docs/rules/process/common/development-flow.md
- docs/known-gaps.md
- tools/gate/src/judge.ts
- tools/gate/src/judges.ts
- tools/gate/src/pr-scope.ts
- tools/gate/src/commands.table.ts
- tools/gate/src/git-read/reader.ts
- tools/gate/src/collect/size.ts
- 設計の KR-1 から KR-6 の行(repository の外にある。planner が引き渡しの報告で渡す)
- given: none

## 4. Scope

- may change: `tools/gate/src/**`, `tools/gate/fixtures/**`, `tools/shared/src/**`
- must not change: `.github/**`, `.githooks/**`, `bindings.yaml`, `basis-paths.tsv`, `records/**`, `tools/git-boundaries.table.ts`, `tools/gate/src/git-read/**`, `**/.*`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/GT-1.md | add | planner が積む brief |
| docs/rules/process/common/development-flow.md | edit | 「記録の file」の kind の範囲の規則の文を、`carry` と `wiring` が加わった事実に揃える |
| docs/known-gaps.md | edit | `sample`、`docs`、`legacy-removal` が未対応のままであることと、wiring が段の行を編集できないことを 1 項で載せる |
| tools/README.md | edit | `commands.table.ts` から生成される tool の一覧 |
| records/GT-1.json | add | review 記録 |

## 5. Commits

- 最初に brief だけを基準の commit として積む。
- 続いて基準にあたる path(test、fixture、`commands.table.ts`、`tools/README.md`、`docs/known-gaps.md`、`development-flow.md`)を基準の commit に積む。
- そのあとに implementation の commit を積む。記録は別の commit に分ける。

## 6. Procedure

- 変更を実装する
- ルール文書を直す
- framework の PR を、記録の file を読む関門で review する
- review を頼み、指摘を裁く
- PR を merge まで運ぶ

## 7. Facts

- command: `git rev-parse HEAD`
  expected: 実際の base の完全な id と一致する。
  measured: 248d4013bd2410fa5f7928b53b9f3aa64bcdfe12。S0-2c-1(PR 224)の merge 後。
- command: `git grep -n "kind-not-built" -- tools/gate/src/pr-scope.ts tools/gate/src/judges.ts`
  expected: `carry` と `wiring` には judge が無く、`kind-not-built` で赤になる。
  measured: pr-scope.ts が judge の無い kind を `kind-not-built` にする。
- command: `git grep -n "carry" -- tools/gate/src/commands.table.ts tools/README.md tools/checks.table.ts`
  expected: exit 1。`gate carry` はまだ無い。
  measured: 出力なし。
- command: `grep -oE "^[0-9]+\." docs/known-gaps.md | tail -1`
  expected: 末尾の番号が分かる。新しい項はその次の番号を使う。
  measured: 102.
- command: `git grep -n "いま範囲の規則が作られているのは最初の 5 つだけ" -- docs`
  expected: この文が `development-flow.md` に 1 件ある。
  measured: development-flow.md の 113 行。
- command: `git grep -nE "carry|wiring" -- docs/rules`
  expected: kind の範囲の規則を述べている文を全部拾える。
  measured: kind の範囲の規則を述べるのは development-flow.md の 113 行だけ。313 行は test の file 名に当たっただけで、ほかの行は別の意味の語である。揃える文はここで拾ったものである。
- command: `git grep -n "dated" -- architecture.json arch/v3/gate-data.json`
  expected: 段の行(dated.rows)を持つ file が分かる。
  measured: architecture.json に 1 件(段の行は wiring PR が書くとされる)と arch/v3/gate-data.json に 1 件。
- command: `git grep -n "development-flow.md\|known-gaps.md\|commands.table.ts\|tools/README.md" -- tools/gate/ai-tool-config.tsv`
  expected: 変える path のうち AI tool 設定の対象が分かる。
  measured: development-flow.md だけが対象(両 reviewer への名指しと記録の `config` が要る)。
- command: `git grep -nE "tools/\*/src/\*|\*/__tests__/\*|tools/gate/fixtures|known-gaps|commands.table|tools/README|development-flow" -- basis-paths.tsv`
  expected: 変える path の class(基準か implementation か)を確かめる行が分かる。
  measured: 一覧に載る implementation は `tools/*/src/*` だけで、載らない path は基準である。基準は test、fixture、`commands.table.ts`、`tools/README.md`、`docs/known-gaps.md`、`development-flow.md`。implementation は `tools/gate/src/**` と `tools/shared/src/**` の実装。
- command: `node --input-type=module -e 'import {readFileSync} from "node:fs";import {globMatches} from "./tools/gate/src/glob.ts";const a=JSON.parse(readFileSync("architecture.json","utf8")),paths=["tools/gate/src/judges.ts","tools/shared/src/schemas.ts","tools/gate/fixtures/x","tools/README.md","docs/known-gaps.md","docs/handoffs/GT-1.md","docs/rules/process/common/development-flow.md","records/GT-1.json"];console.log(paths.filter((p)=>!a.gate.freeze.allow.some((g)=>globMatches(g,p))).length)'`
  expected: 0。変える path はどれも凍結の許可の一覧に入り、凍結の外である。
  measured: 0。

## 8. Done when

`$BASE` は実際の base、`$TIP` は各時点の head の完全な commit id である。`$TIP` を checkout した clean な作業木で回す。

1. command: `node node_modules/vitest/vitest.mjs run --config vitest.v3.config.mts tools/gate`
   expected: exit 0。test は、正しい移動は通り、移動先の 1 行の編集、移動元を変えた入力、base にある登録済みの移動先の更新、一部の file だけ足した入力、一覧外の path、mode の違い、移動元が読めない、の入力は赤になることを、`gate judge` の経路で確かめる。さらに実物の CLI(`cli.ts carry`)に、正しい入力と中身の違う入力を別々に与え、終了状態が違うことを確かめる。wiring は、registry の path は通り、`architecture.json` の段の行や `freeze.allow` の編集は赤になることを確かめる。
   fails when: carry PR が移動先を 1 行編集した入力を通す実装にする。
   when: before the push
2. command: `sh -c 'node tools/gate/src/cli.ts 2>&1 | grep -c "gate carry"'`
   expected: 1
   fails when: `commands.table.ts` に `carry` の行を足さない。
   when: before the push
3. command: `node tools/gate/src/cli.ts dates`
   expected: exit 0
   fails when: 足した file に日付 literal を持たせる。
   when: before the push
4. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/GT-1.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"GT-1",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"` ($BASE と $TIP は上の変数)
   expected: exit 0。差分の path と変更の種類が、項目 4 に収まる。
   fails when: 項目 4 の外の path を変える、または `named` の file を変えない。
   when: before the push
5. command: `node --input-type=module -e 'import {briefScope} from "./tools/gate/src/brief-scope.ts";import {execFileSync} from "node:child_process";const [base,tip]=process.argv.slice(1),git=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}),text=git("show",tip+":docs/handoffs/GT-1.md"),pairs=git("diff","--no-renames","--name-status","-z",base,tip,"--").split("\0"),changes=[];for(let i=0;i<pairs.length-1;i+=2)changes.push({status:pairs[i],path:pairs[i+1]});const errors=briefScope({unit:"GT-1",briefScope:{text,changes}});for(const e of errors)console.error(e.rule,e.path);process.exitCode=Number(errors.length!==0)' "$BASE" "$TIP"`
   expected: 最後の head でも exit 0。
   fails when: review の直しで項目 4 の外の path を変える。
   when: on the PR

## 9. Review points

- 一覧に載せる carry の移動元と移動先が、計画の KR の行(R74)と食い違わない形で持たれ、base の側から読まれること。
- carry PR の「中身が同一」の判定が、名前の変更・mode の変更・空の file・移動元の欠けた file で通り抜けないこと。
- wiring の許可が registry の path だけで、module PR の `registry-path` の赤を弱めず、段の行や凍結の許可の編集を通さないこと。
- `sample`、`docs`、`legacy-removal` を `kind-not-built` のままにした扱いと、wiring が段の行を編集できないことが、known-gaps に正しく載ること。

## 10. Left to the implementer

- carry の一覧をどの data file に、どの形で持つか(読むのは base の側)。
- `gate carry` の入力の形と、指摘の rule id の名前。
- registry の path の glob の書き方。決めたことは PR の本文に書く。
- 新しい指摘と既存の規則の test の置き場と fixture の作り方。

## 11. Not in this unit

- kind `sample`、`docs`、`legacy-removal` の規則を足すこと。
- 実際の carry の移動(KR-1 から KR-6)をすること。
- 移動元の除去。凍結の例外の決めが要るので、別の unit で扱う。
- 段の行(`gate-data.json`、`architecture.json`)を wiring が編集する規則。
- `.github/**` の workflow と hook から `gate carry` を起動すること。

## 12. Stops

- carry か wiring の許可 path の出典が、設計の P5・P13・R45・R74 の行の外に必要になったとき。
- 判定に候補の code を実行する必要が出たとき。
- wiring が段の行の編集なしには成り立たないと分かったとき。個別に許す形を作らない。
- 項目 4 の外の path を変える必要が出たとき。
