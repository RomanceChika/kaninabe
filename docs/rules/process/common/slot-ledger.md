---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0006, PRIN-0007]
decisions: [ADR-0023]
---

# slot の台帳 — repository ごとに結ぶ値と、結ぶ場所の唯一の索引

playbook と関門と生成器は、具体的な道具(model・service)や repository ごとの値を名指さず、**slot** を名指す。slot に値を結ぶのは repository ごとの file である。どの slot があり、どこで結び、どう扱うかを、この台帳 1 枚が持つ。台帳は framework に 1 つで(product では pin した版のもの)、binding は repository ごとである([ADR-0023](../../decisions/common/ADR-0023-slots-and-bindings.md))。

## 目的

- playbook が役(`reviewer-a` など)だけを書き、どの model・service がその役を担うかを repository ごとに結べるようにする。
- repository ごとに結ぶ値の全数を 1 か所に集め、結ぶ場所の実在と値の形を document の test で見る。
- 公開してよい値と、公開したくない値・秘密の値を、同じ台帳で扱えるようにする(値の置き場を `sensitivity` で分ける)。

## 全体の手順・流れ（概要）

0. 作業で役や値が要ったら、下の「台帳」の表で slot を引く。
1. `bound_in` が指す場所から値を読む。役の slot は、作業している repository の根の `bindings.yaml` から読む(product では product の根の file であり、framework の folder の中の file ではない)。
2. `bound_in` に値が無い、または台帳に slot が無いときは、値を作らずに止まって報告する([no-procedure.md](./playbooks/no-procedure.md))。

## 関連ドキュメント

- [ADR-0023](../../decisions/common/ADR-0023-slots-and-bindings.md) — slot と binding を決めた記録
- [playbook-ledger.md](./playbook-ledger.md) — playbook の台帳。playbook の段は役を `by` で名指す
- [frontmatter_policy.md](../../meta/standards/frontmatter_policy.md) — playbook の `by`(「playbook 専用」)

## 詳細（任意）

### 台帳

列は 9 つで、順も名前も固定である。

- `slot`: slot の名前。小文字・数字・ハイフンの語で、2 行で重ならない。
- `kind`: `role`(作業の担い手)・`value`(値)・`table`(`bindings.yaml` の top level の block)のどれか。`table` の行は、同じ前置きで始まる block の族 1 つ(`actors`・`casts`・`services`)か、1 つの block `identity` を表す。
- `read_by`: 読む者。`agent`・`gate`・`generator`・`scan` のどれか 1 つ。
- `bound_in`: 結ぶ場所。1 つ以上を `・` で区切り、それぞれをコードの書式で書く: repository の根からの path、`git config <key>`、`env <名前>`(環境変数)、`secret <名前>`(CI の secret store の secret)。
- `required`: `yes` か `no`。`yes` の slot は、repository が必ず結ぶ。
- `sensitivity`: `public`・`private`・`secret` のどれか 1 つ(下の「sensitivity」)。
- `default`: 既定値。持てるのは `public` の slot だけで、無ければ空にする。`private` と `secret` の slot は既定値を持たない。
- `overridable`: `yes` か `no`。`yes` の slot は、手元でだけ環境変数で上書きできる(下の「手元での上書き」)。
- `constraint`: 値の決まり(1 行)。

