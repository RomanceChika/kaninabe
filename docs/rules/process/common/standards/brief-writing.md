---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013, PRIN-0011, PRIN-0006, PRIN-0007, ARCH-0002]
decisions: [ADR-0022, ADR-0026]
---

# brief の書き方

brief(1 つの unit の変更の指示)の目的と、持つ項目と、確定の条件を定める規約。

## 目的・スコープ

- **目的:** brief が伝えるものを、満たすべき goal と、implementer が持ってよい権限と責任の範囲の 2 つに限る。個別の手順は playbook が持ち、書き方は standard が持つ。brief が手順や file の中身を運ぶことは、層の混入であり、[PRIN-0011](../../../principles/common/PRIN-0011-document-layer-separation.md) に反する(同じ文を brief と成果物の 2 か所で review することになる)。
- **スコープ:** この repository の unit の brief(`docs/handoffs/<unit>.md`)。**初版を書く時期で形が決まる。下の「軽い形」を定めた変更が `dev` に入ったあとに初版を書く brief は軽い形で書き、`given` を持つ `contract` の brief は新形で書く。** それより前で、新形を定めた変更が `dev` に入ったあとに初版を書く brief は新形で書き始める brief、さらに前の brief は旧形である。新形と旧形の brief は、確定済みのものも実装中のものも書き直さない(検査は 3 つの形を読み続け、ほかに SBI の plan の形も読む)。product の brief の形は、ここでは定めない。PBI の brief(Issue の本文)と SBI の plan の形と、SBI の plan と unit の brief の形の使い分けは、[work-item-forms.md](./work-item-forms.md) が持つ。この文書で「新形」と呼ぶのは下の 9 項目の形で、SBI の plan の形のことではない。

## ルール

### brief の位置づけ

- brief は、1 つの unit の変更の指示である。出典ではない([ARCH-0002](../../../architecture/system/common/ARCH-0002-sources-of-the-framework.md))。
- brief は planner が書く。項目 1 と 6 と 11、行 `Cast:`、行 `Kind:`、項目 2 の `needs:` は strategist が決め、planner はこれらを変えない(軽い形で strategist が決めるものは、下の「軽い形」が持つ)。各役の責務と、止まる先は [team-organisation.md](./team-organisation.md) が持つ。手順は playbook の台帳から引き、書き方は standard を読む。reviewer は brief に照らして判定する。
- **brief は、file の中身を指定しない。** 全文も、置き換える前と後の文も、設計の文の引用も載せない。ルール文書が持つ決まりも写さず、その文書を名指す。
- brief で file の中身を指定したくなるのは、書き方を決める standard が足りないときである。planner は brief に書き足さず、standard を直す unit が要ることを strategist に報告する。
- **文書と規約を作る unit では、brief は成果物を書かない。** 成果物(新しいルール文書、型、定義の表)は、設計した者(planner)が commit として作り、別の session の implementer 役が、その commit を PR の差分として運ぶ(push と PR を行う。planner は push しない)。planner の文に PR で指摘が出たら、planner が直し、implementer が取り込む。設計した者と implementer が別であるとは、別の役を別の session で担うことである(service は分けなくてよい)。test を先に書く commit の作り手は、[development-flow.md](../development-flow.md) の「framework: 規約と test が先、code があと」が持つ。test の期待は、項目 8 の条件から導き、実装の形を縛らない。
- **項目 3 の `given:` を書けるのは、ほかの unit の merge が前提にする型か interface だけを先に入れる、別の unit の brief(行 `Kind:` が `contract`)に限る。** 行 `Started:` が適用開始の時刻(`plan/dates.json` の `givenRestrictedFrom`)かそれより後の brief は、`brief-form` が、それ以外の kind の none でない `given` を指摘する。ST-86 の merge から適用開始までに初版を書いた新形の brief は、機械は指摘せず、review が `given` を見る。必須検査(`brief-form`、`brief-scope`、base の完全な id の照合、公開前の走査、reviewer-a と reviewer-b が同じ版の sha256 で clear)は、`given` を無くしたあとも全部残る。`given` が担っていた確認は、項目 8 の条件と、[review-viewpoints.md](./review-viewpoints.md) の行「決まりを変える変更の適用先」が持つ。
- **穴**とは、brief も、名指された standard も決めておらず、項目 10 の list にも載っていないことである。項目 11 が、この unit ではしないと書いたことは、穴ではない。**新形と旧形の確定した brief は、実装のあいだ変えない。**穴に当たった implementer は、自分で埋めずに止まり、planner に報告する。穴は、規約を直す PR で補う。brief の項目どうしが食い違うとき(項目 1 と項目 8 など)も、implementer は直さずに止まり、planner に報告する。軽い形の brief で implementer が決めてよい範囲と止まる事態は、下の「軽い形」が持つ。

### 形

- brief の file は `docs/handoffs/<unit>.md` で、新形の brief は次の骨組みを持つ(軽い形の骨組みは、下の「軽い形」が持つ)。題の行、版の段落、行 `Cast:`(あるとき)、行 `Started:`、行 `Kind:`、そのあとに項目の見出しを、この見出しのまま、この順で持つ。`## ` で始まる行は、項目の見出しのほかに持たない。見出しの番号は、旧形の番号のままで、番号は欠けてよい。
- **新形の brief が必ず持つ項目は、Goal・Base・Read・Scope・Procedure・Done when・Left to the implementer・Not in this unit・Stops の 9 つである。** Facts は持ってもよく、持つときは Procedure と Done when のあいだに置く。Commits と Review points は持たない。

```text
# Brief <unit>: <変更がすることを 1 行で>

Version <数>.

Cast: <cast の名前か、役ごとの名指し>

Started: <YYYY-MM-DDThh:mmZ>

Kind: <kind>

## 1. Goal
## 2. Base
## 3. Read
## 4. Scope
## 6. Procedure
## 8. Done when
## 10. Left to the implementer
## 11. Not in this unit
## 12. Stops
```

- **旧形**は、次の 12 の見出しを持つ形である。新形のほかに、項目 5(Commits)、項目 7(Facts)、項目 9(Review points)を持つ。旧形の brief は直さず、検査は旧形を読み続ける。旧形と新形のあいだの形(項目 5 か項目 9 のどちらかの見出しを持ち、旧形の 12 の見出しがそろわない形)は、どちらでもない形で、`brief-form` の指摘になる。

```text
# Brief <unit>: <変更がすることを 1 行で>

Version <数>.

Cast: <cast の名前か、役ごとの名指し>

Started: <YYYY-MM-DDThh:mmZ>

Kind: <kind>

## 1. Goal
## 2. Base
## 3. Read
## 4. Scope
## 5. Commits
## 6. Procedure
## 7. Facts
## 8. Done when
## 9. Review points
## 10. Left to the implementer
## 11. Not in this unit
## 12. Stops
```

