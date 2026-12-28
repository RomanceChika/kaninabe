---
doc_type: decision
scope: common
id: ADR-0023
status: accepted
targets: [development_process, documentation_structure]
date: 2026-12-04
norms: [PRIN-0006, PRIN-0007, PRIN-0012, ADR-0022]
---

# ADR-0023: playbook は役だけを書く — 役と値は slot の台帳に載せ、repository ごとの file で結ぶ

## Status

accepted (2026-12-04)

設計の PR の merge が採択である。review が収束しないうちは merge しない([development-flow.md](../../process/common/development-flow.md)「設計の PR を先に分ける場合」)。

---

## Context

### 背景

- [ADR-0022](./ADR-0022-written-procedures.md) で、作業は書かれた playbook に従うことにした。playbook は道具に依らない形で書く。
- それでも、review の手順を書くと、誰に・どう頼むかが要る。いまの [development-flow.md](../../process/common/development-flow.md) の「review」と、この repository の `AGENTS.md` は、2 つの reviewer を model と service の名前で名指し、頼み方(PR の comment と mention)も書いている。これを playbook に写すと、playbook がこの repository の道具に結び付き、product や後から増える道具では書き換えが要る。
- repository ごとに違う値は、ほかにもある: 関門が base から読む TSV(`required-contexts.tsv`・`privileged-workflows.tsv`・`basis-paths.tsv`)、走査が読む一覧と git config・環境変数・CI の secret、生成器が読む `product.md`、pin で読む `defective-versions.tsv`。どれも口はあるが、全部を名指す索引が無い。
- 値には、公開してよいもの、公開したくないもの(秘密ではない)、秘密のものがある。公開の repository でも同じ扱いができる置き場の決まりが要る。

持ち主の決定(2026-12-04): playbook は具体的な道具(model・service)に依らず役だけを書く。役に model・service・頼み方を結ぶのは repository ごとの file で、仕組みは自前で作る。同じように注入にした方が clean な箇所も含めて汎用的に設計する。値の置き場は、公開寄りの値と秘密寄りの値が混ざらないように分ける。

### 前提条件

- 関門は、PR が自分の規則を緩められないように、表を base から読む。この性質は TSV のまま保つ。
- 走査の語の一覧は、commit される file に書かない(CI の secret と、手元の git config・環境変数で渡す)。
- 「その actor が本当にその model か」「reviewer が結論を見せられずに読んだか」は、機械では見られない(同じ account から投稿される)。

---

## Decision

### 決定内容

**D1 slot の台帳。** playbook・関門・生成器・走査が名指す、repository ごとに結ぶ役と値を **slot** と呼び、その全数を台帳 1 枚に載せる: [`docs/rules/process/common/slot-ledger.md`](../../process/common/slot-ledger.md)(playbook の台帳の隣)。列は `slot` / `kind`(`role`・`value`)/ `read_by`(`agent`・`gate`・`generator`・`scan`)/ `bound_in`(結ぶ場所)/ `required` / `sensitivity` / `default` / `overridable` / `constraint` である。台帳は唯一の索引で、結ぶ場所は読む者で分ける: agent が読む役は新しい `bindings.yaml`、関門が読むものは既存の TSV(base から読む性質を保つ)、生成器が読むものは `product.md`、走査は既存の git config・環境変数・secret。既存の口は形を変えずに行として載せる。

**D2 役の語彙。** 最初の役は 5 つである: `planner`・`implementer`・`reviewer-a`・`reviewer-b`・`owner`。reviewer は書き込まない(`writes: false`)。`reviewer-a` と `reviewer-b` は別の actor である。reviewer は依頼する側の結論を見せられずに読む(機械では見られないので、台帳の `constraint` に宣言し、決まりで守る)。

**D3 `bindings.yaml`。** repository の根に置き、commit する。役ごとに `actor`(自由文 1 行)、`request`(閉じた種類: `session`・`subagent`・`pr-comment`・`chat`・`cli`)、`mention`(`request` が `pr-comment` のときだけ必須)、`writes`(reviewer は必須で `false`)を書く。`actor` と `request` はどの役でも必須で、binding の file は全部の役を結ぶ(欠けを許す key は置かない。穴になるため)。値は、その repository の実際の運用から書く。product では product の根の file を読み、framework の folder の中の file は読まない。

