---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
decisions: [ADR-0022]
purpose: "変更を push の前の関門を通して push し、draft の PR にして、reviewer の答えを揃えて ready にし、proof を確かめて squash で merge する。決まりは standard が持ち、この playbook はその順を示すだけである。"
applies_when:
  - "PR を merge まで運ぶ"
read_first:
  - "PRIN-0012"
  - "docs/rules/process/common/standards/push-and-merge.md"
  - "docs/rules/process/common/development-flow.md の「全体の手順・流れ（概要）」"
  - "docs/rules/process/common/development-flow.md の「framework: review の記録の file」"
  - "docs/rules/process/common/development-flow.md の「merge の条件」"
steps:
  - id: setup
    by: "implementer"
    do: "作業の最初に、standard の「push の前の関門(public)」の setup を行う。"
    done_when:
      - command: "git config --get core.hooksPath"
        expect: ".githooks と出る"
    stop_if:
      - "setup が止まり、standard の言う手でも道具を入れられない(別の道具に替えず、止まって報告する)"
  - id: before-push
    by: "implementer"
    do: "push するたびに、standard の「push の前の関門(public)」を行い、development-flow.md の「framework: review の記録の file」の「進める順。」と「merge の条件(関門が見るもの)。」に従う。きつめの PR は、review.md の段 `attack` の時機(framework の PR は最初の push の前に 1 回、product の PR は 2 つの役が clear になったあと)に、その段を行う。"
    done_when:
      - command: "node tools/gate/src/cli.ts local-pass check <push する head の完全な sha> <git dir の絶対 path> <work tree の絶対 path>"
        expect: "exit 0(pre-push hook が回す検査の 1 つである。review の記録の round の足し方(答えの comment の順、足した round が名指す commit、`config`)も見る。round の足し方の赤なら、push していない記録だけの commit の中で直す。語の一覧の走査、push 先への問い合わせ、読み手が読んだ範囲 id の照合は、この command では判定せず、standard のとおりに行う)"
    stop_if:
      - "standard か development-flow.md が止まれと言う事態に当たった(何も作り直さず、何も push せず、止まって報告する)"
  - id: draft
    by: "implementer"
    do: "最初の push のあと、PR を draft で作る。題と本文は、standard の「PR の review と merge」に従って書き、投稿する前に、development-flow.md の「security」の節の、PR の題・本文・comment の走査の決まりに従って走査する(走査は `scripts/scan-pr-text.sh`)。"
    done_when:
      - command: "gh api repos/<owner>/<repo>/pulls/<番号> --jq .draft"
        expect: "true"
      - command: "grep -qvE '^(#|@|$)' <語の一覧の file> && SCAN_WORDS_FILE=<語の一覧の file> sh scripts/scan-pr-text.sh <題と本文を書いた file>"
        expect: "exit 0 で、最後の行が scan-pr-text: clean である"
    stop_if:
      - "外に出す文があり、語の一覧が無い、空である、読めない、または効く行が 0 本である(外に出さずに止まる)"
  - id: request-b
    by: "implementer"
    do: "reviewer-a の `full` の round が clear になった head で、reviewer-b に頼む。頼み方は、台帳の行「review を頼み、指摘を裁く」の playbook に従う。依頼の数と順、指摘が出たときのやり直し、答えを記録だけの commit で足すことは、台帳の行「framework の PR を、記録の file を読む関門で review する」の `interim` が指す development-flow.md の「framework: review の記録の file」の「最後の依頼。」に従う。依頼の comment は、投稿する前に、development-flow.md の「security」の節の走査の決まりに従って走査する。"
    done_when:
      - artifact: "by-request:reviewer-b:{full の round の clear な答え}"
      - artifact: "by-request:reviewer-b:{intent の round の clear な答え}"
    stop_if:
      - "reviewer-b の役の答えが来ない(答えが来ないときの待ち方と、持ち主に知らせる時は、development-flow.md の「review」の節の、答えが来ないときの規則に従う。自動で迂回しない)"
  - id: ready
    by: "implementer"
    do: "最後の記録だけの commit を push し、standard の「PR を ready にする時」の条件を満たしてから、PR を ready にする。"
    done_when:
      - command: "gh api repos/<owner>/<repo>/pulls/<番号> --jq '[.draft,.head.sha]'"
        expect: "draft が false で、head.sha が最後に push した head の完全な sha と同じである"
  - id: proof
    by: "implementer"
    do: "standard の「PR の review と merge」の merge の条件を確かめる。development-flow.md の「merge の条件」の 1 から 7 に従い、pr-gate の run の選び方、ログの passed の行の読み方、止まる事態は standard のとおりにする。"
    done_when:
      - command: "gh api 'repos/<owner>/<repo>/actions/workflows/pr-gate.yml/runs?event=pull_request_target&head_sha=<head の完全な sha>&per_page=100' --jq '.workflow_runs[] | [.id,.conclusion]'"
        expect: "run の一覧が出る。どの run がその PR のいちばん新しい run か、その run のログの passed の行が head・base・題と本文の hash を示すかは、standard のとおりに読んで確かめる(この command の出力だけでは判定しない)"
    stop_if:
      - "合格の run より新しい pr-gate の run に、どの PR の run か見分けられないものがある(合格としない)、または pr-gate の run が job 0 の `startup_failure` で終わった(merge せず、持ち主に知らせる)"
  - id: merge
    by: "implementer"
    do: "standard の「PR の review と merge」の squash の決まりに従って merge する。"
    done_when:
      - command: "gh api repos/<owner>/<repo>/pulls/<番号> --jq .merged"
        expect: "true(merge されたこと。確かめた head の sha を渡したか、題と本文を読み直したものにしたか、署名の block を `scripts/strip-pr-signature.sh` で除いたかは、この command では判定せず、standard のとおりに行う)"
    stop_if:
      - "`scripts/strip-pr-signature.sh` が終了コード 2 で止まった(merge しない)"
stop_conditions:
  - "当たる事態の行が台帳に無い、または行が to-be-written で interim が空である(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
  - "どれかの段が書かれたとおりに行えない(docs/rules/process/common/playbooks/no-procedure.md に従う)。"
record_in_pr:
  - "## Procedure に、development-flow.md の「書かれた手順に従う」の形で、この playbook の名前(pr-to-merge)と、段ごとの結果(command ならその出力の要点、成果物ならその場所)を書く。"
note: "この playbook が覆うのは、この repository の作業だけである(standard が、この repository の決まりだけを定める)。product の merge は、台帳の行「product の PR を merge まで運ぶ」に従う。review の依頼の仕方は review の playbook と、repository の根の bindings.yaml が持つ。"
---

# PR を merge まで運ぶ
