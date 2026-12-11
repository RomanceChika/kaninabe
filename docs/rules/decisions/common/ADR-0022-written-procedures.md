---
doc_type: decision
scope: common
id: ADR-0022
status: accepted
targets: [development_process, documentation_structure]
date: 2026-12-04
norms: [PRIN-0004, PRIN-0006, PRIN-0007, PRIN-0012, ADR-0005]
---

# ADR-0022: 作業は書かれた playbook に従う — 入口は位置の動かない台帳 1 枚

## Status

accepted (2026-12-04)

設計の PR の merge が採択である。review が収束しないうちは merge しない([development-flow.md](../../process/common/development-flow.md)「設計の PR を先に分ける場合」)。

---

## Context

### 背景

この仕組みを使う product のリポジトリでは、計画・実装・review の大半を AI の agent が行う。いま、その進め方の多くは agent の判断に任されている。

- 手順が書かれている作業は、仕様を書く 4 本(ドメイン仕様の変更・システム全体の仕様化・DSL の拡張の判定・人間の review)と、ルール文書を書く手順だけである。
- 操作・読み取り・画面を足す段取りは、ある道具だけが読む skill の file(`.claude/skills/*/SKILL.md`)の中にあり、ほかの道具からは手順として見えない。skill は「索引であり正典ではない」と宣言しているが、実際には、どの playbook にも無い段を持っている。
- 計画の立て方、実装の進め方、review の頼み方と指摘の裁き方、merge、pin の移動、release、関門が壊れたときの扱いは、[development-flow.md](../../process/common/development-flow.md) と各所の決まりに散っていて、「この事態ならこの手順」と引ける表が無い。
- 手順が覆わない事態に当たった agent は、書かれていない部分を自分で埋めて進む。埋めた段取りは誰も review していない。

持ち主の決定(2026-12-04): AI が作業するので、product のリポジトリは、framework の**書かれた手順**で計画・実装・review を行い、agent 自身の判断では行わない。手順は道具に依らない形で書く(ほかの実装の agent、手元で動く model を含め、後から増える)。どの agent も、道具が何であれ、書かれたとおりに従う。手順を書くことは必須である。

### 前提条件

- product は framework を folder(`kaninabe/`)として pin する([bin/kaninabe.mjs](../../../../bin/kaninabe.mjs))。framework の file は、product からは `kaninabe/` の下の同じ相対 path で見える。
- 文書の入口は README 1 つ([ADR-0005](./ADR-0005-single-entry-point.md))。道具ごとの入口の file(`AGENTS.md`・`CLAUDE.md` など)は、道具が最初に読む場所として外から決まっている。
- この repository には、全数を持つ台帳を両方向に突き合わせる形が既にある(カタログと実装、拡張候補と警告)。
- 手順に従ったかどうか(各段を書かれた順に行ったか)は、機械では見られない。見られるのは、記録の有無と、記録と変更の食い違いまでである。

---

## Decision

### 決定内容

**D1 原則。** [PRIN-0012](../../principles/common/PRIN-0012-follow-written-procedures.md) を置く: 作業は書かれた手順に従う。手順が覆わない事態や、書かれたとおりに行えない段に当たったら、止まって報告する。手順は、手順を変える変更で変え、外れて進むことでは変えない。縛るのは、framework を pin する product のリポジトリでの作業と、この repository 自身での作業である。

**D2 手順の正は playbook だけ。** 手順(何を、どの順で、何をもって終えるか)は playbook にだけ書く。skill や、ある道具だけが読む指示の file は、**playbook を指すだけ**で、規範を足さない。skill が playbook に無い段を持つときは、その段を playbook に書き、skill を playbook を指すだけに縮める。いまの 3 本の skill(add-operation・add-query・add-screen)はこの移しの待ちであり、台帳の `to-be-written` の行の `interim` として載る(D7。この PR では移さない)。

**D3 playbook の中身は frontmatter の構造で持つ。** どの playbook も同じ 6 つを持つ: 目的(`purpose`)、いつ使うか(`applies_when`)、先に読むもの(`read_first`)、番号の順の段(`steps`。各段に `do` と、外から確かめられる**完了の条件** `done_when` — 実行するコマンドとその期待の結果、または名指せる成果物。任意で `stop_if`)、止まる条件(`stop_conditions`)、PR に書くこと(`record_in_pr`)。key と値の形の正は [frontmatter_policy.md](../../meta/standards/frontmatter_policy.md) の「playbook 専用」である。

