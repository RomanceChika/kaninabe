---
doc_type: process
scope: backend
id: PROC-BE-0018-surface-spec-writing
# 語 surface: 外から届く面、つまり SQL の公開面(外に出すスキーマのビューと関数)が作る公開範囲。<!-- term: surface -->
norms: [ARCH-BE-0016, ARCH-SP-BE-0001]
decisions: [ADR-0006, ADR-0012]
---

# surface_spec の書き方 — SQL の公開面 `surface` のうち、導けないものだけを宣言する

`surface` は、**Postgres の SQL の公開面** —— 外に出すスキーマ・そこに置く生成ビューと土台の関数・DB ロールへの grants —— が作る公開範囲、外から届く入口の全体のことである。

## 目的

外の口が読むのは `public` のテーブルではなく、**外に出すスキーマ**(`PlatformProfile.exposedSchema`。いまの後段は `api`)である。
ここに出ているものが「外から触れるもの」の全部であり、宣言していない表・列には外から届かない。

**`surface` の形はほとんど既存の宣言から決まりきっている。** だからこの仕様書が持つのは、決まって
いないもの —— 導出の元がどこにも無いもの —— だけである。

### この仕様書の責務は SQL の境界だけ

`surface_spec` が仕様にするのは **SQL の境界**(外に出すスキーマ・ビュー・土台の関数・DB ロールへの grants)だけである。
**API 層がその公開面をどう外に出すか**(認証主体の解決・API 側の権限)は仕様の外で、platform の後段の能力
(`PlatformProfile.surfaceExposure`)が受け持つ。後段が SQL の公開面を API として外へ出す能力を持たない構成では、
`surface` に依る検査・生成を**未対応**と報告する(黙って緑にしない。入力が阻害のときと同じ出し方で、理由は後段の宣言)。

## 参照するもの

- [surface_spec の実物](../../../../../specs/backend/surface.md) / [テンプレート](../../../../../specs/backend/template.surface_spec.md)
- [ARCH-BE-0016 読み取り経路](../../../../architecture/system/backend/ARCH-BE-0016-read-path.md)
- [ARCH-SP-BE-0001 §テーブル仕様](../../../../architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md)(`surface_migration`)
- [migrations.md §生成 migration](../../system/standards/conventions/migrations.md)
- 導出の根拠: 下の「マスクの述語」の理由(設計の経緯は非公開の開発記録)

## ルール・基準

### 何がどこから決まるのか

| `surface` の要素 | 正 | 生成物か |
|---|---|---|
| どの表が `surface` に出るか | entity_spec と access_spec の両方を持つ集約 | 生成 |
| ビューの列と**並び** | entity_spec の `fields` の宣言順 | 生成 |
| 隠す列 | access_spec の `fields_hidden[].field` | 生成 |
| 隠し列を解く条件(`{公開スキーマ}.can_see_{表}_{列}`) | `fields_hidden[].from` の**外側**にいて、その行を読めるロール(`reads`)の述語の論理和 | 生成 |
| `security_invoker = true` / 権限 | 方式が決める(決める余地が無い) | 生成 |
| ビューの書き出し先 | **data_table の `surface_migration`** | 宣言 |
| 土台の書き出し先 | **surface_spec の `surface_base_migration`**(生成する土台)か、**`hand_written_base`**(土台を手書きの migration が持つという宣言)。**ちょうど 1 つ** | 宣言 |
| **表の権限**の書き出し先 | **surface_spec の `grants_migration`** | 宣言 |
| 生成物にできないビュー | **surface_spec の `hand_written_views`** | 宣言 |

**なぜ表の権限がここにあるのか。** `surface` の話ではない —— `public` の表の ACL である。ここに置いて
あるのは、`surface_base_migration` と**同じ種類の宣言**だからである: どちらも「アプリの表に属さない、
**系に 1 枚**の生成 migration の書き出し先」であり、中身に決める余地はファイル名しかない。
表ごとの data_table に置くと、どの表でも同じ 1 組を表の数だけ複製することになる
(設計の経緯は非公開の開発記録)。

