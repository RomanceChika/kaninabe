---
doc_type: meta
scope: repository
norms: [PRIN-0007, PRIN-0008]
decisions: [ADR-0005, ADR-0009]
---

# フロントマターポリシー — 項目の意味と、doc_type ごとの必須条件

**全ての文書に YAML フロントマターを付ける。** 目的は 3 つで、参照できること・依存関係を機械可読にすること・状態を管理できることである。本文だけで済ませると、文書同士の関係が散文の中に埋まり、機械からも人からも辿れなくなる(PRIN-0008)。

**執行者は `npm run verify` の M1 である。** M1 は共通必須(`doc_type` / `scope`)と、doc_type ごとの追加必須項目を見る。フロントマターが `---` で閉じていない文書も M1 としてエラーになる。**この文書の「doc_type ごとの必須フロントマター対応表」が検証器の実装の出典であり、表を変えるときは検証器と一緒に直す。**`intake` の行は、M1 ではなく `tests/rule-hierarchy/intake.test.mjs` が見る(検証器は `docs/intake` を読まない)。`docs/rules/` の下で `intake` を名乗る文書は、検証器の側にこの doc_type が無いので、M1 が未定義として警告する(結果は赤で、これは正しい)。process の行の `norms` だけは、M1 ではなく document の test(`tests/rule-hierarchy/`)が見る。

## フロントマター全項目一覧

### 1. 基本分類系（全文書共通）

| キー | 必須 | 意味 |
|---|---|---|
| `doc_type` | 必須 | 文書の種類。配置・参照・必須項目の判定の基点になる。値域は [doc_types.md](./doc_types.md) |
| `scope` | 必須 | 適用範囲。値域は `common` / `backend` / `frontend` / `repository` / `feature` |
| `id` | doc_type 依存 | 文書の一意識別子。形式は [id_policy.md](./id_policy.md) |

### 2. 参照・依存関係系（doc_type 依存）

**概念レベル**

| キー | 意味 |
|---|---|
| `norms` | この文書が従う規範・ルール。**違反したら問題**であるものの id を列挙する。参照が存在する場合に限り書く(directory_guide・architecture・process は例外。下記) |
| `decisions` | 内容が基づく意思決定(ADR)の id。任意だが推奨 |
| `definitions` | この文書が正とする定義の出典。定義が衝突したときに「どれが正か」を決める id |
| `targets` | その判断が影響する対象。**decision のみ**で必須 |

**実装レベル**

| キー | 意味 |
|---|---|
| `dependencies` | 実装が依存するリソース(データテーブル・サービス)。形式は [dependency_policy.md](./dependency_policy.md) |

- **本文で他の文書を参照したら、関係の種類に応じたキーの下に id を列挙する。** どのキーを選ぶかの基準は [reference_policy.md](./reference_policy.md) にある
- **`applies` / `derived_from` のような動詞的なキーを使わない。** 意味が曖昧になり、機械処理で破綻する
- README やまとまりの入口となる process 文書も、**まとまり全体に共通でかかる規範があれば `norms` を書く**

### 3. 状態・履歴管理系（主に decision）

| キー | 意味 |
|---|---|
| `status` | `proposed` / `accepted` / `superseded`。decision で必須 |
| `supersedes` | 置き換えた過去の ADR の id。decision の任意 |
| `deprecated` | 非推奨であることの宣言。全 doc_type の任意。非推奨でも参照は可能である |

### 4. 運用補助系（任意）

| キー | 意味 |
|---|---|
| `stability` | `high`(変わる見込みが低く、変えたときの影響が大きい)/ `medium`(状況によって変わりうる)/ `low`(変わる見込みが高い。試している段階) |

**`audience`（`ai` / `human` の書き分け）は廃止した。** 検証器（M1）が一度も読まない死語彙だったため（[ADR-0009](../../decisions/common/ADR-0009-retire-audience-key.md)）。AI 向けの文書かどうかは配置とファイル名・本文の宣言で示し、フロントマターのキーは持たない。新規に書かない。

**更新日の key は持たない。** いつ何を変えたかは git の履歴が持つ。文書の中に日付を二重に持たせない(PRIN-0007)。ただし `intake` の `date`(元ネタを受けた日。file 名の日付と同じ)と `meaning_review`(内容の review を通した日)は更新日ではなく、その件の出来事の日付である。`intake` の key(`date` / `source` / `meaning_review` / `body_sha256` / `state` と、state により加わる `went_to` / `verified_by` / `reason` / `merged_into`)の正は [intake_policy.md](./intake_policy.md) の表である。

