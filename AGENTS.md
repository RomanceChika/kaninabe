# AGENTS.md — AI エージェント向けの入口

仕様を正にして、検証・文書・実装の部品・テストを仕様から導く仕組み(フレームワーク)です。版は安定していません([README.md](README.md) を先に読むこと)。

**この file が、どの agent・道具にとっても、この repository の入口です。** 「やること」ごとに読む文書を引くルーティング表と、コマンドと、作業の流れは、この file にあります。道具ごとの入口の file(`CLAUDE.md` など)は、この file を指すだけで、決まりも手順も持ちません。

## 作業の大原則

1. **仕様が正(Spec as Truth)**。実装・テスト・文書はすべて仕様(`docs/specs/`)から導出される。実装を先に変えて仕様を後追いさせない。([PRIN-0001](docs/rules/principles/common/PRIN-0001-spec-as-truth.md))
2. **作業を始める前に、下のルーティング表で該当する文書を読む**。ルールの背景は各文書の frontmatter(`norms:` / `decisions:`)を上に辿る。原則の一覧は [docs/rules/principles/common/README.md](docs/rules/principles/common/README.md)。
3. 製品の宣言は [product.md](product.md)(仕様・生成物の置き場、使う仕様の種類)。この木ではデモ製品(図書館の題材)が置かれている。自分の製品に使うときは、`product.md` と `docs/specs` を差し替える。
4. サブエージェントはこのファイルを読まない。**オーケストレーターが必読文書のパスをプロンプトに明示する責務を持つ**。
5. **作業は書かれた playbook に従う**。従う手順は [playbook の台帳](docs/rules/process/common/playbook-ledger.md) から引き、手順が覆わなければ止まって報告する([PRIN-0012](docs/rules/principles/common/PRIN-0012-follow-written-procedures.md))。下のスキルは、playbook ができるまで台帳の `interim` として従う文書であり、playbook への移しを待っている。
6. **仕組みの全部を、出典に基づいて作る**。code・tool・検査・文書を足すときは、先に出典を定め、出典との食い違いのうち機械で検出できる部分を検査にする。まだ満たせない箇所は [docs/known-gaps.md](docs/known-gaps.md) に載せる(新しい穴は `docs/known-gaps/<slug>.md` に 1 件 1 file で足す)。([PRIN-0013](docs/rules/principles/common/PRIN-0013-made-from-a-source.md))

## タスク種別ごとのルーティング(必読の文書)