マスクの述語が「**刈り込む前の**」select ポリシーの写しである理由: 行の select ポリシーは、同じ表を `scope: all` で読めるロールがいるとき、それに包含される `own` / `context` のポリシーを刈り込む(行の可視性としては正しい)が、**列のマスクはその刈り込みを使えない**。`fields_hidden.from: [member]` は「`member` として読んでいる人には見せない」であって、`member: scope: all` に包含されていた別ロールの根拠こそがマスクを解く鍵だからである。`reads[].filters`(テナント境界)も述語に入る —— 入れないと、別の根拠で行が見えている実行者に隣のテナントの隠し列が出る。

### `surface` の仕様(1 プロジェクト 1 枚)

```yaml
---
doc_type: surface_spec
scope: backend
id: surface                          # 固定(1 プロジェクト 1 枚)
surface_base_migration: 20260911000000_api_base.sql   # 土台を生成する。hand_written_base とどちらか 1 つ(公開スキーマに生成 migration があれば必須)
# hand_written_base:                                  # 土台を手書きの migration が持つ(歴史のある DB)。surface_base_migration とどちらか 1 つ
#   migrations:
#     - 20260901000000_api_schema.sql
#   reason: 適用済みの DB が既にあり、生成の土台より前の連番がもう取れない
grants_migration: 20260912130200_grants.sql           # 表が 1 枚でもあれば必須
hand_written_views:
  - table: tutorial_docs
    reason: 内部テーブルで、entity_spec も仕組みの設計図も持たない（列の正がどこにも無い）
---
```

- **MUST**: `id` は `surface` 固定である(1 プロジェクト 1 枚なので導出元が無い)。置き場は `docs/specs/backend/surface.md`。
- **MUST**: 公開スキーマに関数・ビューを作る生成 migration(`kind: rpc` の関数・ポリシー・`surface` のビュー・保存点の複合 RPC・受信の RPC。`public` に作る `trigger` / `helper`(RLS 補助関数)/ `send_limit` の関数は数えない)が
  1 本でもある系では、土台の宣言を**ちょうど 1 つ**書く(T12): **(a)** `surface_base_migration`(土台を生成する)か、
  **(b)** `hand_written_base`(土台を手書きの migration が持つ)。どちらも無い系は、空の DB に順に当てると
  スキーマがまだ無く、最初の `create or replace function {公開スキーマ}.…`(や `{公開スキーマ}.session_alive()` を呼ぶポリシー)が
  その場で落ちるのに、verify は緑になる。両方を宣言するのも error である(どちらが土台か読めない)。
  **宣言しないで済ませる道も、warning で済ませる道も、免除の切り替えも無い。** 宣言が無いときの指摘は、スキーマを必要とする
  一番早い生成 migration を名指し、(a) と (b) の 2 つを直し方として示す。surface_spec のファイルそのものが無い系も同じである。
- **MUST**: `surface_base_migration` を宣言する場合は、名前が `{14 桁}_{公開スキーマ}_base.sql` で、連番が
  **公開スキーマに関数・ビューを作るどの生成 migration よりも前**であること(T12)。空の DB に順に
  当てるとき、スキーマがまだ無ければ `create or replace function {公開スキーマ}.…` はその場で落ちる。
  公開スキーマの名前は後段の設定(`exposedSchema`)から導く(いまの後段なら `api`)。