- 自由文を書けるのは `note`(全体と各段)だけである。ほかの key は規範で、機械が `note` を読み分けて飛ばせる。
- 規範の key に道具の名前を書かない(道具は例として `note` にだけ出す)。
- playbook の file は frontmatter と題の行だけを持つ。**人が読む文は、frontmatter から別の置き場(ハンドブックの側)へ生成する。** playbook の file には書き戻さない。agent が直接開いても小さいままにするためである。
- **agent は playbook を、framework の 1 つのコマンドで読む**: `kaninabe playbook <名前>`(product では `node kaninabe/bin/kaninabe.mjs playbook <名前>`。`<名前>` は file 名から `.md` を除いたもの)。返すのは要る key だけで、`note` は `--notes` を付けたときだけ返す。コマンドが入るまでは、playbook の file の frontmatter を直接読む。
- 理由は 2 つある。(1) **token の量**: 毎回読む手順から、説明の文と飾りを外せる。手順の文書は作業のたびに読まれるので、ここが効く。(2) **中身を機械で確かめられる**: 「`done_when` の無い段」「必須の欠け」を検査の error にでき、台帳の `situation` と `applies_when` の一致も見られる。節の見出しを数えるだけの M5 では、段に完了の条件があるかまでは見られない。
- **対象は playbook だけである。** standards・原則・決定などのルール文書は、いまの形のままにする。token の効き目は、まず playbook で測る(コマンドが入ったあと、同じ作業で読む量を、構造の playbook と節の文書で比べる)。測った結果を見てから、ほかの文書へ広げるかを別の決定にする。
- 後の PR で入るもの: 読み取りのコマンド、人が読む文の生成器、検査 M13(frontmatter の形・`done_when` の無い段・必須の欠け)と、台帳の検査の product への持ち出しが要るかの判断。いまの 8 本の playbook と 3 本の skill は、この形への書き直しを待つ([known-gaps.md](../../../known-gaps.md) の 55・57)。

**D4 入口は台帳 1 枚。位置は動かさない。** `situation` → `playbook` → `status` の表を、framework の中の決まった 1 つの path に置く: **`docs/rules/process/common/playbook-ledger.md`**。

- **この path は動かさない。** product の入口の file はこの path を framework の pin の下で名指す(`kaninabe/docs/rules/process/common/playbook-ledger.md`)。path が動けば、すべての product の入口が、気づかれないまま行き先を失う。文書の木を組み替えるときも、この file はこの path に残す。中身はいくら変わってもよい。
- 置き場を process の層の common にしたのは、台帳が「どの手順に従うか」を決める手順の入口であり、scope に閉じないからである。新しい doc_type は作らない(doc_type は検証器が分岐に使うものだけが持つ。[doc_types.md](../../meta/standards/doc_types.md) の打ち切り規則)。
- 行は、事態 1 つにつき 1 行で、列は `situation` / `playbook` / `status`(`exists` / `to-be-written`)/ `scope` / `interim` の 5 つである。`to-be-written` の行は 1 行の `scope` と、あれば `interim`(D7)を持つ。
- **台帳は両方向に突き合わせる**: playbook の根(`docs/rules/` の下の `playbooks` という名の directory)にある playbook の file は、どれもちょうど 1 行に載る。`exists` の行は実在する playbook を指し、`to-be-written` の行は、まだ無い path と範囲を持つ。事態も path も file 名も重ならない。この repository では document の test(`tests/playbook-ledger/`)がこれを見る。
- 「どの手順も覆わない」事態の playbook([no-procedure.md](../../process/common/playbooks/no-procedure.md)。止まって報告する)を、この PR で書く。台帳を引いても行が無いときの行き先がこれである。

**D5 product の入口は、台帳への固定の link 1 本。** framework は入口の file を生成も書き換えもしない。