| slot | kind | read_by | bound_in | required | sensitivity | default | overridable | constraint |
|---|---|---|---|---|---|---|---|---|
| strategist | role | agent | `bindings.yaml` | yes | public |  | yes | 責務と受け渡しは [team-organisation.md](./standards/team-organisation.md) が持つ |
| planner | role | agent | `bindings.yaml` | yes | public |  | no | 責務と受け渡しは [team-organisation.md](./standards/team-organisation.md) が持つ。`writes: true` |
| implementer | role | agent | `bindings.yaml` | yes | public |  | no | 責務と受け渡しは [team-organisation.md](./standards/team-organisation.md) が持つ。`writes: true` |
| reviewer-a | role | agent | `bindings.yaml` | yes | public |  | no | 責務と独立は [team-organisation.md](./standards/team-organisation.md) が持つ。書き込まない(`writes: false`)。 |
| reviewer-b | role | agent | `bindings.yaml` | yes | public |  | no | 責務と独立は [team-organisation.md](./standards/team-organisation.md) が持つ。書き込まない(`writes: false`)。 |
| owner | role | agent | `bindings.yaml` | yes | public |  | no | 責務は [team-organisation.md](./standards/team-organisation.md) が持つ |
| actors | table | gate | `bindings.yaml` | yes | public |  | no | 役を担う者。1 人につき 1 つの block `actor-<name>` を置く |
| casts | table | gate | `bindings.yaml` | yes | public |  | no | 4 つの役(planner・implementer・reviewer-a・reviewer-b)をどの actor が担うか(`cast-<name>`。cast の名前の代わりに、役ごとの名指しでも決められる)。`cast-default` は必須で `active` |
| services | table | gate | `bindings.yaml` | yes | public |  | no | actor が動く service が、公開の前の guard の務めをどの手段で満たすか(`service-<name>`) |
| identity | table | gate | `bindings.yaml` | yes | public |  | no | PR の commit が持つべき author と committer(それぞれ name と email)と、commit の message の行の頭に置けない key。block `identity` が 1 つ、key はちょうど 5 つ |
| required-contexts | value | gate | `scripts/required-contexts.tsv` | yes | public |  | no | ruleset が求めてよい check の名前と、それを定める workflow。関門は base から読む |
| privileged-workflows | value | gate | `scripts/privileged-workflows.tsv` | yes | public |  | no | 特権の event で動く workflow の閉じた一覧。関門は base から読む |
| basis-paths | value | gate | `basis-paths.tsv` | yes | public |  | no | path を基準・生成物・実装に分ける一覧。関門は base から読む |
| migration-renames | value | gate | `supabase/migration-renames.tsv` | no | public |  | no | まだどの永続環境にも当てていない migration の振り直し(改名・削除)の宣言の表。置き場は migration の置き場と同じ親の直下(製品は `product.md` の宣言から引く)。無ければ何も許さない。関門(C23)は比較先の版から読む |
| scan-exclusions | value | scan | `scripts/scan-exclusions.tsv` | yes | public |  | no | 走査から外す file の名指しの一覧 |
| defective-versions | value | agent | `defective-versions.tsv` | yes | public |  | no | product が pin してはいけない版の台帳。framework の dev の先端から読む |
| product-declaration | value | generator | `product.md` | yes | public |  | no | 製品の宣言(仕様・生成物の置き場、使う仕様の種類) |
| scan-words | value | scan | `git config kaninabe.scanWords`・`env SCAN_WORDS_FILE`・`secret SCAN_WORDS` | yes | secret |  | no | 走査する語の一覧。git config と環境変数が持つのは一覧の file の path で、一覧そのものは commit される file に書かない |
| scan-owner | value | scan | `git config kaninabe.scanOwner`・`env SCAN_OWNER`・`env GITHUB_REPOSITORY_OWNER` | no | private |  | no | 走査が許す持ち主の名前。CI では platform が渡す変数を使う |

### sensitivity

値の置き場を、値の扱いで分ける。公開の repository でも、同じ台帳で扱えるようにするためである。

- `public`: 値を commit される file に書く(`bindings.yaml`、または `bound_in` の TSV と `product.md`)。
- `private`: 秘密ではないが、公開したくない値。手元では表示してよいが、commit も公開もしない。
- `secret`: 値を出力・log・PR に出さない。
- **契約は環境変数だけである。** `private` と `secret` の slot を `bindings.yaml` で結ぶときは、値の代わりに**環境変数の名前**(参照)だけを書き、値は実行する環境の環境変数から読む。どの開発環境・CI・agent でも同じ形になる。値を環境変数に入れる方法(git が無視する `.env`、keychain、password manager の CLI、CI の secret など)は環境の側の選択で、この契約の外である。
- **環境変数に値を入れる例(契約の外)。** 次の 2 つは例であり、決まりではない。名前の `EXAMPLE_TOKEN` は架空のもので、実在の secret の名前ではない。`.env` と `.envrc` は git が無視する file で(`.gitignore` の `.env*`。`.env.example` だけは `!.env.example` で除く)、追跡しない。

  (1) git が無視する `.env`(1 行に `EXAMPLE_TOKEN=...` の形)を、いまの shell に読み込む。

  ```sh
  set -a; . ./.env; set +a
  ```

  (2) macOS の keychain から流す。direnv を使うなら、同じ行を repository の根の `.envrc` に置く。この例は、この木の検査では確かめていない(macOS の上でしか動かない)。

  ```sh
  export EXAMPLE_TOKEN="$(security find-generic-password -s EXAMPLE_TOKEN -w)"
  ```

