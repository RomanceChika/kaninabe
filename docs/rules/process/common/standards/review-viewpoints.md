---
doc_type: process
scope: common
norms: [PRIN-0002, PRIN-0005, PRIN-0007, PRIN-0012, PRIN-0013, ARCH-0002, ARCH-0003, ARCH-SP-0002, ARCH-SP-BE-0001]
---

# review の観点

変更の種類から、差分を照らす規範を引く。

## 目的・スコープ

- **目的:** 同じ決まりを review 用に書き直すと、元の決まりが変わったときに判定が分かれる。適合するかどうかは参照先の決まりで判定する。
- **スコープ:** framework と product の review。役と受け渡しは [team-organisation.md](./team-organisation.md) の適用範囲に従う。依頼、順序、再 review の範囲と記録は [development-flow.md](../development-flow.md) が持つ。この repository では「framework: review の記録の file」の優先がそのまま効く。

## ルール

表の先頭 2 行で、変更するものに応じて照らす層を選ぶ。差分が `docs/rules/architecture/**` または `docs/rules/principles/**` に触れるか、ARCH または PRIN の文書を新設・削除するか、その文書自身の id を振り直す場合は「architecture 自体を拡張する変更」とする。それ以外は「通常の変更」とする。たとえば、process の文書の `norms:` に既存の id への参照を足すだけなら「通常の変更」である。

文書を足す・直す・評価するときに読む範囲は [reference_policy.md](../../../meta/standards/reference_policy.md) の「上位の層を確かめる範囲」に従い、表の例に絞らない。再 review の範囲と「proof の直し」の限定を守り、その範囲で該当する行をすべて使う。unit の brief がある作業では、「brief の goal と範囲に照らす」の行を、ほかの行より先に使う。違反を指摘するときは、違反した規範の id を示す。id が無い規約では file と該当箇所を示す。[AGENTS.md](../../../../../AGENTS.md) の「Review guidelines」に従い、命名・言い回し・読みやすさなどで規範に定めがなく、好みの範囲にとどまる点は、違反とはせず【細かい】提案として挙げてよい。壊れる場合を見つけたら、該当する規範がなくても、実際の影響に応じた重さを付けて指摘する。