- product の `AGENTS.md` は入口だけである: pin した framework の台帳への固定の link 1 本と、その product に固有の事実(どこに何があるか、持ち主に任された範囲)。手順を書かない。
- 道具ごとの入口の file(`CLAUDE.md` など)は `AGENTS.md` を指すだけにする。どの種類の agent も同じ台帳に着く。
- path が動かないので、台帳の中身がどう変わっても、入口は古くならない。生成と鮮度の検査は要らない。
- product は自分の手順を書かない。product に固有の足し書きは、`AGENTS.md` の節 `## Product` にだけ置き、framework の手順を**狭めることだけ**ができる。狭めるとは、止まる条件・確かめ・先に読むものを足すことである。段を消す・並べ替える、`done_when` を変えることはしない。足し書きが framework の手順と食い違えば、no-procedure に従う。
- あとで見ること(この PR では作らない): product の入口の file が、この固定の link を持っていること。verify の P 群に **P16** として足す(実装は後の PR。[known-gaps.md](../../../known-gaps.md) の 56)。

**D6 従ったことの記録。** PR の本文に節 `## Procedure` を置き、従った playbook と、各段の完了の条件の結果を書く(`## Review` より上。形は [development-flow.md](../../process/common/development-flow.md)「書かれた手順に従う」)。reviewer の観点に「差分が、宣言した手順と合っているか」を足す(この PR)。あとで足すもの(この PR では作らない):

- 関門(pr-gate)が base の側から、節があること、名指した項目が台帳に載っていること、変更された path の種類と playbook が合っていることを確かめる([known-gaps.md](../../../known-gaps.md) の 58)。移行のあいだ、この検査は `## Procedure` の項目として 3 種類を受ける: `exists` の playbook、`interim` の出典を名指した `to-be-written` の行、no-procedure の記録(止まった事態と受けた判断)。`interim` の列が全部空になったら、受けるのは `exists` の行と no-procedure の記録だけである。

**機械で見られないこと**: 各段を書かれた順に本当に行ったか、完了の条件の結果が本当にその commit で出たか。記録は作り手が書く。見られるのは、記録が無い・台帳に無い playbook を名指す・path の種類と合わない、までである。残りは決まりと review が守る。review の観点として、各段を本当に行ったか、`note` に規範が入っていないか(`note` は機械が読み飛ばす)を見る。この 2 つは、いまは機械で見ない。

**D7 移行: `interim`。** 計画・実装・review・merge・関門の故障などの手順は、playbook の形ではないが、いまも書かれた文書にある(development-flow の節、この repository の `AGENTS.md`、3 本の skill)。`to-be-written` の行を全部「止まって報告する」にすると、手順を書く PR そのものも止まり、どちらのリポジトリも merge した日に動かなくなる。そこで台帳の `to-be-written` の行に、`interim` の列で、playbook ができるまで書かれたとおりに従う文書と節を名指す。

- `interim` のある `to-be-written` の行は、その文書の節に書かれたとおりに従い、`## Procedure` に行と `interim` を名指す。`interim` の無い `to-be-written` の行と、行の無い事態は、止まって報告する([no-procedure.md](../../process/common/playbooks/no-procedure.md))。
- 止まったあとの判断は 2 つである。(a) 手順を書く、または直す PR を先に出す。この PR は「ルール文書を足す・直す」の行に従って通し、元の作業には触れない(元の作業は止まった sha のまま、PR の merge まで動かさない)。(b) 持ち主だけが出せる、この 1 件だけの進め方の指示。PR の本文の `## Procedure` に、指示の要約(公開の PR に載せてよい形)、覆う作業の範囲と有効な期間(この作業 1 件、またはこの PR)、承認の記録の置き場を書く。この指示は、要る検査や承認(2 人の review・CI・関門)の代わりにならない。private な指示の文面は公開の PR に写さない。止まった原因が関門や CI 自身の故障のときは、(a) の PR も同じ関門で止まるので、(a) ではなく「関門や CI が壊れている」の行の事態として扱う。
- `interim` にできるのは、手順として書かれた文書だけである。product の release note は書かない。書くのは、実際にその文書がその事態の段取りを書いているときだけで、無い行は空にし、その playbook を先に書く。
- standard や規則の文書と `interim` の文書が食い違えば、standard や規則の文書が勝つ。同じ行の 2 つの `interim` が食い違う、または `interim` が規則と食い違ってその段を書かれたとおりに行えないときは、no-procedure に従う。
- `interim` は `exists` の行には書かない。リンクは実在する file を、節の名は実在する見出しを指す(document の test が見る)。
- 「関門や CI が壊れている」の行の `interim` が覆うのは 2 つだけである: base の branch の proof が赤のとき([development-flow.md](../../process/common/development-flow.md)「いつ回すか」。原因の commit を revert する PR か、赤の検査の名前を名指して直す PR だけが merge できる)と、関門が動かせないときの持ち主の出口(同「基準の commit の記録」の bypass。持ち主だけが行う)。これ以外の関門や CI の故障で、書かれた回復手順が無いものは、その playbook ができるまで止まって報告する。
- `interim` は、playbook ができた行から 1 行ずつ消える。**1.0 の時点で `interim` の列は全部空である。**

