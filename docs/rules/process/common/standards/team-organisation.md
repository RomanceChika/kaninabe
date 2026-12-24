---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0006, PRIN-0007]
decisions: [ADR-0023]
---

# チーム編成(組織図)— 役と責務と受け渡し

作業を担う役と、役ごとの責務と、役のあいだの受け渡しを定める。どの model・service がどの役を担うかは、ここでは定めない。

## 目的・スコープ

- **目的:** 計画・実装・review を担う役の責務と受け渡しを 1 か所に持ち、ほかの文書が役の定義を写さずに指すようにする(出典は 1 つ。[PRIN-0007](../../../principles/common/PRIN-0007-single-source-of-truth.md))。チーム編成は、担い手が人でも agent でも、どの model でも同じに成り立つ決まりである。担い手を変えても、この文書は変えない。
- **スコープ:** この repository の作業の役。役の一覧は slot の台帳([slot-ledger.md](../slot-ledger.md))の `kind` が `role` の行と同じである。対象外: 担い手の結び方(`bindings.yaml`。slot の台帳が持つ)、手順(playbook が持つ)、review の頼み方と記録の形([development-flow.md](../development-flow.md)の「review」と「framework: review の記録の file」)。

## ルール

### 役

| 役 | 担うこと | 決めてよいこと | 決めずに渡すこと |
|---|---|---|---|
| owner | repository の持ち主。持ち主だけが出せる判断と承認を出す | 持ち主だけが出せる判断と承認 | — |
| strategist | unit の list と優先順位、goal に関わる決まりを決め、unit ごとに goal・kind・順(`needs` と `after`)・しないこと・cast を決める。設計を固め、brief の確定時に目的からのずれと範囲の重なりを確かめる。[feedback-loop.md](./feedback-loop.md) の「原因の報告とやり直し」に従い原因を調べ、owner に報告する | unit の切り方、cast、brief の項目 1・6・11・行 `Cast:`・行 `Kind:`・項目 2 の `needs:`(軽い形では Goal・行 `Cast:`・行 `Kind:`・行 `Needs:`) | owner だけが出せる判断は owner へ |
| planner | 1 つの unit の brief を書き、brief の round を頼む。文書と規約を作る unit では、成果物(test を先に書く commit を含む)を commit として作る。commit を書いてよいが、push しない | brief のほかの項目の書き方、成果物の中身 | strategist が決めたことを変えたいとき、unit の切り方が合わないときは、変えずに止まって strategist へ |
| implementer | brief の goal を、brief が与える範囲の中で満たす。planner の commit を変えずに push と PR で運び、変更を書き、review を頼み、指摘を裁き、記録を書く | brief の項目 10 に載る事柄(軽い形では、Goal と Scope を変えずに決められる事柄)。決めたことは PR の本文に書く | 穴に当たったら、埋めずに止まる(穴の定義と止まり方は [brief-writing.md](./brief-writing.md) の「brief の位置づけ」が、軽い形の育て方は同じ文書の「軽い形」が持つ) |
| reviewer-a・reviewer-b | brief と変更を、brief に照らして読み、直すもの(指摘)・確認質問・気づきか「指摘なし」を答える(種類は [development-flow.md](../development-flow.md) の「review」)。書き込まない | 指摘の重さと、指摘の根拠 | 直すこと(implementer か planner が直す) |

- 役の責務は、役を担う model に依らず同じである。
- reviewer の 2 つの役を別々に宣言することは [slot-ledger.md](../slot-ledger.md) が、両方が答えるまで merge しないことは [development-flow.md](../development-flow.md) の「review」が持つ。

### 受け渡し

渡すものの全部の項目は、右の列の手順が持つ。ここは何を何の形で渡すかの要点である。