### 5. domain_glossary 専用

| キー | 必須 | 意味 |
|---|---|---|
| `term_id` | 必須 | 用語の識別子。英語スネークケース(`product` / `business_relationship`) |
| `aliases` | 推奨 | 別名の一覧(日本語表記・英語表記・表記ゆれ)。検索と参照の精度を上げるためのもので、**別名が明確な場合にのみ**書く |

### 6. playbook 専用

playbook(`playbooks` という名の directory に置く手順書。`doc_type` は置き場の層のもので、process の箱では `process`、`meta/playbooks/` では `meta` である)は、**手順の中身を frontmatter の構造だけで持つ**。本文は題の行(H1)だけで、節を書かない。人が読む文は、別の置き場へ生成する(この file には書き戻さない)。決定は [ADR-0022](../../decisions/common/ADR-0022-written-procedures.md)、形の決まりは [template_policy.md](./template_policy.md) の「playbook の形」。対象は playbook だけで、ほかのルール文書の形は変えない(広げるのは別の決定)。

| キー | 必須 | 値の形 |
|---|---|---|
| `purpose` | 必須 | 1 行の文字列。この手順を終えると何が達成されているか |
| `applies_when` | 必須 | 文字列の並び(1 つ以上)。この手順を使う事態。台帳の行の `situation` はこの並びのどれかと同じ文字列である |
| `read_first` | 必須 | 文字列の並び(1 つ以上)。各要素は文書の id(`PRIN-0012` など、[id_policy.md](./id_policy.md) の形)か path。path のあとに ` の「{見出し}」` を続けて節を、さらに ` の「{太字の項目}」` を続けて節の中の項目を指してよい。要素のうち 1 つ以上は、その playbook が実施する standard の文書の path である([subcategory_policy.md](./subcategory_policy.md) の「重複を避けるルール」) |
| `steps` | 必須 | 写像の並び(1 つ以上)。各要素の key は下の表のものだけ |
| `stop_conditions` | 必須 | 文字列の並び(1 つ以上)。いつ止まって人に報告するか |
| `record_in_pr` | 必須 | 文字列の並び(1 つ以上)。PR の本文の `## Procedure` に何を書くか |
| `note` | 任意 | 文字列。補足の自由文 |

`steps` の各要素:

| キー | 必須 | 値の形 |
|---|---|---|
| `id` | 必須 | 小文字・数字・ハイフンの語。同じ playbook の中で重ならない |
| `do` | 必須 | 文字列。何をするか |
| `done_when` | 必須 | 写像の並び(1 つ以上。全部が満たされて段が終わる)。各要素は `{command, expect}`(実行するコマンドと、その期待の結果。どちらも文字列)か `{artifact}` のどちらか一方の形。`artifact` は自由文ではなく、`path:{path}`・`url:{URL}`・`pr-section:## {見出し}`(PR の本文の名前つきの節)・`report:{項目}@{届け先}`(頼んだ者に返す報告)・`by-request:{役}:{項目}`(形がその役の `request` で決まる成果物。`request` は、その unit の cast がその役に名指す actor の `request`(その unit の cast とは、その unit の brief の行 `Cast:` が名指し、PR の記録の file の `cast` が名指す cast である。記録の file ができる前は brief の行が決め、できたあとは 2 つが同じ cast を指さなければならない。行が無いこと、key が無いこと、`default` は、どれも同じ cast である。指していないあいだは、先の人に頼む前に決める指摘である。どちらも名指さないとき、また行も key も持たない repository では `default` である)。`strategist` と `owner` は、その役の block の `request`)のどれかの形で書く。`by-request:` は、その役の `request`(上の定め)が `pr-comment` なら `url:{項目の comment}` として、それ以外なら `path:{項目を保存した file。working tree の外に置き、公開の PR に手元の絶対 path を書かない}` として読み、満たすのはその 1 つの形だけである(もう一方の形の成果物は要らない)。役ごとに 1 つずつ書くので、2 つの役が同じ `request` でも違う `request` でも、全部が満たされて段が終わる規則と食い違わない。`report:` は届けた先を名指す: `reply`(頼んだ者に返した返信)・`pr-section`(PR の本文の節。PR の URL を添える)・`final-output`(その session の最後の出力で、「報告」と明示した見出しを付けたもの)。届けた先が 2 つ以上あるときは `,` で並べて全部を名指す。まだ届けていない下書きは `report:` ではなく `path:` で書く。届け先の無い `report:` は、報告の本文があるだけで届いたことを確かめられないので書かない |
| `by` | 任意 | 文字列。この段を行う役。[slot の台帳](../../process/common/slot-ledger.md) の `kind: role` の slot の名前のどれか(`strategist`・`planner`・`implementer`・`reviewer-a`・`reviewer-b`・`owner`) |
| `stop_if` | 任意 | 文字列の並び。この段で止まる条件 |
| `note` | 任意 | 文字列。この段の補足の自由文 |

