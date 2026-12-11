---
doc_type: meta
scope: repository
norms: [PRIN-0007, PRIN-0008, PRIN-0012]
decisions: [ADR-0002, ADR-0022]
purpose: "書かれた、または直されたルール文書を、書いた者とは別の者が、決まった観点と条件で判定し、当たった条件を 1 件ずつ答える。"
applies_when:
  - "書いたルール文書を評価する"
read_first:
  - "PRIN-0012"
  - "docs/rules/meta/standards/reference_policy.md"
  - "docs/rules/meta/standards/doc_types.md"
  - "docs/rules/meta/standards/placement_policy.md の「rules 配下（doc_type: directory_guide, principle, architecture, process, decision, meta）」"
  - "docs/rules/meta/standards/subcategory_policy.md の「standards と playbooks」"
  - "docs/rules/meta/standards/change_policy.md"
  - "docs/rules/meta/standards/template_policy.md"
  - "docs/rules/meta/standards/frontmatter_policy.md"
  - "docs/rules/meta/standards/id_policy.md"
steps:
  - id: upper
    do: "いちばん重い観点から見る。評価する文書の norms に挙げた文書を全部読み、次に reference_policy.md の「上位の層を確かめる範囲」の表の範囲を読む(principle は全部)。書いた者の説明より先に、上位の文書から、あるべき中身を組み立てて比べる。指摘にする条件: (1) 中身が上位の層の文書と食い違う。(2) 中身が従っている上位の文書が norms に無い。(3) norms に挙げた文書の決まりを、本文が守っていない。(4) architecture か process の文書が、上位の層の文書を norms に 1 つも挙げていない。"
    done_when:
      - artifact: "path:{upper の判定と指摘の下書き。working tree の外に置き、公開の PR に手元の絶対 path を書かない}"
  - id: layer
    do: "決まりが、それを持つ層にあるかを見る。指摘にする条件: (1) doc_types.md の、その doc_type の節の「書いてはいけないこと」に当たる中身がある。(2) doc_types.md の decision の節の「決まりは層の文書が持つ。」に反して、決まりが decision にしか無い。(3) subcategory_policy.md の「standards と playbooks」の分けに反して、決まり・定義の本体が playbook にある、または手順が standard にある。(4) subcategory_policy.md の「重複を避けるルール」に反している。(5) 置き場が placement_policy.md の表と違う。"
    done_when:
      - artifact: "path:{layer の判定と指摘の下書き。working tree の外に置き、公開の PR に手元の絶対 path を書かない}"
  - id: consistency
    do: "同じ directory のほかの文書と、言葉と決まりを比べる。指摘にする条件: (1) 既存の文書と食い違う定義がある。(2) 同じものを別の名前で呼んでいる。(3) 同じ決まりが 2 つの文書にある(片方を参照に落とす)。(4) 直した文書を参照している文書が、直したあとの中身と食い違ったまま残っている。"
    done_when:
      - artifact: "path:{consistency の判定と指摘の下書き。working tree の外に置き、公開の PR に手元の絶対 path を書かない}"
  - id: form
    do: "形を見る。指摘にする条件: (1) 解決されるテンプレート(template_policy.md の「解決手順（優先順位）」)の必須の節が欠けている、または節の語彙が閉じたテンプレートに無い節がある。(2) frontmatter_policy.md の「doc_type ごとの必須フロントマター対応表」の必須の key が欠けている。(3) id が id_policy.md の形に合わない、重なっている、または使われた id を使い回している。(4) 文書が削除されている(change_policy.md の「廃止の作法」)。"
    done_when:
      - artifact: "path:{form の判定と指摘の下書き。working tree の外に置き、公開の PR に手元の絶対 path を書かない}"
  - id: machine
    do: "document の test と、文書の整合の検査を回し、結果を書き留める。指摘にする条件: どちらかが exit 0 で終わらない、または評価する文書を名指す warning がある(M5 はテンプレートの節、M6 は循環参照)。赤や warning のときも、この段は結果を書き留めて終わり、その結果を answer の答えに入れる。"
    done_when:
      - command: "npm run test:bin"
        expect: "終わる(終了の code を問わない。tests/rule-hierarchy と tests/playbook-ledger の test を含む)"
      - command: "npm run verify"
        expect: "終わる(終了の code を問わない)"
      - artifact: "path:{machine の結果(2 つの終了の code、赤の test の名前、評価する文書を名指す error と warning の行)の下書き。working tree の外に置き、公開の PR に手元の絶対 path を書かない}"
  - id: answer
    do: "観点ごとに、当たった条件と場所(file と行)を 1 件ずつ答える。どの条件にも当たらない観点は、指摘なしと答える。判定は、良いと思うかではなく、条件に当たったかで決める。指摘には重さを 1 つ付ける。重さの種類は、評価を頼んだ review の手順(台帳の「review を頼み、指摘を裁く」の行の playbook)のものである。直し方の案を添えてよいが、文書は直さない。答えは 1 つにまとめ、頼まれた形で返す。"
    done_when:
      - artifact: "report:観点ごとの判定と指摘@reply"
    note: "頼まれた形が PR の comment の役では、その comment が reply である。"
stop_conditions:
  - "評価する文書を自分が書いた(書いた者とは別の者が評価する。頼んだ者に返す)。"
  - "評価する差分、または評価する file が渡されていない。"
record_in_pr:
  - "評価した者は PR の本文を直さない。## Procedure への記録は、評価を頼んだ者が、頼んだ側の手順のとおりに書く: この playbook の名前(rule-evaluation)と、観点(upper・layer・consistency・form・machine)ごとの、役ごとの判定である。どの答えから写すかは、頼んだ側の手順が決める。"
---

# 書いたルール文書を評価する
