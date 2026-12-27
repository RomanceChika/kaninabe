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
  - "README.md の「Commands」"
steps:
  - id: record-current
    do: "pin を動かす前に、いまの pin の commit の sha と版を書き留める。正本は product の木の gitlink(git ls-tree HEAD kaninabe の 160000 commit の行の sha)である。submodule の HEAD と index の sha がそれと同じであることを確かめ、版の名前はその sha から引く。これが read-actions の起点である。"
    done_when:
      - command: "git ls-tree HEAD kaninabe"
        expect: "160000 commit の行が 1 つ出る。その sha を、いまの pin の sha として書き留める"
      - command: "git ls-files -s kaninabe"
        expect: "160000 の行の sha が、書き留めた sha と同じである"
      - command: "git -C kaninabe rev-parse HEAD"
        expect: "書き留めた sha と同じ sha が出る"
      - command: "git -C kaninabe fetch origin --tags"
        expect: "exit 0(手元の submodule に tag が無いために、次の確認が誤って止まるのを防ぐ)"
      - command: "git -C kaninabe describe --tags --exact-match <書き留めた sha>"
        expect: "いまの pin の tag の名前(v と版)が出る。書き留める"
    stop_if:
      - "submodule の HEAD または index の sha が、product の木の gitlink の sha と食い違う(手元の submodule が pin と違う commit にある。直さずに止まって報告する)"
      - "tag を取得したあとでも、書き留めた sha に tag が無い"
  - id: check-ledger
    do: "pin する先の版を 1 つ選び、pin を動かす前に、framework の dev の先端の台帳にその版が載っていないことを確かめる。版の木の台帳には、その版自身の欠陥は載らないので、読むのは dev の先端の台帳である。dev を取得した直後に、取得した commit の sha を書き留め(このあとの tag の取得で FETCH_HEAD は書き換わるので、その前に)、台帳はその sha から読む。台帳が読めない・出力が空のときを「載っていない」と扱わない。あわせて、選んだ版の tag が指す commit の sha を書き留める。tag は、tag の無い version を持つ dev の commit で full が緑になったときにだけ、tag の workflow が付けたものである。tag の付いていない commit は pin しない。"
    done_when:
      - command: "git -C kaninabe fetch origin dev"
        expect: "exit 0"
      - command: "git -C kaninabe rev-parse FETCH_HEAD"
        expect: "いま取得した dev の commit の sha が出る。台帳を読む sha として書き留める(次の tag の取得より前に回す)"
      - command: "git -C kaninabe fetch origin --tags"
        expect: "exit 0"
      - command: "git -C kaninabe cat-file -e <台帳を読む sha>:defective-versions.tsv"
        expect: "exit 0(その sha の木から台帳が読める)"
      - command: "git -C kaninabe show <台帳を読む sha>:defective-versions.tsv"
        expect: "exit 0。1 行目が header(version、fixed_in、reason)で、選んだ版が 1 列目に無い"
      - command: "git -C kaninabe rev-parse 'v<選んだ版>^{commit}'"
        expect: "選んだ版の tag が指す commit の sha が出る。書き留める"
      - artifact: "pr-section:## Procedure"
    stop_if:
      - "選んだ版が defective-versions.tsv に載っている(その行の fixed_in 以降の版を選び直す)"
      - "動かしたい commit に tag が無い(framework の直しを pin する必要があれば、framework の側で version を上げる PR が先である)"
      - "fetch が失敗する、または台帳を読む sha の木から台帳が読めない"
  - id: move
    do: "submodule を check-ledger で書き留めた commit に動かし、pin の commit をこの段で作る。比べるのは sha であり、git submodule status の表示名ではない。"
    done_when:
      - command: "git -C kaninabe rev-parse HEAD"
        expect: "check-ledger で書き留めた、選んだ版の tag が指す commit の sha と同じ sha が出る(commit の前に確かめる)"
      - command: "git ls-tree HEAD kaninabe"
        expect: "pin の commit のあとで、160000 commit の行の sha が、同じ sha である"
  - id: read-actions
    do: "record-current で書き留めた版の次の版から、新しく pin する版までの各版について、version を上げた PR の本文の ## Action for a product を読み、product がすることを版ごとに並べて PR の本文に書く。その節の無い古い版の PR は「節なし」と書いて先へ進む(過去の版の PR を遡って直さない)。"
    done_when:
      - command: "git -C kaninabe log --first-parent --format=%s v<record-current で書き留めた版>..v<選んだ版> -- package.json"
        expect: "版を上げた commit の題が版ごとに 1 行ずつ出る(package.json の依存だけを変えた commit の題も出うるので、版を上げたものを選ぶ)。題の末尾の (#番号) が、その版の PR の番号である"
      - artifact: "pr-section:## Procedure"
  - id: setup
    do: "framework の folder の依存を入れ直し、framework の package を使う product では、product の依存を lockfile から入れる(npm install ではなく npm ci)。framework の package.json(依存か peer の範囲)が変わった版では、先に、変わった package ごとに product の lockfile を書き直してから入れる(README の手順の 3)。"
    done_when:
      - command: "node kaninabe/bin/kaninabe.mjs setup"
        expect: "exit 0"
      - command: "npm ci"
        expect: "product の package.json と lockfile を持つ folder で exit 0(この command だけは、その folder で回す)。framework の package を使わない product では回さず、その旨を ## Procedure に書く"
  - id: rewrite-spec
    do: "setup のあとで generate と verify を回し、新しい版で仕様の書き直しが要るときは、仕様の意味を変えない書き直しだけを入れ、仕様の意味の差分が無いことを道具で確かめて、結果を PR の本文に書く。仕様の意味が変わる書き直しは、この PR に入れず、先に仕様の PR にする。書き直しが要らなければ、仕様の木に触れない。"
    done_when:
      - command: "node kaninabe/bin/kaninabe.mjs spec:diff --base $(git merge-base origin/dev HEAD)"
        expect: "仕様の木に差分が無い、または出力に仕様の意味の差分が無い。どちらだったかと出力の要点を ## Procedure に書く"
    stop_if:
      - "仕様の意味が変わる書き直しが要る(先に仕様の PR にする。この PR はそれが merge されるまで止める)"
      - "仕様の木に触れていないのに、出力に意味の差分が出る"
  - id: minimal-fix
    do: "新しい版に追従するために要る最小の実装の修正と、新しい版の検査が読む product の表の形の追従(意味を変えない範囲)を入れる。基準(仕様・test・test が読むもの)と実装の両方に触れるときは、基準の commit を先に積み、PR の本文の ## Review に基準の commit の記録を書く。"
    done_when:
      - command: "sh kaninabe/scripts/classify-paths.sh --list basis-paths.tsv --range $(git merge-base origin/dev HEAD) HEAD --quiet"
        expect: "最後の行の件数で basis と implementation がどちらも 1 以上なら、PR の本文の ## Review に基準の commit の記録(basis の行)がある。どちらかが 0 なら、記録は要らない"
    stop_if:
      - "追従のための修正が、最小の実装の修正に収まらない(基準が求めていないふるまいを足すことになる)"
  - id: regenerate
    do: "書き直しと修正を終えた木で、generate を先に、verify をあとに、この順で回し、生成物を commit する。verify を generate より先に回すと古い木を判定する。"
    done_when:
      - command: "node kaninabe/bin/kaninabe.mjs generate"
        expect: "exit 0"
      - command: "node kaninabe/bin/kaninabe.mjs verify --fail-on-unclassified"
        expect: "exit 0"
      - command: "git status --porcelain"
        expect: "何も出ない(生成し直した結果が commit に入っている)"
  - id: keep-alone
    do: "pin の PR に入れるのは、pin(submodule と .gitmodules)と、新しい版に追従するために要るものだけにする。入れてよいのは、意味を変えない仕様の書き直し、生成し直した生成物、追従に要る最小の実装の修正、新しい版の検査が読む product の表の形の追従(意味を変えない範囲)、setup の段が求める依存の差分(framework の依存・peer の変化に追従するための product の lockfile の更新と、README が求めるときの product の manifest への追記)である。それ以外の依存の更新・CI や検査の変更・ほかの目的の変更は混ぜない。"
    done_when:
      - command: "git diff --no-renames --name-only $(git merge-base origin/dev HEAD) HEAD"
        expect: "出た path が、pin の path と、この playbook の move・setup・rewrite-spec・minimal-fix・regenerate の段で変えたものだけである"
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
  - "## Procedure に、この playbook の名前(move-pin)と、段ごとの結果を書く: 動かす前の pin の版と sha、pin した tag の名前と commit の sha、台帳を読んだ dev の commit の sha と、defective-versions.tsv を確かめた結果、read-actions の版ごとのすることの一覧(節の無い版は「節なし」)、変更した path の種類、generate と verify の結果、rewrite-spec の道具の出力の要点(仕様の木に差分が無かったときはその旨)、最小の修正の範囲、proof の run の URL。"
note: "この playbook は product の作業だけに当たるので、command は product の根で文字どおり走る形で書いてある(framework を folder kaninabe/ として pin する形。README と product の pr-gate の template と同じ呼び方)。作業の根と basis-paths.tsv は product の側である。"
---

# pin を動かす — product を新しい版に追従させる
