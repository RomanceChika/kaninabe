---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
decisions: [ADR-0022, ADR-0023]
purpose: "unit の list と優先順位を決め、unit ごとに、brief を書くために決めたことと確かめたことを planner に渡す。"
applies_when:
  - "unit の list を決める"
read_first:
  - "PRIN-0012"
  - "docs/rules/process/common/standards/team-organisation.md"
  - "docs/rules/process/common/standards/brief-writing.md"
  - "docs/rules/process/common/standards/feedback-loop.md"
  - "docs/rules/process/common/playbook-ledger.md"
  - "docs/rules/process/common/slot-ledger.md"
  - "docs/rules/process/common/development-flow.md の「全体の手順・流れ（概要）」"
  - "docs/rules/process/common/development-flow.md の「仕様・test・実装の関係」"
steps:
  - id: list
    by: "strategist"
    do: "先に feedback-loop.md と `node tools/metrics/src/cli.ts` の出力を読む。unit の list と優先順位を決める。unit ごとに goal、kind、順、この unit ではしないこと、cast を決める。順は、その unit より先に dev に入っている必要がある unit の id の list で決める(brief の項目 2 の needs: に書く値である。無ければ、無いと決める)。このあとの段は、unit ごとに行う。"
    done_when:
      - artifact: "path:{unit の list と優先順位。unit ごとの goal、kind、順(先に dev に入っている必要がある unit の id。無ければ none)、この unit ではしないこと、cast}"
    stop_if:
      - "owner だけが出せる判断が要る(owner に渡す)"
  - id: rows
    by: "strategist"
    do: "unit の作業が当たる事態を全部決め、playbook の台帳から、implementer が従う行を引く。引いた行の situation の文字列を、brief の項目 6 に書く list にする。"
    done_when:
      - artifact: "path:{strategist の作業の記録。当たる事態と、引いた行の situation の文字列}"
    stop_if:
      - "当たる事態の行が台帳に無い、または行が to-be-written で interim が空である"
  - id: existing
    by: "strategist"
    do: "新しい検査、tool、ルール文書を足す unit では、同じことをするものがすでに無いかを、brief-writing.md の「項目の書き方」が挙げる場所で探す。足さない unit では、この段は当てはまらない。"
    done_when:
      - artifact: "path:{strategist の作業の記録。探した command と、読んだ結果}"
    stop_if:
      - "書こうとする決まりを、すでにほかの文書が持っている(足さずに、その文書を直す unit にする)"
  - id: cut
    by: "strategist"
    do: "PR の切り方と順を決める。development-flow.md の「全体の手順・流れ（概要）」の 1 と、「仕様・test・実装の関係」に従う。unit が変える path を名指す決まりを読み、関門が読む入力を変える unit では、その入力が base の側から読まれるか head の側から読まれるかを、関門の code で確かめる(brief-writing.md の「項目の書き方」)。"
    done_when:
      - artifact: "path:{strategist の作業の記録。読んだ決まりと、入力ごとの読まれる側と、それで決めた切り方}"
  - id: hand-over
    by: "strategist"
    do: "list の段で決めた cast が planner に名指す actor に、決めたことと確かめたことを報告し、その actor に brief を書く作業を頼むときに、この報告を渡す。brief ができる前なので、cast は brief の行 Cast: からではなく、list の段の記録から読む。"
    done_when:
      - artifact: "report:{unit の goal、kind、cast、先に dev に入っている必要がある unit の id(brief の項目 2 の needs: に書く値。無ければ none)、この unit ではしないこと、rows で引いた行の situation の文字列、existing で探した command、cut で決めた PR の切り方と順、段ごとの作業の記録の場所}@reply"
    note: "報告は strategist の返信に置く。planner は、作業を頼まれるときに、この報告を受け取る。"
stop_conditions:
  - "owner だけが出せる判断が要るときは、止まって owner に渡す。"
  - "当たる事態の行が台帳に無い、または行が to-be-written で interim が空である(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(plan-units)と、その unit についての段ごとの結果を書く。書くのは PR を作る役で、値は strategist の報告から取る(planner の引き渡しの報告が、そのまま運ぶ)。"
note: "この playbook が覆うのは、この repository の作業だけである。"
---

# unit の list を決める
