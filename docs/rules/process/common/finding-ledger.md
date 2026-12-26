---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0006, PRIN-0007]
decisions: []
---

# 指摘の台帳 — review で出た指摘の種類と、それを止める決まりの索引

review で出た指摘の種類を 1 行ずつ載せる。同じ種類が 2 回出たら、その種類を止めるルール文書の 1 行か機械の検査を作り、行にその場所を書く。

## 目的

- 同じ種類の指摘を、review で 3 回目に受けないようにする。覚えておく場所を、人や作業の記録ではなく、この 1 枚にする。
- 指摘を受けたときに、決まりがまだ無い種類(行があり、`closed-by` が空)か、決まりを作ってある種類(`closed-by` が場所を指す)かを、この 1 枚で引けるようにする([PRIN-0006](../../principles/common/PRIN-0006-evaluability.md))。

## 全体の手順・流れ（概要）

0. planner は、変更が `docs/rules/` に届く unit(項目 4 の範囲が `docs/rules/` に届く unit)の brief を書くとき、この手順を行う(届かない unit の brief では行わない)。行うのは、その brief の最初の版を書くときの 1 回で、版を改めるときには行わない(その unit 自身の brief の round の指摘は、次にこの手順を行う brief が読む)。前にこの手順を行った brief とは、この手順を行った brief の中で、いちばん後に書いたものであり、「前に行ったあと」とは、その brief の行 `Started:` の時刻のあとである。planner は、自分が読める次の 2 つの指摘を、下の「台帳」の行と、まだ merge されていない先の unit の変更(planner の成果物の commit か、PR の差分)が足す行と比べる: (a) この手順を前に行ったあとに planner が答えを受け取った、brief の round の指摘。(b) この手順を前に行ったあとに merge された unit の PR の上の、reviewer-b の答えの comment(その unit の記録の round の `answer` の link が指す)。
1. 指摘がどの決まりにも覆われておらず、同じ種類の行も無ければ、行を足し、`first` にその指摘が出た unit の id を書く。
2. 同じ種類の行があり、`closed-by` が空で、指摘が出た unit が `first` の unit と違うなら、`second` にその unit の id を書く(すでに書いてあればそのまま)。`first` と同じ unit の指摘では、行を変えない。
3. 指摘を覆う決まりがすでにあれば(行の `closed-by` が書いてある場合を含む)、行は足さず、変えない。決まりはあって、守られなかったのである。覆う決まりとは、architecture か process か meta の文書の 1 行、または機械の検査である。principle だけが覆う指摘は、覆われていないと数える。
4. この手順を行うたびに、`second` があり `closed-by` が空の行が残っていないかを見る(まだ merge されていない先の brief の書き込みを当てたあとの台帳で見る)。残っている行は、いま書いている brief が `second` を書く行を除いて、いま書いている brief で閉じるか、strategist がその行を閉じる unit を決めていれば、planner がその unit を段 findings の報告に名指して進める。いま書いている brief で閉じるときは、その brief が、その種類を止める architecture か process か meta の文書の 1 行か、機械の検査を入れ、同じ PR で `closed-by` に場所を書く。閉じることを載せた brief が merge されずに無くなれば、行は残ったままなので、次にこの手順を行う brief が閉じる。
5. 足す行と、`second` と `closed-by` の書き込みは、この手順を行った brief の unit の変更に入れ(planner が作る成果物の commit に入れるか、brief が名指す)、その brief に従う PR が行う。この文書が「brief が足す行」「brief の書き込み」と言うのは、その brief の unit の変更が足す行と、行う書き込みのことである。

## 関連ドキュメント

- [development-flow.md](./development-flow.md) — 「review」から、この台帳を指す。指摘の原因の数え方は「framework: review の記録の file」の「round。」
- [playbook-ledger.md](./playbook-ledger.md) — playbook の台帳

## 詳細（任意）

### 台帳

列は 4 つで、順も名前も固定である。

- `finding`: 指摘の種類。何が欠けていたか、何が食い違っていたかを、1 つの文で書く。unit や file に固有の名前を書かない(次の unit で同じ種類だと分かる言葉で書く)。
- `first`: その種類が出た unit のうち、この台帳に最初に載せたものの id。
- `second`: 2 回目に出た unit の id。まだ無ければ空。
- `closed-by`: その種類を止める決まりの場所。architecture か process か meta の文書へのリンクと `の「{見出し}」`、または検査の名前(test の file の path か、検査の id)。まだ無ければ空。

