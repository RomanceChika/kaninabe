---
doc_type: process
scope: common
norms: [PRIN-0012]
purpose: この手順を終えると何が達成されているかを 1 行で書く。
applies_when:
  - 台帳の行の situation と同じ言葉で、この手順を使う事態を書く。
read_first:
  - PRIN-0012
steps:
  - id: first-step
    do: 何をするか。
    done_when:
      - command: 実行するコマンド
        expect: 期待の結果
stop_conditions:
  - どの事態に当たったら止まって人に報告するか。
record_in_pr:
  - "PR の本文の ## Procedure に何を書くか。"
---

# {手順の名前}

playbook の file は frontmatter の構造だけを持ち、本文はこの題の行だけにする(節を書かない)。key と値の形の正は [frontmatter_policy.md](../../../meta/standards/frontmatter_policy.md) の「playbook 専用」、形の決まりは [template_policy.md](../../../meta/standards/template_policy.md) の「playbook の形」である。この段落はテンプレートの説明で、playbook には写さない。
