---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0006, PRIN-0007]
decisions: [ADR-0022]
---

# playbook の台帳 — 事態から従う手順を引く唯一の入口

作業を始めるとき、どの playbook に従うかをこの台帳 1 枚から引く。**この file の path(`docs/rules/process/common/playbook-ledger.md`)は動かさない**([ADR-0022](../../decisions/common/ADR-0022-written-procedures.md) の D4)。

## 目的

- どの agent も、道具に依らず、同じ表から同じ playbook に着く([PRIN-0012](../../principles/common/PRIN-0012-follow-written-procedures.md))。
- まだ書かれていない手順を、`to-be-written` の行として見えるようにする。
- playbook の全数をここに集め、playbook の file と両方向に突き合わせる。

## 全体の手順・流れ（概要）

0. いまの事態を 1 つに決める(何をしようとしているか)。
1. 下の「台帳」の表で、`situation` がその事態の行を引く。
2. 行が `exists` なら、その playbook を読み、書かれたとおりに従う。読むのは framework の読み取りのコマンド `kaninabe playbook <名前>` である(product では `node kaninabe/bin/kaninabe.mjs playbook <名前>`。`<名前>` は file 名から `.md` を除いたもの。`note` は `--notes` を付けたときだけ出る)。コマンドが入るまでは、playbook の file の frontmatter を直接読む([known-gaps.md](../../../known-gaps.md) の 57)。
3. 行が `to-be-written` で `interim` が書いてあれば、playbook ができるまで、`interim` が指す文書の節に書かれたとおりに従う。
4. 行が `to-be-written` で `interim` が空なら、または行が無いなら、[no-procedure.md](./playbooks/no-procedure.md) に従って止まり、報告する。
5. PR の本文の `## Procedure` に、従った playbook(または行と `interim`)と、各段の結果を書く(形は [development-flow.md](./development-flow.md)「書かれた手順に従う」)。後の PR で入る関門の検査は、移行のあいだ、`## Procedure` の項目として 3 種類を受ける: `exists` の playbook、`interim` の出典を名指した `to-be-written` の行、no-procedure の記録(止まった事態と受けた判断)。`interim` の列が全部空になったら、受けるのは `exists` の行と no-procedure の記録だけである。

1 つの変更が複数の事態にまたがるときは、当たる行を全部引き、それぞれに従う。

## 関連ドキュメント

- [ADR-0022](../../decisions/common/ADR-0022-written-procedures.md) — この台帳と playbook の形を決めた記録
- [template_policy.md](../../meta/standards/template_policy.md) — playbook の形(「playbook の形」)
- [placement_policy.md](../../meta/standards/placement_policy.md) — playbook の根と、この台帳の置き場

## 詳細（任意）

### 台帳

列は 5 つで、順も名前も固定である。

- `situation`: 事態。1 行に 1 つ。
- `playbook`: `exists` の行では file へのリンク(この file からの相対)、`to-be-written` の行ではリポジトリの根からの path をコードの書式で書く。
- `status`: `exists` か `to-be-written`。
- `scope`: 1 行の範囲。
- `interim`: `to-be-written` の行にだけ書く。playbook ができるまで書かれたとおりに従う、いまある書かれた文書を指す。1 つの出典は、文書へのリンクと、節を指すときはそのあとに `の「{見出し}」` を続けたもの(あいだの空白は任意)で、ほかの文字を書かない。2 つ以上は `・` で区切る。この repository の作業にだけ当たる出典(この repository の `AGENTS.md` など)は、その旨を `scope` の列に書く。書かれた出典が無い行は空にする。product の release note のような、手順として書かれていない文書は出典にしない。

