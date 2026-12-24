---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
decisions: [ADR-0022]
purpose: "関門や CI が壊れて PR が merge できないとき、壊れ方が 2 つの場合のどちらかを見分け、書かれた出口だけを通る。1 つ目は、直す PR を含むすべての PR が赤になる場合で、ruleset のある repository では、2 つの review が済んだあと、持ち主の actor が dev の ruleset の bypass の list にいるときだけ、持ち主がその bypass で merge する(list が空か、持ち主の actor がいないときは、止まって持ち主に報告する。ruleset を変える操作は書かない。ruleset の無い repository の出口は、development-flow.md の書くものに従う)。2 つ目は、base の branch の proof が赤の場合で、原因の commit を revert する PR か、赤の検査の名前を本文で名指して直す PR だけを merge する。どちらにも当たらない故障では、止まって報告する。"
applies_when:
  - "関門や CI が壊れている"
read_first:
  - "PRIN-0012"
  - "docs/rules/process/common/standards/push-and-merge.md"
  - "docs/rules/process/common/development-flow.md の「基準の commit の記録」(「行き詰まったときの出口」を含む)"
  - "docs/rules/process/common/development-flow.md の「いつ回すか」"
  - "docs/rules/process/common/development-flow.md の「framework: review の記録の file」"
  - "docs/rules/decisions/common/ADR-0022-written-procedures.md"
steps:
  - id: classify
    by: "implementer"
    do: "赤の原因を切り分け、次の 2 つの場合のどちらに当たるかを決める。(1) 関門の step が GitHub 上で動かせず、直す PR を含むすべての PR が赤になる(PR の kind や path では限らない)。(2) base の branch の proof が赤である。どちらにも当たらない故障は、この playbook では扱わず、止まって報告する。"
    done_when:
      - artifact: "report:当たる場合(1 か 2)と、その根拠(動かせない step の名前、または赤の検査の名前と run)@owner"
    stop_if:
      - "2 つの場合のどちらにも当たらない(別の手順を作らず、止まって報告する)"
  - id: fix-proof-red
    by: "implementer"
    do: "場合 (2) のとき、base の branch の proof が赤のあいだに merge してよいのは、原因の commit を revert する PR か、赤になった検査の名前を本文で名指して直す PR だけである。同じ commit で CI を回し直すのは、基盤側の障害が明らかなときだけにする。この場合に、持ち主の bypass は要らない。PR は、台帳の行「PR を merge まで運ぶ」の playbook で merge まで運ぶ。"
    done_when:
      - artifact: "pr-section:## Procedure"
    stop_if:
      - "直す PR が revert でも、赤の検査の名前を本文で名指す修正でもない(merge しない)"
      - "回し直す理由が、基盤側の障害が明らかなときのほかである(回し直さない)"
  - id: reviews
    by: "implementer"
    do: "場合 (1) のとき、直す PR を通常の経路で作り、2 つの review(reviewer-a と reviewer-b)を、development-flow.md の「framework: review の記録の file」のとおりに済ませる。2 つの review が済む前に bypass を使わず、持ち主にも頼まない。2 つの review の round が、記録だけの commit で足されたあとの、PR の最後の head の完全な sha と、review した点の sha を、後の段(bypass-merge)が照らすために報告に残す。review した点から最後の head までの commit が、すべて記録だけの commit であることも書く(development-flow.md の「framework: review の記録の file」の進める順 (6) と、「記録だけの commit」)。"
    done_when:
      - artifact: "report:PR の最後の head の完全な sha と、review した点の sha と、2 つの答えの場所@owner"
    stop_if:
      - "2 つの review のどちらかが済んでいない、または clear でない(bypass しない)"
  - id: read-ruleset
    by: "owner"
    do: "場合 (1) のとき、操作する ruleset を 1 つに決め、bypass の list を読む。この段は読んで道を決めるだけで、ruleset を変えない。操作する ruleset は、`conditions.ref_name` の include に `~DEFAULT_BRANCH` を持つ、直す PR の base(dev)に当たる 1 つだけである。list に持ち主の actor がいるときだけ、道は「その bypass で merge する」である。list が空か、持ち主の actor がいないときは、bypass は使えないので、ここで止まって持ち主に報告する(この playbook は ruleset を変える操作を持たない)。止まったあと、agent(持ち主でない役)は ruleset の設定を変える案を自分で実行しない(設定を変えるのは持ち主だけである)。ruleset を読める権限が無い agent(持ち主でない役)は、読めたことにせず、持ち主に読んでもらう。repository に ruleset が 1 つも無いときは、この playbook は bypass を持たない。development-flow.md の「基準の commit の記録」の「行き詰まったときの出口」に従う(出典はそこである。ここに手順を写さない)。"
    done_when:
      - command: "gh api repos/<owner>/<repo>/rulesets/<id> --jq '{id,name,target,enforcement,bypass_actors,conditions}'"
        expect: "`conditions.ref_name.include` に `~DEFAULT_BRANCH` を持つ ruleset が 1 つだけ決まり、`bypass_actors` の list に持ち主の actor がいる。または ruleset が 1 つも無く、development-flow.md に書かれた出口へ進む(<id> は `gh api repos/<owner>/<repo>/rulesets` が出す id を 1 つずつ読んで決める)"
    stop_if:
      - "ruleset が 1 つ以上あるのに、`~DEFAULT_BRANCH` を持つものが 1 つに決まらない(0 個、または 2 個以上。ほかの ruleset は操作しない)"
      - "`bypass_actors` の list が空、または持ち主の actor がいない(bypass せず、止まって持ち主に報告する)"
      - "直す PR の base が dev でない"
      - "ruleset を読めない、または読んだ内容が上の形でない"
  - id: bypass-merge
    by: "owner"
    do: "場合 (1) で、list に持ち主の actor がいるとき、2 つの review が済んだあとで、持ち主がその bypass で PR を merge する。PR の head が、段 reviews が報告した最後の head の sha と同じであることを確かめてから、その sha を渡して merge する(違えば merge しない)。merge は、push-and-merge.md の squash の決まりのうち、squash する、head の完全な sha を渡す、merge の直前に読み直した title と body を渡す、の 3 つに従う。ruleset は変えない。bypass を決めて操作するのは持ち主だけで、ほかの役は行わない。bypass の使い道は、この場合の直す PR の merge だけである。"
    done_when:
      - command: "gh api repos/<owner>/<repo>/pulls/<番号> --jq '{merged,merged_at,head: .head.sha}'"
        expect: "merged が true になる。または merge が成功しなかったと確かめられ、その結果を報告している"
    stop_if:
      - "bypass が、この場合の直す PR の merge のほかのために要るように見える(使わない。止まって報告する)"
      - "PR の head の sha が、段 reviews が報告した最後の head の sha と違う(merge しない)"
      - "読み直した PR の本文の末尾に、書き込みの service が足す署名の block がある(push-and-merge.md と development-flow.md は、その block を squash の commit に持ち込まないと言うが、関門の step が動かせないとき、それを取り除く script を持つ base を指す `passed` の行は無い。merge しない。no-procedure.md に従う)"
  - id: first-run
    by: "implementer"
    do: "場合 (1) のとき、merge が成功したときだけ、merge のあとに作られた最初の関門の run を、path・event・head の sha・作られた時刻(merge の時刻より後)・結果で確かめ、その結果が成功だと確かめるまで、復旧したとは言わない(development-flow.md の「基準の commit の記録」のとおり。merge の前の run や、まだ失敗している run は、復旧の証拠にしない)。"
    done_when:
      - command: "gh api 'repos/<owner>/<repo>/actions/workflows/pr-gate.yml/runs?event=pull_request_target&per_page=100' --jq '.workflow_runs[] | [.id,.path,.event,.head_sha,.created_at,.conclusion]'"
        expect: "merge のあとに作られた最初の run(created_at が merge の時刻より後)が、期待する path と event を持ち、head の sha が確かめたい PR の head と同じで、conclusion が success である"
    stop_if:
      - "最初の run の path・event・head の sha のどれかが合わない、run が動かせないまま終わる、または conclusion が success でない(復旧したとは言わず、持ち主に知らせる)"
  - id: record
    by: "implementer"
    do: "場合 (1) のとき、持ち主が bypass を使ったときは、merge が成功したかどうかにかかわらず、その PR の本文に記録を残す。"
    done_when:
      - artifact: "pr-section:## Procedure"