- 既存の口(走査の語の一覧と持ち主の名前の git config・環境変数・secret)は、いまの置き場のまま載せる。環境変数だけの契約に寄せるのは後の段階である([ADR-0023](../../decisions/common/ADR-0023-slots-and-bindings.md) の「段階」)。
- `private` と `secret` の slot の `bound_in` は、値を持つ commit される file を指さない(`bindings.yaml` に環境変数の名前を書く場合を除く)。
- **環境変数の名前は commit する。** 名前は `bindings.yaml` の参照として commit し、値は commit しない。`.env.example` は commit してよい file で(`.gitignore` の `!.env.example`)、中身は `bindings.yaml` の `public` でない参照の名前と空の値(1 行に `NAME=`)だけである。名前の集合は `bindings.yaml` の `public` でない参照の集合と過不足なく一致する。参照が 1 つも無い repository(いまのこの repository)は `.env.example` を置かない(空の file を作らない)。
- **機械で見られる範囲。** document の test が見るのは、commit される `bindings.yaml` で `public` でない slot の値が `env_prefix` で始まる環境変数の名前の形(`^[A-Z][A-Z0-9_]*$`)だけであること、`private` と `secret` の slot が既定値を持たないこと、`.env.example` が在れば名前と空の値だけで参照と過不足なく一致すること、`.env` と `.envrc` が git に無視され、在っても追跡されていないことまでである。値そのものが別の場所に漏れていないかは、既存の secret の走査と語の走査が見る。

### 手元での上書き

- `overridable` が `yes` の slot は、手元でだけ上書きできる。上書きの環境変数は `<env_prefix>BIND_<slot>` で、`<slot>` は slot の名前を大文字にし、`-` を `_` にしたものである(この repository の `strategist` なら `KANINABE_BIND_STRATEGIST`)。この変数が在れば、手元ではその値が commit された binding に勝つ。
- CI と関門は上書きを読まず、commit された binding だけで判定する。
- `planner`・`implementer`・`reviewer-a`・`reviewer-b`・`owner` は上書きできない(`no`)。review の独立と記録は、commit された binding に対して約束するものだからである。`planner` と `implementer` は、関門が cast を base の commit された file から読み、手元の上書きを読む者がいないので、上書きしても効かない。既存の口の行も `no` である(上書きの変数を読まない。走査の設定は、いまの scripts の順で環境変数が git config に勝つが、これはこの上書きの仕組みではない)。
- 上書きした値にも、その slot の `constraint` が掛かる。上書きが有効なとき、binding を読むコマンドは警告を出し、PR の本文の `## Procedure` に上書きした slot の名前を書く(`private` と `secret` の slot の値は書かない)。
- **いまは決まりだけで、機械は見ない。** binding を読むコマンドがまだ無いので、上書きを読む実装・警告・`## Procedure` への記載の確かめは後の PR である([known-gaps.md](../../../known-gaps.md) の 60)。document の test が見るのは、列の値と、上書きできない役が `no` であることまでである。

### `bindings.yaml` の形

repository の根に置き、commit する。top level の key は、次の 4 種類のどれか 1 つである(どれでもない key は error)。

1. `env_prefix`。
2. block の族の key: `actor-`・`cast-`・`service-` で始まり、続く部分がその族の名前の形に合うもの。値は block である。台帳に族の行(`actors`・`casts`・`services`)が無いときは、台帳に無い key と同じく error。`actors`・`casts`・`services` という名前そのものの key は error(族は block で結ぶ)。
3. この台帳の slot のうち `kind` が `role` か `value` で、`bound_in` が `bindings.yaml` のもの。
4. `identity`。値は block である。台帳に行 `identity` が無いときは、台帳に無い key と同じく error。