- **MUST**: `hand_written_base` は `migrations`(手書きの土台を成す migration のファイル名の**空でないリスト**。各要素は
  `{14 桁の連番}_{小文字・数字・_}.sql` の形で、migration の置き場に実在する)と `reason`(生成物にしない根拠。例: 適用済みの DB があり、
  生成の土台より前の連番がもう取れない)を持つ。ほかのキーは書けない(旧い単数の `migration` は知らないキーとして error)。空のリスト・
  同じファイル名の重複・リストでない値も error である。土台を**複数のファイルに分けて**持てる: 適用済みの migration は書き換えられないので、
  後から足りない関数(例: `session_alive`)を新しい手書きの migration で足した構成を、そのまま宣言するための形である。
  名前の形は小文字・数字・`_` に限る(大文字や `-` を含む歴史のファイル名は、この形では名指せない)。
  仕様が宣言する側は事実を言うだけで、T12 は**読める範囲で接地**する(T12):
  ①一覧の各ファイルが migration の置き場に実在する(migration の置き場が無い構成では、手書きの形は常に error)
  ②各ファイルの名前が生成 migration の名前でない
  ③連番は、**作るものごとに、それを最初に作るファイル**(一覧のうち連番が一番早いファイル)で見る(遅れているファイルと相手を名指す)。
  後のファイルが先のスキーマや関数を `create schema if not exists` / `create or replace function` で言い直しても、最初の作成ではないので
  順序を縛らない(言い直しは⑥の「作成の受け持ち」には数える)。スキーマを作るファイルは、公開スキーマに
  関数・ビューを作る**どの**生成 migration よりも前。土台の関数 F を作るファイルは、**作成時に F を要る**生成 migration より前
  (ほかの生成 migration より後でよい)。作成時に解決されるのは `create policy`(`session_alive`)と、`language sql` の本体・ビュー
  (隠し列を持つビューが呼ぶ `is_end_user`、実行者の行で絞る述語が呼ぶ `actor_id`)で、plpgsql の本体(定型 RPC・保存点の複合 RPC・受信の
  RPC)は実行時に解決されるのでスキーマだけを要る。だから、旧い土台(スキーマと関数 2 本)・適用済みの RPC・後から足した `session_alive` の
  新しいファイル・採番し直したポリシー、という歴史をそのまま宣言できる(適用済みの RPC を同じ中身で採番し直す必要はない)。
  「何を作成時に要るか」の正は**種類ごとにビルダーの隣にある宣言**(定型 RPC は `RPC_CREATION_NEEDS`・ポリシーは `POLICY_CREATION_NEEDS`・
  ビューは `viewCreationNeeds`。保存点は `SAVE_POINT_CREATION_NEEDS`・受信は `INBOUND_CREATION_NEEDS` で、生成器の層は検査の層から読めないので SQL の層の `api-base` に置く)で、T12 に手書きの表は無い。
  宣言が実際の生成 SQL と合うことは、6 題材の生成 SQL との突合(`creation-needs-parity`)が固定する(無条件の宣言は実測と一致・
  ビューの `actor_id` だけは仕様次第なので上限としてだけ宣言する。その上限が締め出すのは、`actor_id` を後から足した歴史で、隠し列を持つが
  実行者の行で絞らない述語のビューが、その前に適用済みの場合だけである)。生成する土台(a)は 1 枚に全部が入るので、従来どおりスキーマを要る
  どの生成 migration よりも前
  ④一覧の本文の**和集合**が、**最上位の文として**公開スキーマを作る(`create schema` が `{公開スキーマ}` を作る)
  ⑤和集合が、生成 migration が呼ぶ**土台の関数の全部**(`actor_id` / `is_end_user` / `session_alive`。名前の正は
  `apiBaseFunctions(platform)` の 1 か所)を、**スキーマ修飾した** `create [or replace] function {公開スキーマ}.{名前}(` で作る
  (`set search_path = {公開スキーマ}; create function actor_id()` のようにスキーマ修飾の無い作り方は数えない。適用済みでそう書かれたファイルは、
  修飾した形の新しい migration で足し直す)
  ⑥一覧の**どのファイルも、④⑤の作成を 1 つ以上受け持つ**(スキーマも土台の関数も作らないファイルは error。一覧は無関係なファイルの置き場ではない)。
  足りない関数は、その名前を挙げて 1 件ずつ error にする(関数が無いと、ポリシーや RPC が空の DB に当てた時点で落ちるのに、スキーマだけ作る
  ファイルで verify が緑になる)。スキーマが和集合に無いときは、その指摘だけを出す。一覧のファイルが無い・生成 migration の名前のときは、
  そのファイルの指摘だけを出し、和集合の指摘は重ねない(1 つの原因は 1 つの指摘)。
  **最上位の文だけが数える**: 文字列リテラル・ドル引用の本体(`$$…$$` / `$タグ$…$タグ$`。タグは識別子の先頭の文字に続けて文字・数字・`_`)・
  コメント(`--` / `/* */`)の中の `create schema` や `create function` は数えない(`do $$ … execute 'create schema api' … $$` の中や、
  `select '--'; create schema api;` の `'--'` が後ろの本物の文を飲み込むことも、読み違えない)。
  **読む範囲(限界)**: 接地が読むのは、**文の先頭の語が** `create schema [if not exists] {名前}` / `create [or replace] function {スキーマ}.{名前}(` である
  最上位の文だけである(文は、文字列・ドル引用・コメント・引用符つき識別子の外の `;` で区切る)。引用符つき識別子の中身
  (`select 1 as "create schema api"`)や、文の途中に現れる `create`(`select create_schema_api()`)は作成ではない。
  `drop`・`alter … rename`・`alter … set schema` は**モデル化しない**(土台が後で壊れる履歴は、実 DB に対する突合の側のテストが見る)。
  空白は PostgreSQL の空白(space・タブ・改行・復帰・改ページ・垂直タブ)だけで、U+00A0・U+3000 などは識別子の文字である。先頭の U+FEFF(BOM)は
  空白ではないので作成として読まない(数えない側に倒す)。psql のメタ行(`\i` など)は SQL ではない。
  `create schema authorization {ロール}`(名前を省く形)と、`do` ブロックや `execute` を通した作成は**読まない**(数えない側に倒す。
  足りなければ error になるので、最上位の `create` に書き直す)。
  識別子は**名前の全体**で比べる(引用符なしの識別子は文字・数字・`_`・`$`・非 ASCII の文字が続く限り 1 つの名前で、`apié` / `api$x` / `api_2` / `actor_idé` は `api` / `actor_id` ではない)。
  識別子の比較は PostgreSQL に従う: 引用符なしは小文字に畳み、引用符つきは大文字小文字を区別する(`"API"` は `api` ではない)。
  **関数の本文・引数・権限など土台の中身の正しさは見ない** —— 中身は実 DB の突合(`api-parity`)が見る。
  後段が SQL の公開面を外へ出さない構成(`surfaceExposure: unsupported`)では、土台の検査そのものを行わず、未対応として報告される。