| situation | playbook | status | scope | interim |
|---|---|---|---|---|
| ドメイン仕様を足す・変える | [domain-spec-change.md](./specification/playbooks/domain-spec-change.md) | exists | 仕様の編集から verify・generate・意味の確認・判断の記録まで |  |
| システム全体を仕様化する(新規・全面改訂) | [system-spec-route.md](./specification/playbooks/system-spec-route.md) | exists | 構想からシミュレーション・案・決定・本採用まで |  |
| 仕様の DSL に書けない形に当たった | [dsl-extension-triage.md](./specification/playbooks/dsl-extension-triage.md) | exists | 迂回パターンとの突合・別の見方・2 実例・起票 |  |
| 仕様を人が review する | [human-review-guide.md](./specification/playbooks/human-review-guide.md) | exists | ハンドブックの読み方と判断の落とし先 |  |
| ドメイン操作を 1 つ足す | `docs/rules/process/backend/system/playbooks/add-operation.md` | to-be-written | いま skill の add-operation が持つ段を移す(action_spec・generate・RPC の migration・test・全検査) | [SKILL.md](../../../../.claude/skills/add-operation/SKILL.md) |
| 読み取り経路を 1 本足す | `docs/rules/process/backend/system/playbooks/add-query.md` | to-be-written | いま skill の add-query が持つ段を移す(query_spec・写像と配線・統合テスト・全検査) | [SKILL.md](../../../../.claude/skills/add-query/SKILL.md) |
| 画面を 1 枚足す | [add-screen.md](../frontend/system/playbooks/add-screen.md) | exists | 製品の木の画面だけ。足す前の確かめ・`screen_spec` と検査・generate・実装・画面テスト・`unexposed` の消し込み・全検査 |  |
| unit の list を決める | [plan-units.md](./playbooks/plan-units.md) | exists | この repository の作業だけ。unit の list と優先順位・台帳の行の選び方・既存のものの確認・PR の切り方と順・触る共通 file と after・planner への引き渡し・確定した brief の重なりの確認。gate が新しい plan の形を受け入れるまでは、行「PBI を切って SBI を進める」の SBI ごとに、この行の段(引き渡しと重なりの確認)も行う |  |
| 作業を計画する | [plan-work.md](./playbooks/plan-work.md) | exists | この repository の作業だけ(product の brief の形には、出典が無い)。strategist の報告を受けての brief の書き方・`dev` の先頭での確かめ・brief の round・implementer への引き渡し。PBI の brief と SBI の plan で進める作業は、行「PBI を切って SBI を進める」が持つ(gate が新しい形を受け入れるまで、unit の brief はこの行が持つ) |  |
| PBI を切って SBI を進める | [work-flow.md](./playbooks/work-flow.md) | exists | この repository の作業だけ。PBI の brief・SBI への分割・SBI の plan と plan review・実装・ポスト planning・PR・PBI の終わりの確認。新しい形の plan を `docs/handoffs/` に置く段は、gate が受け入れるまで(別の PR)は使えず、その間 unit の brief は行「作業を計画する」に従う。公開の安全の手順・merge の条件・reviewer の人数は、[push-and-merge.md](./standards/push-and-merge.md) と [development-flow.md](./development-flow.md) が先に効く |  |
| module かその中の unit を足す | [add-module.md](./playbooks/add-module.md) | exists | v3 の木での置き場の確認、表の宣言、約束と test、入口と実装、検査まで |  |
| 変更を実装する | `docs/rules/process/common/playbooks/implement-change.md` | to-be-written | 基準(仕様・test)を先に積んで記録し、生成物に手を触れずに generate で作り直し、検査を決まった順に回す。`AGENTS.md` はこの repository の作業だけ | [development-flow.md](./development-flow.md) の「仕様・test・実装の関係」・[AGENTS.md](../../../../AGENTS.md) の「守ること」 |
| review を頼み、指摘を裁く | [review.md](./playbooks/review.md) | exists | 結論を見せない依頼・変更の種類ごとの観点・指摘の仕分け・再 review・きつめの PR の攻撃の回(段 `attack`)・収束の記録。頼む先は、repository の根の `bindings.yaml` の、その unit の cast がその役に名指す actor(その unit の cast とは、その unit の brief の行 `Cast:` が名指し、PR の記録の file の `cast` が名指す cast である。記録の file ができる前は brief の行が決め、できたあとは 2 つが同じ cast を指さなければならない。行が無いこと、key が無いこと、`default` は、どれも同じ cast である。指していないあいだは、先の人に頼む前に決める指摘である。どちらも名指さないとき、また行も key も持たない repository では `default` である) |  |
| framework の PR を、記録の file を読む関門で review する | `docs/rules/process/common/playbooks/review-with-record.md` | to-be-written | この repository の PR だけ。基準の round・記録だけの commit・reviewer-a の round を手元で重ねる順・reviewer-b への最後の依頼・積み直し。review の playbook と食い違うところは、この行の出典に従う | [development-flow.md](./development-flow.md) の「framework: review の記録の file」 |
| PR を merge まで運ぶ | [pr-to-merge.md](./playbooks/pr-to-merge.md) | exists | この repository の作業だけ。push の前の関門・draft で作る・ready・proof の確認・squash で入れる(review の依頼の手順は、行「review を頼み、指摘を裁く」と、行「framework の PR を、記録の file を読む関門で review する」が持つ)。決まりは [push-and-merge.md](./standards/push-and-merge.md) が持つ |  |
| product の PR を merge まで運ぶ | `docs/rules/process/common/playbooks/pr-to-merge-product.md` | to-be-written | product の作業だけ。いまは出典の文書に書かれたとおりに従う | [development-flow.md](./development-flow.md) の「全体の手順・流れ（概要）」・[development-flow.md](./development-flow.md) の「merge の条件」 |
| pin を動かす(product が新しい版に追従する) | [move-pin.md](./playbooks/move-pin.md) | exists | pin の PR の形・意味を変えない書き直しの確認・生成し直し・追従の最小の修正 |  |
| release する | `docs/rules/process/common/playbooks/release.md` | to-be-written | release する commit を選び、関門を確かめて release の workflow を起動する。`interim` はこの repository の版(version を上げる PR と、tag の workflow が付ける tag)だけで、product の release には出典が無い | [development-flow.md](./development-flow.md) の「全体の手順・流れ（概要）」・[development-flow.md](./development-flow.md) の「2 種類のリポジトリ」 |
| 欠陥のある release の後始末をする | [defective-release-cleanup.md](./playbooks/defective-release-cleanup.md) | exists | 欠陥の範囲の特定・利用者への知らせ・直した版・すり抜けを捕まえる検査の追加 |  |
| 関門や CI が壊れている | [gate-broken.md](./playbooks/gate-broken.md) | exists | 関門の step が動かせず直す PR を含むすべての PR が赤になるときの持ち主の出口(ruleset のある repository では、review が済んだあと、持ち主の actor が dev の ruleset の bypass の list にいるときだけ、その bypass で merge し、PR に記録する。list が空か持ち主の actor がいないときは、止まって持ち主に報告する。ruleset の無い repository は development-flow.md の「基準の commit の記録」の「行き詰まったときの出口」に従う)と、base の branch の proof が赤のときの通し方(原因の commit を revert する PR か、赤の検査の名前を本文で名指して直す PR だけ)。どちらにも当たらない故障は止まって報告する |  |
| どの手順も覆わない・段が書かれたとおりに行えない | [no-procedure.md](./playbooks/no-procedure.md) | exists | 止まり、事態を書き出して報告し、判断を受ける |  |
| ルール文書を足す | [how-to-create-rules.md](../../meta/playbooks/how-to-create-rules.md) | exists | doc_type・配置・frontmatter・ID・参照・上位との整合 |  |
| ルール文書を直す | [rule-update.md](../../meta/playbooks/rule-update.md) | exists | 影響の分析・参照の整合・廃止の作法 |  |
| 書いたルール文書を評価する | [rule-evaluation.md](../../meta/playbooks/rule-evaluation.md) | exists | 書いた者とは別の者による、決まった観点と条件の判定 |  |
| ルール文書の作成と評価を繰り返す | [rule-generation-workflow.md](../../meta/playbooks/rule-generation-workflow.md) | exists | 決める・書く・評価するの段取り。評価は変更の review の中で頼む。docs/intake の元ネタを受ける段と仕分ける段を含む |  |

