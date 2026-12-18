---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013, ARCH-0004]
decisions: [ADR-0022]
purpose: "検査か program を 1 つ足し、定義と実物、起動する段、test、一覧がそろったことを確かめる。"
applies_when:
  - "検査を 1 つ足す・tool の program を足す"
read_first:
  - "PRIN-0012"
  - "docs/rules/architecture/tooling/common/ARCH-0004-tools-structure.md"
  - "docs/rules/process/common/tooling/standards/check-and-tool-structure.md"
  - "docs/rules/process/common/tooling/standards/tool-interface.md"
steps:
  - id: source
    by: implementer
    do: "出典と置き場を選ぶ。足す前に `tools/shared` を直接探し(部品の一覧の生成物ができたあとはその一覧も探し)、あれば使う。表の行、個別の検査、program のどれを足すか、移行中の登録を使うかを決める。[出典: ARCH-0004「構成」、check-and-tool-structure.md「移行中の登録」] [未検査: known-gaps]"
    done_when:
      - command: "git ls-files tools/shared tools/checks.table.ts"
        expect: "tools/shared の既存の部品と表の名前が一覧で出る。"
      - command: "git grep -n -i -e <足す検査の働きを表す語> -- tools/shared tools/checks.table.ts"
        expect: "出た行の中身を読み、同じ働きの部品があればそれを使うと決め、無ければ無いと決めて、選んだ出典と置き場を PR の ## Procedure に書ける。"
  - id: definition
    by: implementer
    do: "基準の定義を書く。program を足すときはその表を用意する。表を変えるときはこの段で node tools/arch/src/cli.ts sync を走らせ、一覧をそろえる。[出典: check-and-tool-structure.md「登録と段の選び方」、tool-interface.md「定義」] [未検査: known-gaps]"
    done_when:
      - command: "git status --short --untracked-files=all"
        expect: "未追跡の file も 1 本ずつ出る。その中に、基準の commit に入れてよい path(定義、表、文書、test の基準)だけがあり、実装の `run.ts` や新しい program の `src/` の実装が無い。"
    stop_if:
      - "新しい program の表を一覧に載せるために、基準と実装を同じ commit に積む必要が生じた。[出典: tool-interface.md「定義」] [未検査: known-gaps]"
  - id: cases
    by: implementer
    do: "検査の対か、program の引数と usage を確かめる test を基準に加える。基準の変更を実装より先に分ける。[出典: check-and-tool-structure.md「test の対」、tool-interface.md「検証方法」] [未検査: known-gaps]"
    done_when:
      - command: "git diff --cached --name-only"
        expect: "基準として積む test と入力があり、実装の path が無い。"
  - id: implement
    by: implementer
    do: "判定と入出力を分けて書く。program を足す場合は handler と表の取り込みをそろえる。[出典: check-and-tool-structure.md「入出力と指摘」「program を足すとき」] [未検査: known-gaps]"
    done_when:
      - command: "git status --short --untracked-files=all"
        expect: "実装の変更先が 1 本ずつ出て、選んだ置き場と合う。"
  - id: stages
    by: implementer
    do: "選んだ段から呼べるようにする。移行中は「移行中の登録」で選んだ呼び出し元を直す。[出典: check-and-tool-structure.md「登録と段の選び方」「移行中の登録」] [未検査: known-gaps]"
    done_when:
      - command: "git status --short --untracked-files=all -- tools .githooks .github/workflows"
        expect: "変更した入口や表の file が 1 本ずつ出る。"
      - command: "git diff HEAD -- tools .githooks .github/workflows"
        expect: "追跡済みの file の差分と、未追跡の file の中身を直接読んだ上で、選んだ段から判定までの経路を既存の入口とあわせてたどれる。"
  - id: sync
    by: implementer
    do: "表から生成し直し、基準で確かめた一覧と照らす。[出典: tool-interface.md「定義から導くもの」] [検査: tools-readme-drift]"
    done_when:
      - command: "node tools/arch/src/cli.ts sync"
        expect: "exit 0。"
      - command: "git diff --exit-code -- tools/README.md"
        expect: "exit 0。作業木の一覧に、index との差が残らない。"
      - command: "git diff --cached --exit-code -- tools/README.md"
        expect: "exit 0。index の一覧に、HEAD(基準の commit が持つ一覧)との差が残らない。"
  - id: gaps
    by: implementer
    do: "review の観点で突き合わせ、まだ拾えない差を記録する。[出典: check-and-tool-structure.md「検証方法」] [未検査: known-gaps]"
    done_when:
      - command: "git diff HEAD -- docs/known-gaps.md"
        expect: "拾えない差があれば既存の項目か追加した項目を示せる。"
  - id: check
    by: implementer
    do: "型、test、木と表の一致を確かめる。[出典: check-and-tool-structure.md「検証方法」] [未検査: known-gaps]"
    done_when:
      - command: "npm run v3:typecheck"
        expect: "exit 0"
      - command: "npm run v3:test"
        expect: "exit 0。足した test が走った。"
      - command: "npm run v3:arch"
        expect: "exit 0"
stop_conditions:
  - "出典が決まらないか、段を書かれたとおりに行えないときは止まって報告する。[出典: PRIN-0012、ARCH-0004「制約・不変条件」] [未検査: known-gaps]"
record_in_pr:
  - "## Procedure に、この playbook の各段の結果を書く(形は development-flow.md の「書かれた手順に従う」)。[出典: AGENTS.md「守ること」、development-flow.md「書かれた手順に従う」] [未検査: known-gaps]"
---

# 検査を 1 つ足す・tool の program を足す