- **MUST**: 表を 1 枚でも持つ系では `grants_migration` を宣言する(**必須**。T12)。名前は
  `{14 桁}_grants.sql` で、**連番はどこでもよい**(表の DDL との前後関係を持たない。2026-09-26)
  —— `grant … on public.{表}` は表が在ってはじめて通るが、それは表ごとの**存在ガード**が持つ
  (番号で保証していたあいだ、表の DDL の再発行ごとにバイト同一の migration が 1 本増えた)。
  土台と同じく**宣言せずに済ませる道は無い**(土台は (a) か (b) のどちらかを書く)。`grants_migration` は後ろの番号でよいので歴史のある DB でも
  必ず取れ、宣言せずに済ませる道を開ければそれは免除リストである。宣言が無ければ誰も
  `revoke` / `grant` を出さず、**後段の既定権限(`truncate` を含む)のまま全部緑で成立する**。
- **MUST NOT**: `grants_migration` に「どの表を載せるか」を書かない。載るのは **data_table の
  全数**である —— 形の正が無い内部テーブルにも権限の正はある(仕組みの 1 組)ので、一覧から
  外せるようにすると、その表だけが ACL の閉世界から静かに落ちる。
- **MUST NOT**: ビューの一覧・列・隠し列を書かない。正は entity_spec と access_spec であり、
  書き写すと正が 2 つになる(一覧は `surface-views` マーカーに生成される)。
- **MUST**: `hand_written_views` に宣言できるのは `internal: true` の data_table だけである。
  **これは免除リストではない** —— ドメイン仕様に現れる表のビューは entity_spec から導けるので、
  逃がす理由が存在しない(T12 が error で止める)。
- **MUST NOT**: 同じ表が `hand_written_views` と `surface_migration` の**両方を宣言しない**。
  生成物にしたら宣言を外す —— 両方あると「手書きで残す」と「生成する」のどちらが正か
  読めない(T12 が error で止める)。
- **SHOULD**: `reason` には**いま生成物になっていない根拠**を書く。根拠は 1 つしかない ——
  **列の正がどこにも無い**(entity_spec も仕組みの設計図も持たない表)。**設計図を持つ内部
  テーブル**(`framework:` を宣言する表)は列が導けるので、`surface` に出すなら `surface_migration` を
  宣言して生成物にする(2026-09-23 に `api.jobs` がそうなった)。
- **MUST NOT**: 旧い綴り(種類名・`id`・土台の欄名・`product.md` の `uses` の値・置き場のファイル名に `api` を冠した形)を使わない。
  二重には受けず、読み込みが error で新しい綴りを名指す(書き直し先は上の `surface` の仕様の例のとおり)。

### 表の側(`surface_migration`)

`surface` に出る表は data_table で書き出し先を宣言する。

