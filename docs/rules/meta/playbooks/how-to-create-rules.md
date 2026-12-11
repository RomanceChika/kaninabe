---
doc_type: meta
scope: repository
norms: [PRIN-0007, PRIN-0008, PRIN-0012]
decisions: [ADR-0002, ADR-0022]
purpose: "docs/rules に新しいルール文書を 1 本足す。種類・置き場・frontmatter・id・参照が standards のとおりで、中身が上位の層の文書に従い、同じ決まりがほかの文書と重ならない。"
applies_when:
  - "ルール文書を足す"
read_first:
  - "PRIN-0012"
  - "docs/rules/meta/standards/doc_types.md"
  - "docs/rules/meta/standards/subcategory_policy.md の「standards と playbooks」"
  - "docs/rules/meta/standards/placement_policy.md の「rules 配下（doc_type: directory_guide, principle, architecture, process, decision, meta）」"
  - "docs/rules/meta/standards/placement_policy.md の「ファイル名」"
  - "docs/rules/meta/standards/reference_policy.md"
  - "docs/rules/meta/standards/frontmatter_policy.md"
  - "docs/rules/meta/standards/id_policy.md"
  - "docs/rules/meta/standards/template_policy.md"
  - "docs/rules/meta/standards/markdown_conventions.md"
steps:
  - id: classify
    do: "何を書くかから、doc_type を 1 つ決める(doc_types.md の、その doc_type の節の「書くこと」と「書いてはいけないこと」)。決まりをどの層の文書が持つかは、doc_types.md の decision の節の「決まりは層の文書が持つ。」に従う。process の中の standards と playbooks の分けは、subcategory_policy.md に従う。次に scope を決め、placement_policy.md の表から置き場を引く。"
    done_when:
      - artifact: "pr-section:## Procedure"
    stop_if:
      - "どの doc_type にも当たらない、または placement_policy.md の表に置き場が無い(その場で種類や置き場を作らない。doc_types.md と placement_policy.md を直す PR が先である)"
      - "書こうとする決まりを、すでにほかの文書が持っている(足さずに、その文書を直す事態である)"
  - id: read-upper
    do: "上位の層の文書を読み、足す文書が従うものを選ぶ。読む範囲は reference_policy.md の「上位の層を確かめる範囲」の表のとおりで、principle は全部を読む。選んだ文書の id が norms になる。"
    done_when:
      - artifact: "pr-section:## Procedure"
    stop_if:
      - "architecture か process の文書で、従う上位の層の文書が見つからない(norms を空にしない)"
      - "書こうとする中身が、上位の層の文書と食い違う"
  - id: write
    do: "解決されるテンプレートに従って file を作る(template_policy.md の「解決手順（優先順位）」)。frontmatter は frontmatter_policy.md の「doc_type ごとの必須フロントマター対応表」、id は id_policy.md、file 名は placement_policy.md の「ファイル名」、参照の key は reference_policy.md に従う。ほかの文書が持つ決まりや定義は写さず、参照する。standard か playbook を足すときは、subcategory_policy.md の「重複を避けるルール」に従う。playbook を足すときは、template_policy.md の「playbook の形」で書き、同じ PR で playbook の台帳に行を足す。"
    done_when:
      - artifact: "path:{足した file}"
  - id: check
    do: "document の test と、文書の整合の検査を回す。"
    done_when:
      - command: "npm run test:bin"
        expect: "exit 0(tests/rule-hierarchy と tests/playbook-ledger の test を含む)"
      - command: "npm run verify"
        expect: "exit 0。足した文書を名指す warning が無い(M5 はテンプレートの節、M6 は循環参照)"
stop_conditions:
  - "段の stop_if に当たったら、台帳の「どの手順も覆わない・段が書かれたとおりに行えない」の行の playbook に従って止まり、報告する。"
  - "検査が赤で、直すには別の文書の決まりを変える必要がある(その文書を直すのは、台帳の「ルール文書を直す」の行の事態である)。"
record_in_pr:
  - "## Procedure に、この playbook の名前(how-to-create-rules)と、段ごとの結果を書く: classify は決めた doc_type・scope・置き場、read-upper は読んだ範囲と norms に選んだ id、write は足した file の path、check は 2 つのコマンドの結果。"
---

# ルール文書を足す