名前の形: actor と service の名前は `[a-z0-9]+(-[a-z0-9]+)*`、cast の名前は `[a-z0-9]+`、小文字の名前(model・app)は `[a-z0-9][a-z0-9.-]*`。値は二重引用符で囲んだ 1 行の文字列、`true` / `false`、または `[...]` の語の並びで書く。block の中の key は小文字と `_` だけで、block の中に block は無い。

- `env_prefix`: 必須。この file が名指す環境変数の名前の prefix で、大文字・数字・`_` からなり、末尾が `_` である(この repository では `KANINABE_`)。1 台の機械に複数の repository があっても環境変数が衝突しないためである。`public` でない slot の参照(環境変数の名前)は、どれもこの prefix で始まる。複数の repository で同じ値を使うときは、いまはそれぞれの prefix の名前で重ねて持つ。prefix の規則が掛かるのは `bindings.yaml` の参照だけで、既存の口(`SCAN_WORDS_FILE`・`SCAN_OWNER` など、prefix の無いいまの名前)は変えない。
- `planner`・`implementer`・`reviewer-a`・`reviewer-b` の block は、key を `writes` の 1 つだけ持つ。`planner` と `implementer` は `true`、2 つの reviewer は `false`。それ以外の key(`actor`・`request`・`mention`・`service`・`model` を含む)は error。誰がこの役を担うかは、cast が、または役ごとの名指しが決める。
- `strategist` と `owner` の block は、cast の外に repository ごとに 1 つずつ置く。`actor` と `request` が必須(`actor` は自由文 1 行)。`request` は `session`・`subagent`・`pr-comment`・`chat`・`cli` のどれか。`mention` は `request` が `pr-comment` のときだけ書き、そのときは必須。`writes` は任意で真偽。`service` と `model` は書かない。
- `required: yes` の slot(役の slot と、`table` の行の族)は、どれも `bindings.yaml` に結ぶ。族の行が `required: yes` なら、その族の block が 1 つ以上要る。
- `private` と `secret` の slot を `bindings.yaml` に書くときは、値の代わりに、値を持つ環境変数の名前を二重引用符で囲んで書く(`^[A-Z][A-Z0-9_]*$` の形で、`env_prefix` で始まる)。

#### 3 つの族

**`actor-<name>`**(誰が役を担うか): key は次のものだけ。

| key | 値 | 必須 |
|---|---|---|
| `name` | 空でない文字列。その actor の呼び名 | yes |
| `service` | service の名前 | yes |
| `model` | 小文字の名前 | yes |
| `request` | `session`・`subagent`・`pr-comment`・`chat`・`cli`・`task` のどれか。頼み方 | yes |
| `mention` | `@名前` を空白 1 つで区切ったもの | `request` が `pr-comment` のときだけ書き、そのときは必須 |

**`cast-<name>`**(4 つの役を誰が担うか。C1): key はちょうど 5 つ。

| key | 値 |
|---|---|
| `state` | `"active"` か `"candidate"`。`candidate` は、書いてあっても使えない |
| `planner`・`implementer`・`reviewer_a`・`reviewer_b` | actor の名前。block `actor-<その名前>` が在る。`reviewer_a` は役 `reviewer-a`、`reviewer_b` は役 `reviewer-b` |

**`service-<name>`**(公開の前の guard の務めをどの手段で満たすか。S1): 次の key だけ。`guard_read_model` のほかは全部必須。

| key | 値と、宣べること |
|---|---|
| `guard_scan`・`guard_words`・`guard_refuse` | `before` か `after`。secret の走査・語の検査・拒否が、公開の前に起きるか、後か |
| `guard_read` | `confirmed`・`declared`・`unconfirmed`。公開の前の読み手(書き手とは別の session で、書き手の結論を受け取らずに読む者)を、その service が用意できることが、platform の記録で確かめられている(`confirmed`)か、service の側の宣言である(`declared`。起動の方法は問わない。CLI で起動することも、別 model であることも求めない)か、分からない(`unconfirmed`)か。読み手が独立かどうかは、この値ではなく、毎回の運用が決める([push-and-merge.md](./standards/push-and-merge.md) の「push の前の関門(public)」) |
| `guard_read_model` | 任意。小文字の名前。読み手の model を記録に残したいときの値で、独立の根拠ではない(同じ model でもよい)。書く場合は小文字の名前の形に合う |
| `guard_texts` | `sender`・`none`。service が送る text を走査して読む(`sender`)か、text を送らない(`none`)か |
| `git_identity` | `clone`・`platform`・`unconfirmed`。git の identity が clone の設定にある(`clone`)か、platform が設定して測れる(`platform`)か、分からない(`unconfirmed`)か |
| `setup` | `environment`・`script`。環境の準備をどこでするか |
| `network` | `policy`・`off`。作業の間の network |
| `inputs` | `any`・`public-only`。環境が持つもの |
| `start` | `session`・`task`。1 つの作業の始め方 |
| `app` | 小文字の名前。service の comment が hosting service の上で現れる app の短い識別子。service ごとに異なる |