```yaml
surface_migration: 20260923000338_api_view_items.sql
```

- **MUST**: 名前は `{14 桁}_{公開スキーマ}_view_{テーブル名}.sql`(公開スキーマは `exposedSchema`)。全 migration 名を通して一意。
- **適用済みの migration は歴史的な識別子である(C23)。** 名前の規則は、置き場にあるかどうかに依らず**いつも**効く(適用済みかどうかを機械は推測しない —
  先に generate したファイルが「適用済み」扱いで規則を素通りするのを防ぐため)。食い違ったときは T12 が 2 つの場合を名指す: **新しい migration なら名前を直す** /
  **適用済みの migration で公開スキーマ(`exposedSchema`)を改名したのなら、適用済みの名前の付け替えの規則は無い(未対応)**。後者は実例が無いので規則を作っていない ——
  改名した製品が黙って緑にならないための線である。
- **MUST**: **ビューの SQL が変わる仕様変更では名前を新しくする**(列を足す / `fields_hidden` を
  動かす / `reads` を動かす)。適用済みの migration は書き換えない。生成 SQL は
  `drop view if exists` → `create view` なので、新しいファイルが同じ名前のビューを置き換える。
- **MUST**: 宣言できるのは**列の正がある表**だけである —— ①entity_spec と access_spec の両方を
  持つ表(列の正はドメイン仕様。この場合は**必須**)、②**`framework:` の設計図を持つ表**
  (列の正は `lib/sql/framework-tables.ts`。`api.jobs` がこれである)。②は**必須ではない** ——
  その表を `surface` に出すかどうかは仕様に現れない実装事情であり、「**出すなら生成物にする**」が線である。
  - **MUST NOT**: どちらでもない表(`tutorial_docs` のように entity_spec も設計図も持たない表)が
    宣言してはいけない —— 列を導く手がかりが無い。そこは surface_spec の `hand_written_views` で
    表と理由を宣言する(T12 が error で止める)。
  - ②のビューは**`surface` のロール(anon / authenticated)に何も与えない** —— `grant select` を 1 行も
    出さず、外の口からは完全に消える(生成器が `internal: true` の 1 ビットで分岐する。
    宛先の正は `lib/sql/api-acl.ts` が SQL と期待表の両方へ配る)。
- **MUST**: **隠し列を持つ表**では、連番を **RLS 補助関数(`{14 桁}_helper_…`)のどれよりも
  後**にする。`surface` のビューの migration は隠し列 1 つにつき述語関数
  `{公開スキーマ}.can_see_{表}_{列}` を作り、その `language sql` の本文は `public.is_{ロール}()` を呼ぶ ——
  **本文は作成時に解析される**ので、補助関数がまだ無い DB に当てるとその場で落ちる
  (T7 の「補助関数は全ポリシーより前」と同型の、番号でしか表せない前後関係である)。
  - **基表の `ddl_migration` とは比べなくてよい。** 表の DDL の連番は「SQL が変わったら
    採番し直す」規則で動くので、**表がいつ作られたかを表していない**(ポリシーの連番も現に
    全表の `ddl_migration` より小さい)。表の実在を保証しているのは歴史であって番号ではない。
  - **`policies_migration` とも比べなくてよい。** `surface` のビューはポリシーを 1 つも参照しない
    (`security_invoker = true` が効くのは実行時である)。要らない順序は規則にしない。

### いまの後段(Supabase / PostgREST)では

- 外に出すスキーマは `api`(`exposedSchema`)で、ロール(`anon` / `authenticated` / `service_role`)への GRANT がそのまま API の権限になる ——
  **SQL の公開面 = API の公開面**(`surfaceExposure: sql-is-api`)。外の口は PostgREST で、`public` のテーブルではなく `api` スキーマを読む。
- 土台の関数(`api.actor_id()` / `api.is_end_user()`)は、Supabase の認証関数(`auth.uid()` ほか)を呼び出し主体の解決に使う。
  綴りの正は後段の設定(`lib/targets/supabase/platform-profile.ts`)で、SQL の生成器は設定を引数で受ける。