stop_conditions:
  - "当たる事態の行が台帳に無い、または行が to-be-written で interim が空である(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "壊れ方が、上の 2 つの場合のどちらにも当たらない(止まって報告する。別の出口を作らない)。"
  - "場合 (1) で、2 つの review が済む前に、bypass が要るように見える(bypass しない)。"
  - "場合 (1) で、dev の ruleset の bypass の list が空、または持ち主の actor がいない(止まって持ち主に報告する。ruleset を変えて merge する手順は、この playbook に無い。止まったあと、agent(持ち主でない役)は ruleset の設定を変える案を自分で実行しない。設定を変えるのは持ち主だけである)。"
  - "ruleset が 1 つ以上あるのに、操作する ruleset が `~DEFAULT_BRANCH` を持つ 1 つに決まらない(止まって報告する)。ruleset が 1 つも無い repository は、止まるのではなく、development-flow.md の「行き詰まったときの出口」に従う。"
record_in_pr:
  - "## Procedure に、development-flow.md の「書かれた手順に従う」の形で、この playbook の名前(gate-broken)と、どちらの場合に当たったか、段ごとの結果(command ならその出力の要点、成果物ならその場所)を書く。"
  - "場合 (1) で bypass を使ったときは、同じ PR に、使った日時、操作した ruleset の id と、list に持ち主の actor がいたこと、merge の前に済んでいた 2 つの review の場所を書く。"
note: "場合 (2) は、どの repository でも同じである。場合 (1) の bypass の段は、ruleset があり、list に持ち主の actor がいる repository のためで、ruleset の無い repository は development-flow.md の出口に従う。product の guard の手順は書かない。bypass を数える仕組みは、いまは無い(使うたびの記録は PR の本文だけが持つ)。"
---

# 関門や CI が壊れている