**D4 sensitivity。** 値の置き場を、値の扱いの 3 分類で分ける。公開の repository でも同じ台帳で扱うためである。

- `public`: 値を commit される file に書く。
- `private`: 秘密ではないが公開したくない値。手元では表示してよいが、commit も公開もしない。
- `secret`: 値を出力・log・PR に出さない。

`private` と `secret` の契約は**環境変数だけ**である。commit される `bindings.yaml` には環境変数の名前(参照)だけを書き、値は実行する環境の環境変数から読む。手元の Mac・Linux、cloud の container、CI、後から増える agent のどれでも同じ形になり、どの開発環境からも等しく届く。値を環境変数に入れる方法(git が無視する `.env`、keychain、password manager の CLI、CI の secret)は環境の側の選択で、この契約の外である。手元だけの binding の file は作らない(環境ごとに置き場と読み方が割れるため)。

**D4b 名前・見本・既定値。** 環境変数の名前は commit する(`bindings.yaml` の参照)。値は commit しない。`.env.example` は commit してよい file で、中身は `bindings.yaml` の `public` でない参照の名前と空の値(`NAME=`)だけであり、名前の集合は参照の集合と過不足なく一致する。参照が 1 つも無い repository は `.env.example` を置かない(空の file を作らない)。既定値を持てるのは `public` の slot だけで、slot の台帳の列 `default` に書く。`private` と `secret` の slot は既定値を持たない(既定値を台帳に書くと、値が commit されるため)。

**D4c 手元での上書き。** slot の台帳の列 `overridable` が `yes` の slot は、手元でだけ、環境変数 `<env_prefix>BIND_<slot を大文字にし、- を _ にした名前>` で上書きできる。在れば、手元ではその値が commit された binding に勝つ。CI と関門は上書きを読まず、commit された binding だけで判定する。`reviewer-a`・`reviewer-b`・`owner` は `no` である(review の独立と記録は、commit された binding に対して約束するものだから)。`planner` と `implementer` は `yes` である。既存の口の行は `no` である(上書きの変数を読まない)。上書きした値にも slot の `constraint` が掛かる。上書きが有効なとき、binding を読むコマンドは警告を出し、PR の本文の `## Procedure` に上書きした slot の名前を書く(`private` と `secret` の値は書かない)。いまは決まりだけで、機械は見ない(読むコマンドは段階 5)。

**D4a 複数の repository。** slot の台帳は framework に 1 つで(product では pin した版のもの)、binding は repository ごとである。1 台の機械に複数の repository があっても環境変数が衝突しないように、`bindings.yaml` の最上位に `env_prefix`(大文字・数字・`_` で、末尾が `_`)を必須で書き、`public` でない slot の参照は全部その prefix で始める。この repository の prefix は framework の名前から `KANINABE_` である。prefix の規則は `bindings.yaml` の参照にだけ掛け、既存の口(`SCAN_WORDS_FILE`・`SCAN_OWNER` など、prefix の無いいまの名前)はこの PR では変えない。

役の 5 つは `public` である。既存の口では、走査の語の一覧(`kaninabe.scanWords`・`SCAN_WORDS_FILE`・secret `SCAN_WORDS`)が `secret`、走査が許す持ち主の名前(`kaninabe.scanOwner`・`SCAN_OWNER`)が `private` である。既存の口は、この PR では形を変えず、いまの置き場のまま台帳に載せる(git config を消すと push の関門が変わるので、環境変数だけの契約に寄せるのは別の PR。下の「段階」)。

**D5 playbook は役だけを名指す。** playbook の段は任意の `by: <役>` を持つ(書くなら語彙のどれか。[frontmatter_policy.md](../../meta/standards/frontmatter_policy.md) の「playbook 専用」)。playbook は、`bindings.yaml` の `writes: false` の役(reviewer)の `actor` と、全部の `mention` の語を書かない(ほかの役の `actor` は一般の句なので、突き合わせない)。例外は、関門が読む `## Review` の記録の行の名前(`- opus:`・`- codex:`・`- basis-opus:`・`- basis-codex:`)を、その記号つきの形で書くことだけで、関門を変える PR まで続く([known-gaps.md](../../../known-gaps.md) の 59)。