- 後段が SQL の公開面を API として外へ出す能力を持たない構成(`surfaceExposure: unsupported`。権限が SQL の外 —— メタデータ等 —— にある API 層など)は
  まだ実装が無い。その構成を選ぶ日は、T12 の公開面の判定・土台 / ビューの migration の生成を**未対応**と報告する経路があるので、
  黙って緑にはならない。**表の権限の migration(`grants_migration`。表の剥奪・特権ロールへの付与・関数の実行権限の閉世界)は
  公開面の能力に依らず必須で、生成もする** —— 公開面を外へ出さない構成でも、DB に接続できる一般利用者のロールがある限り
  Postgres の既定(関数の実行権限は `PUBLIC` に開く・表の既定権限に `truncate` が入る)を閉じなければならない。
  能力が無い構成で外れるのは、公開面に依る関数(土台・隠し列の述語)を「呼べる側」に載せることだけである。

- **外へ出すスキーマの全数は `exposedSchema` の 1 つであるべきである(閉世界。D20)。** ローカルの設定(H5)・DB に入った設定・データ API が実際に答える口のどれでも、
  出ているスキーマの集合は `{exposedSchema}` と**等しい**(余分も不足も違反)。これは**守るべき状態**であって、どの検査もそれを一度に保証はしない(下の「何が何を確かめるか」)。`surface` の列の隠しは公開スキーマのビューにしか無く
  (ビューは `security_invoker` なので、`authenticated` は基表全体を `select` できる)、ほかのスキーマや GraphQL の口は隠し列を素通りする。
  **surface_spec にスキーマ名を書く欄は無い**(正は後段の設定の `exposedSchema` だけで、宣言が 2 つに割れない)。
- **DB が公開の設定を持つ。** `grants_migration` が末尾に**公開面の閉世界の節**を出す: データ API の接続ロールの設定(Supabase なら `authenticator` の
  `pgrst.db_schemas`)を公開スキーマだけにし、表のデータを別の API で出す拡張(`pg_graphql`)を外し、API に設定とスキーマのキャッシュを読み直させる。
  **ロールとこの DB の組の設定の行**(`pg_db_role_setting` の `setdatabase` が DB の行。ロール全体の設定より優先され、`pg_roles` には出ない)も、
  あれば、**その行の公開スキーマの設定だけ**を消す(行のほかの設定は残る。`do` ブロック 1 本。DB の名前は実行時に `current_database()` から引く。その設定が無ければ何もしない)。
  DB に入れた設定は、**設定ファイルと管理画面の値より優先される**。ただし、設定を名指しの関数(下の `db-pre-config`)がさらに上書きしうる(覆っていない。known-gaps)ので、
  「管理画面に何が見えていても効いているのは DB の設定」とは言い切れない。**生きている API に尋ねる検査はこの変更には無い**(known-gaps)ので、実際の公開が閉じていることは、
  適用して実効の設定を確かめた後にだけ言える。公開するスキーマを変えたいときは、管理画面ではなく後段の設定(`exposedSchema`)を変える。管理画面の表示は、実際の公開と食い違いうる(known-gaps)。
  節の文に例外の処理は無い(`do` ブロックの中も): ロールが無い・流す役が設定を書き換えられないときは migration が止まる(止まらずに緑で通る道を作らない)。
  プラットフォームが接続ロールの設定を書き換える権限を流す役に与えない構成では、この migration は止まり、`db push` は赤のままになる(known-gaps)。
  API の設定に**関数を名指しする口**(PostgREST の `db-pre-config`)がある: その関数が読み込みのたびに設定を上書きできる。この節も `exposureExpectation` もその関数の中身は見ない
  (**覆っていない**。known-gaps)。
  Supabase のロールの前提は表の権限と同じで、`anon` などが無い DB にはこの migration そのものが当たらない。拡張は `drop extension if exists` なので、無ければ何もしない。
  `cascade` は付けない: 拡張に依る物が DB にあるなら、閉世界の違反として止める。
- **公開面の節が足されたとき、製品は `grants_migration` の番号を新しくする。** 節が加わる版へ pin を上げると、`grants_migration` の本文が変わるので、
  `generate:check` は新しい番号にするまで鮮度エラーを出す(適用済みの migration は書き換えない。[migrations.md](../../system/standards/conventions/migrations.md))。
  番号を新しくして `generate` し、流せば、DB に公開の設定が書かれる。**実 DB の突合**は、生成される期待表 `acl-expectations.ts` の `exposureExpectation`
  (接続ロール・設定名・スキーマ・無いべき拡張・この DB だけの行に公開スキーマの設定が無いこと)を製品の parity テストが DB のカタログと突き合わせる。**本番の API が実際に答える口**は `check:exposure`(下の「本番は deploy のたびに確かめる」)が確かめる。
