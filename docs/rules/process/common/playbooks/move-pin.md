---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0001]
decisions: [ADR-0022]
purpose: "product の pin を framework の新しい tag に動かし、生成し直した結果と追従に要る最小の修正だけを、ほかの変更と混ぜない 1 本の PR に入れて、full と pin の検査の proof まで運ぶ。"
applies_when:
  - "pin を動かす(product が新しい版に追従する)"
read_first:
  - "PRIN-0012"
  - "docs/rules/process/common/development-flow.md の「全体の手順・流れ（概要）」"
  - "docs/rules/process/common/development-flow.md の「product: 仕様の PR と、test と実装の PR」の「pin の PR は別の種類である。」"
  - "docs/rules/process/common/development-flow.md の「framework: 規約と test が先、code があと」の「版を上げる PR の本文。」"
  - "docs/rules/process/common/development-flow.md の「framework: 規約と test が先、code があと」の「欠陥のある版の台帳。」"
  - "docs/rules/process/common/development-flow.md の「基準の commit の記録」"
  - "docs/rules/process/common/development-flow.md の「変更の種類と検査(product)」"
  - "README.md の「Using the packages in a product」の「Updating the framework afterwards.」"
steps:
  - id: choose-tag
    do: "pin する先を framework の tag 1 つに決め、submodule をその tag の commit に動かし、pin の commit をこの段で作る(commit する前は git submodule status の行の頭に + が付く)。tag は、tag の無い version を持つ dev の commit で full が緑になったときにだけ、tag の workflow が付けたものである。tag の付いていない commit は pin しない。"
    done_when:
      - command: "git submodule status"
        expect: "framework の submodule の行の sha が、選んだ tag の commit の sha である。行の頭に記号(+ や -)が無く、括弧の中が選んだ tag の名前(v と版)そのものである(tag からの距離の付いた名前ではない)"
      - command: "git -C <submodule の path> fetch origin dev"
        expect: "exit 0"
      - command: "git -C <submodule の path> show origin/dev:defective-versions.tsv | cut -f1"
        expect: "選んだ版が出ない(framework の dev の先端の台帳に、その版が欠陥のある版として載っていない)"
    stop_if:
      - "選んだ版が defective-versions.tsv に載っている(その行の fixed_in 以降の版を選び直す)"
      - "動かしたい commit に tag が無い(framework の直しを pin する必要があれば、framework の側で version を上げる PR が先である)"
  - id: read-actions
    do: "いまの pin の次の版から、新しく pin する版までの各版について、version を上げた PR の本文の ## Action for a product を読み、product がすることを版ごとに並べて PR の本文に書く。その節の無い古い版の PR は「節なし」と書いて先へ進む(過去の版の PR を遡って直さない)。"
    done_when:
      - command: "git -C <submodule の path> log --first-parent --format=%s v<いまの pin の版>..v<新しい版> -- package.json"
        expect: "版を上げた commit の題が版ごとに 1 行ずつ出る(package.json の依存だけを変えた commit の題も出うるので、版を上げたものを選ぶ)。題の末尾の (#番号) が、その版の PR の番号である"
      - artifact: "pr-section:## Procedure"
  - id: setup
    do: "framework の folder の依存を入れ直し、framework の package を使う product では、product の依存を lockfile から入れる(npm install ではなく npm ci)。framework の package.json(依存か peer の範囲)が変わった版では、先に、変わった package ごとに product の lockfile を書き直してから入れる(README の手順の 3)。"
    done_when:
      - command: "node bin/kaninabe.mjs setup"
        expect: "exit 0"
      - command: "npm ci"
        expect: "product の package.json と lockfile を持つ folder で exit 0。framework の package を使わない product では回さず、その旨を ## Procedure に書く"
  - id: rewrite-spec
    do: "setup のあとで generate と verify を回し、新しい版で仕様の書き直しが要るときは、仕様の意味を変えない書き直しだけを入れ、仕様の意味の差分が無いことを道具で確かめて、結果を PR の本文に書く。仕様の意味が変わる書き直しは、この PR に入れず、先に仕様の PR にする。書き直しが要らなければ、仕様の木に触れない。"
    done_when:
      - command: "node bin/kaninabe.mjs spec:diff --base $(git merge-base origin/dev HEAD)"
        expect: "仕様の木に差分が無い、または出力に仕様の意味の差分が無い。どちらだったかと出力の要点を ## Procedure に書く"
    stop_if:
      - "仕様の意味が変わる書き直しが要る(先に仕様の PR にする。この PR はそれが merge されるまで止める)"
      - "仕様の木に触れていないのに、出力に意味の差分が出る"
  - id: minimal-fix
    do: "新しい版に追従するために要る最小の実装の修正を入れる。基準(仕様・test・test が読むもの)と実装の両方に触れるときは、基準の commit を先に積み、PR の本文の ## Review に基準の commit の記録を書く。"
    done_when:
      - command: "sh scripts/classify-paths.sh --list basis-paths.tsv --range $(git merge-base origin/dev HEAD) HEAD --quiet"
        expect: "最後の行の件数で basis と implementation がどちらも 1 以上なら、PR の本文の ## Review に基準の commit の記録(basis の行)がある。どちらかが 0 なら、記録は要らない"
    stop_if:
      - "追従のための修正が、最小の実装の修正に収まらない(基準が求めていないふるまいを足すことになる)"
  - id: regenerate
    do: "書き直しと修正を終えた木で、generate を先に、verify をあとに、この順で回し、生成物を commit する。verify を generate より先に回すと古い木を判定する。"
    done_when:
      - command: "node bin/kaninabe.mjs generate"
        expect: "exit 0"
      - command: "node bin/kaninabe.mjs verify --fail-on-unclassified"
        expect: "exit 0"
      - command: "git status --porcelain"
        expect: "何も出ない(生成し直した結果が commit に入っている)"
  - id: keep-alone
    do: "pin の PR に入れるのは、pin(submodule と .gitmodules)と、新しい版に追従するために要るものだけにする。入れてよいのは、意味を変えない仕様の書き直し、生成し直した生成物、追従に要る最小の実装の修正である。依存の更新・CI や検査の変更・ほかの目的の変更は混ぜない。"
    done_when:
      - command: "git diff --no-renames --name-only $(git merge-base origin/dev HEAD) HEAD"
        expect: "出た path が、pin の path と、この playbook の rewrite-spec・regenerate・minimal-fix の段で変えたものだけである"
  - id: proof
    do: "pin の PR の proof として、head と dev の先頭を merge した木に対する full と pin の検査を CI で回す。手元の結果は evidence であり、merge を決めない。"
    done_when:
      - artifact: "url:{head に対する最新の CI の run。最後の照合の step が、full と pin の検査がすべて成功したと出している}"
  - id: review-focus
    do: "review は台帳の「review を頼み、指摘を裁く」の行に従う。pin の PR で review に重点的に見てもらう観点は、生成物の差分の意味である。"
    done_when:
      - artifact: "pr-section:## Procedure"
stop_conditions:
  - "新しい版で増えた検査や変わった検査に従うために、product の仕様の意味の判断が要る(仕様の意味の判断は product の持ち主のものであり、この PR の中で決めない)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(move-pin)と、段ごとの結果を書く: pin した tag の名前と commit の sha、defective-versions.tsv を確かめた結果、read-actions の版ごとのすることの一覧(節の無い版は「節なし」)、変更した path の種類、generate と verify の結果、rewrite-spec の道具の出力の要点(仕様の木に差分が無かったときはその旨)、最小の修正の範囲、proof の run の URL。"
note: "framework の path は framework の根からの相対で書いてあり、product では pin した folder の名前(kaninabe/)を前に付けて読む(たとえば node kaninabe/bin/kaninabe.mjs setup)。basis-paths.tsv は product の根の file なので、前に付けない。<submodule の path> は product の中の framework の folder(kaninabe)である。"
---

# pin を動かす — product を新しい版に追従させる
