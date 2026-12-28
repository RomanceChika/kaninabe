---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
decisions: [ADR-0022, ADR-0023]
purpose: "unit の list と優先順位を決め、unit ごとに、決めたことと確かめたことを planner に渡し、受け入れられた brief の重なりを確かめて merge の順を報告する。"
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
    do: "feedback-loop.md と `node tools/metrics/src/cli.ts` の出力を読む。unit の list と優先順位を決める。[team-organisation.md](../standards/team-organisation.md) の「設計と merge の順」に従い、設計の根拠を確かめ、共通の file を突き合わせて各行を埋める。以後は unit ごとに行う。"
    done_when:
      - artifact: "path:{unit の list と優先順位。各行の goal、kind、merge の前提、needs、共通の file と箇所、after、しないこと、cast}"
    stop_if:
      - "owner だけが出せる判断が要る(owner に渡す)"
      - "needs と after をあわせた先後が輪になる(unit の切り方を決め直す)"
  - id: rows
    by: "strategist"
    do: "unit の作業が当たる事態を全部決め、playbook の台帳から、implementer が従う行を引く。引いた行の situation の文字列を list にする。"
    done_when:
      - artifact: "path:{strategist の作業の記録。当たる事態と、引いた行の situation の文字列}"
    stop_if:
      - "当たる事態の行が台帳に無い、または行が to-be-written で interim が空である"
  - id: existing
    by: "strategist"
    do: "新しい検査、tool、ルール文書を足す unit では、同じことをするものがすでに無いかを、plan-writing.md の「調べる時に確かめること」が挙げる場所で探す。足さない unit では、この段は当てはまらない。"
    done_when:
      - artifact: "path:{strategist の作業の記録。探した command と、読んだ結果}"
    stop_if:
      - "書こうとする決まりを、すでにほかの文書が持っている(足さずに、その文書を直す unit にする)"
  - id: cut
    by: "strategist"
    do: "PR の切り方と順を決める。development-flow.md の「全体の手順・流れ（概要）」の 1 と、「仕様・test・実装の関係」に従う。unit が変える path を名指す決まりを読み、関門が読む入力を変える unit では、その入力が base の側から読まれるか head の側から読まれるかを、関門の code で確かめる(plan-writing.md の「調べる時に確かめること」)。"
    done_when:
      - artifact: "path:{strategist の作業の記録。読んだ決まりと、入力ごとの読まれる側と、それで決めた切り方}"
  - id: hand-over
    by: "strategist"
    do: "台帳の行「作業を計画する」に従って brief を書き、受け入れられた brief と報告を、list の cast が planner に名指す actor に渡し、plan を頼む。"
    done_when:
      - artifact: "report:{list の行、設計を決めた ADR か owner の説明、rows で引いた situation、existing で探した command、cut で決めた PR の切り方と順、段ごとの記録の場所}@reply"
    note: "報告は strategist の返信に置く。planner は、作業を頼まれるときに、この報告を受け取る。"
  - id: overlap
    by: "strategist"
    do: "brief が受け入れられた unit を 1 つずつ扱う。[team-organisation.md](../standards/team-organisation.md) の「引き渡し前の重なりの確認」に従い、`scope.touches` を突き合わせる。組ごとに list の行を読み、今回初めて決めた順があれば行に書き込み、両方の planner に連絡する。重なりが無い場合も直ちに結果を planner に返し、引き渡しの報告に添えてもらう。"
    done_when:
      - artifact: "report:{比べた unit の id、重なる path と組ごとの先後、list の needs と after、食い違いと連絡の結果。重なりが無ければその旨}@reply"
    stop_if:
      - "順が輪になるか、決めた順では brief が成り立たない(食い違いを報告して引き渡しを止める)"
    note: "重なりは手で確かめる(docs/known-gaps.md の 77)。"
stop_conditions:
  - "owner だけが出せる判断が要るときは、止まって owner に渡す。"
  - "当たる事態の行が台帳に無い、または行が to-be-written で interim が空である(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(plan-units)と、その unit についての段ごとの結果を書く。書くのは PR を作る役で、値は strategist の報告から取る。ただし overlap の結果は、planner が引き渡しの報告に添えたものから取る。"
note: "この playbook が覆うのは、この repository の作業だけである。"
---

# unit の list を決める