- **自由文を書いてよいのは `note` だけである**(全体と各段)。ほかの key は規範であり、`note` は機械が読み分けて飛ばせる。
- **playbook は役だけを書き、actor を名指さない。** どの model・service・人がその役を担い、どう頼むかは、repository ごとの `bindings.yaml` が結ぶ([ADR-0023](../../decisions/common/ADR-0023-slots-and-bindings.md))。playbook の file に、cast が reviewer として名指す actor の `name` と、全部の `mention` の語を書かない(reviewer を担わない actor の `name` と、`strategist` と `owner` の `actor` は「計画と設計を行う agent」のような一般の句なので、突き合わせない)。例外は、product の関門(template)が読む `## Review` の記録の行の名前(`- opus:` と `- codex:`、`- basis-opus:` と `- basis-codex:`)を、その記号つきの形で書くことだけで、product の関門が記録の file に移るまで続く([known-gaps.md](../../../known-gaps.md) の 59)。
- **道具の名前を規範の key に書かない。** 特定の agent・editor・AI のサービスの名前は、例として `note` にだけ書く。`done_when` の `command` に書くのは、どの agent でも同じく実行できるコマンドである。
- **path は framework の根からの相対で書く**(`read_first` と `command`)。product で使うときは、pin した folder の名前(`kaninabe/`)を前に付けて読む。framework と product の両方に当たる playbook(review など)も、この既定のとおり framework の根からの相対で書き、product では framework の script と CLI の path にだけ `kaninabe/` を前に付けて走らせる(`templates/workflows/pr-gate.product.yml` の呼び方と同じ。`sh kaninabe/scripts/NAME.sh`)。command の入力(PR の本文・head の sha・product の根の file)は、走らせている repository のものである。ただし、product の作業だけに当たる playbook(pin の移動など)の `command` は、product の根で文字どおり走る形で書く(framework の CLI と script は `kaninabe/` の下、`basis-paths.tsv` などは product の根)。その playbook は、そのことを `note` でも示す。
- 共通のキー(`doc_type` / `scope` / `norms` / `decisions`)は、同じ層のほかの文書と同じである。
- **執行者はまだ無い。** 必須の欠け・`done_when` の無い段・値の形の誤りを見る検査(M13)は後の PR で入る([known-gaps.md](../../../known-gaps.md) の 57)。それまでは書き手と review が守る。ただし、`read_first` が standard の文書を挙げていることだけは、document の test(`tests/playbook-ledger/`)が見る。

## meta ドキュメント専用ルール

- **meta が使う項目:** `doc_type`(必須)/ `scope`(必須)/ `stability` / `norms` / `decisions` / `definitions` / `dependencies`(いずれも任意)。`meta/playbooks/` の playbook は、加えて「6. playbook 専用」の key を使う
- **meta で禁止する項目: `targets`。** 理由は、meta が判断の対象にならないためである。`targets` は「その決定が何に影響するか」を書く欄であり、文書の書き方を定める meta には対応するものが無い
- **meta は principle を参照してよい。** meta は「ルール文書の形式・構造」を定めるメタレベルにあるが、**meta 自身も文書である以上、原則には従う**。meta が単一情報源(PRIN-0007)や追跡可能性(PRIN-0008)に従わなければ、ルールの書き方そのものが整合を失い、文書全体の品質を保証できなくなる。だから meta も `norms` で従う原則を明示する。参照の向きの議論は [reference_policy.md](./reference_policy.md) にまとめてある

## doc_type ごとの必須フロントマター対応表

共通必須(`doc_type` / `scope`)に**加えて**必要な項目である。