**D6 review の playbook。** 台帳の「review を頼み、指摘を裁く」の行の playbook([review.md](../../process/common/playbooks/review.md))を役だけで書く。出典は development-flow の「review」と、この repository の `AGENTS.md` の「守ること」と「push の前の関門(public)」(`scripts/push-range.sh` の範囲を読み、`kaninabe.contentReviewed` を記録してから push する手順)である。push の前の内容の review をどの役が行うかは binding の事実なので、playbook の段には役を書かず、`note` に 1 文で書く。development-flow の「review」の節は、名指す reviewer がこの repository での binding であることを示す 1 文だけを足し、節の全面の書き直しは関門の PR に回す。

### 注入にしないもの

次は repository ごとに変えない。slot にしない。

- reviewer が独立の 2 者であること。
- 収束の定義。
- `## Review` の記録の形と、関門の照合。
- tag の形(`v` と版)。
- pin の folder(`kaninabe/`)。
- code hosting が GitHub であること。
- review の 3 往復と、答えを待つ 3 時間の閾値(いまは固定。slot にしない)。

### 機械で確かめられないこと

- 答えた actor が、本当に結ばれた model・service か(同じ account から投稿される)。
- reviewer が依頼する側の結論を見せられずに読んだか。
- `private` と `secret` の値そのものが別の場所に漏れていないか(test が見るのは、commit される `bindings.yaml` でその slot の値が環境変数の名前の形だけであることと、`.env` が無視されていて追跡されていないことまで。漏れは既存の secret の走査と語の走査が見る)。

### 段階

1. この PR: slot の台帳、`bindings.yaml`、sensitivity と環境変数の契約、playbook の `by`、review の playbook、document の test。
2. 関門の記録の行の名前を役の名前に変える(script・product の template・test と一緒に)。
3. PR の本文の末尾に書き込みの service が足す署名の bytes と、後段の選択を `product.md` の slot にする。
4. product の側で `bindings.yaml` を pin した台帳と突き合わせるコマンド。
5. binding を読むコマンド(同じ PR): いまの環境で、要る `private` と `secret` の slot の環境変数が欠けているかを、値を出さずに報告する。`bindings.yaml` から `.env.example` を書き出す。slot の値を使うコマンドは、値が欠けていれば、欠けた名前だけを挙げて止まる(値は出さない)。手元の上書き(D4c)を読み、上書きが有効なら警告を出し、`## Procedure` に上書きした slot の名前があることを確かめる。
6. 既存の口(走査の語の一覧と持ち主の名前の git config)を、環境変数だけの契約に寄せる(push の関門の変更と一緒に)。
7. 複数の repository で同じ値を使うときの共有の既定(いまは repository ごとの prefix の名前で重ねて持つ)。
8. `secret` の slot の値の取り方を選べるように広げる(`env` のほかに `oidc`。audience や provider のような公開してよい設定は `bindings.yaml` に書き、token は CI では OIDC で取り、手元では service の CLI の login か環境変数で取る)。この PR では key を足さない(使う slot が 1 つも無いものを schema に入れない)。実際に OIDC を使う service が出たときに、その service の対応を確かめてから key を足す。

### 適用範囲

- framework: slot の台帳、`bindings.yaml`(この repository のもの)、frontmatter_policy の `by`、review の playbook、placement_policy の 1 段落、development-flow の「review」の 1 文、document の test。
- product: 自分の根に `bindings.yaml` を置き、役を結ぶ。検査のコマンドは段階 4。
- この PR は関門・生成器・CLI の code を変えない。

---

## Consequences

### Positive（メリット）

- playbook が道具の名前を持たないので、同じ playbook を product と後から増える道具で使える。
- repository ごとに結ぶ値の全数が 1 か所に見え、結ぶ場所の実在を test が見る。
- 公開の値と公開したくない値・秘密の値の置き場が、台帳の列で決まる。

### Negative（デメリット・トレードオフ）

- 記録の行の名前は、段階 2 まで道具の名前のままで、playbook に狭い例外が残る。
- product の `bindings.yaml` は、段階 4 のコマンドが入るまで決まりと review で守る。

### Neutral（その他の影響）

- 既存の TSV・git config・環境変数・secret は、形も置き場も変わらない。

---

## Alternatives Considered

### Option 1: `product.md` に役と頼み方を足す

