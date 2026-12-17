---
doc_type: process
scope: frontend
norms: [PRIN-0001, PRIN-0012, PRIN-0013, ARCH-FE-0001, ARCH-BE-0001]
decisions: [ADR-0006]
purpose: "画面を 1 枚、仕様から実装・画面テスト・全検査まで足して、宣言と実装が食い違わない状態にする。"
applies_when:
  - "画面を 1 枚足す"
read_first:
  - "PRIN-0012"
  - "ARCH-FE-0001"
  - "docs/rules/process/frontend/system/standards/conventions/frontend-file-layout.md"
  - "docs/rules/process/frontend/specification/standards/screen-spec-writing.md"
  - "docs/rules/process/frontend/system/standards/conventions/screen-test.md"
  - "docs/rules/process/frontend/system/standards/conventions/styling.md"
  - "docs/rules/process/common/playbook-ledger.md"
steps:
  - id: grounds
    by: "implementer"
    do: "画面が読むもの(`query_spec`)と起こす操作(`action_spec` と Server Action)が、宣言と実装の両方で既にあるかを確かめる。無いものがあれば、この画面より先に、台帳の「読み取り経路を 1 本足す」「ドメイン操作を 1 つ足す」の行の手順で足す。宣言の無い操作は `unexposed` に載せない。宣言済みで人間ロールが実行でき、まだどの画面からも起こせない操作だけを `screens/README.md` の `unexposed` に理由つきで載せる。"
    done_when:
      - artifact: "report:{画面が読む `query_spec` の id と起こす操作の id、それぞれの仕様の path と、実装が既にあるか(無いものは足した手順の名前)}@{届けた先の全部。頼んだ者がいれば reply、PR があれば pr-section(PR の URL つき)、両方あれば reply,pr-section。どちらも無いときだけ final-output}"
  - id: spec
    by: "implementer"
    do: "`docs/specs/frontend/screens/{group}/{name}.md` に `screen_spec` を、screen-spec-writing.md とテンプレートのとおりに書く(入場の関門・chrome・読むもの・操作・遷移・配置・排他・重ね表示・`states.requires`)。S9 に従い `test_cases` を 1 件以上宣言し、`requires_auth: true` なら入場の関門を確かめるケースの `covers` に `forbidden` を含める。E2E スモークが通る画面では、screen-spec-writing.md の smoke 節に従い、実装より先に `app/e2e/smoke.spec.mts::{テスト名}` を宣言する。中心の画面の `test_cases` に全画面の id を `spec_ids` として載せ、ほかの画面の `smoke` から同じテストを指す。画面の外に出す仕様(新しい共有のクローム)が要るときは `chrome_spec` を足す。既存の画面からこの画面へ入る遷移(遷移元の `navigations`)も、この段で直す。保存点(`usecase_spec`)を使うときは、`start` の画面からこの画面へ届くことも確かめる。"
    done_when:
      - command: |-
          (rc=0; out=$(npm run verify 2>&1) || rc=$?;
          printf '%s\n' "$out" | awk -v rc="$rc" '
          /^✓ すべての検証を通過しました/ || ($1=="検証結果:" && $2=="警告") { clean=1 }
          $1=="検証結果:" && $2=="エラー" { total=$3 }
          /^error / { errors++; if ($2 !~ /^\[S(7|8|11)\]$/) bad=1 }
          $1=="verify:" { bad=1 }
          END {
            if (bad) exit 1
            if (rc==0 && clean && !errors) exit 0
            if (rc==1 && total>0 && errors==total) exit 0
            exit 1
          }')
        expect: "exit 0。残ってよい error は S7(`route` と `page.tsx` の一致)・S8(`test_cases` の実装の実在)・S11(`smoke` のテストの実在)だけで、実装とテストを書くまで赤のままでよい。S9 を含むほかの error は生成前に解消する。S8 のうち、`spec_ids` が指す仕様が無いという種類は実装を待っても直らないので、判定の command は S8 を区別しないが、この command は出力を表示しないので、生成の前に `npm run verify` を単独で回し、その error の行を読んで直す"
    stop_if:
      - "書けない形に当たった(DSL を広げる前に、dsl-extension-triage の手順に従う)"
  - id: unexposed
    by: "implementer"
    do: "画面の `actions`(重ね表示を含む)に現れた操作を、製品の `docs/specs/frontend/screens/README.md` の `unexposed` から消す。まだ発火できない操作が残るときは、理由をそのまま書く。画面の `platform_ops` に載せた操作が `unexposed_platform_ops` にあるときは、それも消す。"
    done_when:
      - command: |-
          (rc=0; out=$(npm run verify 2>&1) || rc=$?;
          printf '%s\n' "$out" | awk -v rc="$rc" '
          /^✓ すべての検証を通過しました/ || ($1=="検証結果:" && $2=="警告") { clean=1 }
          $1=="検証結果:" && $2=="エラー" { total=$3 }
          /^error / { errors++; if ($2 !~ /^\[S(7|8|11)\]$/) bad=1 }
          /^warn +\[S10\]/ { bad=1 }
          $1=="verify:" { bad=1 }
          END {
            if (bad) exit 1
            if (rc==0 && clean && !errors) exit 0
            if (rc==1 && total>0 && errors==total) exit 0
            exit 1
          }')
        expect: "exit 0。S10 の error と警告が無い。S7・S8・S11 は前段と同じ"
  - id: generate
    by: "implementer"
    do: "`generate` で、画面一覧・遷移図・ワイヤーフレームと、`testids.ts`・`screens.ts` を作り直す。ワイヤーフレームと遷移図を読み、業務として不自然な遷移がないか、画面の形が意図と合うかを確かめる。生成後、仕様と生成物の変更を同じコミットに入れるために一緒に stage し、次の検査を行う。"
    done_when:
      - command: "npm run generate && npm run generate:check"
        expect: "exit 0。生成物が仕様と一致する"
      - command: |-
          git diff --exit-code && untracked=$(git ls-files --others --exclude-standard) && test -z "$untracked" && test -n "$SCREEN_SPEC" && git -c core.quotePath=false diff --cached --name-only --diff-filter=AM | grep -Fqx -- "$SCREEN_SPEC"
        expect: "環境変数 `SCREEN_SPEC` に、この画面の仕様の実際の path(手順 spec で書いた `docs/specs/frontend/screens/<group>/<name>.md`。波括弧のまま入れない)を入れて回す。exit 0。この画面の仕様が stage され、生成物を含めて未 stage の差分と未追跡のファイルが無い。stage に入ってよい仕様は、この画面の仕様のほか、手順 spec が直す中心の画面と遷移元の仕様と新しい `chrome_spec`(`docs/specs/frontend/chrome/`)、手順 unexposed が直す `screens/README.md` である(それ以外の stage が無いことは、自己レビューで見る)"
  - id: implement
    by: "implementer"
    do: "frontend-file-layout.md と screen-spec-writing.md に従って実装する(置き場・名前・画面の関数の形・部品の決まりは前者、宣言との対応は後者が持つ)。"
    done_when:
      - command: |-
          (rc=0; out=$(npm run verify 2>&1) || rc=$?;
          printf '%s\n' "$out" | awk -v rc="$rc" '
          /^✓ すべての検証を通過しました/ || ($1=="検証結果:" && $2=="警告") { clean=1 }
          $1=="検証結果:" && $2=="エラー" { total=$3 }
          /^error / { errors++; if ($2 !~ /^\[S(8|11)\]$/) bad=1 }
          $1=="verify:" { bad=1 }
          END {
            if (bad) exit 1
            if (rc==0 && clean && !errors) exit 0
            if (rc==1 && total>0 && errors==total) exit 0
            exit 1
          }')
        expect: "exit 0。残ってよい error は、画面テストを書くまでの S8 と E2E スモークを書くまでの S11 だけである(S7 は両方向に緑)"
      - command: "(cd app && npm run typecheck && npm run lint)"
        expect: "exit 0(層の境界のルールを含む)。`'use client'` の置き場(ARCH-FE-0001 FE-8)は検査が無いので、自己レビューで見る"
    stop_if:
      - "画面に、宣言していない部品・操作・遷移が要る(仕様を先に直す。実装で足さない)"
      - "この画面の置き場が frontend-file-layout.md の表で決まらない(strategist に報告する)"
  - id: screen-test
    by: "implementer"
    do: "画面を `app/src/app/__screens__/previews.tsx` の `RENDERS` に 1 行足し、`states.requires` の状態ごとの描画か理由も登録する(book-previews.md)。`app/src/app/__screens__/{screen-name}.test.tsx` を screen-test.md のとおりに書く。`test_cases` の `implementation` と、`@spec` `@tc` の注釈を合わせる。画面の見た目に関わるものを触ったときは、ハンドブックの画面プレビューを書き直し(`(cd app && npm run book:previews)`)、続けて `npm run generate` を回す(book-previews.md)。"
    done_when:
      - command: "(cd app && npm run test && npm run book:previews:check) && npm run generate:check"
        expect: "exit 0"
  - id: smoke
    by: "implementer"
    do: "新しい E2E スモークを宣言したとき、または既存のスモークが通る画面を増やしたときは、screen-test.md の「E2E スモーク」に従い、新しいスモークを宣言したときは `app/e2e/smoke.spec.mts` に宣言した名前のテストを足し、既存のスモークを拡張するときは既存のテストを書き換える(貫通のスモークは 1 本を保つ)。貫通シナリオは 1 本に保ち、既存のテストが通る画面を増やすときはそのテストを拡張する。テストの直前に(既存のテストを拡張したときは、その注釈を更新して)`// @spec {全画面の id を空白区切りで列挙} @tc {中心の画面のテストケース ID}` を 1 行だけ置く。スモークに変更が無いときも突合を確かめる。"
    done_when:
      - command: "npm run verify -- --fail-on-unclassified"
        expect: "exit 0。S11 の指摘が無く、S8 と S9 も通る"
  - id: all-checks
    by: "implementer"
    do: "全検査を回す。frontend-file-layout.md の「わざと壊す観点」のうち対象がある項目だけを 1 つずつ壊し、対応する検査が赤になることを確かめて元に戻す。対象が無い項目は、下の報告に「対象なし」と書く。"
    done_when:
      - command: "npm run verify -- --fail-on-unclassified && npm run generate && npm run generate:check && npm run typecheck:spec-tools && npm run test:spec-tools && npm run lint:spec-tools"
        expect: "exit 0"
      - command: "(cd app && npm run typecheck && npm run lint && npm run test && npm run book:previews:check && npm run test:integration && npm run build)"
        expect: "exit 0"
      - command: "git diff --exit-code && untracked=$(git ls-files --others --exclude-standard) && test -z \"$untracked\""
        expect: "exit 0。最後の生成(`generate`・`book:previews`)のあとで、変更を全部 stage し直してあり、未 stage の差分と未追跡のファイルが無い"
      - command: "(cd app && npm run test:e2e)"
        expect: "exit 0。この command を回すのは、この画面が `app/e2e/` のテスト(貫通のスモーク `smoke.spec.mts` と、screen-test.md が許す補強の 2 本)を足す・拡張するとき、またはそれらが通る画面と遷移に影響するときだけである。どれでもなければ回さない。この 1 本の command だけは条件つきで、条件に当たらないときは満たしたものとして扱い、すぐ下の report に「E2E 対象外」と書く"
      - artifact: "report:{わざと壊した項目と、赤になった検査の名前。赤にならなかった項目は、検査が見逃した箇所として書く。対象が無い項目は「対象なし」と書く}@{届けた先の全部。頼んだ者がいれば reply、PR があれば pr-section(PR の URL つき)、両方あれば reply,pr-section。どちらも無いときだけ final-output}"
stop_conditions:
  - "当たる事態の行が台帳に無い、または行が to-be-written で interim が空である(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "画面の置き場・名前・形が、ARCH-FE-0001 と frontend-file-layout.md のどちらにも決まっていない(自分で決めず、strategist に報告する)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(add-screen)と、段ごとの結果を書く: 画面の名前、足した仕様の path、`unexposed` から消した項目、わざと壊した項目と赤になった検査、赤にならなかった項目、「対象なし」の項目。"
note: "コマンドの `app` は製品の木の `app/` である。kaninabe 自身のデモ製品は実装の木を持たない(known-gaps 1)ので、段 implement・screen-test・all-checks の `app` のコマンドは製品の木で回す。この playbook は手順だけを持ち、判定表・名前・置き場の決まりは持たない: 判定は screen-spec-writing.md、置き場と名前は frontend-file-layout.md、画面テストは screen-test.md が持つ。"
---

# 画面を 1 枚足す
