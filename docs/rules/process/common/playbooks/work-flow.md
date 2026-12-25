---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013, PRIN-0011]
decisions: [ADR-0022]
purpose: "PBI の brief から、SBI の plan、PR、merge、PBI の終わりの確認まで、1 本の流れで進め、各段に残る記録を決める。"
applies_when:
  - "PBI を切って SBI を進める"
read_first:
  - "PRIN-0012"
  - "docs/rules/process/common/standards/work-item-forms.md"
  - "docs/rules/process/common/standards/team-organisation.md"
  - "docs/rules/process/common/standards/test-structure.md"
  - "docs/rules/process/common/playbook-ledger.md"
steps:
  - id: brief
    by: "strategist"
    do: "Product Goal(owner が持つ 1 枚。製品名を書かない)→ Stage(終わると何ができるか 1 文)→ PBI の順に、1 つ上を必ず指す。次に着手する PBI だけ、work-item-forms.md の PBI の brief で書く(目的・具体例・終わりの確かめ方・しないこと。やり方は書かない)。具体例は『こういう場面で、こう動く』を正常・拒否・境界で書き、題材の中でそのまま動く test にする。PBI の終わりは『終わりの確かめ方が通った』であり、SBI が全部 merge されたことではない。 投稿する前に、公開の安全の手順(push-and-merge.md)と同じ走査を通す。"
    done_when:
      - artifact: "url:{PBI の Issue。本文が work-item-forms.md の PBI の brief の欄を全部持つ}"
      - command: "grep -qvE '^(#|@|$)' <語の一覧の file> && SCAN_WORDS_FILE=<語の一覧の file> sh scripts/scan-pr-text.sh <投稿する文の file>"
        expect: "exit 0 で、最後の行が scan-pr-text: clean である(Issue に投稿する前に実行してある。語の一覧が無い・空のときは止まる)"
  - id: split
    by: "strategist"
    do: "軽い model に実物を調べさせ(関わる file・大きさの見込み・依存の短い表)、PBI を SBI(PR 1 本)に切る。1 本で済む PBI は切らず、分割の comment も書かない(次の done_when は切ったときだけ)。終わりの確かめ方の各項目を、どの SBI が受け持つか(または全 SBI で確かめるか)と、各 SBI の merge 後にも守る振る舞いを、分割の comment に書く。SBI は『骨格』(各 Stage の出だし。strategist が plan から監修し、動かしていない interface は先に merge しない試作で確かめる。終わりはお手本の機能が 1 つ最後まで動くこと)と『機能を足す』(お手本との違いだけ書く)の 2 種類。全体の設計(module の分け方・依存の向き・interface)は strategist が持ち、担当は変えない。gate が新しい plan の形を受け入れるまでは、SBI ごとに行「unit の list を決める」の段(planner への引き渡しと、確定した brief の重なりの確認)も行い、その報告を planner に渡す。 投稿する前に、公開の安全の手順(push-and-merge.md)と同じ走査を通す。"
    done_when:
      - artifact: "url:{分割の comment。SBI の一覧と、終わりの確かめ方の割り当て}"
      - command: "grep -qvE '^(#|@|$)' <語の一覧の file> && SCAN_WORDS_FILE=<語の一覧の file> sh scripts/scan-pr-text.sh <投稿する文の file>"
        expect: "exit 0 で、最後の行が scan-pr-text: clean である(Issue に投稿する前に実行してある。語の一覧が無い・空のときは止まる)"
    stop_if:
      - "依頼に無理がある、または切り方がおかしいと分かった(担当は自分で切り直さず strategist に戻す)"
  - id: plan
    by: "planner"
    do: "SBI の着手の直前に、実物を調べて `docs/handoffs/<SBI>.md` の `## plan` を work-item-forms.md の形で書く。タグ・具体例・テストの場合の 13 項目・`赤:`・公開の書き方は、work-item-forms.md の形に従う。質問は、調べれば出る・一般論・実装者の裁量なら担当が決めて裁量の 1 行を書き、他の module や順番に響く・interface を変える・brief の範囲を超えるなら strategist、目的・製品の振る舞い・公開・本番・費用・secret なら strategist を通して owner に聞く(planner は owner に直接聞かない)。迷ったら後から安く変えられるかで見る。gate が新しい plan の形を受け入れるまで(別の PR)は、unit の brief を台帳の行「作業を計画する」に従って書き、新しい形の `## plan` を `docs/handoffs/` に置かない(今の gate が赤にする)。置くのは受け入れの後である。受け入れまでは、plan review とポスト planning は、plan の代わりに、確定した unit の brief(`docs/handoffs/<unit>.md`)を読む。"
    done_when:
      - artifact: "report:{gate が新しい plan の形を受け入れるまでの、確定した unit の brief の path と sha256、2 つの役の clear な答えの場所}@reply"
      - command: "for h in '## plan' '## テストの場合' '## 完了条件'; do grep -cx -- \"$h\" docs/handoffs/<SBI>.md; done"
        expect: "1 1 1 と出る(見出しごとに 1 回ずつ。gate が新しい形を受け入れた後のもの。軽い SBI は `## テストの場合` が 0 でよい。手元の確認で、検査が入るまでのもの)"
      - command: "grep -c '^\\[未確認\\]\\|^\\[質問\\]' docs/handoffs/<SBI>.md"
        expect: "0 が出る(行頭のタグだけを数える。答えの済んだ質問は、[決定] の行に角括弧なしで写す。手元の確認で、検査が入るまでのもの)"
    stop_if:
      - "gate が新しい plan の形を受け入れる前に、新しい形の plan を `docs/handoffs/` に置こうとしている"
  - id: plan-review
    by: "reviewer-a"
    do: "plan を書いた担当とは別の session が、plan と親の brief を読む。分割で受け持つと決めた所に漏れが無いかと、後続の SBI が入らなくても既存の振る舞いが壊れないかを見る。旧 code に同じ目的のものがあるのに見ずに作っていないか(行 `出典:` と最初の [事実])を見る。事実の中身と `赤:` を抜き取って確かめる(受け入れまでの移行期間は、読む unit の brief に当たるものが無ければ見ない)。軽い SBI(work-item-forms.md の「軽い SBI」)は、この段を省く。plan を書いた担当とは別の session の reviewer-a だけに頼む(reviewer-b は、commit した brief の版を、台帳の行「作業を計画する」の brief の round で読む)。直すのは planner で、reviewer は直さない。"
    done_when:
      - artifact: "by-request:reviewer-a:{plan review の clear な答え。軽い SBI は不要}"
    stop_if:
      - "plan を書いた担当が、自分の plan を review しようとしている"
  - id: implement
    by: "implementer"
    do: "test を先に積み(basis)、reviewer-a の `basis` の round を記録だけの commit で足してから、実装を積む(development-flow.md の「進める順。」と「順番(関門が見るもの)。」。実装の commit を持たない PR(文書だけの変更)は basis の round を取らず、同じ節の「実装の commit を持たない PR の重さ。」に従う)。PR 本文の下書きを plan の完了条件と決定から作る(gate が新しい plan の形を受け入れるまでは、完了条件は unit の brief の「Done when」の行、決定と裁量は implementer が決めて PR 本文に書くもの)。手元の gate を回す(CI は PR を作ってから回す。reviewer-a の `full` の round が clear になるまで push しない)。同じ赤が 2 回続いたら planner に戻す。実装で plan の前提が違うと分かったのが 2 回目なら、strategist に戻す。"
    done_when:
      - command: "node tools/gate/src/cli.ts local-pass run <base の branch の今の commit>"
        expect: "全部の step が通る"
  - id: post-planning
    by: "reviewer-a"
    do: "reviewer-a の `full` の round として、PR を作る前に、implementer とは別の session が読む: plan の全部の完了条件に、対応する差分か検査の結果がある / plan に無い変更が無い / PR 本文の下書きが差分と一致し、決定と裁量を写している / base が動いたなら事実を取り直した。差し戻しは planner が受ける。きつめの PR は、implementer が、review.md の段 `attack` の時機(framework の PR は最初の push の前、product の PR は 2 つの役が clear になったあと)に、その段を行う。"
    done_when:
      - artifact: "report:{完了条件ごとの、対応する差分か検査の結果。plan に無い変更の有無。軽い SBI は完了条件ごとの照らし合わせを省き、reviewer-a の `full` の round の答えだけ}@reply"
  - id: pr
    by: "implementer"
    do: "gate が新しい plan の形を受け入れるまでは、PR 本文は今の形(development-flow.md の「書かれた手順に従う」の `## Procedure` を含む)で書き、受け入れた後は work-item-forms.md の PR 本文の形で、PR を作る(触った file の一覧は差分から作る。AI が書くのは意図だけ)。CI を回し、review は台帳の行「review を頼み、指摘を裁く」「framework の PR を、記録の file を読む関門で review する」に従って頼み、merge は行「PR を merge まで運ぶ」に従う。往復の数え方と止まり方は development-flow.md の「収束しないとき。」が持つ。この手順書が足す狭める条件は 1 つだけ: reviewer-a の `full` の round で残った重大と普通の件数が、前の round より減らない round が 1 回あれば、3 往復を待たずに止めて strategist に戻す。PR review の後で直したら、ポスト planning をやり直す。PR の前後は、公開 repository の安全の手順・merge の条件・reviewer の人数と独立が、push-and-merge.md と development-flow.md の規則で先に効く。この手順書は置き換えない。"
    done_when:
      - artifact: "pr-section:## Procedure"
      - artifact: "by-request:reviewer-a:{PR review の clear な答え}"
      - artifact: "by-request:reviewer-b:{PR review の clear な答え}"
      - command: "gh api repos/<owner>/<repo>/pulls/<番号> --jq .merged"
        expect: "true が出る"
  - id: close
    by: "strategist"
    do: "PBI の最後の SBI が merge されたら、merge 後の dev で、親の終わりの確かめ方を実行させ、結果と commit を Issue に残す。通らなければ PBI を閉じず、分割に戻す。壊れていたら影響を受ける作業を止めて復旧を先にする。作った担当とも strategist とも別の session が、PBI の具体例の流れを短い台本にし(説明できない所は Product Backlog に入れる)、dev の code 全体を前回の数字と比べる(初回は測るだけ。重複・大きさ・依存の増え方。悪くなった所は『何が、どこで』を書いて Product Backlog に入れる。数字を測る道具はまだ無く、測り方と結果は Issue の comment に書く: docs/known-gaps/work-flow-checks-not-built.md)。投稿する前に、公開の安全の手順(push-and-merge.md)と同じ走査を通す。"
    done_when:
      - artifact: "url:{終わりの確かめ方の結果と commit と台本と数字の比べ方を残した Issue の comment}"
      - command: "grep -qvE '^(#|@|$)' <語の一覧の file> && SCAN_WORDS_FILE=<語の一覧の file> sh scripts/scan-pr-text.sh <投稿する文の file>"
        expect: "exit 0 で、最後の行が scan-pr-text: clean である(Issue に投稿する前に実行してある)"
stop_conditions:
  - "手順が覆わない、または段が書かれたとおりに行えない(no-procedure.md に従う)。"
  - "plan の質問を、strategist か owner が答える前に、担当が決めようとしている。"
  - "軽い SBI(work-item-forms.md の「軽い SBI」)の条件のどれかが外れた、または PR review で重大が出た(普通の SBI に戻す)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(work-flow)と、段ごとの結果、plan review と PR review の round の数を書く。"
note: "この手順の前提(framework の出発点。規範ではなく、手順の向きを示す): (1) 出発点は、検証できる仕様である。正しいか分からない文章の上には、何も積まない。だから仕様は、矛盾や抜けを機械で確かめられる形(YAML)で持つ。YAML は AI が人の指示で書く。(2) code も SQL も test も、検証を通った仕様から導出する。(3) 同じ仕様を、人が読める形でも出す。人はそれで意図を確かめる。形は後から変えてよい。 検査がまだ無い決まりは、work-item-forms.md の「検証方法」と、known gap(docs/known-gaps/)が持つ。この手順書の決まりは、この note ではなく上の各 key が持つ。"
---

# PBI から SBI の PR まで進める