- **Pros**: 製品の宣言が 1 枚に集まる。
- **Cons**: `product.md` は生成器が読む製品の宣言で、framework の repository 自身にもある。agent の運用と生成の入力が混ざり、生成器の schema に手が入る。
- **Why rejected**: 読む者が違う値を 1 つの file に寄せると、片方の変更がもう片方の検査を動かす。

### Option 2: TSV だけで結ぶ

- **Pros**: 関門と同じ形で、base から読む性質をそのまま持てる。
- **Cons**: 役の値は入れ子(頼み方と mention の組)で、1 行の表に押し込むと列が役ごとに意味を変える。
- **Why rejected**: agent が読む値は関門が base から読む必要が無く、構造を持つ file の方が誤りを test で見つけやすい。

### Option 3: 全部を 1 つの YAML に寄せる

- **Pros**: 結ぶ場所が 1 つになる。
- **Cons**: 関門が base から読む TSV の性質を失うか、関門の code を書き直すことになる。語の一覧のような secret を同じ file に置けない。
- **Why rejected**: 台帳を唯一の索引にすれば、結ぶ場所を読む者ごとに分けたままでも全数が見える。

---

## Implementation

### Tasks

- [x] slot の台帳・`bindings.yaml`・sensitivity と環境変数の契約・frontmatter_policy の `by`・review の playbook・document の test(この PR)
- [ ] 関門の記録の行の名前を役の名前に変える
- [ ] 署名の bytes と後段の選択を `product.md` の slot にする
- [ ] product の側で `bindings.yaml` を確かめるコマンド
- [ ] 要る環境変数の欠けを、値を出さずに報告するコマンド
- [ ] 既存の口を環境変数だけの契約に寄せる

### Timeline

- 開始: 2026-12-04
- 完了予定: 未定

---

## Related Decisions

- **Supersedes**: None
- **Superseded by**: None
- **Related**: [ADR-0022](./ADR-0022-written-procedures.md)(書かれた playbook に従う。台帳と playbook の形)
- **Blocks**: None
- **Blocked by**: None

---

## References

- [slot-ledger.md](../../process/common/slot-ledger.md)
- [review.md](../../process/common/playbooks/review.md)
- [development-flow.md](../../process/common/development-flow.md)
- [known-gaps.md](../../../known-gaps.md)(59・60)

---

## Notes

- 用語: slot・binding・actor・playbook・PR は英語のまま使う。新しい日本語の造語は足さない。

**追記(2026-12-10。casts その 1)**: `implementer`・`reviewer-a`・`reviewer-b` の block は `writes` だけを持つ。`planner` と `owner` は D3 の key のままである。誰が役を担い、どの service と model で、どう頼むかは actor の block が持つ。cast は 3 つの役に 3 つの actor を割り当て、`state` を持つ。service の block は、公開の前の guard の務めを満たす手段を宣べる。台帳に第 3 の種類 `table` が入り、`implementer` はもう上書きできない。形は [slot の台帳](../../process/common/slot-ledger.md)にある。この補遺は、これらの点について D3、D4c(どの役が上書きできるか)、D5(playbook が書いてはならない名前)が言うことを置き換える。その 3 つの段落は書かれたままで残す。

**追記(2026-12-13。casts その 2)**: 2 つの service に作業を分けるため、planner の役を 2 つに分ける。役は 6 つで、どれも `public` である。`strategist` は unit の list と優先順位を決める。cast の外で repository ごとに 1 つ、`owner` と同じ形で結ぶ。手元で上書きできる役は `strategist` だけである。`planner` は cast の 4 つ目の役で、block は `writes: true` だけを持つ。1 つの unit の brief と `given` を書き、brief の round を頼む。commit を書いてよいが、push しない。少なくとも一方の reviewer は brief を書いた者とは別の service で読む。形と条件は [slot の台帳](../../process/common/slot-ledger.md)にある。この補遺は、これらの点について D2、D3、D4c、D4a のあとの役の数と前の追記が言うことを置き換える。

**追記(2026-12-13。casts その 3)**: Codex CLI に `implementer` を頼む `astraimpl`、`reviewer-a` を頼む `astrareview`、`planner` を頼む `astraplan` を `active` として加える。どの cast でも、PR の comment で答えを受け取る `reviewer-b` は引き続き `codex` が担う。Codex CLI の actor `astra-cli` は service `openai-cli` に載る。`reviewer-b` の `codex` が載る `openai` とは起動の方法も記録の持ち方も違うので、C3 は別の service として数える。service を分けるのは、起動と記録の持ち方が違うからである。C3 の model の条件が比べるのは、宣言された model の名前だけで、実行時の model や提供元の独立を確かめるものではない(同じ提供元であることは、この条件では見ない)。