| finding | first | second | closed-by |
|---|---|---|---|
| brief が、失敗したときや、意地悪な入力のときの動きを決めていない | S0-2b4a | S0-2b4b | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| brief が、変える文書やその形を、その文書の名前を挙げずに述べている文(種類を並べる見出しなど)を洗っていない | ST-38 |  |  |
| playbook が、別の playbook に頼むところで自分の条件を足し、頼む先の playbook と食い違う | ST-38 |  |  |
| brief の事実が、作業を始める時点の base で測られていない | ST-39 | ST-40 | [brief-writing.md](./standards/brief-writing.md) の「版と確定」 |
| brief が、決まりを述べている文のうちの一部だけを変え、残りの文と食い違う | ST-39 | ST-43 | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| brief が、git やほかの外の tool の振る舞いを、測らずに述べている | ST-40 | ST-41 | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| brief が、変える path を名指す、ほかの文書の決まりを読んでいない | ST-43 |  | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| brief が載せる test が、名指す事柄が壊れても失敗しない | ST-44 |  | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| PR の本文が、brief の完了の条件を確かめた command と、その出力を持たない | ST-39 | ST-40 | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| brief が載せる条件が、取得や実行の失敗と、該当するものが無いことを区別しない | ST-94 | S0-4b1 | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| brief が載せる条件が、終了コードだけを見るので、別の失敗でも通る | S0-1b-A | S0-1b-B | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| brief の項目 7 の command が、一覧の取得に失敗したときを、該当するものが無いときとは別の終了コードにしていない | ST-69 | ST-76 | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| brief の項目 10 が、ほかの項目が固定した条件と停止を、implementer の裁量からどこまで除くかを書いていない | ST-92 | ST-94 | [brief-writing.md](./standards/brief-writing.md) の「項目の書き方」 |
| review の依頼に添えた brief の sha256 が、公開した版の sha256 と一致しない | S0-4a | ST-112 |  |
| brief の項目どうしが食い違い、ある項目のとおりに作ると別の項目に反する | ST-111 | ST-114 | [brief-writing.md](./standards/brief-writing.md) の「軽い形」 |
| PR の本文が、変更の中身を、実際の差分と違うように述べている | S0-1b-A | S0-2d-1 | [development-flow.md](./development-flow.md) の「review」 |
| brief が載せる条件が、brief が implementer に任せた選び方のどれかで、正しい実装でも通らない | S0-2c-2a |  |  |
| brief が記録の置き場にした場所が、その記録が要る時点にまだ無い | ST-130 |  |  |
| brief が、関門が見る条件を、関門の code の振る舞いと違うように述べている | ST-192 |  |  |

### 台帳の決まり

- 同じ指摘を 2 回数えない。`second` を書くのは、`first` の unit とは別の unit で出た指摘だけであり、同じ答えを 2 回読んでも行は変わらない。まだ merge されていない先の brief が、同じ行を足すか書き直すなら、いま書く brief は、先の brief が書いたあとの行を元にして、自分の書き込み(`second`、`closed-by`)を載せる(その brief に従う PR は、先の brief の PR が merge されたあとの木に当てはめる)。先の brief が merge されずに無くなったら、次にこの手順を行うときに、その brief が読んだ指摘を読み直す。
- 1 行は 1 つの種類である。2 行が同じ種類を表さない。同じ種類かどうかは、`finding` の文が、その指摘にもそのまま当てはまるかで決める。
- `second` が書いてあって `closed-by` が空の行は、まだ作っていない決まりである。「全体の手順・流れ（概要）」の 4 のとおりに閉じる。
- `closed-by` を書いた行は、それが指す決まりがあるあいだ、消さない。planner は、変更が `docs/rules/` に届く unit の brief で、`docs/rules/` の文書か検査を無くす・移す・見出しや file 名を変えるとき、この台帳の `closed-by` がそれを指していないかを引く。指していれば、その brief に、行を消すこと(決まりを無くすとき)か、`closed-by` を書き直すこと(移すとき、名前を変えるとき)を載せ、同じ PR で行う。`docs/rules/` に届かない PR が、`closed-by` が指す検査を無くすか名前を変えたときは、次にこの手順を行う brief が行を直す。
- 載せるのは、planner が読んで、指摘として正しいと判断したものだけである。planner は、この手順を行うときに、「全体の手順・流れ（概要）」の 0 の(a)と(b)の指摘の全部について、この判断を済ませる。判断していない指摘を、次にこの手順を行うときへ送らない。reviewer が取り下げた指摘と、不採用にした指摘は載せない。
- reviewer-a が手元で読んだ round(`basis`・`diff`・`full`)の指摘は、答えが repository に残らないので、この台帳の進め方は読まない([known-gaps.md](../../../known-gaps.md))。
- この台帳を見る機械の検査は、まだ無い([known-gaps.md](../../../known-gaps.md))。
