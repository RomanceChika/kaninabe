---
doc_type: meta
scope: repository
norms: [PRIN-0007, PRIN-0008, PRIN-0012]
decisions: [ADR-0002, ADR-0022]
purpose: "ルール文書を足す・直す作業(と、その元になる元ネタを受けて仕分ける作業)を、受ける・仕分ける・決める・書く・評価するに分けて通し、評価を、書いた者とは別の者が決まった観点で行う。"
applies_when:
  - "ルール文書の作成と評価を繰り返す"
read_first:
  - "PRIN-0012"
  - "docs/rules/meta/standards/change_policy.md"
  - "docs/rules/meta/standards/agent_naming_policy.md の「分類体系」"
  - "docs/rules/meta/standards/intake_policy.md"
steps:
  - id: receive
    by: "planner"
    do: "作業が docs/intake に元ネタの件を新しく置くことから始まるときだけ行う(そうでなければ飛ばし、PR の本文にそう書く)。件を docs/intake/template.md の形で書く: 本文は、原文を校訂した文にする(誤字と乱れを直し、体裁を整える。内容は極力残し、主張を足さず、削らない)。原文は repository の外に置き、公開の PR・Issue・review の依頼に貼らない。公開の語の走査に当たった語は置き換え、置き換えたことを `source` に書く。本文を書いたら、merge の前に、語の走査とは別に、(1) 校訂文と原文の意味が合っているか、(2) 既存の決まりやほかの件と矛盾しないかを、原文を手元で読める reviewer-a に頼み、通した日を `meaning_review` に書く。答えにも原文を引用しないよう頼む。校訂の誤り(意味のずれ)は merge の前に直し、直した本文でこの review をやり直して、`meaning_review` の日付を書き直す。owner が意図した変更だと答えた矛盾は、そのことを `source` に書いて置き、決まりの直しは段 triage で行う。形と状態の決まりは、read_first の intake_policy.md に従う。"
    done_when:
      - artifact: "by-request:reviewer-a:{校訂文と原文の意味の一致と、既存の決まりやほかの件との矛盾についての、指摘の残っていない reviewer-a の答え(原文を引用しない)}"
      - command: "node --test tests/rule-hierarchy/intake.test.mjs"
        expect: "exit 0(形・日付・本文の hash・状態と欄の整合・名指しの禁止)"
    stop_if:
      - "原文が無い、または reviewer-a が原文を手元で読めず、校訂文との意味の一致を確かめられない(置かずに、出どころを持つ者に聞く)"
      - "review で、意味についての疑問か、既存の決まりやほかの件との矛盾が出た(置かずに owner に戻す。owner が意図した変更だと答えた矛盾は、`source` に書いて続ける)"
  - id: triage
    by: "planner"
    do: "作業が docs/intake の `未対応` の件の仕分けから始まるときだけ行う(そうでなければ飛ばし、PR の本文にそう書く)。件の本文を読み、4 つの軸で行き先を決める。(1) actor に依らないか: 依らなければ原則・standard・playbook の候補とし、AI 特有の事情(記憶が無い・context が劣化する・報告が当てにならない・異なる service での確認・token)は、役ごとの運用を持つ standard の候補とする。AI 特有の事情と、人間にも通じる事情は、1 つの文書に混ぜない。(2) 抽象度: 原則・architecture の決定・standard の規則・playbook の手順のどれか。複数にまたがる件は分け、別々に行き先を決める。(3) 既存の原則との矛盾・重複: 重複なら、その原則を `went_to` に書いて `対応済み` にするか、理由を書いて `撤回` する(`統合` は件どうしだけ)。矛盾は下の stop_if。(4) 製品に固有か: 固有なら、この repository の文書にしない。理由を書いて `撤回` し、製品の repository の件にする。行き先ごとに、この playbook の settle 以降で文書を足す・直す。件の state は、行き先の文書が実在し、それが元ネタに適合していることを確かめる検査か review の観点を名指せる PR で `対応済み` にし、`went_to` と `verified_by` を書く。名指せないあいだは `未対応` のままにする。"
    done_when:
      - artifact: "path:{仕分けた件の file(state・went_to・verified_by・reason・merged_into を直したもの)}"
      - command: "node --test tests/rule-hierarchy/intake.test.mjs"
        expect: "exit 0(went_to と verified_by の行き先が実在し、`#見出し` がその file にある)"
    stop_if:
      - "件が新しい原則(PRIN)を作ることになる、既存の PRIN と矛盾する、または既存の PRIN の本文を変えることになる(owner に、背景と、関わる原則を付けて聞く。PRIN の本文の承認の範囲と見せ方は、docs/rules/process/common/development-flow.md の「持ち主の承認が要る種類」に従う。この 3 つの場合のほかは owner に聞かない)"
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
  - "## Procedure に、この playbook の名前(rule-generation-workflow)と、段ごとの結果を書く: receive は置いた件の file と reviewer-a の答え(飛ばしたときはそう書く)、triage は仕分けた件ごとの行き先と、4 つの軸の判断(飛ばしたときはそう書く)、settle は決めたことの要約、build は従った playbook の名前、evaluate は 2 つの役の最後の答えの置き場、report は足した・直した file の一覧と、評価に使った playbook の名前(rule-evaluation)と、役ごとの観点ごとの判定と、それぞれがどの head に対する答えか。"
---

# ルール文書の作成と評価を繰り返す