**追記(2026-12-15。AGENTS.md を軽くした)**: D6 が出典に挙げた `AGENTS.md` の「守ること」の merge と review の規則と「push の前の関門(public)」は、[push-and-merge.md](../../process/common/standards/push-and-merge.md) に移った(意味は変えていない)。

**追記(2026-12-17。casts その 4)**: `planner` と `implementer` をともに `astra-cli` に頼む `astra` を `active` として加える(C7 は、この 2 つの役が同じ actor であることを許す)。`reviewer_a` は Claude の `opus`、`reviewer_b` は `openai-cli` とは別の service `openai` の `codex` で、どちらも `default` と同じである。3 つの actor(`astra-cli`・`opus`・`codex`)の `name`(`Codex CLI`・`Opus`・`Codex`)と `model`(`gpt-6.3-astra`・`opus`・`codex`)はそれぞれ互いに異なる。`reviewer_b` の service `openai` は `implementer` の service `openai-cli` と異なる(C3)。`planner` の `model` はどちらの reviewer の `model` とも異なる。`planner` の service `openai-cli` は `reviewer_a` の service `anthropic` と異なる(C7)。Codex CLI を起動する session は、`bindings.yaml` の `actor-astra-cli` の `model` を `-m` に渡す。その回の header の行 `model:` は、頼んだ名を写すだけで、応えた model を確かめるものではない(`codex-cli 0.177.1` で測った)。session は、その行の名を、その回の使用記録の note に書く(行が無いときは、無かったと書く)。note が残すのは頼んだ名で、model が確かめられたという意味にはならない。公開の前の読み手の model は別のもので、`service-openai-cli` の `guard_read_model`(`opus`)が持ち、`guard_read` の `declared` の意味は変わらない(C5 は、この model が implementer の `model` と異なることを求める)。使用記録はこの repository の外にあり、この追記は、その形も持ち方も決めない。cloud の `reviewer-b` の `codex` は、この追記の対象に含めない。

**追記(2026-12-19。casts その 5)**。D2 と casts その 1〜4 のうち、役ごとに異なる actor を求める記述と、次の旧 C3・C7 の条件を置き換える。

- 旧 C3 は、`implementer`・`reviewer_a`・`reviewer_b` の `name` と `model` がそれぞれ互いに異なり、`reviewer_b` の `service` が `implementer` と異なることを求めた。
- 旧 C7 は、`planner` の `model` がどちらの reviewer とも異なり、`service` が少なくとも一方の reviewer と異なることを求めた。

service や model を分けても、書き手の作業の文脈を引き継げば、独立に読めない。そこで独立は、書き手と読み手が別の session で別の役を担い、書き手の作業の文脈を共有しないことだとし、brief の書き手にも同じに適用する。この独立の中身は [team-organisation.md](../../process/common/standards/team-organisation.md) の「独立」が持つ。

同じ actor が書き手と読み手を兼ねても、両 reviewer を兼ねてもよい。独立について機械で確かめるのは、cast に 4 つの役が別々に宣言されていることまでである。actor とその `name`・`model`・`service` の一致を拒まない。既存の cast はそのまま使い、session の分け方と何を渡したかは運用で確かめる。公開の前の読み(C5)は変えない。

**追記(2026-12-20。casts その 6)**。casts その 4 の C5 と、その 5 の「公開の前の読み(C5)は変えない」を置き換える。model 名の違いからは、書き手の文脈を引き継いだかどうかは分からない。公開確認の読み手と `implementer` の model 名が同じでもよい。

公開確認の読み手は cast の役ではなく、その model を `implementer` の service で指定する。そこで、その 5 の「別の役を担う」は公開確認には適用しない。頼んだ側が、書き手と別の session で読み、書き手の文脈や結論を引き継がなかったことを確かめる([team-organisation.md](../../process/common/standards/team-organisation.md) の「独立」)。独立について機械で見る範囲はその 5 のままである。