### 台帳の決まり

- **playbook の根**は、`docs/rules/` の下の `playbooks` という名の directory 全部である。根の直下の `.md` のうち、`README.md` と `template.md`・`template.*.md` を除いたものが playbook である。根の下の directory に `.md` を置かない。
- 根にある playbook は、どれも**ちょうど 1 行**に載る。`exists` の行は実在する playbook を指す。`to-be-written` の行は、まだ無い path を根の中に持ち、`scope` が空でない。`situation` も path も file 名(`.md` を除いた部分)も、2 行で重ならない。
- `situation` は、その playbook の frontmatter の `applies_when` のどれかと同じ文字列である(frontmatter の構造で書いた playbook について。この一致を見る検査 M13 は後の PR。構造に書き直す前の 4 本は対象外)。
- `interim` は `to-be-written` の行にだけ書く。リンクは実在する file を指し、`の「{見出し}」` を添えたら、その file にその見出しがある。
- `interim` は、playbook ができた行から 1 行ずつ消える(`exists` にする PR で消す)。1.0 の時点で `interim` の列は全部空である([ADR-0022](../../decisions/common/ADR-0022-written-procedures.md) の D7)。「関門や CI が壊れている」の行は playbook ができた行で、`interim` は空であり、覆う範囲は行の `scope` が言う。
- **食い違ったとき。** standard や規則の文書と `interim` の文書が食い違えば、standard や規則の文書が勝つ。同じ行の 2 つの `interim` が食い違う、または `interim` が規則と食い違ってその段を書かれたとおりに行えないときは、[no-procedure.md](./playbooks/no-procedure.md) に従う。
- playbook を書いたら、同じ PR で行を `to-be-written` から `exists` に変える。playbook を足す・消す・動かすときも、同じ PR で行を直す。
- この repository では、document の test(`tests/playbook-ledger/`)がこの決まりを見る。