- **何が何を確かめるか(ここで「閉じた」と言ってよい範囲)。**
  - **H5**: ローカルの設定ファイルが外へ出すスキーマの集合が `{exposedSchema}` と等しいこと。それだけ。
  - **公開面の節**: `grants_migration` を宣言し、その migration が**適用されたときに**値が DB に書かれること。宣言しない系では期待表だけが出て、値を書く文は出ない。
  - **parity テスト(D20)**: 突き合わせた**その DB のカタログ**が期待と一致すること。ホスト先のプロジェクトの実効の設定は保証しない。
  - **ホスト先の実効の公開**: `check:exposure` が、公開の鍵だけで本番の API に尋ねて確かめる。**回した場所と時点の答えだけ**を言う(製品の deploy が呼んで初めて効く。
    ダッシュボードの後からの変更・Realtime は見ない。known-gaps)。回していない製品は、記録した手動の確認だけである。
  - **verify**: 表を 1 枚でも持つ系では、`grants_migration` を宣言していなければ T12 が error にする(`t12-grants.ts` の `checkGrantsMigration`・`t12-grants.test.ts`)。
    期待表だけで SQL の無い状態は、verify を通さない生成にしか無い。表が 1 枚も無い系では T12 は何も言わない(その系は隠すべき列が無い)。表が 1 枚も無い系は権限の migration の対象外で、公開面の節も関数の実行権限の閉世界も出ない。
- **公開前の条件。** 公開面を外へ出す API を利用者に出す製品は、`grants_migration` を宣言し、**そのプロジェクトに適用し**、実効の公開を確かめてから出す
  (`check:exposure` が 0 を返すこと。回せない間は、記録した手動の確認)。生成だけを使う(適用しない)ことは禁じない。
- **本番は deploy のたびに確かめる。** `kaninabe check:exposure --url-env <名前> --key-env <名前>` が、公開の鍵だけで API に問い合わせる。**URL と鍵は環境変数の名前でだけ**渡す
  (値は引数に載らず、出力にも出ない)。期待は後段の設定の `exposedSchema`(生成される公開面の節と同じ出どころ)から引く。要求は 3 本、リダイレクトは追わず、再試行しない:
  - **R1** `GET /rest/v1/` + 存在しないスキーマの `Accept-Profile`: 406 の `PGRST106` が出ているスキーマの一覧を返す(新旧 2 つの綴りを読む)。一覧は `{exposedSchema}` と**等しい**こと。
  - **R1b** `public` を名指しして、断られる(406)こと(宣言した集合に `public` が無いとき)。
  - **R2** `POST /graphql/v1`: 表のデータを返す GraphQL として答えない。「答えない」と読むのは、実測した 2 つの形だけである:
    **406 の `PGRST106`**(GraphQL のスキーマが出ているスキーマに無い)と、**200 で本文が拡張が無いことを言う固定の文面ちょうど 1 つの error だけ**(拡張が無い)。
    **404 は「答えない」と読まない**(この URL とこの鍵では要求が見つからなかった、までしか言えず、ゲートウェイの一般的な 404 と区別できず、実測した閉じた形でもない)。
    ほかの error つきの 200・404・そのほかの状態は**すべて読めない(2)**。
    拡張が無いことの文面と `PGRST106` の綴りは**ローカルのスタックで測っただけ**で、本番が違う文面で答えれば 0 でなく 2 になる(確かめられない側に倒れる)。
  - **URL は本番の API 自身の住所**(ステージングのプロジェクトや別の独自ドメインではない)である。問い合わせは渡された URL についてだけ答える。
  - **返事は最後まで読めたものだけを読む。** 本文は上限(64 KiB。バイトで数える)までだけ読み、**上限を超える返事・最後が途中で切れた文字で終わる返事は、先頭が完全で一致する形でも読めない(2)**。
    ちょうど上限までの返事は読める。
  - 終了コード: **0** = 3 つとも読めて一致 / **1** = 違反(余分・不足・`public` が出ている・GraphQL が答える。読めた違反は 2 のときも印字する) / **2** = 確かめられない
    (環境変数・URL・鍵の不備、公開の鍵でない鍵、時間切れ、ネットワークの失敗、読めない返事、401 / 403 / 3xx / 5xx)。**確かめられなかったものを 0 にしない**(「読めない返事は 2」には、最後まで読めていない返事も含む)。
  - 回す場所は製品の側: **(a)** 移行を当てたあとの CI(ローカルのスタック) **(b)** deploy で `db push` の後・利用者に開く前(0 でなければ止める) **(c)** 日に 1 回、本番に対して(ダッシュボードや
    プラットフォームの変更は deploy と無関係に起きる)。フレームワークは deploy の流れを持たない(呼ぶ順序だけを決める):
    ```
    # (b) の一例。URL と鍵は秘密の置き場から環境変数に入れる(名前は製品が決める)
    node kaninabe/bin/kaninabe.mjs check:exposure --url-env HOSTED_API_URL --key-env HOSTED_API_PUBLIC_KEY
    ```