`planner`・`implementer`・`reviewer_a` を `astra-cli`、`reviewer_b` を `codex` に頼む `astraall` を加える。`service-openai-cli` の `guard_read_model` を `opus` から `gpt-6.3-astra` に変える。同じ service を使う `astraimpl` と `astra` の公開確認にもこの変更が及ぶ。`declared` の意味は変わらない。

**追記(2026-12-23。役ごとの名指し)**。D2 と casts その 1〜6 のうち、「cast の block が、役の担い手を選ぶ唯一の値である」と読める記述を置き換える。unit の記録の `cast` と brief の行 `Cast:` は、cast の名前か、4 つの役に actor を名指す 1 つの文字列 `planner=<actor>,implementer=<actor>,reviewer-a=<actor>,reviewer-b=<actor>` のどちらかを取る。後のほうは、cast の block を足さずに unit ごとに担い手を選ぶためで、役の責務も独立の決まり(C3・C5・C7)も変えない。

- 名指しにも `active` の cast と同じ条件が掛かる。base の `bindings.yaml` に無い actor、整っていない service の block、C6 を満たさない implementer の service は通らない(関門は `binding-cast` を出す)。PR は自分の head で actor や service を足して、自分を通すことはできない。
- 名前の cast と名指しは、同じ 4 つの actor を指していても別の値として比べる。名前で選ぶ記録と brief への判定は変えず、cast の block の列挙と `cast-default` は残る。
- どの cast の block も名指さない actor の block は、error でない(A2 を外す)。名指しだけで使う actor を置けるようにするためである。service の block が無い actor は、cast が名指さなくても A3 が拒む。どの actor も名指さない service の block は、S5 のとおり error のままである。
- この決まりは、宣言した担い手と、実際に動いた担い手のずれを見ない。それは別の unit が扱う([known-gaps.md](../../../known-gaps.md) の 76)。

**追記(2026-12-24。planner の `given`)**。casts その 2 の「1 つの unit の brief と `given` を書き」を置き換える。`given` を書けるのは `Kind: contract` の brief だけで、文書と規約を作る unit では、planner は成果物を commit として作り、implementer がそれを運ぶ。役の数、`planner` が push しないこと、reviewer の独立は変わらない。

**追記(2026-12-24。公開の前の読み手を CLI の前提から外す)**。casts その 6 を引き継ぎ(その model を `implementer` の service で指定する点は置き換え)、公開確認の読み手の独立を、起動の方法(CLI か)と model の違いのどちらにも置かない。cloud の環境で、service が持つ別 session(サブエージェントを含む)の読み手を使って、通常の `git push` で PR まで通せるようにするためである。

- 独立は、(1) 実装者とは別の session、(2) 実装者の結論を渡さない、(3) 実際に push する差分と commit message を読み、その範囲に対して公開可否を答える、の 3 つである。セルフレビューは不可で、同じ model でもよい。範囲が変われば読み直し、実際の担当・経路・対象の範囲は、各 push の前に手元に記録して照合し、PR の `## Procedure` は要約の転記先とする。読み手か範囲を確認できなければ止まる。画面からの公開は使わず、既存の CLI の役を名乗らせて通すこともしない。
- S3(`declared` は `start: "session"` のときだけ)を欠番にする。`guard_read_model` は任意の記録の値にし、読み手の model を名指す役目を外す。C5・C6・I 群と、commit・pre-push の hook、`local-pass`、語・秘密・個人情報の走査、commit の identity、範囲 id の照合、ready と merge の条件は変えない。
- cloud の実装者を、cast を足さずに、service block `service-openai-cloud` と actor block `actor-codex-cloud` の 2 つだけで登録する。記録は役ごとの名指し(`implementer=codex-cloud`)で通す。値は宣言であり、実際の GitHub への push での確かめは、このあとの小さな実作業で行う。通らなければ行を外す。実装者が PR の題と本文を書いて出すので、`guard_texts` は `sender` である。`guard_read: "declared"` は、service が別の session の読み手を用意できるという宣言で、独立かどうかは毎回の読みが決める。

**追記(2026-12-28。brief と plan の分け)**。2026-12-13、2026-12-23、2026-12-24(planner の `given`)の追記のうち、planner が brief と `given` を書くことと、brief の行 `Cast:` を置き換える。brief は strategist が、plan は planner が書く。`given` と `Cast:` の行は無く、担い手は unit の記録の `cast` だけが言う。役の数と独立の決まりは変わらない。