| 変更の種類 | 適合を確かめる規範と、差分のどこを照らすか |
|---|---|
| 通常の変更 | [architecture](../../../architecture/README.md) の該当する ARCH と [process](../../README.md) の該当する standard。たとえば仕組みの出典は [ARCH-0002](../../../architecture/system/common/ARCH-0002-sources-of-the-framework.md)、module の配置と入口は ARCH-0003 と [module-structure.md](./module-structure.md) |
| architecture 自体を拡張する変更 | [principles](../../../principles/common/README.md) をすべて読み、拡張する定義が該当する PRIN に従うかを判定する。たとえば構造の一貫性は PRIN-0002、責務の境界と依存の向きは PRIN-0005、定義の出典は PRIN-0007 |
| brief の goal と範囲に照らす | unit の brief がある作業で、ほかの観点より先に見る。[brief-writing.md](./brief-writing.md) の「形」と「項目の書き方」に照らす。`brief` の round では、目的と範囲の過不足を見る(項目 1 の goal が外から確かめられる文か、項目 4 の範囲が goal に足りて余らないか、brief が手順や file の中身を運んでいないか、項目 8 の条件が条件の型と量に合うか。軽い形の brief の round で直すものにできるのは、brief-writing.md の「軽い形」が挙げるものに限る)。`full` と `intent` の round では、変更が brief の goal と範囲に合うことを見る(差分が項目 1 の文を満たし、項目 4 に収まり、項目 11 の外へ出ていないか。軽い形では Goal の「しないこと」の項の外へ出ていないか)。`from` のある版(確定の前に改めた版。新形と旧形の確定した brief は実装のあいだ変えない)では、直したところが説明だけかを、reviewer-a は `full` の round で、reviewer-b は `intent` の round で、最後の brief と issue か PR にある各版を読み、版ごとに確かめる(関門が持つのは版の sha256 だけで、文の違いは見ない) |
| 決まりを変える変更の適用先 | 決まりを変える変更(規約・原則・手順の文を足す、変える、削る)で、適用先(決まりが当たる unit・brief・文書と、その開始の時期)、担当(揃えるのはだれか)、停止時の行動(止まる先)が、brief の項目 1・4・8・12 のあいだで食い違わずに書かれ、その決まりを述べるほかの文が同じ変更で揃っているかを照合する([brief-writing.md](./brief-writing.md) の「項目の書き方」)。項目どうしが食い違うときは、止まって planner に報告されているかを見る。`given` を書かない unit の成果物は、項目 1 の goal と項目 8 の条件に照らし、test の期待が条件から導かれ、実装の形を縛っていないかを見る。ST-86 の merge から適用開始までに初版を書いた新形の brief の `given`(機械は指摘しない)は、brief-writing.md の「項目 3 の `given:`」の制限に当たるかをここで見る |
| 仕様と test | ドメイン仕様の構成は ARCH-SP-0002、backend 仕様の構成は ARCH-SP-BE-0001、内容は該当する書き方の規約(ドメインは [domain-spec-writing.md](../specification/standards/domain-spec-writing.md)、操作は [action-spec-writing.md](../../backend/specification/standards/action-spec-writing.md))。矛盾、場合分けの抜け、権限を照らす。仕様の PR では test case が誤った実装を通さないか、test の PR ではその仕様を実際に確かめるかを「仕様・test・実装の関係」で判定する |
| 検査器・生成器 | 入力が検査をすり抜ける場合を、その検査や生成の根拠の規約に照らす。仕組みの test は [test-structure.md](./test-structure.md)、仕様の道具の対象範囲では [scripts-code-quality.md](../tooling/standards/scripts-code-quality.md) |
| SQL・権限・RLS | 穴がないかを見る。たとえば、権限は該当するアクセス規則と [enforcement-matrix.md](../../backend/system/standards/conventions/enforcement/enforcement-matrix.md) の執行点に、書き込む RPC の行ロックと楽観的並行制御は [ARCH-SP-BE-0001](../../../architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md) と [server-actions.md](../../backend/system/standards/conventions/server-actions.md) の該当する操作の決まりに照らす |
| CI・開発の流れ・基準の path の一覧・走査から外す一覧 | 必要な検査を飛ばせる経路を [development-flow.md](../development-flow.md) の「検査の段」「merge の条件」「基準の commit の記録」「security」と、この repository では [push-and-merge.md](./push-and-merge.md) に照らす |
| `.github/**` | 両 repository で、上の検査を飛ばせる経路に加え、権限(`permissions` と書き込みをする step)を「何から守るか」と「特権の event の workflow と、持ち主の設定」に照らす |
| AI tool の設定など、この repository の `tools/gate/ai-tool-config.tsv` に当たる変更 | [ai-tool-config.md](./ai-tool-config.md) の「list」「review」に従って code として読む。同じ PR で glob を足すか変える場合も同規約に従う |
| product の差分 | 「優先の順と、file の種類」と下の「product の差分」に従う |
| framework の snapshot | 「framework: 規約と test が先、code があと」と下の「framework の snapshot」に従う |
| pin の移動 | 生成物の差分の意味を「pin の PR は別の種類である」の許す変更に照らす |
| 基準の改訂 | 「基準の commit の記録」の「記録のあとで基準を直すとき」に照らし、実装に合わせて基準を動かしていないかを見る(機械では見分けられない。known gaps に書く) |
| 手書きの実装 | 「test が仕様と矛盾して見えたとき」の停止・報告の決まりに照らし、test を通すためだけの抜け道が無いかを見る。仕様と規約が求める注入との区別も同じ箇所に従う |
| 順序のある値と比べる条件 | 「順序のある値と比べる条件」と下の「境界」に従う |
| ガードの比較演算子の変異 | [guarantee-spec-writing.md](../../backend/specification/standards/guarantee-spec-writing.md) の「変異の目録」に照らし、比較の反転を検査が捕るかを見る。境界の行と式の照合は domain-spec-writing.md の V27 に従う |
| 手順の宣言 | 「書かれた手順に従う」と [playbook の台帳](../playbook-ledger.md) に照らす。変更の種類と playbook、差分と `## Procedure` の結果が合うか、各段を本当に行ったか、`note` に規範が入っていないかを見る。最後の 2 つは機械で見ない |
| 指摘の仕分け | 下の「指摘の仕分け」と「review」の収束の決まりに照らす。同じ種類の指摘の扱いは [指摘の台帳](../finding-ledger.md) に従う |
| proof の直し | 「CI が赤で直したとき」の再 review に限り、その直しが該当する規範に照らして正しいかだけを見る |

