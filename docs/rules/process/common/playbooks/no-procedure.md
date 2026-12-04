---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0004]
decisions: [ADR-0022]
purpose: 書かれた手順が無い事態、または手順の段を書かれたとおりに行えない事態に当たったとき、その場で手順を作らずに止まり、報告して、判断を受ける。
applies_when:
  - どの手順も覆わない・段が書かれたとおりに行えない
  - 台帳に、いまの事態の行が無い
  - 台帳の行はあるが、status が to-be-written で、interim が空である
  - 従っている playbook または interim の文書のある段が、書かれたとおりに行えない(完了の条件が満たせない、段の前提が成り立たない、段がほかの決まりと食い違う)
  - 同じ行の 2 つの interim が食い違う、または interim や product の足し書きが framework の手順・規則と食い違う
  - test が仕様と矛盾して見える(抜け道の定義と、報告のあとの道は read_first の development-flow の項目に従う)
read_first:
  - PRIN-0012
  - docs/rules/process/common/playbook-ledger.md
  - "docs/rules/process/common/development-flow.md の「product: 仕様の PR と、test と実装の PR」の「test が仕様と矛盾して見えたとき」"
steps:
  - id: stop
    do: 手順が覆っていない部分について変更を足さない。commit も push もしない。それまでに終えた段の成果物は、消さず戻さずに残す。いまの commit の sha と、commit していない変更の一覧を報告に書き留める。
    done_when:
      - command: git rev-parse HEAD
        expect: 報告に書き留めた sha と同じ sha が出る
      - command: git log <書き留めた sha>..HEAD
        expect: 何も出ない(止まったあとに作った commit が無い)
      - command: git status --porcelain
        expect: 出た行(commit していない変更)が、報告に書き留めた一覧と同じである。commit していない変更は残してよいが、名指す
  - id: describe
    do: 報告の本文に 4 つを書く(届ける先は次の report の段で決める)。(1) 何をしようとしていたか。(2) 台帳のどの行に当たったか(行が無い / to-be-written の行 / 従っていた playbook と段の id、または interim の文書と節)。(3) 何が書かれたとおりにできなかったか。根拠として、実行したコマンドとその出力、または食い違う 2 つの文の場所を添える。(4) どこまで終えたか(stop の sha と、commit していない変更の一覧)。選択肢が見えていれば並べてよいが、選ばない。
    done_when:
      - artifact: "path:{(1)〜(4) を書いた下書きの file。working tree の外(git status に出ない場所)に置き、path は手元の作業の記録に残す。公開の PR に載せる報告には、手元の絶対 path を書かない}"
  - id: report
    do: "頼んだ者に報告する。sub-agent はオーケストレーターに、オーケストレーターは持ち主に報告する。届けた先を名指す。頼んだ者がいれば (1) は必ず、PR があれば (2) も必ず行い、両方あるときは両方に届ける。(3) はどちらも無いときだけである。(1) reply(頼んだ者に返した返信)。(2) pr-section(PR の本文の節。## Review より上の ## Procedure。PR の URL を添える)。PR があれば、この節にも報告を書き、PR を draft のままにして merge しない。(3) final-output(その session または turn の最後の出力で、先頭に「報告」と明示した見出しを付けたもの)。頼んだ者に届ける口も PR も無いときの、push を要らない最後の置き場である。"
    done_when:
      - artifact: "report:(1)〜(4)@{届けた先の全部。頼んだ者がいれば reply、PR があれば pr-section(PR の URL つき)、両方あれば reply,pr-section。どちらも無いときだけ final-output}"
  - id: decide
    do: "報告を受けた側の判断が出るまで、その部分を進めない。判断は 2 つのどちらかである。(a) 手順を書く、または直す PR を先に出す。これは報告を受けた者が選んでよい。この PR は、台帳の「ルール文書を足す」「ルール文書を直す」の行の playbook に従って通し、元の作業には触れない(元の作業は stop の sha のまま、この PR が merge されるまで動かさない。止まった作業と手順の修正が互いを待つ輪を、これで断つ)。merge されたら、台帳の行が exists になった playbook に従って作業に戻る。(a) の PR が通らない原因が関門や CI 自身の故障のときは、(a) ではなく、台帳の「関門や CI が壊れている」の行の事態である。その行に従う(覆わない故障は止まったままにして、持ち主に回す)。(b) この 1 件だけの進め方の指示。これは持ち主だけが出せる。PR の本文の ## Procedure に、指示の要約(公開の PR に載せてよい形)と、承認の記録の置き場を書く。要約には、指示が覆う作業の範囲と有効な期間(この作業 1 件、またはこの PR)を書く。この指示は、要る検査や承認(2 人の review・CI・関門)の代わりにならない。private な指示の文面を公開の PR に写さない。同じ事態の行が台帳に無ければ、to-be-written の行を足す PR を出す。(a) を選べない、または選ばないオーケストレーターは、報告を持ち主に回す。"
    done_when:
      - artifact: "url:(a) の PR、または (b) の要約と承認の記録の置き場を ## Procedure に書いた PR"
stop_conditions:
  - この手順の段そのものが書かれたとおりに行えないときは、stop の状態のまま止まり、report の最後の置き場(その session の最後の出力)に、その旨と describe の (1)〜(4) を書く。この手順を自分で補わない。
record_in_pr:
  - "## Procedure に、この playbook の名前(no-procedure)と、describe の (2)、報告した場所、受けた判断((a) の PR か、(b) の指示の要約・覆う範囲と期間・承認の記録の置き場。指示の文面は写さない)を書く。"
---

# 手順が覆っていないとき — 止まって報告する