| やること | 読む文書 |
|---------|---------|
| ドメイン仕様の追加・変更 | [Playbook: domain-spec-change.md](docs/rules/process/common/specification/playbooks/domain-spec-change.md) → [書き方: domain-spec-writing.md](docs/rules/process/common/specification/standards/domain-spec-writing.md) |
| システム全体を仕様化する(新規 / 全面改訂) | [system-spec-route.md](docs/rules/process/common/specification/playbooks/system-spec-route.md)(構想 → シミュレーション → 案 → 決定 → 本採用) |
| DSL の拡張を検討する(「これが書けない」に当たった) | [dsl-extension-triage.md](docs/rules/process/common/specification/playbooks/dsl-extension-triage.md)(**表現力を買う前に、形を変える**) |
| 仕様のレビュー(人間) | [human-review-guide.md](docs/rules/process/common/specification/playbooks/human-review-guide.md) |
| Server Action 仕様(action_spec)の追加 | [action-spec-writing.md](docs/rules/process/backend/specification/standards/action-spec-writing.md) + [テンプレート](docs/specs/backend/actions/template.action_spec.md) |
| 画面仕様(screen_spec / chrome_spec)の追加 | [screen-spec-writing.md](docs/rules/process/frontend/specification/standards/screen-spec-writing.md) + [テンプレート](docs/specs/frontend/screens/template.screen_spec.md) |
| ユースケース仕様(usecase_spec)の追加 | [usecase-spec-writing.md](docs/rules/process/frontend/specification/standards/usecase-spec-writing.md) + [テンプレート](docs/specs/frontend/usecases/template.usecase_spec.md) + [ADR-0011](docs/rules/decisions/common/ADR-0011-usecase-layer-two-origins.md) |
| UX 原則(閾値・受け入れ)を変える | [ux-lint.md](docs/rules/process/frontend/specification/standards/ux-lint.md) + [テンプレート](docs/specs/frontend/template.ux_principles_spec.md)(閾値は台帳の `budget` を書き換える。検査のコードは触らない) |
| 通知を足す・宛先を変える | [notification-spec-writing.md](docs/rules/process/backend/specification/standards/notification-spec-writing.md) + [テンプレート](docs/specs/backend/template.notification_spec.md)(通知はカタログに載っているものが全部) |
| 外から届く `surface`(api スキーマのビュー)を触る | [surface-spec-writing.md](docs/rules/process/backend/specification/standards/surface-spec-writing.md) + [テンプレート](docs/specs/backend/template.surface_spec.md) |
| ジョブ(バッチ・スケジュール実行)を足す・変える | [job-spec-writing.md](docs/rules/process/backend/specification/standards/job-spec-writing.md) + [テンプレート](docs/specs/backend/template.job_spec.md) + [ARCH-BE-0015](docs/rules/architecture/system/backend/ARCH-BE-0015-async-job-execution.md) |
| HTTP の入口(`route.ts`)を足す | [route-handlers.md](docs/rules/process/backend/system/standards/conventions/route-handlers.md)(口は宣言に載るものが全部) |
| サインイン時の挙動・ログインの関門を変える | [auth-spec-writing.md](docs/rules/process/backend/specification/standards/auth-spec-writing.md) + [テンプレート](docs/specs/backend/template.auth_spec.md) |
| 「起こりえないこと」を保証として宣言する | [guarantee-spec-writing.md](docs/rules/process/backend/specification/standards/guarantee-spec-writing.md) + [テンプレート](docs/specs/backend/template.guarantee_spec.md) |
| 環境変数・設定を足す | [config-spec-writing.md](docs/rules/process/backend/specification/standards/config-spec-writing.md) + [テンプレート](docs/specs/backend/template.config_spec.md) |
| 外部連携を足す・縮退やタイムアウトを変える | [external-spec-writing.md](docs/rules/process/backend/specification/standards/external-spec-writing.md) + [テンプレート](docs/specs/backend/template.external_spec.md) + [ARCH-BE-0014](docs/rules/architecture/system/backend/ARCH-BE-0014-external-integration.md) |
| 読み取りクエリ仕様(query_spec)の追加 | [query-spec-writing.md](docs/rules/process/backend/specification/standards/query-spec-writing.md) + [テンプレート](docs/specs/backend/queries/template.query_spec.md) |
| テーブル仕様(data_table)の追加・変更 | [ARCH-SP-BE-0001 §テーブル仕様](docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md) + [テンプレート](docs/specs/backend/data/template.data_table.md) |
| 日時・タイムゾーンの扱い | [datetime.md](docs/rules/process/backend/system/standards/conventions/datetime.md) |
| 画面のスタイルを書く | [styling.md](docs/rules/process/frontend/system/standards/conventions/styling.md)(生値の色や余白は書けない。トークンを仕様に足してから `generate`) |
| 手書きのリポジトリが、実行者つきで RPC を呼ぶ(`p_actor_*` を渡す) | [server-actions.md §実行者の識別を DB に運ぶ口](docs/rules/process/backend/system/standards/conventions/server-actions.md)(**`p_actor_*` は書かない**。定型から受けた `WireIdentity` を `callWithIdentity` に渡す。書いてよいのは `@kaninabe/adapter-postgrest` だけで、`layer/no-wire-identity-keys` と実行時の拒否が見る) |
| 実装の層構造・依存 | [ARCH-BE-0001](docs/rules/architecture/system/backend/ARCH-BE-0001-app-layer-structure.md) |
| Server Action・操作の実装 | **手で書かない**。仕様を書いて `generate` する([server-actions.md](docs/rules/process/backend/system/standards/conventions/server-actions.md) / [ARCH-BE-0013](docs/rules/architecture/system/backend/ARCH-BE-0013-server-action-structure.md))。手書きは `runner: manual` の宣言がある操作だけ |
| ユニットテストを書く | [testing/unit.md](docs/rules/process/backend/system/standards/conventions/testing/unit.md)(計画で走る操作のテストは生成物) |
| 統合テスト・RLS テストを書く | [testing/integration.md](docs/rules/process/backend/system/standards/conventions/testing/integration.md)(ローカルの Supabase が要る) |
| リンターや検証に怒られた・ルールの意味を知りたい | [enforcement-matrix.md](docs/rules/process/backend/system/standards/conventions/enforcement/enforcement-matrix.md)(拡張候補の台帳は [extension-candidates.md](legacy/spec-tools/extension-candidates.md)) |
| ログを出す | [logging.md](docs/rules/process/backend/system/standards/conventions/logging.md) |
| どのサービスに何を載せるか | [ARCH-0001](docs/rules/architecture/system/common/ARCH-0001-compute-placement.md) |
| 造語を足す・綴りを改める | [term-ledger-writing.md](docs/rules/process/common/specification/standards/term-ledger-writing.md)(造語は台帳に載せてから使う) |
| PBI を切って SBI を進める(PBI の brief・plan・PR) | [playbook の台帳](docs/rules/process/common/playbook-ledger.md) の「PBI を切って SBI を進める」の行([work-flow.md](docs/rules/process/common/playbooks/work-flow.md))+ [work-item-forms.md](docs/rules/process/common/standards/work-item-forms.md)(PBI の brief・PR 本文の形) |
| unit の list を決める | [playbook の台帳](docs/rules/process/common/playbook-ledger.md) の「unit の list を決める」の行([plan-units.md](docs/rules/process/common/playbooks/plan-units.md)) |
| 作業を計画する・brief を書く | [playbook の台帳](docs/rules/process/common/playbook-ledger.md) の「作業を計画する」の行 + [brief-writing.md](docs/rules/process/common/standards/brief-writing.md)(書けるもの、足りている時、review で言えること)。plan は [plan-writing.md](docs/rules/process/common/standards/plan-writing.md) |
| PR を出す・review を頼む・CI の起動を変える・merge する | [development-flow.md](docs/rules/process/common/development-flow.md)(どの検査を・どこで・いつ回すか。merge の条件) |
| セキュリティ review の観点 | [security-viewpoints.md](docs/rules/process/common/standards/security-viewpoints.md)(観点の一覧と、権限・SQL・RLS を見るときの指し先) |
| 元ネタ(owner の言葉・原則の下書き)を `docs/intake/` に置く・決まりに仕分ける | [docs/intake/README.md](docs/intake/README.md) + [rule-generation-workflow.md](docs/rules/meta/playbooks/rule-generation-workflow.md) の段 `receive` と `triage`(元ネタは規範ではなく、どの層からも `norms` で引けない) |
| ルール文書の追加・変更 | [how-to-create-rules.md](docs/rules/meta/playbooks/how-to-create-rules.md) + [placement_policy.md](docs/rules/meta/standards/placement_policy.md)(文書は上位の層を `norms` で名指す。名指しと参照の向きは `tests/rule-hierarchy/` が見る) |
| 検証器・生成器(`legacy/spec-tools`)のコードを書く | [scripts-code-quality.md](docs/rules/process/common/tooling/standards/scripts-code-quality.md) |
| tool(`tools/` の program、script、hook など)を足す・変える | [tool-interface.md](docs/rules/process/common/tooling/standards/tool-interface.md)(どれが tool か。tool は typed な定義を 1 つ持ち、usage と一覧を定義から導く)+ [ARCH-0002](docs/rules/architecture/system/common/ARCH-0002-sources-of-the-framework.md)(仕組み自身の出典の 5 種類と置き場) |
| 実行時パッケージ(`framework/runtime`)の位置づけ | [ADR-0013](docs/rules/decisions/common/ADR-0013-framework-runtime-package.md) |
| 書き方の例が欲しい(この記法、実際どう書く?) | 印の文法は [code-examples.md](docs/rules/process/common/tooling/standards/code-examples.md)。実例は `docs/specs/` のデモ製品と、[6 つの題材](legacy/spec-tools/__tests__/fixtures/samples) |

