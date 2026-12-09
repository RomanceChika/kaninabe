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
- `kind`: `role`(作業の担い手)か `value`(値)。
- `read_by`: 読む者。`agent`・`gate`・`generator`・`scan` のどれか 1 つ。
- `bound_in`: 結ぶ場所。1 つ以上を `・` で区切り、それぞれをコードの書式で書く: repository の根からの path、`git config <key>`、`env <名前>`(環境変数)、`secret <名前>`(CI の secret store の secret)。
- `required`: `yes` か `no`。`yes` の slot は、repository が必ず結ぶ。
- `sensitivity`: `public`・`private`・`secret` のどれか 1 つ(下の「sensitivity」)。
- `default`: 既定値。持てるのは `public` の slot だけで、無ければ空にする。`private` と `secret` の slot は既定値を持たない。
- `overridable`: `yes` か `no`。`yes` の slot は、手元でだけ環境変数で上書きできる(下の「手元での上書き」)。
- `constraint`: 値の決まり(1 行)。

| slot | kind | read_by | bound_in | required | sensitivity | default | overridable | constraint |
|---|---|---|---|---|---|---|---|---|
| planner | role | agent | `bindings.yaml` | yes | public |  | yes | 作業を計画し、台帳の行と PR の切り方を決める |
| implementer | role | agent | `bindings.yaml` | yes | public |  | yes | 変更を書き、review を頼み、指摘を裁き、記録を書く |
| reviewer-a | role | agent | `bindings.yaml` | yes | public |  | no | 書き込まない(`writes: false`)。reviewer-b と別の actor。依頼する側の結論を見せられずに読む(機械では見られない。決まりで守る) |
| reviewer-b | role | agent | `bindings.yaml` | yes | public |  | no | 書き込まない(`writes: false`)。reviewer-a と別の actor。依頼する側の結論を見せられずに読む(機械では見られない。決まりで守る) |
| owner | role | agent | `bindings.yaml` | yes | public |  | no | repository の持ち主。持ち主だけが出せる判断と承認を出す |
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

- `overridable` が `yes` の slot は、手元でだけ上書きできる。上書きの環境変数は `<env_prefix>BIND_<slot>` で、`<slot>` は slot の名前を大文字にし、`-` を `_` にしたものである(この repository の `implementer` なら `KANINABE_BIND_IMPLEMENTER`)。この変数が在れば、手元ではその値が commit された binding に勝つ。
- CI と関門は上書きを読まず、commit された binding だけで判定する。
- `reviewer-a`・`reviewer-b`・`owner` は上書きできない(`no`)。review の独立と記録は、commit された binding に対して約束するものだからである。既存の口の行も `no` である(上書きの変数を読まない。走査の設定は、いまの scripts の順で環境変数が git config に勝つが、これはこの上書きの仕組みではない)。
- 上書きした値にも、その slot の `constraint` が掛かる。上書きが有効なとき、binding を読むコマンドは警告を出し、PR の本文の `## Procedure` に上書きした slot の名前を書く(`private` と `secret` の slot の値は書かない)。
- **いまは決まりだけで、機械は見ない。** binding を読むコマンドがまだ無いので、上書きを読む実装・警告・`## Procedure` への記載の確かめは後の PR である([known-gaps.md](../../../known-gaps.md) の 60)。document の test が見るのは、列の値と、上書きできない役が `no` であることまでである。

### `bindings.yaml` の形

repository の根に置き、commit する。top level の key は、`env_prefix` と、この台帳の slot のうち `bound_in` が `bindings.yaml` のものだけである(台帳に無い key は error)。

- `env_prefix`: 必須。この file が名指す環境変数の名前の prefix で、大文字・数字・`_` からなり、末尾が `_` である(この repository では `KANINABE_`)。1 台の機械に複数の repository があっても環境変数が衝突しないためである。`public` でない slot の参照(環境変数の名前)は、どれもこの prefix で始まる。複数の repository で同じ値を使うときは、いまはそれぞれの prefix の名前で重ねて持つ。prefix の規則が掛かるのは `bindings.yaml` の参照だけで、既存の口(`SCAN_WORDS_FILE`・`SCAN_OWNER` など、prefix の無いいまの名前)は変えない。

- 役の slot の値は写像で、key は次のものだけである。`actor` と `request` は、どの役でも必須である。値は二重引用符で囲んだ 1 行の文字列、`true` / `false`、または `[...]` の語の並びで書く。
  - `actor`: 必須。その役を担う者(自由文 1 行)。
  - `request`: 必須。頼み方。`session`・`subagent`・`pr-comment`・`chat`・`cli` のどれか 1 つ。
  - `mention`: `request` が `pr-comment` のときだけ書き、そのときは必須。comment に付ける mention を空白で区切って書く。
  - `writes`: 書き込むか。`reviewer-a` と `reviewer-b` では必須で `false`。
  - `service`: `implementer`・`reviewer-a`・`reviewer-b` では必須で、ほかの役には書かない。その役を担う service の名前(小文字・数字・`.`・`-`)。`reviewer-b` の `service` は `implementer` の `service` と異なる。
  - `model`: `implementer`・`reviewer-a`・`reviewer-b` では必須で、ほかの役には書かない。その役を担う model の名前(小文字・数字・`.`・`-`)。3 つの役の `model` は互いに異なる。関門(`gate review-record`)は base の `bindings.yaml` からこの 2 つを読む。
- `required: yes` の役の slot は、どれも `bindings.yaml` に結ぶ。`reviewer-a` と `reviewer-b` の `actor` は異なる。
- `private` と `secret` の slot を `bindings.yaml` に書くときは、値の代わりに、値を持つ環境変数の名前を二重引用符で囲んで書く(`^[A-Z][A-Z0-9_]*$` の形で、`env_prefix` で始まる)。

### 台帳の決まり

- slot を足す・消す・結ぶ場所を変えるときは、この台帳と、結ぶ場所の file を同じ PR で直す。
- playbook は役の slot だけを名指し(段の `by`)、`writes: false` の役(reviewer)の actor と、mention の語を書かない(ほかの役の actor は一般の句なので、突き合わせない)。product の関門(template)が読む記録の行の名前(`## Review` の `- opus:` と `- codex:`)は、product の関門が記録の file に移るまで、道具の名前のままである(framework の関門が読む記録の file は、役の名前だけを書く)([known-gaps.md](../../../known-gaps.md) の 59)。
- 既存の結ぶ場所(TSV・git config・環境変数・secret)は、形を変えずに行として載せる。関門が base から読む性質は、TSV のまま保つ。
- この repository では、document の test(`tests/slot-ledger/`)がこの決まりを見る。product の側で `bindings.yaml` を確かめるコマンドは、まだ無い([known-gaps.md](../../../known-gaps.md) の 60)。
