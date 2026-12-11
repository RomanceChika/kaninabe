---
doc_type: meta
scope: repository
norms: [PRIN-0007, PRIN-0008, PRIN-0012]
decisions: [ADR-0002, ADR-0022]
purpose: "docs/rules の既存のルール文書を直す。直した文書が上位の層の文書に従い、その文書を参照しているほかの文書が、直したあとも正しい。"
applies_when:
  - "ルール文書を直す"
read_first:
  - "PRIN-0012"
  - "docs/rules/meta/standards/change_policy.md"
  - "docs/rules/meta/standards/reference_policy.md"
  - "docs/rules/meta/standards/frontmatter_policy.md"
  - "docs/rules/meta/standards/id_policy.md の「永続性」"
  - "docs/rules/meta/standards/template_policy.md"
  - "docs/rules/meta/standards/subcategory_policy.md の「standards と playbooks」"
steps:
  - id: read-current
    do: "直す文書の frontmatter(doc_type・scope・id・norms・decisions・definitions・stability)と本文を読み、どこをどう直すかを決める。"
    done_when:
      - artifact: "pr-section:## Procedure"
    stop_if:
      - "何をどう変えるかが決まっていない(頼んだ者に聞く)"
  - id: find-referrers
    do: "直す文書を参照している文書を洗う。文書の id と file 名で、repository の全部を検索する(作業の記録の docs/handoffs と records は除く。id を持たない文書は file 名だけ)。frontmatter に挙げた id と、本文の言及の両方が出る。件数を書き留める。"
    done_when:
      - command: "git grep -n -e <文書の id> -e <file 名> -- . ':!docs/handoffs' ':!records'"
        expect: "参照している行の一覧が出る(0 行でもよい)。直す文書そのものの行を除いた file の数が、参照元の件数である"
  - id: weigh
    do: "change_policy.md の「影響の大きさ」「breaking change の定義」「どの doc_type の変更に ADR が必要か」に当てて、ADR を書くかを決める。書くなら、同じ PR で、台帳の「ルール文書を足す」の行の playbook に従って足す。"
    done_when:
      - artifact: "pr-section:## Procedure"
  - id: edit
    do: "frontmatter と本文を直す。解決されるテンプレートの必須の節と順、frontmatter の必須の key を保つ(template_policy.md、frontmatter_policy.md の「doc_type ごとの必須フロントマター対応表」)。参照元のうち、この変更で記述が正しくなくなるものを、同じ PR で直す。norms・decisions・definitions を足すときは、参照先があることと、参照の向き(reference_policy.md の「参照の可否（誰が誰を参照してよいか）」)を確かめる。決まりを別の文書へ移すときは、移した先だけが決まりを持ち、元には参照だけを残す。文書を無くすときは、change_policy.md の「廃止の作法」に従う。standard か playbook を直すときは、subcategory_policy.md の「重複を避けるルール」に従う。playbook の file 名や事態を変えたら、同じ PR で playbook の台帳の行を直す。"
    done_when:
      - artifact: "pr-section:## Procedure"
  - id: check-upper
    do: "直したあとの中身が、norms に挙げた文書と、reference_policy.md の「上位の層を確かめる範囲」の表の範囲の文書に従っていることを確かめる。norms に挙げた文書の決まりを本文が実際に守っているかを読む。"
    done_when:
      - artifact: "pr-section:## Procedure"
    stop_if:
      - "直したあとの中身が、上位の層の文書と食い違う(上位の文書を直すのが先で、それは別の PR である)"
      - "architecture か process の文書で、従う上位の層の文書が norms に 1 つも残らない"
  - id: check
    do: "document の test と、文書の整合の検査を回す。"
    done_when:
      - command: "npm run test:bin"
        expect: "exit 0(tests/rule-hierarchy と tests/playbook-ledger の test を含む)"
      - command: "npm run verify"
        expect: "exit 0。直した文書を名指す warning が無い(M5 はテンプレートの節、M6 は循環参照)"
stop_conditions:
  - "段の stop_if に当たったら、台帳の「どの手順も覆わない・段が書かれたとおりに行えない」の行の playbook に従って止まり、報告する。"
  - "breaking change(change_policy.md の「breaking change の定義」)に当たるのに、理由と移行の方針を書いた ADR が無い。"
record_in_pr:
  - "## Procedure に、この playbook の名前(rule-update)と、段ごとの結果を書く: read-current は直す文書と直す箇所、find-referrers は参照元の件数、weigh は ADR を書くかとその理由、edit は直した参照元の一覧、check-upper は確かめた上位の文書、check は 2 つのコマンドの結果。"
---

# ルール文書を直す