## スキル

台帳の `to-be-written` の行の `interim` であり、playbook ができるまで書かれたとおりに従う([playbook の台帳](docs/rules/process/common/playbook-ledger.md))。standard や規則の文書と食い違ったら、その文書が勝つ。サブエージェントに投げる場合は、オーケストレーターがこのパスをプロンプトに明示する。

| スキル | 使い時 |
|--------|-------|
| [add-operation](.claude/skills/add-operation/SKILL.md) | ドメイン操作(状態遷移・作成・削除・編集)を 1 つ足す |
| [add-query](.claude/skills/add-query/SKILL.md) | 読み取り経路を 1 本足す |
| [add-screen](.claude/skills/add-screen/SKILL.md) | 画面を 1 枚足す |

## コマンド(木のルートで実行)

- `npm run verify` — 仕様の意味検証と、仕様 ⇔ テストの追跡。`-- --fail-on-unclassified` を付けると、台帳に載らない警告が 1 件でもあれば exit 1。
- `npm run generate` — 仕様から文書(図・表・要約)と実装の部品(zod・遷移表・SQL など)を生成する。
- `npm run generate:check` — 生成物がいまの仕様と一致しているかを見る(自分の製品の根で回す。この木のデモ製品には実装の木が無いので、ここでは回さない)。
- すべての tool(`tools/` の program と、その外の script・hook など)の一覧と引数と起動される場面は [tools/README.md](tools/README.md)(定義の表から `arch sync` が生成する)。
- `npm run test:spec-tools` / `typecheck:spec-tools` / `lint:spec-tools` — 検証器・生成器自体のテスト・型・コード規約。
- `npm run typecheck:framework` / `lint:framework` — 実行時パッケージ・adapter・lint 設定の型とコード規約。
- 初回は `npm ci` と `npm --prefix legacy/spec-tools ci`(検証器・生成器は自分の lockfile を持つ)。Node.js 24 以上。