- 行 `Cast:` の値は、cast の名前(`[a-z0-9]+`)か、4 つの役に actor を名指す 1 つの文字列 `planner=<actor>,implementer=<actor>,reviewer-a=<actor>,reviewer-b=<actor>` である(4 つの役の全部を、この順に 1 度ずつ。1 つの文字列で、object や一部の役だけの形は取らない)。記録の `cast` と同じ綴りで書く。
- 行 `Cast:` と行 `Started:` の意味は、[development-flow.md](../development-flow.md) の「framework: review の記録の file」の「記録の file。」と、「review」の「数字の出どころ。」が持つ。行 `Kind:` の値は、その unit の記録の file の `kind` と同じ値である(値の範囲は、同じ「記録の file。」が持つ)。
- 項目の値は、list で書く(項目 4 の `named` と、軽い形の項目 8 だけは表)。文章で書くのは、項目 1 の文だけである(項目 8 の最初の番号の前の文章と、key の続きの行を除く)。値が無い項目には `none` と書く。command は、そのまま実行できる形で、backquote に挟んで書く。実行する人が補う値は shell の変数で書き(`$BASE` など)、変数の意味を、その値を決める項目か、変数を初めて使う箇所に書く。

### 軽い形

軽い形は、brief の 3 つ目の形である。軽い形で書くのは「目的・スコープ」が言う brief で、`given` を持つ `contract` の brief は軽い形で書かない(軽い形には項目 3 が無いので、新形で書く)。

- **形。** 先頭(題、`Version`、`Cast:`(あるとき)、`Started:`、`Kind:`、`Needs:` の順に 1 行ずつ)と、見出し `## 1. Goal`、`## 4. Scope`、`## 8. Done when`、`## 12. Stops` のちょうど 4 つを、この順で持つ。行 `Needs:` の値は `none` か、前提の unit の id(英数字と `-`)を `, ` で区切った list である。

```text
# Brief <unit>: <変更がすることを 1 行で>

Version <数>.

Cast: <cast の名前か、役ごとの名指し>

Started: <YYYY-MM-DDThh:mmZ>

Kind: <kind>

Needs: <none か unit の id>

## 1. Goal
## 4. Scope
## 8. Done when
## 12. Stops
```

| 項目 | 持つもの | 形 |
|---|---|---|
| 1 Goal | merge のあとに成り立つこと。外から確かめられる文で書く | 文の list |
| 4 Scope | 新形の項目 4 と同じ形(`brief-scope` は変えずに読む) | list の 3 項と表 |
| 8 Done when | 項目 1 の文を判定する条件を、「状態か入力」と「期待」の列を持つ表で書く。command は書かない | 表 |
| 12 Stops | implementer が止まって planner に聞く事態 | list か `- none` |

- **同じことを 2 つの項目に書かない。** 成り立つことは Goal、その判定は Done when、path は Scope に書く。
- **書かないもの。** 読めば分かる事実、手順、読む file の一覧、任せることの一覧、しないことの一覧は書かない。
- **Goal の list に 1 項で書くもの(項目は足さない)。** repository を読んでも出ない事実(測った値、決めた順)が要るときと、この unit がしないことのうち Scope の path で表せないものである。
- **strategist が決めるもの。** Goal、行 `Cast:`、行 `Kind:`、行 `Needs:`。planner はこれらを変えない。
- **例外は書けない。** 必須検査を外す宣言(例外)は、軽い形には書けない。要るときは strategist に戻す。
- **条件の確かめ。** implementer は、表の行ごとに、確かめた command と出力の要点を PR の本文に書く(command は implementer が選ぶ)。
- **育て方。** brief も standard も playbook も決めていない点のうち、Goal と Scope を変えずに決められるものは、implementer が決めて PR の本文に書く。Goal か Scope を変えないと進めない点、Goal と Done when が食い違う点、Stops の事態では、implementer は止まって planner に聞く。Goal、行 `Cast:`、行 `Kind:`、行 `Needs:` を変える答えは、planner が決めずに strategist に戻す。planner が答えとして brief に行を足した版は、両方の reviewer が、前の版との差分だけを読んで `brief` の round を答えれば足りる(記録の file と関門の形は変えない)。同じ種類の不足が 2 つの unit で出たら、brief ではなく standard に足す。planner が行を足した版の commit は、[development-flow.md](../development-flow.md) の「順番(関門が見るもの)。」の、あとから基準を直す形で、branch の先に足す。
- **brief の round で直すものにできるもの。** 答えの種類は [development-flow.md](../development-flow.md) の「review」の「答えの種類。」が持つ。軽い形の brief の round で直すものにできるのは、読んだ人が誤った作業をするものだけである: Goal の誤り(外から確かめられない文を含む)、Scope の不足か危険、先頭の行の誤り、項目どうしの食い違い、決まりとの矛盾(Goal が手順や file の中身を運ぶことを含む)。説明の不足と条件の表の行の不足は、確認質問か気づきにする。
- **軽くなるのは brief である。** `docs/rules/` に届く差分そのものの review(`basis`・`full`・`intent` の round で照らす規範と読む範囲)は変わらない。
- **`brief-form` が見るもの。** 見出し `## plan` があり、旧い項目の番号の見出し(行の先頭が `## ` と 1 から 12 の数と `.`)が 1 つも無ければ、SBI の plan の形として読む。そうでなければ、見出し `## 5. Commits` か `## 9. Review points` があれば旧形、どちらも無く、軽い形に無い新形の見出し(項目 2・3・6・7・10・11 の見出し)が 1 つでもあれば新形、どれも無ければ軽い形として読む。SBI の plan の形では、先頭が軽い形と同じであること、見出しが [work-item-forms.md](./work-item-forms.md) の「SBI の plan」のとおりであることを見て(`## 具体例` と `## テストの場合` は、欠けても指摘にしない)、見出しの中身は見ない。軽い形では、4 つの見出しがちょうどこの順にあること(ほかの `## ` の行は指摘)、先頭が上の順であること(行 `Needs:` が無い、2 行ある、値の形が違う、は指摘)、Goal と Stops の最初の行が `- ` で始まること、Done when が表であることを見る。ここでの表は、空でない行がどれも `|` で始まって `|` で終わり(行末の半角の空白と tab は、全体の規則のとおり先に除く)、1 行目が header、2 行目が区切りの行(どのセルも、`-` が 1 つ以上で、前に `:` を 1 つまで、後ろに `:` を 1 つまで置け、その外側に半角の空白と tab を置ける)、3 行目からが 1 行以上の本体で、列の数が 2 つ以上で header・区切り・本体の全部の行で同じものである。列の数は、先頭と末尾の `|` のあいだを `|` で区切った数である。行の `|` は全部が区切りで、セルに `|` は書けない(`\|` と書いても区切りに数える)。列の名前とセルの中身は見ない(空のセルも通る)。指摘の rule の名前は足さず、今ある名前を使う。新形と旧形の brief の判定は変わらない(行 `Needs:` を持つ新形と旧形は、先頭の形の指摘である)。
- **`brief-run` が軽い形で言うこと。** 形のとおりの軽い形の brief では、command を 1 つも回さずに止まり(終了コード 2)、軽い形には回す command が無いことを、`light form` の語を含む 1 行で言う。形の破れた軽い形(先頭、見出し、Goal と Stops の最初の行、Done when の表の破り)では、今と同じに、読めない brief として止まる(`light form` の語は出さない)。