| 渡す側 → 受ける側 | 渡すもの | 渡す先の手順 |
|---|---|---|
| owner → strategist | goal と、持ち主だけが出せる判断の答え | — |
| strategist → planner | unit の list の行(`needs`・`after` を含む)、設計の根拠、引いた行、探した command、PR の切り方と順 | [playbook の台帳](../playbook-ledger.md)の「unit の list を決める」の行の段 `hand-over` |
| planner → reviewer(brief の round) | brief の版と sha256、base の commit、何を確かめてほしいか | [playbook の台帳](../playbook-ledger.md)の「作業を計画する」の行の段 `rounds` |
| planner → strategist | 原因の調査の依頼、読み手の答えと round の記録 | [feedback-loop.md](./feedback-loop.md) の「原因の報告とやり直し」 |
| strategist → owner | 原因と対処の報告 | [feedback-loop.md](./feedback-loop.md) の「原因の報告とやり直し」 |
| strategist → 台帳を書く人 | 原因の報告のうち放棄した系列ごとの 3 項目 | [feedback-loop.md](./feedback-loop.md) の「原因の報告とやり直し」 |
| strategist → planner | 調査の結果 | [feedback-loop.md](./feedback-loop.md) の「原因の報告とやり直し」 |
| 放棄した系列の planner → 新しい planner の thread | 教訓だけ | [feedback-loop.md](./feedback-loop.md) の「原因の報告とやり直し」 |
| planner → strategist | 確定した brief(目的からのずれと範囲の重なりの確認) | — |
| strategist → planner | ずれの確認の答え | — |
| strategist → planner | 重なりと先後の報告 | [playbook の台帳](../playbook-ledger.md)の「unit の list を決める」の行の段 `overlap` |
| planner → implementer | 確定した brief、あれば planner が作った成果物の commit、版の sha256、引き渡す系列の brief の round の全部、重なりと先後の報告 | [playbook の台帳](../playbook-ledger.md)の「作業を計画する」の行の段 `hand-over` |
| implementer → reviewer(PR の review) | 同じ review された点、差分、何を確かめてほしいか。渡すものと渡さないもの、頼む順、head の扱いは [development-flow.md](../development-flow.md) の「review」と「framework: review の記録の file」が持つ | [playbook の台帳](../playbook-ledger.md)の「review を頼み、指摘を裁く」の行 |
| reviewer → 頼んだ役 | 指摘(【重大】【普通】、根拠、壊れる入力か手順)・確認質問・気づき(【細かい】)か「指摘なし」 | [playbook の台帳](../playbook-ledger.md)の「review を頼み、指摘を裁く」の行 |
| implementer → planner | 穴に当たったときの止まりの報告 | [brief-writing.md](./brief-writing.md) の「brief の位置づけ」 |
| implementer・planner → 作業を頼んだ者 | 手順が覆わないとき、段が行えないときの止まりの報告。報告先は台帳の行の手順が決める | [playbook の台帳](../playbook-ledger.md)の「どの手順も覆わない・段が書かれたとおりに行えない」の行 |

### 独立

- reviewer は、頼む側の結論を見ずに読む。何を渡し、何を渡さないか、頼む順と、並行に頼むかどうかは、[development-flow.md](../development-flow.md) の「review」と「framework: review の記録の file」が持つ。
- 書き手(planner・implementer)と読み手(reviewer-a・reviewer-b)は別の session で別の役を担う。成果物と依頼の内容は渡す。書き手の session の記憶や結論は渡さない。session に別の名を付けただけでは独立に読んだことにならない。両 reviewer は互いの答えを見ずに、目指す結果に合わせて判断を曲げていないかをそれぞれ確かめる。
- 公開確認の読み手は新しい役に数えない。独立に求めるのは、書き手(implementer)と別の session で読むことと、書き手の文脈や結論を引き継がないことと、実際に push する差分と commit message を読み、その範囲に対して公開してよいかを答えたことの 3 つだけで、CLI で起動したか・別 model かは求めない。**セルフレビューは不可**である。書き手とは別のサブエージェントまたは別セッションに、実装者の会話・判断・レビュー案を渡さず、要件と実際に push する差分・commit message だけを渡して、独立に公開可否を判断させる。範囲が変われば読み直し、実際の担当・経路・対象の範囲を記録に残す([push-and-merge.md](./push-and-merge.md))。
- brief の書き手と読み手には、能力の近い者を選ぶことを望む。
- 同じ actor が書き手と読み手を兼ねても、両 reviewer を兼ねてもよい。service や model を分けること自体は目的ではない。独立について機械で見るのは、slot の台帳の C3・C7 が求める 4 つの役の別々の宣言までである。頼む側は、両 reviewer と公開確認の読み手について、書き手と別の session で読み、書き手の文脈や結論を引き継がなかったことを確かめる。

### 設計と merge の順

- strategist は初版の前に設計と予想できる判断を固め、ADR か owner の説明で根拠をたどれるようにする。review で新たな設計判断が要ると分かったら、planner は brief の作業を止め、strategist に設計を戻す。
- strategist は初版の前に、ほかの unit の merge によって成り立つ前提と先後を unit の list の行に書く。共通の file は箇所まで記す。行や項目の番号、節が違っても同じ file を触る組には順を付ける。
- 後の unit の行に、base を測る前に `dev` に入っている必要がある unit の id を `needs` に書く。brief は並行に書けて merge だけ先になる unit の id はすべて `after` に書く。`needs` の相手は `after` に重ねない。共通の file と両欄は、それぞれ該当が無ければ `none` とする。両欄を合わせた順に輪を作らない。

### 引き渡し前の重なりの確認

- strategist は確定した brief の項目 4 の範囲を、まだ `dev` に入っていないほかの確定した brief 全部と比べる。別の list と implementer に渡した unit も含む。範囲は `named` と、`may change` から `must not change` を除いた部分である。両方の範囲に入りうる path があれば重なりである。両方の `may change` の directory や glob に該当しうる新しい file も含む。
- 確定の順が逆でも、初版の前に行に書いた順を守る。食い違いは報告し、順を入れ替えたり、確認を繰り返したりしない。
- この確認で初めて重なりが分かり、どちらの行にも順が無い組だけ、strategist が一度だけ順を決める。すでに渡した unit を先にし、後の unit の行に順を記す。implementer に渡す前に両方の planner に知らせる。