### 適用範囲

- framework: PRIN-0012、playbook の frontmatter の形、台帳と document の test、止まって報告する playbook、development-flow の節、この repository の入口(`AGENTS.md` と `CLAUDE.md`)の 1 行。
- product: 入口の file の形(D5)と、PR の `## Procedure`(D6)。機械の検査は後の PR。
- この PR は generator・CLI・関門の code を変えない。

---

## Consequences

### Positive（メリット）

- どの agent も、道具に依らず、同じ 1 枚の台帳から同じ playbook に着く。台帳に無い事態は、止まって報告する playbook に着く。
- 手順の正が playbook の 1 か所になり、skill と playbook の食い違いという二重の正が、移し終えたところから消える。
- 台帳の path が動かないので、product の入口は一度書けば古くならない。
- 「まだ書かれていない手順」が台帳の行として見える。

### Negative（デメリット・トレードオフ）

- `interim` も無い事態(いまは pin の移動・欠陥のある release の後始末・product の release、および関門や CI の故障のうち書かれた回復手順が無いもの)は、playbook が書かれるまで止まって報告する作業になる。この playbook を先に書く。
- `interim` の文書は playbook の形ではなく、段と完了の条件の書き方が文書ごとにまちまちである。従ったことの記録も、playbook の段の id ではなく、行った決まりの番号(`interim.<番号>`)で書く。
- 各段を書かれた順に行ったかは機械が見ない。記録の偽りは決まりと review が止める。
- 台帳の path は、文書の木を組み替えても動かせない。
- いまの 8 本の playbook(仕様の 4 本とルール文書の 4 本)と 3 本の skill は、frontmatter の構造より前に書かれていて、形に合っていない。書き直すまで穴として残る([known-gaps.md](../../../known-gaps.md) の 55)。
- 読み取りのコマンドと生成器が入るまで、agent は frontmatter を直接読み、人は YAML を読む([known-gaps.md](../../../known-gaps.md) の 57)。
- product の入口の link と PR の `## Procedure` は、検査が入るまで決まりだけで守られる。

### Neutral（その他の影響）

- 構造の形で書いた playbook のテンプレートは H2 を持たないので、M5 はその playbook を見ない(散文のまま残る playbook は、いまのテンプレートと M5 のまま)。新しい doc_type も verify の検査も、この PR では足さない。台帳の突き合わせは document の test で、この repository の CI(`test:bin`)が回す。
- 3 本の skill はこの PR では変えない。

---

## Alternatives Considered

### Option 1: 進め方を agent の判断に任せる(いまのまま)

- **Pros**: 書く文書が増えない。agent は手順の無い事態でも進める。
- **Cons**: 同じ入力に対して同じ道筋を通る保証が無い。道具・model・版で進め方が変わり、後から辿れない。埋めた段取りを誰も review しない。
- **Why rejected**: 持ち主の決定に反する。判断の出どころが外から見えないまま merge に届く。

### Option 2: skill を手順の正にする

- **Pros**: いま一番厚く書かれているのが skill で、移す手間が無い。ある道具では呼び出しが速い。
- **Cons**: skill はある道具だけの形式で、ほかの agent(手元の model を含む)は読む口を持たない。道具の版で読み方が変わる。
- **Why rejected**: 手順が道具に依らないという要件を満たさない。

### Option 3: 道具ごとの入口の file(`CLAUDE.md` など)を手順の正にする

- **Pros**: 道具が最初に必ず読む場所で、読み落としが起きにくい。
- **Cons**: 道具ごとに file が分かれ、同じ手順の写しが道具の数だけできる。product ごとに書き写され、framework の更新が届かない。
- **Why rejected**: 単一の出典(PRIN-0007)を破る。product が手順を持つことになる。

### Option 4: framework が product の入口の file の一部を生成し、pin の移動のたびに書き直す