**鉄則**: `verify` が通らない状態で変更を確定させない。生成ブロック(`<!-- AUTO-GENERATED -->`)と、生成器が書き出したファイルを手で編集しない(次の `generate` で消える)。

## 変更の流れ(要約)

仕様を編集 → `verify`(エラー一覧 = 決めることの一覧。黙らせるための雑な定義を書かない)→ `generate` → 要約と表で意味を確かめる → 実装(Server Action などは生成物)→ テスト(`@spec` / `@tc` の注釈が必須)→ すべての検査が緑になってから確定する。

## 守ること

- **作業は [playbook の台帳](docs/rules/process/common/playbook-ledger.md) から従う手順を引き、書かれたとおりに従います。** どの agent・道具でも同じです。`to-be-written` の行で `interim` が書いてあれば、playbook ができるまでその文書に書かれたとおりに従います。台帳に行が無い・`interim` の無い `to-be-written` の行・段が書かれたとおりに行えないときは、自分で手順を作らずに止まって報告します([PRIN-0012](docs/rules/principles/common/PRIN-0012-follow-written-procedures.md))。skill などの道具ごとの補助は playbook を指すだけで、手順の正ではありません。PR の本文には `## Procedure` を書きます(形は [development-flow.md](docs/rules/process/common/development-flow.md) の「書かれた手順に従う」)。
- **仕様が正です**(`docs/specs/`)。実装・テスト・文書は仕様から導かれるもので、実装を先に変えて仕様を後追いさせません。
- 生成物(`<!-- AUTO-GENERATED -->` のブロックと、`generate` が書き出したファイル)を手で編集しません。仕様を直して `generate` します。
- 変更を確定させる前に、`npm run verify -- --fail-on-unclassified` と `npm run test:unit` と `npm run test:spec-tools` を通します(この木のデモ製品は実装の木を持たないので、`generate:check` はまだ回しません。docs/known-gaps.md の 1)。エラーを黙らせるための雑な定義を書きません。
- 仕組み自身のコード(`framework/` と `legacy/spec-tools/`)を変えたら、`npm run test:spec-tools` / `typecheck:spec-tools` / `lint:spec-tools` / `typecheck:framework` / `lint:framework` を通します。
- 検査の無効化コメント(`eslint-disable` など)で警告を黙らせません。
- test が仕様と矛盾して見えたら、test を通すためだけの抜け道を書かず、test も仕様も直さずに、止まって報告します。何が抜け道か(時刻・乱数・ID の注入や IF の後ろの fake は抜け道ではありません)、報告の先と書くこと、そのあとの道は [development-flow.md](docs/rules/process/common/development-flow.md) の「test が仕様と矛盾して見えたとき」にあります(ここには写しません)。
- **commit・push・PR の merge の決まりは、[commit・push・merge の決まり](docs/rules/process/common/standards/push-and-merge.md) が持ちます**(review の答えの数え方、PR を ready にする時、merge の条件、squash の渡し方を含みます)。PR を merge まで運ぶときは、台帳の行「PR を merge まで運ぶ」の playbook に従います。