### skill と道具ごとの補助

- 手順の正は playbook だけである。skill や、ある道具だけが読む指示の file は、playbook を指すだけで、段も条件も足さない。
- skill が playbook に無い段を持つときは、その段を playbook に書き、skill を playbook を指すだけに縮める。いまの 2 本(add-operation・add-query)は、上の表の `to-be-written` の行の `interim` として、この移しを待っている。
- この repository の入口は `AGENTS.md` の 1 つである。道具ごとの入口の file(`CLAUDE.md`)は `AGENTS.md` を指すだけで、節も決まりも持たない(document の test `tests/playbook-ledger/` が見る)。

### product の入口

- product は手順を書かない。product の `AGENTS.md` は入口だけで、pin した framework の台帳への固定の link 1 本と、その product に固有の事実を持つ。link はこの 1 行である(framework を folder `kaninabe/` として pin する形):

  ```text
  作業は [playbook の台帳](kaninabe/docs/rules/process/common/playbook-ledger.md) から従う手順を引き、書かれたとおりに従う。
  ```

- 道具ごとの入口の file(`CLAUDE.md` など)は `AGENTS.md` を指すだけにする。
- product に固有の足し書きは、`AGENTS.md` の節 `## Product` にだけ置く。足し書きは framework の手順を**狭める**ことだけができる: 止まる条件・確かめ・先に読むものを足してよい。段を消す・並べ替える、`done_when` を変えることはしない。足し書きが framework の手順と食い違えば、[no-procedure.md](./playbooks/no-procedure.md) に従う。
- 入口が link を持つことの検査(P16)は、まだ無い([known-gaps.md](../../../known-gaps.md) の 56)。