- **Pros**: 入口に台帳の中身(行の一覧)まで載せられる。
- **Cons**: 生成と鮮度の検査が要り、product の手書きの file の中に生成の block ができる。pin を動かすたびに入口が変わる。
- **Why rejected**: 位置の動かない台帳への link 1 本で、古くならない入口が作れる。生成は要らない。

### Option 5: 台帳を新しい doc_type にする

- **Pros**: 台帳であることを frontmatter で宣言できる。
- **Cons**: 検証器の表(schema)に手を入れる code の変更が要る。検証器が分岐に使わない区別になる。
- **Why rejected**: doc_type の打ち切り規則に当たる。process の文書として置き、突き合わせは test が持つ。

### Option 6: playbook の形を節の見出し(H2)のテンプレートで固定し、M5 で見る

- **Pros**: いまの文書の形と検査(M5)のまま入れられる。人がそのまま読める。
- **Cons**: M5 が見るのは見出しの有無だけで、段に完了の条件があるか、完了の条件が外から確かめられる形かは見られない。agent は毎回、説明の文ごと読む。
- **Why rejected**: 中身を機械で確かめられず、token の量も減らない。最初の案としてこの PR で試し、持ち主の判断で frontmatter の構造に替えた。

### Option 7: 散文で書き、形を決めない

- **Pros**: 書き手が自由に書ける。
- **Cons**: 完了の条件・止まる条件の有無が読み手の解釈に任される。道具ごとに読み方が割れる。
- **Why rejected**: PRIN-0006(判定可能)と PRIN-0012(書かれたとおりに従える)を満たさない。

---

## Implementation

### Tasks

- [x] PRIN-0012・この ADR・playbook の形(frontmatter_policy の「playbook 専用」・template_policy・テンプレート)・台帳と test・止まって報告する playbook(構造だけの形)・development-flow の節・この repository の入口の 1 行(この PR)
- [ ] 読み取りのコマンド `kaninabe playbook`・人が読む文の生成器・M13
- [ ] token の効き目を playbook で測り、ほかの文書へ広げるかを決める
- [ ] 台帳の `to-be-written` の playbook を 1 本ずつ書く(1 本 1 PR。`interim` の無い行を先に)。skill の 3 本は、playbook を書いたあとで指すだけに縮める
- [ ] いまの 8 本の playbook を frontmatter の構造に書き直す
- [ ] P16(product の入口の file が台帳への固定の link を持つ)
- [ ] 関門の `## Procedure` の確認

### Timeline

- 開始: 2026-12-04
- 完了予定: 未定(台帳の行の数による)

---

## Related Decisions

- **Supersedes**: None
- **Superseded by**: None
- **Related**: [ADR-0005](./ADR-0005-single-entry-point.md)(入口は 1 つ。台帳も 1 枚)・[ADR-0002](./ADR-0002-legal-structure-documentation.md)(文書の階層。手順は process の層)
- **Blocks**: None
- **Blocked by**: None

---

## References

- [playbook-ledger.md](../../process/common/playbook-ledger.md)
- [no-procedure.md](../../process/common/playbooks/no-procedure.md)
- [development-flow.md](../../process/common/development-flow.md)
- [known-gaps.md](../../../known-gaps.md)(55〜58)

---

## Notes

- この ADR は、まだ無い検査の行を enforcement-matrix に足さない(M13・P16・関門の確認は、検査が入る PR で足す)。
- 生成ブロックの目印(`AUTO-GENERATED`)は HTML の comment の形で、この PR の文書には書かない。人が読む文を playbook の file の外へ生成するので、playbook の file に目印は要らない。
- 用語: playbook・skill・pin・PR は英語のまま使う。新しい日本語の造語は足さない。
- 追記(2026-12-11): この repository 自身の入口も、D5 が product に求めるのと同じ形にした。ルーティング表・コマンド・作業の流れは `AGENTS.md` に置き、`CLAUDE.md` は `AGENTS.md` を指すだけである。理由は、入口が 1 つの道具の file にあると、ほかの道具で動く agent が同じ表に着かないからである。
- 追記(2026-12-11、ルール文書の playbook): ルール文書の 4 本(`docs/rules/meta/playbooks/`)を frontmatter の構造に書き直した。構造に書き直す前の playbook は、仕様の 4 本だけである。この 4 本が持っていた決まり(影響の大きさ、廃止の作法、確かめる上位の層の範囲など)は meta の standards に移した。手順の file に決まりの本体を置かないためである。
