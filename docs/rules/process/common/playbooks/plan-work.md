---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
decisions: [ADR-0022, ADR-0023]
purpose: "1 つの unit の brief を書き、受け入れられた brief を担当に渡す。"
applies_when:
  - "作業を計画する"
read_first:
  - "docs/rules/process/common/standards/brief-writing.md"
steps:
  - id: write
    by: "strategist"
    do: "plan/briefs/<unit>.yaml を、brief-writing.md の表の key だけで書く。調べた事実、手順、例は書かない。scope.touches が docs/rules/ に届くなら、先に finding-ledger.md の手順を行う。親の PBI が plan/pbis.yaml に無ければ、1 行足す PR を先に merge する。"
    done_when:
      - command: "git ls-files plan/briefs/<unit>.yaml"
        expect: "file の path が 1 行出る"
  - id: check
    by: "strategist"
    do: "形の検査を回す。赤なら、その key だけを直す。"
    done_when:
      - command: "node tools/gate/src/cli.ts unit <unit>"
        expect: "最後の行が gate unit: green である"
    stop_if:
      - "形に収まらない(brief に足さず、standard か設計書を直す unit を先に切る)"
  - id: review
    by: "strategist"
    do: "brief を書いた者とは別の session の reviewer-a と reviewer-b に、`brief` の round を 1 回ずつ頼む。渡すのは brief の path と SHA-256 だけである。file を読めない役には、全文を親の Issue の comment に載せる。投稿する文は、先に次の走査に通す。答えに書いてもらうことと、reviewer-b の答えを置く comment(頼み方によらず要る)は brief-writing.md の「review で言えること」に、欠けた答えと見ていない部分の扱いは development-flow.md の「reviewer が一部を見ていないと答えたとき」に従う。直したら、指摘の key だけを読み直してもらう。両方が clear になったら、brief の path を planner に渡す。"
    done_when:
      - command: "grep -qvE '^(#|@|$)' <語の一覧の file> && SCAN_WORDS_FILE=<語の一覧の file> sh scripts/scan-pr-text.sh <投稿する文の file>"
        expect: "exit 0 で、最後の行が scan-pr-text: clean である(投稿する時だけ。投稿の前に回す。語の一覧が無い・空のときは止まる)"
      - artifact: "by-request:reviewer-a:{brief の round の clear な答え}"
      - artifact: "by-request:reviewer-b:{brief の round の clear な答え}"
    stop_if:
      - "指摘が key を指していない(指摘として数えない。brief を変えずに、key を指すか取り下げるかを頼む)"
      - "直した後も同じ key に指摘が残る(足さずに、goal か範囲の切り方を見直す)"
stop_conditions:
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(plan-work)と、brief の SHA-256 と、`brief` の round の数を書く。"
---

# 作業を計画する