| doc_type | 追加の必須項目 | 備考 |
|---|---|---|
| `directory_guide` | `id` / `norms` | **`norms` は参照が無くても空配列 `[]` を書く** |
| `meta` | (なし) | |
| `principle` | `id` | |
| `architecture` | `id` / `norms` | `norms` は必須。architecture は必ず原則を参照する |
| `process` | `norms` | 上位の層(principle か architecture)の文書の id を 1 つ以上書く(下記。テンプレートを除く) |
| `decision` | `id` / `targets` / `status` | |
| `spec` | `id` | `decisions` は推奨 |
| `domain_glossary` | `id` / `term_id` | `aliases` は推奨 |
| `domain_invariant` | `id` | |
| `domain_example` | `id` | |
| `domain_design_context` | `id` | |
| `domain_precedent` | `id` | |
| `intake` | `date` / `source` / `meaning_review` / `body_sha256` / `state` | `id` は持たない。`state` により `went_to` / `verified_by` / `reason` / `merged_into` が加わる。形の正は [intake_policy.md](./intake_policy.md) |

**`norms` の空配列は「無い」ではなく「参照が無いことを明示した」である。** 「参照がある場合に限り書く」という一般則と、directory_guide だけが空配列を強制されることは矛盾しない —— 入口の文書は参照グラフに参加していること自体を示す必要があるためで、この非対称は意図されたものである。

### docs/specs の仕様文書

`role_spec` / `entity_spec` / `state_spec` / `access_spec` / `invariant_spec` / `action_spec` / `query_spec` / `data_table` / `notification_spec` / `job_spec` / `config_spec` / `auth_spec` / `guarantee_spec` / `external_spec` / `surface_spec` / `screen_spec` / `chrome_spec` / `design_token_spec` / `usecase_spec` / `ux_principles_spec` / `term_ledger` は、`doc_type` / `scope` に加えて [doc_types.md](./doc_types.md) が指定する必須フィールドを持つ。

**充足を検査するのは仕様検証側(V1 / A0 / Q0 / T0 / N0 / S0 / G0)である。** 文書整合検証(M1)がここで見るのは 3 つだけに絞ってある。

1. フロントマターが `---` で閉じて YAML として読めること
2. `doc_type` と `scope` があること(全文書共通の要求であり、仕様検証側はどちらも見ていない)
3. **ドメイン 5 種(role / entity / state / access / invariant)と `design_token_spec` / `ux_principles_spec` の `id`**

3 番目だけが例外的に M1 の担当なのは、**そこが唯一の検査経路だから**である。V 群は文書の `id` を読まず、`design_token_spec` の `id` は導出元を持たないため G0 も見ていない。M1 が見なければ、`id` を書き忘れた仕様が M2 の台帳から静かに落ち、重複も形式も無検査になる。これらの `id` は `spec_ids: [item-access]` のように A 群・Q 群の参照先として実際に使われるので、欠落は検出しなければならない。逆に `action_spec` / `query_spec` / `screen_spec` / `chrome_spec` の `id` は A0 / Q0 / S0 が導出元との一致まで見ているので、M1 では重ねない。

### process の `norms` は必須

process(standards / playbooks)の文書は、`norms` に、**上位の層の文書の id を 1 つ以上**書く。process にとっての上位の層は、principle と architecture である。process は上位の層の決まりを実施する層であり([ADR-0002](../../decisions/common/ADR-0002-legal-structure-documentation.md))、どの上位の文書にも従わない process の文書は、この階層の中に場所を持たない。

書く前に、principles の全部と、関連する architecture を読み、その文書が実際に従うものを選ぶ。挙げるのは、違反したら問題になるものだけである([reference_policy.md](./reference_policy.md) の `norms`)。数を合わせるために、従っていない文書を挙げない。

従う上位の文書が見つからないときは、`norms` を空にせず、止まって報告する。その文書が要らないか、上位の層に書くべき規範が欠けているかの、どちらかだからである。

テンプレート(`template.md`・`template.*.md`)は雛形で、決まりを持たないので、対象外である。

**執行者は document の test(`tests/rule-hierarchy/`)である。** この test は、テンプレートを除く architecture と process の文書が、上位の層の文書を `norms` に 1 つ以上挙げていること、文書の `doc_type` が置き場の層と合っていること、参照の向き([reference_policy.md](./reference_policy.md) の「参照の可否」)を見る。挙げた上位の文書に**中身が**従っているかは、機械では見ない。それは review が見る。