### 検査

| 検査 | 何を見るか |
|---|---|
| **T12** | 上の MUST の全部(名前の形・必須・一意・順序・手書きの宣言の範囲) |
| **H5** | ローカルの設定が外へ出すスキーマの集合が `{exposedSchema}` と**等しい**こと(余分も、`schemas = []` のような不足も違反。サインインの方式の突合と同じ検査。詳細は [auth-spec-writing.md](./auth-spec-writing.md)) |
| **`check:exposure`**(deploy・日次) | 本番の API が出しているスキーマの集合が `{exposedSchema}` と等しく、`public` を名指しして断られ、GraphQL が答えないこと(0 / 1 / 2。**読めない返事は 2**。公開の鍵だけで尋ねる) |
| **D20**(統合テスト) | DB に入った公開の設定が `exposureExpectation` と一致すること(parity テストが接続ロールの `pg_db_role_setting` を読む: ロール全体の行のスキーマの集合が `{exposedSchema}` と等しく、この DB だけの行に公開スキーマの設定が無い(その行にほかの設定、たとえば文の時間切れがあるのは構わない)。別の API の拡張が無い)。仕組み自身の見張りは `TC-FW-EXPOSURE-001` / `-002` |
| `generate:check` | 宣言から出ない生成ファイルが残っていないか(**余分エラー**)、宣言した名前のファイルが古くないか(**鮮度エラー**) |
| `api-parity`(統合テスト) | 実 DB の公開スキーマと生成物の**両方向**の突合 —— ビューの閉世界・列の閉世界・`security_invoker`・述語の実在・関数の閉世界・権限 |
| 列の見張りテスト(`hidden-columns-masked`) | マスクが**実際に効いている**こと(実際のロールで読んで確かめる) |

### よくある間違い

| 書きたくなる形 | なぜだめか | 代わりに |
|---|---|---|
| `hand_written_views` にドメインの表を足して急場をしのぐ | 免除リストである。列の正は entity_spec にあるので導ける | `surface_migration` を宣言して `generate` |
| 列を足したのに `surface_migration` の名前を据え置く | 適用済みの migration の書き換えになる(C23 が止める) | 連番を新しくする |
| ビューの一覧を仕様書に手で書く | 正が 2 つになる | `surface-views` マーカーに生成させる |
| 歴史のある DB で `surface_base_migration` を宣言する | 土台より前の連番がもう取れない | `hand_written_base` で、土台を持つ手書きの migration を名指す(宣言を書かずに済ませる道は無い) |
| 土台をどちらでも宣言せずに生成 migration だけ足す | 空の DB に当てると最初のスキーマ参照で落ちるのに verify が緑になる | (a) `surface_base_migration` か (b) `hand_written_base` のどちらかを書く(T12 が error) |
| `exposedSchema` を改名する | 適用済みの migration の名前は動かせず、付け替えの規則も無い(T12 が未対応と赤にする) | 改名しない。要る日はその規則を先に設計する |

## 関連ドキュメント

- [domain-spec-writing.md §access_spec](../../../common/specification/standards/domain-spec-writing.md)(`fields_hidden` / `reads` の書き方)
- [guarantee-spec-writing.md](./guarantee-spec-writing.md)(列のマスクの見張りテストを持つ保証台帳)
- [migrations.md](../../system/standards/conventions/migrations.md)(生成 migration の採番の規約)