## commit と push の関門

このリポジトリは public で、push した瞬間に公開されます。予防は手元にしか置けないので、作業の**最初**に次を確かめます(決まり。関門は hook が呼ばれて初めて効きます)。

```sh
sh scripts/setup-dev-env.sh                      # hook の経路・gitleaks・actionlint を入れる(版と checksum は script に固定)
git config --get core.hooksPath                  # .githooks と出ること
```

commit の前に hook が回す検査、語の一覧、push の前の `local-pass` と公開してよいかの読み、commit の identity は、[commit・push・merge の決まり](docs/rules/process/common/standards/push-and-merge.md) の「commit の前の関門」と「push の前の関門(public)」にあります。**最初の push の前に、必ずそこを読みます。** 対応する環境は linux x64 だけで、ほかでは setup が止まります(git は 2.40 以上が要ります。詳しくは、上の standard の「push の前の関門(public)」)。

## 最小の確認

```sh
npm ci
npm --prefix legacy/spec-tools ci
npm run verify
npm run generate
```

Node.js 24 以上が要ります。

## Review guidelines

この節は、review の役(`reviewer-a` か `reviewer-b`)を取る agent に向けています。だれが取っても同じです。review をしているあいだは書き込みません(commit・push・PR の作成・branch の作成をしません)。どの agent がどの役を取り、したがってどの agent が書いてよいかは、`bindings.yaml` の、その unit の cast([commit・push・merge の決まり](docs/rules/process/common/standards/push-and-merge.md) の「その unit の cast」)が言います。この節より上は実装する agent 向けの決まりで、review の役はこの節に従います(上の決まりと、[commit・push・merge の決まり](docs/rules/process/common/standards/push-and-merge.md) は、レビューで照らす基準として使います)。

### やること