表で文書名を省いた節と項目は、下の見出しを指すものを除き、[development-flow.md](../development-flow.md) のものを指す。ほかの規範にまだない読み方は、その規範ができたら参照に替える。

### product の差分

仕様、手で書いた test、手書きの実装の差分を読む。生成物は、仕様の変更が意図した範囲に効いているかを差分で見る。正しさは framework の test と今の仕様との一致の検査が保証するので、生成物を 1 行ずつ読まない。

### framework の snapshot

題材から書き出される結果は、変更が product に何を起こすかを示す。差分を 1 件ずつ読み、規約の文と test で説明できない差分を指摘とする。

### 境界

- 「順序のある値と比べる条件」に当たる条件に触れる PR だけで見る。仕様の PR では、各境界の 1 つ手前、ちょうど、1 つ先について、届く値の test case が仕様にあるかを見て、届かない値は reviewer がその理由を確かめる。入力の検査か DB の制約で止まる場合は、その決まりの別の test case が仕様にあるかも見る。test の PR では、それぞれを確かめる test を見る。境界から離れた値だけでは `>` と `>=` の取り違えを見逃す([testing/unit.md](../../backend/system/standards/conventions/testing/unit.md) の境界値の決まりと同じ考えである)。
- ガードとアクセス規則の `when` は、式から独立に書く `boundaries` の例と判定を domain-spec-writing.md の「順序のある比較の境界の行」に照らす。行と式の一致だけでは test の実行を確かめられない。計画で走る操作のガードの integration と、`computes` の `examples` は「順序のある値と比べる条件」の書き分けに従う([known-gaps.md](../../../../known-gaps.md) の 45)。

### 指摘の仕分け

指摘ごとに根拠を確かめ、採用、不採用とその根拠、別件としての起票のどれに当たるかを判定する。重さと根拠の受け渡しは team-organisation.md に従う。

### implementer の自己 review

**採用済み・規範未整備。** 出典は repository の外で持ち主が決めた自己 review の方針である。変更する folder に `REVIEW.md` がある場合に、implementer が自己 review でその folder の観点を該当する規範に照らすという方針である。

## 検証方法

review で、依頼と差分に当たる行を突き合わせ、指摘の根拠が参照先の決まりに合うかを読む。節の構成、表の先頭 2 行と選び方の文、名指しされた行と節、採用済みの観点の行と参照先の一部、AI tool の設定の参照、相対 link と入口は `node --test tests/rule-hierarchy/review-viewpoints.test.mjs` で確かめる。規範の選び方や判定の中身はこの test では確かめない。

## 関連ドキュメント

- [brief-writing.md](./brief-writing.md) — brief の形と、条件の型と量
- [team-organisation.md](./team-organisation.md) — 役の責務と独立
- [development-flow.md](../development-flow.md) — review の手順と記録
