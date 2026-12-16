---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013, ARCH-0002, ARCH-0003]
decisions: [ADR-0022, ADR-0026]
purpose: "v3 の木に module かその中の unit を足し、表と入口と test と実装がそろったことを確かめる。"
applies_when:
  - "module かその中の unit を足す"
read_first:
  - "PRIN-0012"
  - "docs/rules/architecture/system/common/ARCH-0003-kaninabe-repository-structure.md"
  - "docs/rules/process/common/standards/module-structure.md"
  - "docs/rules/process/common/standards/test-structure.md"
  - "docs/rules/process/common/tooling/standards/tool-interface.md"
  - "docs/rules/process/common/development-flow.md の「仕様・test・実装の関係」"
  - "arch/v3/interfaces.md"
  - "arch/v3/module-tree.json"
  - "arch/v3/gate-data.json"
steps:
  - id: place
    by: "implementer"
    do: "ARCH-0003 の「実装配置」と「制約・不変条件」で、brief が指す場所と PR の範囲を確かめる。下の command の <base> には base の commit の id を入れる。base の表と許可の一覧で、足す file の path を一つずつ引く。"
    done_when:
      - command: "git ls-tree -r --name-only <base> -- arch/v3/ architecture.json"
        expect: "base と照らす木・関門の入力・生成した表がそろう。"
    stop_if:
      - "base の関門ではこの PR に必要な path が許されない、または先に表を変える別の PR が要る。"
      - "module か unit の数を固定している既存の test(`tools/arch/src/__tests__/sync.test.ts` など)が、足したあとの数と合わなくなり、その test は brief の範囲に無い(known-gaps の項目)。"
  - id: declare
    by: "implementer"
    do: "module-structure.md の「名前と表の行」で、module なら自分の行を、unit なら親の行と unit の表(`units`・`unitImports`、`spec`・`rules`・`lower` の unit は `unitLayer` か `joinUnits` も)を整える。すでにある行は使う。ARCH-0003 の「依存方向」と照らす。"
    done_when:
      - command: "python3 arch/v3/module-tree-check.py"
        expect: "exit 0。表の中に食い違いが無い。"
  - id: basis
    by: "implementer"
    do: "module-structure.md の「file の分け方」で約束を定め、test-structure.md の「何をどこで確かめるか」で該当する test を書く。道具の定義も変える場合は tool-interface.md に従う。生成を下の command で行い、基準の範囲と review の順を module-structure.md の「検証方法」で確かめる。"
    done_when:
      - command: "node tools/arch/src/cli.ts sync"
        expect: "exit 0。出力の差分が定義の変更に対応する。"
      - command: "npm run v3:test"
        expect: "足した test が、実装が無いことを理由に失敗している。失敗した test の名前と理由を、PR の本文に書く。"
      - command: "git status --short"
        expect: "基準の変更に約束とそれを確かめる test がそろい、実装の変更が混ざっていない。"
  - id: implement
    by: "implementer"
    do: "基準の review を終えたら、module-structure.md の「file の分け方」に従い、入口とその中身を書く。新しい file も追跡の対象に入れて、ARCH-0003 の「境界・レイヤーに関する追加情報」と照らす。"
    done_when:
      - command: "node tools/arch/src/cli.ts check"
        expect: "exit 0。表・生成物・入口・import の指摘が無い。"
      - command: "npm run v3:typecheck"
        expect: "exit 0。入口を使う側も型が合う。"
    stop_if:
      - "interfaces.md の生成した表に差が残り、書き直す手順が無い(`arch sync` はその block を書かない。known-gaps の項目)。"
  - id: check
    by: "implementer"
    do: "test-structure.md の「検証方法」で結果を読み、module-structure.md の「検証方法」で約束ごとの対応を確かめる。"
    done_when:
      - command: "npm run v3:arch"
        expect: "exit 0。"
      - command: "npm run v3:test"
        expect: "exit 0。該当する test が実行され、skip が無い。"
stop_conditions:
  - "test が仕様と矛盾して見えたら、development-flow.md の「test が仕様と矛盾して見えたとき」に従って止まり、報告する。"
  - "段の stop_if に当たるか、書かれたとおりに行えない段があれば、docs/rules/process/common/playbooks/no-procedure.md に従う。"
record_in_pr:
  - "## Procedure に add-module、足した場所、段ごとの command と結果、約束の id と対応する test、未検査の箇所を書く。"
---

# module かその中の unit を足す
