---
doc_type: process
scope: common
norms: [PRIN-0012]
decisions: [ADR-0022]
purpose: "欠陥のある framework の版(tag)を、tag を消さず動かさずに残したまま、通常の経路で直した版に置き換え、その欠陥がすり抜けた種類を捕まえる検査を一番早い段に足す。"
applies_when:
  - "欠陥のある release の後始末をする"
read_first:
  - "PRIN-0012"
  - "docs/rules/process/common/development-flow.md の「原則」"
  - "docs/rules/process/common/development-flow.md の「全体の手順・流れ（概要）」"
  - "docs/rules/process/common/development-flow.md の「framework: 規約と test が先、code があと」"
  - "docs/rules/process/common/development-flow.md の「speed」"
  - "AGENTS.md の「push の前の関門(public)」"
  - ".github/workflows/tag.yml"
steps:
  - id: keep-tags
    do: "欠陥のある版の tag を消さない・動かさない・付け直さない。tag は tag の workflow だけが作り、手で push する tag(削除を含む)は push の前の関門が断る。欠陥のある版の tag の名前と、それが指す commit の sha を書き留める。"
    done_when:
      - command: "git ls-remote --tags origin v<欠陥のある版>"
        expect: "書き留めた sha の行が出る(tag が残っていて、指す commit が変わっていない)"
    stop_if:
      - "後始末に tag の削除・移動・付け直し、または dev の履歴の書き換えが要るように見える"
  - id: fix
    do: "欠陥を、framework の通常の PR の形で直す: 規約の文を書く、すり抜けた入力を止める例を含む test を書き、直す前の code に対して赤であることを確かめる、review を受けて基準の commit を記録する、code を書く、題材を通して結果の差分を出す。product が直しを pin する必要があるので、version を上げる変更を同じ PR に入れる(tag のための PR を別に作らない)。急ぎでも経路は同じにし、近道を作らない。"
    done_when:
      - artifact: "url:{直しと version を上げる変更を含む PR。merge 済み}"
      - artifact: "pr-section:## Review"
  - id: catch-class
    do: "欠陥がどの段をすり抜けたかを特定し、その種類を捕まえられた一番早い段に検査を足す。足すのは、直すのと同じ PR か、その直後の PR である。product に依らない種類なら、題材を足して framework の側で閉じる。検査を足せない種類は known gaps に書く。"
    done_when:
      - artifact: "url:{検査を足した PR(fix の段の PR と同じでもよい)。検査を足せない種類のときは、known gaps に書いた PR}"
  - id: new-tag
    do: "直した版の tag が、tag の workflow によって付いたことを確かめる。tag は、tag の無い version を持つ dev の commit で full が緑になったときにだけ付く。"
    done_when:
      - command: "git ls-remote --tags origin v<直した版>"
        expect: "行が 1 つ出て、その sha が dev の first-parent の上の、fix の段の PR の squash commit か、それより後の commit を指す"
    stop_if:
      - "dev に入った直しの commit の full が赤で、tag が付かない(台帳の「関門や CI が壊れている」の行に当たるかを確かめ、当たらなければ止まって報告する)"
stop_conditions:
  - "欠陥のある release が product の release(main に入った commit)である。この playbook が覆うのは framework の版だけで、product の release の後始末には書かれた手順が無い(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(defective-release-cleanup)と、段ごとの結果を書く: 欠陥のある版の tag の名前と sha(残っていること)、直した PR の URL と直した版、すり抜けた段と検査を足した段(または known gaps の番号)、直した版の tag の名前と sha。"
---

# 欠陥のある release の後始末をする