- `brief` と `plan` の round では、この節の指摘の決まりではなく、[brief-writing.md](docs/rules/process/common/standards/brief-writing.md) の「review で言えること」だけに従う。
- PR のコメントで頼まれたことに、日本語で答える。頼まれた観点を優先し、ほかに穴を見つけたらそれも書く。観点を頼まれていなければ、下の観点で差分全体を見る。
- 細かいところまで指摘してよい(命名・言い回し・読みにくさも歓迎)。とくに見てほしいのは: 仕様と実装・生成物の食い違い、検査がすり抜ける入力、権限・RLS・SQL の穴、secret の漏れ、テストが実際には何も確かめていない箇所、壊れる場合分け。
- 答えは、直すもの(指摘。merge の前に直すもの。重さは【重大】か【普通】)、確認質問、気づき(重さは【細かい】。直さなくても何も誤らないもの)の 3 種類に分け、指摘と気づきは先頭に重さを付ける。直すものが無ければ、確認質問と気づきがあっても「指摘なし」と書ける(分け方は [development-flow.md](docs/rules/process/common/development-flow.md) の「review」の「答えの種類。」)。
- 再レビューを頼まれたら、前の指摘が本当に直っているかと、直した差分が新しい穴を作っていないかを見る。指摘が残っていなければ「指摘なし」と書く(記録はこの答えを見て書かれる)。
- 指摘には、根拠のファイルと行(リポジトリの中の相対パスで書く)、壊れる具体的な入力か手順を付ける。確信が無いものは「推測」と書く。
- 仕様が正である(`docs/specs/`)ことを前提に見る。実装に合わせて仕様を直す提案はしない。
- 手書きの実装に、test を通すためだけの抜け道([development-flow.md](docs/rules/process/common/development-flow.md) の「test が仕様と矛盾して見えたとき」が挙げるもの)が無いかを見る。時刻・乱数・ID の注入や IF の後ろの fake は抜け道ではない。
- `.github/**` を変える差分では、次を見る: 特権の event(`push`・`pull_request`・`merge_group`・`workflow_dispatch`・`schedule`・`workflow_call` 以外の全部の event)の workflow が PR の head を checkout も実行もしないか(`run:` の中の `git checkout` は script が見ないので、ここで見る)、PR の欄が `run:` に展開されていないか、権限が広がっていないか(`checks: write` / `statuses: write` で check の名前を API で付けていないか)、特権の workflow が reusable workflow を呼んでいないか、required check の名前(`scripts/required-contexts.tsv`)を持ち主でない file が名乗っていないか、特権の workflow の表(`scripts/privileged-workflows.tsv`)が、変更の中身と食い違っていないか。ci.yml の `secrets` / `checks` は `pull_request` で動く head の定義だが、必須の job の `if:`・`needs:`・`continue-on-error`・`uses:` は base から動く検査(`scripts/check-workflows.mjs`)が見る。この検査が見ない定義を守るのは、`.github/**` のこの review だけである。`tests/pr-gate/privileged-workflows.test.mjs` も head から動くので、同じ差分での書き換えを見る。

### やらないこと

- commit・push・PR の作成・ブランチの作成をしない。直し方の提案はコメントの中のコード片までにする。
- 承認・マージ・スレッドの resolve をしない。
- 生成物(`<!-- AUTO-GENERATED -->` のブロック、`generate` が書き出したファイル)の手での修正を勧めない。仕様か生成器を直す提案にする。
- 検査の無効化(`eslint-disable` など)や、テストを外して緑にする提案をしない。

### このリポジトリは public である

コメントはすべて公開される。次のものをコメントに書かない:

- secret・token・鍵の形をした文字列(例としても書かない)
- 個人名・メールアドレス・手元の絶対パス(ホームディレクトリから始まるものなど。リポジトリの中の相対パスは書いてよい)
- このリポジトリの外の製品に固有の語。この仕組みは特定の製品に依存しない(例が要るときは `docs/specs/` の図書館の題材を使う)

上のものを差分の中に見つけたら、その中身を引用せずに「ファイル名と行に secret・個人情報・製品に固有の語らしきものがある」とだけ書く。