**`identity`**(commit の identity): block は 1 つで、key はちょうど次の 5 つ。

| key | 値 |
|---|---|
| `author_name`・`author_email` | PR の commit の author の name と address |
| `committer_name`・`committer_email` | PR の commit の committer の name と address |
| `refused_keys` | `[...]` の語の並び。commit の message の行の頭に置けない key |

block が整っているとは、key がちょうどこの 5 つで、4 つの文字列がどれも次の(a)から(d)を満たし、`refused_keys` が 1 つ以上の語の並びで、各語が `^[a-z][a-z0-9-]{0,63}$` の形で、同じ語が 2 度無いことである。(a) 空でない。(b) UTF-8 で 256 byte 以下。(c) U+0000 から U+001F、U+007F、U+FFFD、`<`、`>` を含まない。(d) 空白と `,`・`:`・`;`・`"`・`'`・`\` のどれかで始まらず、終わらない。理由: git は commit を作るとき、name と address の両端から空白・制御文字と(d)の文字を取り除き、`<` と `>` はどこにあっても取り除く。それらを含む block は、clone で作った commit のどれも持てない identity を求めてしまう。(c)が制御文字(文字列の中)・U+007F・U+FFFD について git より厳しいのは意図である(git はそれらを残す)。identity は普通の文字の 1 行だからである。

この block は `public` である。scan の持ち主の slot(`scan-owner`)は scan の入力で、private の repository が見せない名前であってよいので `public` でないが、commit の identity は、性質として、repository のどの commit にも書かれているからである。

#### 表のあいだの決まり

document の test(`tests/slot-ledger/`)が見る。各 rule に id がある。

- A2: (欠番。どの cast も名指さない actor block は error でない。役ごとの名指し(下の「関門」)だけで使う actor を、cast の block を足さずに置けるようにするためである。A3 が、名指されない actor にも service の block を求める。)
- A3: どの actor block の `service` にも、block `service-<その名前>` が在る(cast が名指さない actor も数える)。
- C2: `cast-default` が在り、`state` が `active`。
- C3: C1 の 4 つの役が別々に宣言されていること(機械で見るのはここまで)。同じ actor の兼任や `name`・`model`・`service` の一致は拒まない。独立の中身は [team-organisation.md](./standards/team-organisation.md) の「独立」が持つ。
- C4: 4 つの役の actor の `service` それぞれに block `service-<その名前>` が在る。
- C5: 公開確認の読み手は書き手(`implementer`)と別の session で読む。読み手は新しい役に数えず、独立について機械で見るのは C3・C7 の 4 つの役の別々の宣言までである。`guard_read_model` と `implementer` の actor の `model` の一致は拒まない。独立の中身は [team-organisation.md](./standards/team-organisation.md) の「独立」が持つ。
- C6: `state` が `active` の cast では、implementer の service block は `git_identity` が `unconfirmed` でなく、`guard_read` が `confirmed` か `declared` である。
- C7: C3 が見る 4 つの役の別々の宣言に `planner` が入っていることの確認である。C7 だけの拒否条件は持たない。
- S2: `guard_scan`・`guard_words`・`guard_refuse` の `after` は、`network: "off"` かつ `inputs: "public-only"` のときだけ。
- S3: (欠番。`guard_read: "declared"` は `start` を問わない。公開の前の読み手の独立は、起動の方法でも model でもなく、別の session であること、書き手の結論を渡さないこと、実際に push する範囲を読んで答えたことで決まるからである。)
- S5: どの actor も名指さない service block は error。2 つの service block が同じ `app` を持つのも error。
- I1: block `identity` の key は、ちょうど 5 つ(`author_name`・`author_email`・`committer_name`・`committer_email`・`refused_keys`)である。
- I2: `identity` の 4 つの文字列は、どれも整っている(上の(a)から(d))。
- I3: `identity` の `refused_keys` は 1 つ以上の語の並びで、各語は形に合い、同じ語が 2 度無い。

3 つの文:

- **公開の前の読み手は、service の宣言からは決まらない。** `guard_read` が `declared` でも、毎回の読みが別の session で、書き手の結論を渡さず、実際に push する範囲に対して行われたことは、頼んだ側が確かめて記録する。確かめられなければ止まる。
- **確かめられていないものは「満たした」ことにしない。** implementer の service の `guard_read` か `git_identity` が `unconfirmed` の cast は `candidate` である。`declared` は、読み手を用意できることが実行で確かめられたという意味ではない。
- **値は宣言である。** test が証明するのは表のあいだの整合で、環境が宣言どおりであることではない。

関門(`gate review-record`)は、base の `bindings.yaml` から、`cast-default` と、head の記録が名指す割り当て(それぞれの 4 つの役の actor と、その actor の service)を読む。割り当ては、cast の名前 1 つか、役ごとの名指しの 1 つの文字列 `planner=<actor>,implementer=<actor>,reviewer-a=<actor>,reviewer-b=<actor>` のどちらかである(`<actor>` は actor の名前の形で、4 つの役の全部をこの順に 1 度ずつ書く。役の欠け・同じ役の 2 度・別の順・ほかの形は、記録と brief の行の形の違反である)。名指しは、cast の block `cast-<名前>` を足さずに、`active` の cast と同じ条件で通る: 名指した 4 つの actor の block が base に在り、その service の block が整っていて、implementer の service が C6 を満たす。base に無い actor と、C6 を満たさない implementer の service は赤になる(`binding-cast`)。名指した actor が名指す service の block が無いときや、block の形が違うときも、通さずに赤になる(止まらない)。名前の cast と名指しは、同じ 4 つの actor を指していても別の値として比べる(PR の中での値の変更は赤)。名指しの actor を、どの cast の block も名指さなくてよい(A2 は無い)。cast の key が C1 の 5 つと違う場合、planner の actor かその service の block が整っていない場合も、cast が整っていないとする。planner の actor について読むのは、ほかの 3 つの役と同じく `service` と `model` だけである。planner の actor の service も、ほかの 3 つの役の actor の service と同じ決まりで見る。整っていない cast は、`candidate` であっても止まる(整っているかを、`active` かどうかより先に見る)。`cast-default` が整っていない(無い・形が違う・`active` でない)ときと、記録が名指す cast が整っていないとき(記録がその cast を PR の中で変えていれば、先にそちらが判定される)は止まる。base に無い cast、`candidate` の cast、PR の中の前の版の記録と違う cast を名指す記録は赤になる。`gate review-record` は base の file の block `identity` も読み、それが無いか整っていないときに止まる。`gate local-pass check` は head の file の同じ block を読む。

### 台帳の決まり

- slot を足す・消す・結ぶ場所を変えるときは、この台帳と、結ぶ場所の file を同じ PR で直す。
- playbook は役の slot だけを名指し(段の `by`)、cast が reviewer として名指す actor の `name` と、mention の語を書かない(reviewer を担わない actor の `name` は一般の句でよく、突き合わせない)。product の関門(template)が読む記録の行の名前(`## Review` の `- opus:` と `- codex:`)は、product の関門が記録の file に移るまで、道具の名前のままである(framework の関門が読む記録の file は、役の名前だけを書く)([known-gaps.md](../../../known-gaps.md) の 59)。
- 既存の結ぶ場所(TSV・git config・環境変数・secret)は、形を変えずに行として載せる。関門が base から読む性質は、TSV のまま保つ。
- この repository では、document の test(`tests/slot-ledger/`)がこの決まりを見る。product の側で `bindings.yaml` を確かめるコマンドは、まだ無い([known-gaps.md](../../../known-gaps.md) の 60)。