### 項目が持つもの

新形の項目の表である。旧形が足す項目 5(Commits)と項目 9(Review points)の中身の決まりは、この standard は持たない(旧形の brief は直さない)。unit ごとの review の観点は、brief ではなく [review-viewpoints.md](./review-viewpoints.md) の行「brief の goal と範囲に照らす」が持つ。項目 7 に書く事実(下の「項目の書き方」が項目 7 に書くと言うもの)がある unit は、項目 7 を持つ。持たなくてよいのは、書く事実が無い unit だけである。

| 項目 | 持つもの | 形 |
|---|---|---|
| 1 Goal | merge のあとに成り立つこと。外から確かめられる文で書く | 文の list |
| 2 Base | 事実を測った `dev` の commit の完全な id(`- dev:`)と、[team-organisation.md](./team-organisation.md) の「設計と merge の順」で決めた前提の unit(`- needs:`) | list の 2 項 |
| 3 Read | この unit で従う standard と仕様の file の path。`given:` を書けるときは、その名前と、それが決めるもの | path の list(と、書けるときの `- given:` の 1 項) |
| 4 Scope | 触ってよい folder か glob(`- may change:`)、触ってはいけない glob(`- must not change:`)、名指す file の表(`- named:`。列は path、change、why named)。`named` の file は、`must not change` の glob に当たっても変えてよい | list の 3 項と表 |
| 6 Procedure | implementer が従う、playbook の台帳の行の `situation` を、台帳と同じ文字列で名指す。名指すだけで、手順は書かない(手順は playbook が持つ) | list |
| 7 Facts(持たなくてもよい) | base で成り立つべきこと。1 つの事実は `- command:`、`expected:`、`measured:` の 3 つを持つ | list |
| 8 Done when | 完了の条件。1 つの条件は番号と、`command:`、`expected:`、`fails when:`、`when:`(`planning`、`before the push`、`on the PR` のどれか)を持つ | 番号つきの list |
| 10 Left to the implementer | implementer が決めてよいこと。ほかの項目(1・4・8・11・12)が固定した条件と停止は裁量に入らないと、最初の項に書く。implementer は、決めたことを PR の本文に書く | list |
| 11 Not in this unit | この unit がしないこと | list |
| 12 Stops | implementer が止まって planner に報告する事態 | list |

### 項目の書き方

この節の「項目 <番号>」の番号は、新形と旧形の項目の番号である。どの形に当たるかは、次のとおりである。

- **全部の形に当たる(SBI の plan の形には、このうち項目 4 を言う文は当たらない):** 「項目 4 は、範囲で書く。」「PR の差分は、項目 4 に収まる。」(項目 8 の固定の枠の 2 つの条件の文を除く)、「brief の形は、`brief-form` が読む形に限る。」「全体の規則 (1) の境界は次のとおりである。」「git やほかの外の tool が何をするかの事実は、固定された版で測って書く。」「変える path ごとに、その path を名指す決まりを読む。」「関門が読む入力ごとに、base の側から読むか head の側から読むかを確かめる。」
- **新形と旧形だけに当たる:** `command:` の形、事実の書き方の 2 つ、「完了の条件は、項目 1 の文を 1 つずつ判定する条件で書く」(例外の行を含む)、「implementer は、項目 8 の条件ごとに」。軽い形の Done when と PR の本文に書くことは、「軽い形」が持つ。
- **軽い形では置き場を読み替える(軽い形に項目 3・7・10・11 は無い):** 「決まりを変える unit」の探索の command と当たった file は、planner が plan-work.md の段 `write` の報告に置き、implementer が PR の本文に写す。当たった file のうち変えるものは、項目 4 の範囲に入れる。「新しい検査や tool を足す unit」の確かめた command も同じ報告に置き、同じく写す。「入力を受ける code を作る unit」で、名指された standard も Goal も決めていない振る舞いと、「限りの list を変える unit」で限りを足してよいかは、「軽い形」の「育て方。」で扱う。この unit がしないことで Scope の path で表せないものは、Goal の list に 1 項で書く。

