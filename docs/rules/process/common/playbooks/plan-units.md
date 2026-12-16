---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
decisions: [ADR-0022, ADR-0023]
purpose: "unit の list と優先順位を決め、unit ごとに、brief を書くために決めたことと確かめたことを planner に渡し、確定した brief の重なりを確かめて merge の順を決める。"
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
    do: "先に feedback-loop.md と `node tools/metrics/src/cli.ts` の出力を読む。unit の list と優先順位を決める。unit ごとに goal、kind、順、触る共通 file、after、この unit ではしないこと、cast を決める。順は、その unit より先に dev に入っている必要がある unit の id の list で決める(brief の項目 2 の needs: に書く値である。無ければ、無いと決める)。触る共通 file は、同じ list の別の unit も触りうる file(`docs/known-gaps.md`、`docs/rules/process/common/playbook-ledger.md`、`AGENTS.md` など)で、unit が触る箇所(項目の番号や節)まで書く(箇所は重なりを予想する目安で、after は、その file が重なるかどうかで決める)。無ければ none と書く。after は、その unit より先に merge する unit の id の list である。needs は、その unit の brief の base を測る前に dev に入っている必要がある unit で、after は、その unit の brief を並行して書いてよく、merge の順だけが決まる。触る共通 file が別の unit と重なる unit は、重なる相手との先後を after で決める(after には、自分が後になる組の相手を全部書く(needs の unit は重ねて書かない)。後になる組が無い unit は none)。このあとの段は、unit ごとに行う。"
    done_when:
      - artifact: "path:{unit の list と優先順位。unit ごとの goal、kind、順(先に dev に入っている必要がある unit の id。無ければ none)、触る共通 file(箇所つき。無ければ none)、after(先に merge する unit の id。無ければ none)、この unit ではしないこと、cast}"
    stop_if:
      - "owner だけが出せる判断が要る(owner に渡す)"
      - "needs と after をあわせた先後が輪になる(unit の切り方を決め直す)"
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
    do: "list の段で決めた cast が planner に名指す actor に、決めたことと確かめたことを報告し、その actor に brief を書く作業を頼むときに、この報告を渡す。brief ができる前なので、cast は brief の行 Cast: からではなく、list の段の記録から読む。あわせて、brief が確定したら strategist に報告し、段 overlap の報告を受け取るまで implementer に渡さないよう頼む(段 overlap は、この報告から始まる)。"
    done_when:
      - artifact: "report:{unit の goal、kind、cast、先に dev に入っている必要がある unit の id(brief の項目 2 の needs: に書く値。無ければ none)、この unit ではしないこと、rows で引いた行の situation の文字列、existing で探した command、cut で決めた PR の切り方と順、触る共通 file と after、段ごとの作業の記録の場所}@reply"
    note: "報告は strategist の返信に置く。planner は、作業を頼まれるときに、この報告を受け取る。"
  - id: overlap
    by: "strategist"
    do: "planner が確定した brief を報告したとき、implementer に渡す前に、その brief の項目 4 の触ってよい範囲(`named` の path と、`may change` のうち `must not change` に当たらない path)を、ほかの unit のうち、brief が確定していて、まだ dev に入っていない unit の全部(同じ list の unit に限らない)の brief の、同じ範囲と比べる。重なりとは、同じ path があること、path が別の brief の範囲に入ること、2 つの範囲が重なることである。この段は 1 つの unit ずつ行い、行った unit の報告を、その直後に planner に返す(implementer に渡すのは planner である)。重なる unit の組ごとに、先後を、この段を行った順(報告を planner に返した順)で決める。この段を行わずに implementer に渡された unit(この段ができる前に渡した unit)は、先として扱う。すでに決めた先後と、渡し済みの unit の after は、あとの段で変えない。list の after が同じ順を決めていることを確かめ、決めていなければ、後になる側の after に相手を足す。逆の順を決めていれば、先後が輪になるので、stop_if に従う。この段の報告は、その時点で brief が確定している unit との組だけを比べた結果として、直したあとの after を書いて、どの unit についても planner に返し、planner が implementer に渡す報告に添えてもらう(brief に after を書く場所は無い)。箇所(段 list の「触る共通 file」に書く項目の番号や節)は、段 list の予想の目安で、この段の判定には使わない(重なりは path 単位で決まる)。先の unit が merge されたあとの、後の unit の扱いは、この段は決めない(note の限りを見る)。"
    done_when:
      - artifact: "report:{比べた brief の unit の id、重なった path と組、組ごとの先後と、直したあとの after(list の after と同じであること)、重ならなかったときはその記録}@reply"
    stop_if:
      - "重なる組の先後を after で決められない(輪になる、または先後で brief が成り立たない)。unit の切り方を決め直す(planner は、その間 implementer に渡さない)"
    note: "この段は strategist が手で行う。重なりを機械で比べる検査と、plan-work.md の段 hand-over がこの段を待つことは、まだ無い(docs/known-gaps.md の 77)。並行して brief を書く planner の流れの数の上限は、team-organisation.md の「並行と 1 unit 1 planner」と「現在の値」が持つ。"
stop_conditions:
  - "owner だけが出せる判断が要るときは、止まって owner に渡す。"
  - "当たる事態の行が台帳に無い、または行が to-be-written で interim が空である(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(plan-units)と、その unit についての段ごとの結果(段 overlap の結果を含む)を書く。書くのは PR を作る役で、値は strategist の報告から取る。ただし段 overlap の結果は、planner が引き渡しの報告に添えたものから取る。"
note: "この playbook が覆うのは、この repository の作業だけである。"
---

# unit の list を決める
