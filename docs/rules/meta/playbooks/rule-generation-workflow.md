---
doc_type: meta
scope: repository
norms: [PRIN-0007, PRIN-0008, PRIN-0012]
decisions: [ADR-0002, ADR-0022]
purpose: "ルール文書を足す・直す作業を、決める・書く・評価するに分けて通し、評価を、書いた者とは別の者が決まった観点で行う。"
applies_when:
  - "ルール文書の作成と評価を繰り返す"
read_first:
  - "PRIN-0012"
  - "docs/rules/meta/standards/change_policy.md"
  - "docs/rules/meta/standards/agent_naming_policy.md の「分類体系」"
steps:
  - id: settle
    by: "planner"
    do: "足すのか直すのかと、中身を決めて書き出す。足すなら doc_type と scope と書く中身、直すなら対象の file と変更の中身と、breaking change に当たるか(change_policy.md の「breaking change の定義」)。ここで決めたことを、あとの段で広げない。"
    done_when:
      - artifact: "path:{決めたことを書いた file}"
    stop_if:
      - "何を決まりにしたいのかが決まらない(owner に聞く。あいまいなまま書く者に渡さない)"
  - id: build
    by: "implementer"
    do: "settle が決めたとおりに書く。足すなら台帳の「ルール文書を足す」の行、直すなら「ルール文書を直す」の行の playbook に従う。"
    done_when:
      - command: "npm run test:bin"
        expect: "exit 0"
      - command: "npm run verify"
        expect: "exit 0"
  - id: evaluate
    by: "implementer"
    do: "評価は、変更の review の中で行う。台帳の「review を頼み、指摘を裁く」の行の playbook に従って reviewer の役に頼み、依頼の文の「何を確かめてほしいか」として、台帳の「書いたルール文書を評価する」の行の playbook を名指す。何を渡すか、指摘をどう裁くか、何回まで繰り返すか、いつ収束したと数えるかは、その review の playbook が決める。この手順のために、別の loop も別の条件も足さない。この段は、依頼しただけでは終わらない。その review の playbook のとおりに、同じ head に対する 2 つの役の答えがそろい、収束したときに終わる。"
    done_when:
      - artifact: "by-request:reviewer-a:{収束した head に対する reviewer-a の最後の答え}"
      - artifact: "by-request:reviewer-b:{収束した head に対する reviewer-b の最後の答え}"
  - id: report
    by: "implementer"
    do: "足した・直した file の path と、評価に使った playbook の名前(rule-evaluation)と、観点ごとの判定を PR の本文に書く。判定は、役ごとに、観点ごとに、その観点に触れたいちばん新しい答えから写し、どの head に対する答えかを添える(収束した head より前の head に対する答えから写した判定を、収束した head の判定として書かない)。"
    done_when:
      - artifact: "pr-section:## Procedure"
stop_conditions:
  - "段の stop_if に当たったら、台帳の「どの手順も覆わない・段が書かれたとおりに行えない」の行の playbook に従って止まり、報告する。"
record_in_pr:
  - "## Procedure に、この playbook の名前(rule-generation-workflow)と、段ごとの結果を書く: settle は決めたことの要約、build は従った playbook の名前、evaluate は 2 つの役の最後の答えの置き場、report は足した・直した file の一覧と、評価に使った playbook の名前(rule-evaluation)と、役ごとの観点ごとの判定と、それぞれがどの head に対する答えか。"
---

# ルール文書の作成と評価を繰り返す