- **項目 4 は、範囲で書く。** implementer が中身を決める file は、1 つずつ挙げず、触ってよい folder を `may change` に書く。`named` に載せるのは、`given` が変える file の全部と、planner が意図して名指す file で、名指す理由を横に書く。
- **PR の差分は、項目 4 に収まる。** 差分の path はどれも、`named` に入るか、`may change` に入って `must not change` に入らない。`named` の file は全部、`change` の列のとおりに変わっている(足す、直す、消す)。新形と旧形の項目 8 は、これを確かめる固定の枠の 2 つの条件を持つ: push する head と最後の head について、base からの全部の差分を項目 4 と比べる条件である。関門の `brief-scope` は、PR の差分(merge base から head まで)を、head の brief の項目 4 と同じ規則で機械で比べる(項目 8 の条件は implementer の実行として残る)。SBI の plan の形は項目 4 を持たず、`brief-scope` は、全体の規則のほかは何も見ない([work-flow-checks-not-built.md](../../../../known-gaps/work-flow-checks-not-built.md))。`brief-scope` が読む項目 4 の形は、次のとおりに限る。`may change` と `must not change` の値は `none` か、backquote で挟んだ glob の、comma で区切った list である(`/` で終わる値は、その folder の下の全部を指す)。`named` の表は、列 path・change・why named を持ち、`change` の値は `add`、`edit`、`delete` のどれかである(git の差分の `A`、`M`(型の変更 `T` を含む)、`D` に当たる)。文章で書いた値は読めない形で、1 件の指摘になる。brief は、コードブロックを持たない: 行が(字下げの後も含めて)三つ以上の backquote か三つ以上の波線で始まるとき、また CR(CRLF の CR も含む)が 1 つでもあるときは、brief の全部が読めない形である(1 つか 2 つの波線は囲みではない)。見出し・key の行・表の行は、行頭(字下げ無し)から読み、字下げした行(空白か tab で始まる行)は、見出し・key の行・表の行として読まない。項目 4 の中の、空でない字下げした行は、読めない形である(黙って捨てない)。行末は、半角の空白と tab のほかの空白を許さない(どの行でも。空白の範囲は、`brief-form` の bullet の (1) と同じ)。`named` の表の path は、そのままの path である(glob の文字や `|` を含む path は読めない形である)。意味が 1 つに定まらない形も読めない形で、1 件の指摘になる: 項目 4 の見出しが 2 つある、`may change` か `must not change` か `named` の行が 2 つある、`named` に同じ path の行が 2 つある(同じ内容でも)。先の行や後の行を取ることはしない。brief があって読めないことが、この検査の指摘である。この形は、この検査が入ったあとに判定される PR の brief(SBI の plan の形を除く)の全部に求める。folder の中の一部を除く範囲は、1 つの glob では表さず、2 つの欄で書く(`may change` に folder、`must not change` に除く glob)。
- **brief の形は、`brief-form` が読む形に限る。** 次の規則のどれかを破る brief は、破った規則 1 つにつき 1 件の指摘になる(言う行番号は、その規則の破りの場所の目安である。破りが 1 つだけのときは、その破りの行(行が無いことが破りのときは、その項目の見出しの行。先頭の行が無いとき、見出しが無いとき、text が空のときは 1 行目)を言う。1 つの規則に破りが複数あるときは、指摘は 1 件で、そのうちのどの破りの行を言うかは決めない。行末の半角の空白と tab は、規則を読む前に除く。除いて空になった行は空行で、読み飛ばす。字下げは、半角の空白か tab で始まることである。指摘は規則と行番号だけを言い、brief の中身を写さない。検査は止まらず、ほかの検査と同じに結果を出す)。brief が無いことは、この検査の指摘ではない(`review-record` が見る)。(1) 全体: CR が 1 つでもある、行末の半角の空白と tab を除いた残りが、空白の文字(下の定義)で終わる、行頭に空白の文字が何字続いたあとでも三つ以上の backquote か三つ以上の波線で始まる行がある、のどれかのとき、また text が空のとき(読めなかった brief も空の text になる)は、brief の全部が読めない形で、1 件の指摘になる(ほかの規則は見ない。項目 4 を読む `brief-scope` も、同じ全体の規則を使う)。**空白の文字**とは、検査の言語の正規表現 `\s` が空白とする文字(半角の空白、tab、U+000B、U+000C、U+00A0、U+FEFF、U+2028、U+2029、U+3000 など)と、U+0085 である。行の途中にある空白の文字は、この規則では見ない。(2) 先頭: 見出しの前の部分で、行 `Version`・`Cast:`・`Started:`・`Kind:` は、それぞれ 1 行までである(2 行あれば先頭の形の指摘で、その行の照合は行わない)。空でない最初の行は `# Brief <unit>: <文>` で、`<unit>` は記録の file の `unit` と同じである(この 2 つも、(2) の先頭の形の規則に入る)。そのあと、見出しの前に持つ行は、行 `Version <数>.`、行 `Cast: <値>`(あるとき)、行 `Started: <YYYY-MM-DDThh:mmZ>`、行 `Kind: <kind>` だけで、この順に 1 行ずつである。`<値>` は、上の行 `Cast:` の値の形(`<actor>` は `[a-z0-9]+(-[a-z0-9]+)*`)で、`Started:` の値は桁と記号が `YYYY-MM-DDThh:mmZ` の形(月や時の範囲は見ない)、題の `<文>` は空でない文、`<kind>` は記録の file が持つ kind の 1 つである(外れる値は先頭の形の指摘で、その行の照合は行わない)。`Kind:` の値は記録の `kind` と同じで(照合の規則 (2k))、軽い形と SBI の plan の形では、行 `Kind:` のあとに行 `Needs:` を 1 行持つ(「軽い形」)。`Cast:` の値は記録の `cast` と同じである(照合の規則 (2c)。名前と名指しは、同じ 4 つの actor を指していても別の値として比べる。2 つの照合は、先頭の形の規則とは別の規則である。行 `Kind:` が無い、または形が壊れているとき(2k)と、行 `Cast:` の形が壊れているとき(2c)は、照合を行わない。行 `Cast:` が無いのも、記録に `cast` が無いのも `default` で、同じ値として比べる)。(3) 見出し(`## ` で始まる行と、`##` だけの行を数える。`###` で始まる行は数えない。項目の見出しでない見出しの行は指摘である)(これを破ると、その 1 件のあと、(4) から (7) と (9) は見ない。項目の本文を決められないからである): `## ` で始まる行は、軽い形か新形か旧形か SBI の plan の形の見出し(各骨組みのとおり)のちょうどそれだけを、この順に 1 回ずつ持つ。どの形かの決め方は「軽い形」の「`brief-form` が見るもの。」が持つ(新形では、見出しの行 `## 7. Facts` があるときだけ Facts を持つ形として読む。SBI の plan の形では、`## 具体例` と `## テストの場合` を、あるときだけ持つ形として読む)。どの形にも合わない見出しの並びは、1 件の指摘である。(4) から (7) と (9) は新形と旧形の規則で、軽い形の本文の規則は「軽い形」が持つ(SBI の plan の形の本文は見ない)。(4) 項目 1・3・6・10・11・12 と、旧形の項目 5・9 の本文は、空でない行を持ち、その最初の行が `- ` で始まる(値が無い項目は `- none` と書く)。項目 3 は、`- given:` で始まる行を 2 つ以上持たない。(5) 項目 2 は、行頭の `- dev: ` に 40 桁の小文字の 16 進が続き、行末か 16 進の文字(大文字を含む)でない文字が続く行(そのあとの文は自由)を 1 つだけと、行頭の `- needs:` の行を 1 つだけ持つ(`- dev: ` で始まる行が 2 つあれば指摘である。項目 2 のほかの行は読まない)。(6) 項目 7 は、持つとき(旧形は必ず持つ)、1 つ以上の事実を持つ。最初の `- command:` の前に空でない行があれば指摘である。字下げしない空でない行は、どれも `- command:` で始まる行で、その事実の中に、字下げした行の `expected:` と `measured:` を、この順に 1 つずつ持つ(command は測るのに使ったものを書く。例外は下の「planner だけが測る事実」で、測定の代わりに証拠を確かめる 2 つの command を別々の事実として書く)。字下げした、key でない行は、前の key の続きの文である。(7) 項目 8 は、1 つ以上の条件を持ち、番号の行 `<数>. command:` が 1 から飛ばずに続き、どの条件も、字下げした行の `expected:`、`fails when:`、`when:` を、この順に 1 つずつ持つ。字下げした、key でない行は、前の key の続きの文である(項目 7 の key は `expected:` と `measured:` だけ、項目 8 の key は `expected:`、`fails when:`、`when:` だけで、字下げした行の、その項目の key で始まる語である。ほかの字下げした行は、別の項目の key の語で始まっても、続きの文である)。`when:` の値は `planning`、`before the push`、`on the PR` のどれかである。最初の番号の前の文章は許す(番号の行のあとの、字下げしない行は、番号の行のほか許さない)。(8) 項目 4 の中は `brief-scope` が読む。(9) 項目 7 と項目 8 の `command:` の値は、`command:` の後ろで、backquote に挟んだ 1 つの command で始まり、そのあとは行末か半角の空白 1 つで始まり、`command:` の後ろの空白も半角 1 つだけである(次の bullet)。項目 6 の文字列が台帳の `situation` と同じであること、項目 3 の path が在ること、1 つの command であること(規則 (9) は先頭の形だけを見る)は、この検査は見ない(review が見る)。(10) 項目 3 の `- given:` の値が `none` でない brief は、行 `Started:` と行 `Kind:` が形のとおりで、`Started:` の値が適用開始の時刻と同じか後で、`Kind:` の値が `contract` でないとき、1 件の指摘である(行 `Started:` か行 `Kind:` が、brief のどの行にも形のとおりに読めないときは、`given` を見ない)。適用開始の時刻は、表 `plan/dates.json` の `givenRestrictedFrom` が持ち、`brief-form` が自分で読む(入力では受け取らない)。表を読めない(JSON でない、schema が拒む、key が無い)ときは、`given` を見るべき brief に、表を読めない 1 件の指摘を出す。file を読めないときは関門が `could not run` になる(どちらも合格にならない)。この形は、この検査が入ったあとに判定される PR の、次のどちらかの head の brief に求める。(i) PR が足した brief か変えた brief(差分の path が `docs/handoffs/<unit>.md` で、変更の種類が `A`・`M`・`T` のどれか)。(ii) 記録の `kind` が `module` か `contract` の PR の brief(この 2 つの kind の brief は、先に base に入っていて、PR は変えずに引き継ぐ)。それ以外の、base から変えずに引き継いだ brief は、この検査の外である(この新形を定めた変更が `dev` に入る前に書かれた brief は直さない、という上の決まりのとおりである)。
- **全体の規則 (1) の境界は次のとおりである。** 次の行を 1 行持つ brief は、それぞれ 1 件の指摘で、brief の全部が読めない形である(`brief-form` の `brief-form-file` と、`brief-scope` の `brief-unreadable` が、どちらも 1 件)。(a) U+0085 で終わる行(U+0085 のあとに半角の空白か tab が続く行も同じ)、U+0085 だけの行。(b) U+00A0、U+3000、U+FEFF、U+2028、U+000B、U+000C のどれかで終わる行。(c) 行頭に空白の文字が 1 字以上あり、そのあとが三つ以上の backquote か三つ以上の波線である行(その空白の文字が U+0085 でも U+FEFF でも同じ)。(d) CR を含む行(CRLF の行末も同じ)。次の行は、(a) から (d) のどれも破らないときに限り、この規則では指摘にならない(0 件)。(e) U+0085 や U+FEFF を行の中に持つ行(行頭にあってもよい)で、行頭の空白の文字をすべて除いた残りが、三つ以上の backquote でも三つ以上の波線でも始まらない行(1 行目の行頭の U+FEFF に題の行が続く行は、この規則の外で、(2) の先頭の形の規則が見る)。(f) 行頭に空白の文字があり、そのあとが backquote か波線の 2 つまでである行。(g) 半角の空白と tab だけの行。
- **項目 7 と項目 8 の `command:` は、`brief-run` が回せる形に限る。** (a) `command:` の値は、backquote に挟んだ 1 つの command で始まる(中に backquote を持たない)。そのあとは行末か、半角の空白 1 つで始まる説明である(変数の意味などを書く。説明の中の backquote は許す)。span は 1 行の中で閉じる。`command:` の後ろの空白は半角 1 つだけで、ないものも、2 つ以上も、tab も、読めない形である。2 つ以上の command を要する事実や条件は、分けて書く(`and` やカンマでつながない。項目 8 では、分けた条件のそれぞれに `when:` を書く)。この形は `brief-form` の規則 (9) が見る(1 つの command であること、1 つの条件が 1 つの結果を確かめることは review が見る)。(b) `brief-run` は command を `sh -c` で、brief に書かれた順に、赤の entry が出たあとも選ばれた entry を全部回す。brief の path は呼んだ場所から読む。cwd は git の作業木の根(作業木の外から呼ばれたときは止まる)、stdin は閉じ、環境は呼んだ process の環境に `--var` の値を足したもの(同じ名は `--var` が勝つ)で、値は環境の変数として渡し、command の文字列には埋め込まない。command の中の `$名` と `${名}`(名は `[A-Z][A-Z0-9_]*`。`${名:-x}` のような形は名のあとの文字を問わず、名だけを見る)は、`--var 名=値` で渡す値で、選ばれた entry の command のどれかに、渡されない名があれば、その呼びでは command を 1 つも回さずに止まる(終了コード 2。`$HOME` のような環境にある名も、`--var` が無ければ止まる)。`$2` や `${{` のような、大文字で始まらない名と、小文字の名は、変数として見ない。最初の command を回す前に、選んだ entry の log を全部作る(作れなければ止まる)。brief が読めること(全体の規則、見出し、項目 7 と 8 の形、規則 (9))は、選んだ項目に関わらず、brief の全部について求め、破れがあれば止まる。(c) `expected:` の後ろの空白は、どの値でも半角 1 つだけで、それ以外は判定しない。`expected:` の値の先頭で、判定を決める: `exit <数>`(数は `0` か、先頭が 0 でない 10 進の数字で、`exit 05` は判定しない形である。数のあとは半角の空白か行末で、`exit 0,` や `exit -1` も判定しない形である)は、終了コードがその数であること。`no output`(あとは半角の空白か行末で、`no output.` は判定しない形である)は、標準出力と標準エラーが空であること(終了コードは見ない)。それ以外は、tool は判定せず、結果を出すだけで、読む人が `expected` と比べる。(d) 引数は次のとおりである。`gate brief-run <brief の path>` に、`--items 7` か `--items 8`(省くと両方。7 と 8 以外の値と、2 回の指定は誤り)、`--when <planning|before the push|on the PR>`(項目 8 の entry だけを選ぶ。`--items 7` と一緒は誤り。`--items` を省いたときは項目 8 だけを選ぶ)、`--only <番号>`(`--items` を必ず付け、その項目の 1 つの entry だけを選ぶ。無い番号は誤り)、`--var 名=値`(名は `[A-Z][A-Z0-9_]*`。最初の `=` で分け、値は空でもよい。同じ名の 2 回と、`=` の無い指定は誤り)、`--timeout <秒>`(先頭が 0 でない 10 進の数字で、`0` は誤り。省くと 600)。`--var` のほかの引数を 2 回指定するのも誤りである。番号も先頭が 0 でない 10 進の数字で、`0` と `01` は誤りである。引数の誤りと、選ばれた entry が無いことは、止まる事態である。timeout は、command の process group の中にいる子孫の process を含めて(process group ごと)止める。group を抜けた子孫(`setsid` など)は止めず、`brief-run` はその子孫が持つ pipe を待たずに、期限で戻って red にする。group の中の子孫は、red にしたあとに書き込まない。signal も red である。どちらも `expected:` がどの形でも red である(判定しない `expected:` の entry が 0 以外で終わるだけでは `unjudged` のままである)。出力は、最初の 1 行が読んだ brief の file の byte の sha256(file を読めたときは、そのあと止まるときも印字する。引数の誤りで file を読む前に止まるときは出さない)(`brief-run sha256 <16 進 64 桁>`)で、そのあと事実と条件ごとに 1 行(`7.<番号>`・`8.<番号>`、`green`・`red`・`unjudged`、終了コード、出力の行数(最後の改行の無い行も 1 行と数え、出力が空なら 0)、log の path(作業木の根からの相対 path)で、command の出力は `.build/logs/brief-run/<brief の file 名から `.md` を除いたもの>/` の下の、項目と番号の名前の log に置く(同じ log は呼ぶたびに上書きする。folder は空にしない)。終了コードは、red が無く止まりもしなければ 0、red があれば 1、止まったとき(brief の path が読めない、読めない brief、渡されない変数、引数の誤り、選ばれた entry が無いこと、作業木の外から呼ばれたこと、log を作れないこと。ここまでは、どれも最初の command の前に分かる)は 2 である。最初の command を回したあとに log を書けなくなったとき(disk が満ちたときなど)は、その entry が red で、その行がそう言い、残りの選ばれた entry は回す。`sh` を起動できなかった entry は red(終了コードは 127)である。1 つの command は 600 秒を超えたら止められ、red になる(`--timeout` で変える)。(e) `brief-run` は brief の文を shell で回すので、brief を持つ人(implementer、planner、reviewer)が、自分の手元で、その brief に回す。reviewer は、自分が `sha256sum` で確かめた版の brief にだけ回す(`brief-run` の最初の行の sha256 は、回したあとで、確かめた値と比べるための表示で、実行を止めはしない)。pr-gate や CI の run で、PR の head の brief に回さない(`judge` に入れない)。

- **事実は、command と、期待する出力で書く(項目 7)。** 測った数のうち、ほかの unit の merge で動きうるものは `measured` に書き、実際の base で成り立つべきことを `expected` に書く。初版の前に planner は `given` が変える path を command で確かめる。変更する path の class、凍結の有無、[ai-tool-config.md](./ai-tool-config.md) の対象かどうかと、その base の `docs/known-gaps.md` で割り当て済みの番号と、参照する番号の意味の確認は、plan-work.md の段 write の報告が持つ。項目 7 を持つときは、brief が頼るそれらの事実を項目 7 に含める。項目 7 の command も、一覧や file の取得に失敗したとき、該当するものが無いとき(終了コード 1 など)とは別の終了コード(2 以上)で終わる形で書き、`expected` に両方を書く。項目 7 の事実が変わったとは、`expected` が成り立たなくなるか、この unit の前提が変わることをいう。現行版の項目 7 と比べて前提が変わるのは、項目 7 に書いた、変更する path の class・凍結の有無・ai-tool-config.md の対象かどうかのどれかが変わったとき、追加・参照する予定の番号がほかの項目に取られたとき、または参照する番号の意味が変わったときである。
- **事実は、前提が言う file だけを見る(項目 7)。** 項目 7 の command は、前提が言う file だけを見る形で書く。行番号、goal も条件も使わない数、ほかの unit も行を足す file の名前の一覧は、事実にも条件にもしない。
- **git やほかの外の tool が何をするかの事実は、固定された版で測って書く。** 測っていないことは、事実として書かない。
- **完了の条件は、項目 1 の文を 1 つずつ判定する条件で書く(項目 8)。** 条件の型と量は、次のとおりである。
  - 1 つの条件は、項目 1 の 1 つの文を判定する。1 つの文に条件が要らないとき(review が読む文)は、条件を載せない。
  - 取得や実行の失敗が合格にならない。command は、取得か実行に失敗したとき、`expected` の合格とは別の終了コード(exit 2)で終わる形で書き、そのことを項目 8 の最初の番号の前の文章に書く。取得や実行の失敗と、該当するものが無いことを、別の結果にする(該当するものが無いことを求める goal では、それが合格の結果になる)。合格の終了コードは、狙った結果のときだけ出る形にする。
  - `expected` は、tool が判定できる結果で書く。項目 8 の条件の `expected` は `exit <数>` にし、`no output` は使わない(取得や実行の失敗でも出力が無ければ通るからである。`brief-run` の判定の定義は変えない)。
  - 項目 1 の文を判定しない条件は、載せない。例外は、上の項目 4 の固定の枠の 2 つの条件(全差分を項目 4 と比べる条件)だけである。
  - 条件が判定するのは、内容の正しさだけである。required check か pr-gate が必ず判定すること(最後の head の CI、記録の clear、base の先頭との一致)、commit の位置、byte の比較、動く値(base の sha、件数、番号)は、載せない。固定の枠の 2 つ(全差分を項目 4 と比べる条件)は除く。
  - 必須検査のどれかを外す、弱める、読み替える、その brief の個別の宣言(例外)は、項目 8 の頭の文章に、行頭から「例外: 」で始まる 1 行で書き、その行の数が件数である。1 つの brief に 3 件までで、4 件目が要るときは続けずに strategist に戻す。必須検査どおりの条件は数えない。上限の 3 は暫定で、例外が 3 件に達した brief が出たときに、strategist が見直す。
  - `fails when` には、その条件がどの誤った変更で赤になるかを書く。書くのは、planner が実際に赤になることを確かめた誤りだけである。赤になる誤りを書けない条件は、何も確かめていないので、載せない。
  - `when` には、その条件を確かめられる最初の時点を書く: planner が `given` と brief だけで確かめられる(`planning`)、implementer が最初の push の前の head で確かめる(`before the push`)、PR の上でしか確かめられない(`on the PR`)。`planning` の条件は、implementer も `before the push` の時点で確かめ直す。push する head の条件は、別の条件として書く。
- **implementer は、項目 8 の条件ごとに、実行した command と、その出力の要点を、PR の本文に書く。** `gate brief-run` の出力の行を載せてよい。
- **決まりを変える unit では、その決まりを述べている文の全部を、同じ変更で揃える。** planner が、初版を書く前に 1 回(変える決まりが増えたときだけ、改版の前にやり直す)、command で探し、command と当たった file を項目 7 に残す。当たった file は、項目 4 の `named` に入れるか、項目 11 に書く。review で見つかった文は、探索の漏れとして、command に足す。
- **変える path ごとに、その path を名指す決まりを読む。** ほかの変更と混ぜない path(`basis-paths.tsv`、`.github/**`、走査から外す list など。[development-flow.md](../development-flow.md) の「基準の commit の記録」の「一覧の変更の扱い。」)は、その決まりのとおりに unit を切る(切るのは strategist である)。
- **関門が読む入力ごとに、base の側から読むか head の側から読むかを確かめる。** base の側から読まれる入力の変更に、同じ PR のほかの変更が頼ることはできない。その変更は、先に merge する別の unit にする(unit を分けるのは strategist である。planner は、切り方が合わないと分かったら、自分で分けずに止まり、strategist に報告する)。
- **入力を受ける code を作る unit では、失敗したときと、意地の悪い入力のときの振る舞いが、項目 3 の file で決まっていることを確かめる。** 決まっていない振る舞いは、項目 10 に載せるか、項目 11 に書く。
- **限りの list(`docs/known-gaps.md` に足す項目など)を変える unit では、implementer が測った限りを足してよいかを、項目 10 に書く。**
- **新しい検査や tool を足す unit では、同じことをする検査や tool がすでに無いことを確かめた command を、項目 7 に書く。** 確かめる場所は、tool の一覧(`tools/README.md`)と、検査の一覧(`tools/checks.table.ts`)と、ルール文書である。

### planner だけが測る事実

この節は、3 つの形の brief に当たる。「項目 2」と「項目 7」を言う文は、新形と旧形の brief に当たる。軽い形では、Goal の list の 1 項に、測った値、証拠の file の SHA-256、planner だけが測ったことを書く。file の場所は「planner の引き渡し用 directory」とだけ書き、実際の path は書かない。実際の path は、手元の file を読める役への review の依頼と、引き渡しの報告だけで伝える(`pr-comment` の役への依頼には書かず、下の項のとおり中身を載せる)。implementer は証拠の file の SHA-256 を手で照らし、一致したかと SHA-256 だけを PR の本文に書く(path は書かない。違うか file が無ければ止まる)。項目 2 での `$EVIDENCE` の定めと、項目 7 の 2 件は、新形と旧形の brief だけに書く。

- planner の login が要る測定では、planner は command、tool の版、結果を、repository の外の planner の引き渡し用 directory に公開できる証拠の file として置く。secret、個人情報、鍵を含めない。公開できなければ planner だけが測る事実にはできない。planner は止まって strategist に知らせる。
- 項目 2 か初出の箇所で `$EVIDENCE` をこの file の path と定める。項目 7 には次の 2 件を書き、両方の `expected:` の S に file の実際の SHA-256 を書く。

| `command:` | `expected:` に書くこと |
|---|---|
| `cat "$EVIDENCE"` | 出力は証拠の file(SHA-256 は S)と一致する。証拠に記録した元の測定は planner だけが行い、implementer は測り直さない |
| `sha256sum "$EVIDENCE"` | 出力の最初の欄が S と一致する |

- `brief-run` はどちらも判定しない。implementer は両方の出力を手で比べ、片方でも違うか file が無ければ止まる。
- review の依頼にも引き渡しにも同じ証拠を添える。手元の file を読める各役(`session`、`subagent`、`cli` を含む)には `--var EVIDENCE=<path>` に渡す path と S を伝え(`--var` は `brief-run` の引数である。軽い形では、path をそのまま伝える)、その場所で file を読めるようにする。
- 手元の file を読めない役(`pr-comment`)には、依頼の comment に公開できる中身、S、元の byte 数を載せる。backquote も末尾の改行の有無も含めて元の byte 列に戻せる形にする。たとえば元の file を Base64 で表す。投稿前に元の証拠と依頼の全文をそれぞれ「版と確定」の語の一覧で走査する。読み手は復元した byte 数を元の数と、その byte 列の SHA-256 を S と照らす。

### 実際の base と引き渡し

- 実際の base は、確かめる head を積んだ `dev` の commit である。検証と引き渡しには一貫してこの commit を使う。implementer が PR を開いたあとに積み直した場合も、`$BASE` などには積み直した先の完全な id を渡す。
- 番号の変更が項目 7 の事実の変更に当たらなければ、止まらずに積み直す。積み直すだけなら、項目 2 の測定時の base も含め、brief は 1 byte も変えない。引き渡しまでは planner が新しい base で項目 7 の通常の事実と、項目 8 の `planning` の条件を測り直す(軽い形には項目 7 も `planning` の条件も無い。確かめることは plan-work.md の段 `chain` が持つ)。branch の review は [development-flow.md](../development-flow.md) の「framework: review の記録の file」に従う。
- **積み直しで事実だけが動いたとき。** 次の 4 つの場合は、版を改めずに進める。(1) 行番号だけが変わった。(2) 項目 4 の外の file によって結果が変わり、範囲の中に絞った command では元のままである。(3) goal も条件も使わない数だけが変わった。(4) ほかの unit も行を足す file の一覧が別の unit の変更で変わり、この PR はその一覧を変えていない。どの場合にも、目的と範囲が変わらないこと、積み直した差分に reviewer-a の直すものが無いこと、PR の本文と unit の issue に、変わった事実と当たった file を書くことが要る。(2) では、絞った command とその結果も書く。(3) では、測る command が前と同じ終了の状態で終わることも要る。(4) では、条件の command の期待値をいまの base の一覧に置き換えると同じ command が緑になることも要り、文字どおりには赤になる条件の番号、置き換えた command とその結果を書く。どれかが成り立たなければ、止まって報告する。
- planner の引き渡しの報告には、実際の base の完全な id と、確かめた patch の SHA-256 か列の最初と最後の commit の完全な id を載せ、積み直すたびに更新する。引き渡し後に積み直した implementer は、報告を書き換えず、自分で実際の base で項目 7 を測り直し、「版と確定」に従って止まるかを判断する。
- planner は開いている PR との重なりを、調べた時刻とともに報告に記す(その時点の観測で、項目 7 に含めない)。実際の衝突は、implementer が [development-flow.md](../development-flow.md) の通常の review と積み直しの決まりに従って扱う。

### 旧来の given

ST-86 の merge より前に初版を書いた brief と、`contract` の brief の `given`。

- `given` は、planner が先に書く文や型を名指す。planner が brief と `given` を `bindings.yaml` の `identity` に従って実際の base に基準の commit として積み、push しない。implementer は、受け取った commit の列(patch ならそのまま commit にしたもの)を、基準の commit の列の先頭として使い、中身は PR の差分として review する。
- 指摘が `given` の変更を求めるとき、implementer は自分で直さず、planner に知らせる。planner が直して渡し、[development-flow.md](../development-flow.md) の「順番(関門が見るもの)。」が言う、あとから基準を直す形で、branch の先に足す。足したあとは、`planning` の条件のうち木の中身を見るものを確かめ直す。implementer は、当てる前に、報告が持つ `given` の sha256(commit なら完全な id)と手元の `given` を比べ、違えば止まる。

### 版と確定

- brief の版は file の SHA-256 で名指す。brief の byte が変わるときだけ新しい版とし、版の段落の数を 1 つ上げる。`dev` が進んで期待値や実測値だけを書き換える場合も同じである。積み直しだけ、同じ版の読み直し、`given` だけの直しでは版を改めない。版の分類と系列は [feedback-loop.md](./feedback-loop.md) の「brief の版の数え方」に従う。
- **説明だけを直した版**とは、直前の版と違うところが、版の段落、項目 7 の行 `measured:` の値、項目 8 の行 `fails when:` の値、(旧形の)項目 9 の list の各項だけに限られる版である。ほかのところは、行 `command:`・`expected:`・`when:` の全部も、項目 1 から 6 と 10 から 12 も、1 byte も違わない。ほかのところも直したら、新しい版を両方の reviewer が読む。
- 説明だけを直したときで、かつ直前の版が、もう一方の reviewer について確定の条件(その役の、その版の最後の round が clear であること、または `from` の連なり)を満たしているときは、指摘を出した reviewer だけが新しい版を読み、その版に対する clear な `brief` の round の `from` に、直前の版の sha256 を書く。これは、説明だけを直したという申告である。`findings` の round には `from` を書かない。
- brief が**確定**するのは、その版について、reviewer-a と reviewer-b の両方の clear な `brief` の round がそろい、その round の確認質問の全部に理由を返したときである(関門が見るのは round だけである)。その版を名指す round のほかに、説明だけを直した版では、指摘を出した reviewer の、その版を名指す最後の round が clear で `from` を持つときの、その `from` が名指す版に対する、もう一方の reviewer の、その版を名指す最後の round が clear であるものも数える。数えるのは、調べている役が、確定を調べる版(新しい版)を名指す round を 1 つも持たないときだけである。その役の、新しい版を名指す最後の round が `findings` なら、その版は数えない(`from` が名指す前の版に clear があっても、同じである)。説明だけの直しが続いたときは、版ごとに `from` をたどる。planner が brief を implementer に渡すのは、確定のあとである。round の形は、[development-flow.md](../development-flow.md) の「framework: review の記録の file」の「round。」が持ち、版を改めた brief の PR が merge に要る round は、同じ節の「merge の条件(関門が見るもの)。」が持つ。
- `from` のある版で説明だけを直したかの確かめは、[review-viewpoints.md](./review-viewpoints.md) の行「brief の goal と範囲に照らす」が持つ。brief には書かない。
- brief の文と、brief の round を頼む文は公開される。語の一覧を渡した文の走査を通っていない文を、この repository の issue か PR の題、本文、comment として外に出さない。語を見ない走査(一覧を渡さない走査、効く行が 0 本の一覧を渡した走査)は、通ったことにしない。
- implementer は作業の開始時と積み直しのたびに、実際の base で項目 7 の事実を(項目 7 を持つときは)すべて測り直す。例外は「planner だけが測る事実」の測定だけである。「項目の書き方」でいう項目 7 の事実が変わったときも、確かめられないときも、「実際の base と引き渡し」の「積み直しで事実だけが動いたとき。」の場合を除き、項目 12 に従って止まり、planner を通じて strategist に報告する。
- reviewer は残る文言の気づきを 1 回の round にまとめて返す。気づきと確認質問だけの答えは clear である(直すものと 3 往復の止め方は、[development-flow.md](../development-flow.md) の「review」の「答えの種類。」と「収束しないとき。」が持つ)。どの条件の意味も変えない言い回しだけの気づきで、PR の review で見たいものには、planner が `deferred to PR review` と記す。意味が変わるものは直すもので、繰り延べない。planner は繰り延べた点を引き渡しの報告に列挙し、implementer が PR の本文に写す。
- ほかに brief も `given` も変えない直すものには、planner が採否と理由を答える。理由を返しただけでは clear にならない(reviewer が同じ版を読み直して受け入れる)。

## 検証方法

| 確かめること | 手段 |
|---|---|
| unit の PR が brief を `docs/handoffs/<unit>.md` に持つこと、両方の reviewer の `brief` の round が [development-flow.md](../development-flow.md) の「merge の条件(関門が見るもの)。」のとおりにあること | 関門の `review-record` の検査(`gate judge` の `brief-round`) |
| `from` のある版で説明だけを直したこと | review(reviewer-a の `full` の round と reviewer-b の `intent` の round) |
| brief が基準の commit に積まれていること | 関門の `basis` の検査。path の class は `tools/shared/src/path-class.ts` と `basis-paths.tsv` が持つ |
| 項目の見出しと順が、軽い形か新形か旧形か SBI の plan の形の骨組みのとおりであること、項目が上の表の形を持つこと、`given` を書けない brief が書いていないこと | 関門の `brief-form` の検査(`gate judge`。読む範囲は上の「brief の形は」の規則。3 つの形と SBI の plan の形を読む。SBI の plan の形は、先頭と見出しだけを見る)と、review(`brief` の round。形が表の意味を持つこと) |
| 項目 8 の条件が、項目 1 の 1 つの文を判定し、取得や実行の失敗を合格にせず、項目 1 の文を判定しない条件を持たないこと(固定の枠の 2 つを除く)。項目 6 が名指すだけで手順を書かないこと、brief が file の中身を載せていないこと | review(`brief` の round。観点は [review-viewpoints.md](./review-viewpoints.md) の行「brief の goal と範囲に照らす」) |
| 行 `Kind:` が、記録の file の `kind` と同じ値であること、行 `Cast:` が記録の file の `cast` と同じであること | 関門の `brief-form` の検査(`gate judge`。判定する brief だけ)。判定しない brief では review(`full` の round) |
| PR の差分が項目 4 に収まること | 関門の `brief-scope` の検査(`gate judge`。SBI の plan の形では見ない)。項目 8 の、push する head と最後の head の全部の差分を見る条件(implementer の実行)と、review(`full` の round)も残る |
| 項目 7 と項目 8 の command が、書かれた結果を出すこと | implementer の実行(tool `gate brief-run`。`expected:` が `exit <数>` か `no output` で始まるものを、tool が判定する)と、reviewer-a の `full` の round(ほかの `expected:` と、`fails when:` の誤りで赤になること) |
| 初版の前の確認、証拠の受け渡しと手での照合、積み直した段階と実際の base、PR の重なりと繰り延べた点の扱い | review で項目 7 と command の出力、依頼、引き渡しの報告を、commit の親、patch か列、再実行の結果、PR の本文と照らす |
| 軽い形で書くべき brief が新形で書かれていないこと、確認質問への返事があること、3 往復で止まること、差分だけの読みが差分だけを読んだこと | review と運用(機械は見ない。`docs/known-gaps/` の 1 件ずつの file) |
| 新形と旧形で、項目 10 が任せたことのほかに、brief も standard も決めていないことを implementer が決めていないこと | review(`full` の round)。PR の本文の、項目 10 について書いた部分と照らす |
| 軽い形で、implementer が決めたことが Goal と Scope を変えておらず、PR の本文にあること | review(`full` の round)。PR の本文の、決めたことを書いた部分を、Goal と Scope と差分と照らす |

- `brief-run` は、`expected:` が `exit <数>` か `no output` で始まらない値と、`fails when:` の誤りで赤になることを判定しない(review が見る。[known-gaps.md](../../../../known-gaps.md))。

## 関連ドキュメント

- [PRIN-0012](../../../principles/common/PRIN-0012-follow-written-procedures.md) — 作業は書かれた手順に従う
- [PRIN-0013](../../../principles/common/PRIN-0013-made-from-a-source.md) — 仕組みの全部を、出典に基づいて作る
- [ARCH-0002](../../../architecture/system/common/ARCH-0002-sources-of-the-framework.md) — brief は出典ではない
- [development-flow.md](../development-flow.md) — review の記録の file、基準の commit、round
- [finding-ledger.md](../finding-ledger.md) — brief を書くときに行う、指摘の台帳の手順
- [playbook の台帳](../playbook-ledger.md) — unit の list を決める事態と、作業を計画する事態の手順は、ここから引く
- [work-item-forms.md](./work-item-forms.md) — PBI の brief と SBI の plan の形