### 並行と 1 unit 1 planner

- 1 つの unit で同時に brief を書く planner の thread(session を含む)は 1 つだけである。交代は [feedback-loop.md](./feedback-loop.md) の「原因の報告とやり直し」に従う。
- 並行して brief を書く planner の thread の数には上限がある。上限の値は下の「現在の値」が持つ。

### 現在の値

owner が変えてよい値である。値を書くのはこの節だけで、ほかの文書は数を書かず、この節を指す。

- 並行して brief を書く planner の thread の数の上限: 3。
- 見張る場所: 並行の数そのものを数える道具は無い。strategist が `node tools/metrics/src/cli.ts` の unit ごとの数字(brief の版の数と所要時間。[feedback-loop.md](./feedback-loop.md))と毎日の振り返りで、並行の影響(版の数と所要時間の悪化)を見る。

### 目的からのずれの確認

- strategist は、brief が確定したとき(implementer に渡す前)に、brief の項目 1(Goal)と項目 4(Scope)だけを読み、unit の list の goal としないことに照らして、目的からずれていないことを確かめる。
- ほかの項目は読まない。事実と条件の正しさは planner と reviewer の責務である。この確認は、手順の段としては、まだ playbook に書かれていない([known-gaps.md](../../../../known-gaps.md) が持つ)。
- ずれがあれば、planner に戻す。

### 担い手の割り当て

- planner・implementer・reviewer-a・reviewer-b の 4 つの役をどの actor が担うかは、`bindings.yaml` の cast の block か、unit ごとの役ごとの名指し(記録の `cast` と brief の行 `Cast:` に書く 1 つの文字列 `planner=<actor>,implementer=<actor>,reviewer-a=<actor>,reviewer-b=<actor>`。形と条件は [slot の台帳](../slot-ledger.md))が持つ。名指しは cast の block を足さず、`active` の cast と同じ条件を満たさなければ通らない。owner と strategist は cast の外で、それぞれの役の block が持つ。この文書は、model・service の名前を書かない。
- cast が覆う 4 つの役には、どの model も、cast の条件(slot の台帳の C 群と、`tools/gate/src/casts.ts` の cast の検査)を満たせば結べる。model を足すのは `bindings.yaml` に actor・service を足す変更(cast の block を足すこともある)で、この文書は変えない。役ごとの名指しの検査は、`tools/gate/src/casts.ts` が持つ。
- 役ごとの配分は cast の選び方であり、役の責務を変えない。cast も役ごとの名指しも、1 つの役に担い手を 1 つだけ結ぶので、1 つの unit の途中で役の担い手を切り替えること(たとえば brief の最初の版と最後の review だけを別の担い手にすること)は表せない。表すには `bindings.yaml` の形を変える unit が要り、この文書の責務は変わらない。
- 変わりにくいもの(役、責務、受け渡し、独立)はこの文書が持ち、変わりやすいもの(誰が担うか、並行の数)は `bindings.yaml` とこの文書の「現在の値」が持つ。

## 検証方法

- 機械で見られるもの: 役の一覧がこの文書と slot の台帳で一致すること、この文書が `bindings.yaml` の model・service・app・`guard_read_model` の値と block 名 `actor-<名前>` の名前の語を(大文字小文字を問わず)書かないこと(document の test。語の一覧は、それらの値(引用符の有無を問わない)と block 名の名前から作り、`-` と `.` で分けた片は 4 文字以上の英字だけを加える。それより短い片、自由文の `name:` の語、提供元の名前の言い換えを見るのは review だけである)。cast の条件は slot の台帳の C 群(`tests/slot-ledger/`)と `tools/gate` の cast の検査が見る。
- 機械で見られないもの: 両 reviewer と公開確認の読み手について、頼む側が「独立」の点(別の session であることと、書き手の結論を引き継がないこと。公開確認の読み手はさらに、実際に push する範囲を読んで答えたこと)を確かめる。model 名や hook の記録からは判定できない。両 reviewer が互いの答えを見ずに読むこと、並行の数の守り、能力の近さ、目的からのずれ。決まりで守り、review で読む。設計の根拠、list の各行と項目 4、planner への報告も照らす。

## 関連ドキュメント

- [slot-ledger.md](../slot-ledger.md) — 役の slot と、`bindings.yaml` に結ぶ値
- [ADR-0023](../../../decisions/common/ADR-0023-slots-and-bindings.md) — 役と値を slot に結ぶ決定
- [brief-writing.md](./brief-writing.md) — brief の項目と確定の条件
- [feedback-loop.md](./feedback-loop.md) — unit ごとの数字
- [development-flow.md](../development-flow.md) — review の頼み方と記録
- [playbook-ledger.md](../playbook-ledger.md) — 手順の台帳
