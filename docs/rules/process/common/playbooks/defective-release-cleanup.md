---
doc_type: process
scope: common
norms: [PRIN-0012]
decisions: [ADR-0022]
purpose: "欠陥のある framework の版(tag)を、tag を消さず動かさずに残したまま、欠陥を持つ版を全部特定して台帳と直した版の PR で利用者に知らせ、通常の経路で直した版に置き換え、その欠陥がすり抜けた種類を捕まえる検査を一番早い段に足す。"
applies_when:
  - "欠陥のある release の後始末をする"
read_first:
  - "PRIN-0012"
  - "docs/rules/process/common/development-flow.md の「原則」"
  - "docs/rules/process/common/development-flow.md の「全体の手順・流れ（概要）」"
  - "docs/rules/process/common/development-flow.md の「framework: 規約と test が先、code があと」"
  - "docs/rules/process/common/development-flow.md の「framework: 規約と test が先、code があと」の「版を上げる PR の本文。」"
  - "docs/rules/process/common/development-flow.md の「framework: 規約と test が先、code があと」の「欠陥のある版の台帳。」"
  - "docs/rules/process/common/development-flow.md の「speed」"
  - "docs/rules/process/common/standards/push-and-merge.md の「push の前の関門(public)」"
  - ".github/workflows/tag.yml"
steps:
  - id: keep-tags
    do: "欠陥のある版の tag を消さない・動かさない・付け直さない。tag は tag の workflow だけが作り、手で push する tag(削除を含む)は push の前の関門が断る。欠陥のある版の tag の名前と、それが指す commit の sha を書き留める(tag は annotated tag なので、tag の object ではなく commit の sha を見る)。"
    done_when:
      - command: "git fetch origin dev --tags"
        expect: "exit 0(この playbook の段が読む tag と dev の履歴を手元に取る。range と new-tag はこの取得を前提にする)"
      - command: "git ls-remote --tags origin 'v<欠陥のある版>^{}'"
        expect: "書き留めた sha の行が出る(tag が残っていて、指す commit が変わっていない)"
    stop_if:
      - "後始末に tag の削除・移動・付け直し、または dev の履歴の書き換えが要るように見える"
  - id: range
    do: "欠陥を入れた commit を特定し、その commit を含み、直した commit を含まない tag を全部挙げる。直しがまだ dev に無いときは、欠陥を入れた commit を含む tag が、その時点で全部欠陥を持つ。挙がった tag の版が、欠陥を持つ版の全部である。"
    done_when:
      - command: "git tag --contains <欠陥を入れた commit の sha> --no-contains <直した commit の sha>"
        expect: "欠陥を持つ版の tag が全部出る(直しがまだ dev に無いときは --no-contains を外して回す)。出た一覧を、fix の段で台帳に載せる版の一覧として書き留める"
    stop_if:
      - "欠陥を入れた commit を特定できない"
  - id: fix
    do: "欠陥を、framework の通常の PR の形で直す: 規約の文を書く、すり抜けた入力を止める例を含む test を書き、直す前の code に対して赤であることを確かめる、range の段で挙げた版を全部、直した版(fixed_in)と 1 行の reason とともに defective-versions.tsv に足し、直した版の PR の本文の ## Action for a product に飛ばす版を書く(台帳の行と version を上げる変更は基準の commit に入れる。利用者に知らせる先は、この台帳とこの節だけである)、基準の commit の review を受け、その round を記録の file に足す(development-flow.md の「framework: review の記録の file」)、code を書く、題材を通して結果の差分を出す。product が直しを pin する必要があるので、version を上げる変更を同じ PR に入れる(tag のための PR を別に作らない)。直しがすでに dev にあり、直した版の tag も付いているときは、code は直さず、台帳の行だけを足す PR を出し、その PR の本文にも ## Action for a product を置いて飛ばす版を書く。台帳の行と本文だけを変える PR は全部が基準なので、記録の file に basis の round は要らない。catch-class の検査を同じ PR に足して実装に触れるときは、ほかの PR と同じく、基準の commit と、その basis の round を足す記録だけの commit を、実装の commit の前に積む。急ぎでも経路は同じにし、近道を作らない。"
    done_when:
      - command: "cut -f1,2 defective-versions.tsv"
        expect: "range の段で挙げた版が全部、直した版を fixed_in として出る。回す木は場合で分かれる: 新しく直す場合は、記録の file の clear な basis の round が名指す commit の木、直しと tag がすでに出ていて台帳の行だけを足す PR では、その PR の head の木"
      - artifact: "pr-section:## Action for a product"
      - artifact: "path:records/{その PR の id}.json"
      - artifact: "url:{直しと version を上げる変更と台帳の行を含む PR(直しがすでに dev にあるときは、台帳の行だけを足した PR)。上の 3 つを満たしたあとで merge 済み}"
    stop_if:
      - "この PR が凍結した path(defective-versions.tsv、凍結した木の code と test)を変え、PR の全体が kind frozen-security-fix の規則に収まらない(その kind の規則の全部を満たさない PR。台帳の行だけを足す PR も、いまは満たさない。docs/known-gaps.md の 67)。docs/rules/process/common/playbooks/no-procedure.md に従って止まり、報告する"
  - id: catch-class
    do: "欠陥がどの段をすり抜けたかを特定し、その種類を捕まえられた一番早い段に検査を足す。足すのは、直すのと同じ PR か、その直後の PR である。product に依らない種類なら、題材を足して framework の側で閉じる。検査を足せない種類は known gaps に書く。同じ原因を捕まえる検査が過去の直しですでに入っているときは、新しく足さず、その検査(file と test の名前、入った PR)を根拠として記録する。"
    done_when:
      - artifact: "url:{検査を足した PR(fix の段の PR と同じでもよい)。検査を足せない種類のときは、known gaps に書いた PR。検査がすでに入っているときは、その検査が入った PR}"
  - id: new-tag
    do: "直した版の tag が、tag の workflow によって付いたことを確かめる。tag は、tag の無い version を持つ dev の commit で full が緑になったときにだけ付く。"
    done_when:
      - command: "git fetch origin dev --tags"
        expect: "exit 0(直した版の tag と、それを含む dev の履歴を手元に取る。下の merge-base はこの取得を前提にする)"
      - command: "git ls-remote --tags origin 'v<直した版>^{}'"
        expect: "行が 1 つ出て、その sha が dev の first-parent の上の commit を指す"
      - command: "git merge-base --is-ancestor <直した commit の sha> 'v<直した版>^{commit}'"
        expect: "exit 0(直した版の tag が、直した commit を含む)"
    stop_if:
      - "dev に入った直しの commit の full が赤で、tag が付かない(台帳の「関門や CI が壊れている」の行に当たるかを確かめ、当たらなければ止まって報告する)"
stop_conditions:
  - "欠陥のある release が product の release(main に入った commit)である。この playbook が覆うのは framework の版だけで、product の release の後始末には書かれた手順が無い(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(defective-release-cleanup)と、段ごとの結果を書く: 欠陥のある版の tag の名前と sha(残っていること)、欠陥を入れた commit と欠陥を持つ版の一覧、defective-versions.tsv に足した行と ## Action for a product に書いた飛ばす版、直した PR の URL と直した版、すり抜けた段と検査を足した段(または known gaps の番号、またはすでに入っていた検査の file と test の名前と PR)、直した版の tag の名前と sha。"
---

# 欠陥のある release の後始末をする
