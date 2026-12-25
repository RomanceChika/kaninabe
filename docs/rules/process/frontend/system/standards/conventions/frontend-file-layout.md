---
doc_type: process
scope: frontend
norms: [PRIN-0001, PRIN-0002, PRIN-0003, PRIN-0004, PRIN-0007, PRIN-0013, ARCH-FE-0001, ARCH-BE-0001]
decisions: [ADR-0006]
---

# フロントエンドのファイル配置と命名

UI 側(`app/src/app` と `app/src/components`)で、どの種類のファイルをどこに置き、何と名づけ、どんな形に書くかの規約。層をまたいで共通で、画面 1 枚だけの決まりは置かない。

## 目的

[ARCH-FE-0001](../../../../../architecture/system/frontend/ARCH-FE-0001-frontend-structure.md) が定めた構造を、実装者が**選ばずに**置ける粒度まで細かくする。名前と置き場が一意に決まれば、画面を足す作業は、仕様を書いて、決まった置き場に決まった形で書く作業になる。ARCH-FE-0001 と組で読む。画面を足す手順はこの文書ではなく、台帳の「画面を 1 枚足す」の行が指す playbook が持つ。

## 参照するもの

- 構造の原則: [ARCH-FE-0001](../../../../../architecture/system/frontend/ARCH-FE-0001-frontend-structure.md)、層と依存方向: [ARCH-BE-0001](../../../../../architecture/system/backend/ARCH-BE-0001-app-layer-structure.md)
- 画面仕様の書き方: [screen-spec-writing.md](../../../specification/standards/screen-spec-writing.md)、画面テスト: [screen-test.md](./screen-test.md)、スタイル: [styling.md](./styling.md)、操作の実行器: [action-runner.md](./action-runner.md)、遷移: [navigation.md](./navigation.md)、文言: [wording.md](./wording.md)
- Server Action の置き場と命名: [server-actions.md](../../../../backend/system/standards/conventions/server-actions.md)
- 通しテストの置き場と命名: [integration.md](../../../../backend/system/standards/conventions/testing/integration.md)
- 手順: [playbook の台帳](../../../../common/playbook-ledger.md)の「画面を 1 枚足す」の行が指す playbook(`add-screen`)

---

## どの種類のファイルをどこに置くか

| 種類 | 置き場 | 名前 | 手で書くか |
|---|---|---|---|
| route の入口 | `app/src/app/{route}/page.tsx` | `page.tsx`(Next.js の規約) | 書く。既定の依存を渡して画面の関数を呼ぶだけ。本体は置かない(書かない層。分岐・計算・test の file を置けない) |
| 画面の本体 | `app/src/app/_screens/{screen-name}.tsx` | `{screen-name}` は `screen_spec` の `name` をハイフン区切りにしたもの | 書く。注入する依存が無い画面も、本体はここに置く(`page.tsx` に置かない) |
| 製品の語・route・状態のどれかを手で持ち、1 つの route の画面だけに属する部品 | `app/src/app/{route}/_components/{part-name}.tsx` | kebab-case | 書く |
| 製品の語・route・状態のどれかを手で持ち、複数の route の画面が同じ問いをしうる部品 | `app/src/app/_components/{part-name}.tsx` | kebab-case | 書く |
| 再利用部品(製品の語・route・状態を手で持たず、props と ARCH-FE-0001 の FE-6 が許す依存だけで動く。生成物を名前で引くのは持つに数えない) | `app/src/components/{part-name}.tsx`、まとまりは `app/src/components/{group}/` | kebab-case。hook は `use-{name}.ts` または `use-{name}.tsx`〔出典: action-runner.md〕〔出典: wording.md〕〔NEW DECISION: PRIN-0002: ファイル名の先頭で hook を見分けられるようにする〕 | 書く |
| `src/components` の部品のスタイル | 部品の隣の `{part-name}.module.css` | 部品と同じ stem〔NEW DECISION: PRIN-0002: ファイル名から対応する部品を辿れるようにする〕 | 書く(値はトークンから引く。styling.md) |
| 画面をまたぐスタイル | `app/src/app/_styles/ui.module.css` | `ui.module.css` | 書く |
| 画面固有のスタイル | その画面の隣 | `*.module.css` | 書く |
| UI だけが使う小さな関数 | `app/src/app/_lib/{name}.ts` | kebab-case | 書く |
| Server Action | `app/src/app/_actions/{entity}/{event}.ts` | `{entity}` は操作の `handles` の前半。集約のディレクトリ名と異なるときは `handles` を優先する〔出典: server-actions.md〕 | 書かない(生成)。`runner: manual` の宣言がある操作だけ手書き(server-actions.md) |
| usecase の保存点 | `app/src/app/_actions/usecase/{name}/{save}.ts` | 仕様の `usecase_spec` の名前と保存点の名前〔出典: server-actions.md〕 | 書かない(生成) |
| 画面の部品(生成) | `app/src/app/_screens/generated/`、`app/src/components/**/generated/` | 仕様の id から生成器が決める。手で改名しない | 書かない(生成) |
| 画面テスト | `app/src/app/__screens__/{screen-name}.test.tsx` | screen-test.md が正 | 書く |
| 部品の単体テスト | 部品の隣の `{file-stem}.test.ts` / `.test.tsx` | 対象のファイルと同じ stem | 書く |
| 通しテスト(セッションハーネス) | `app/src/app/__tests__/` | `{aggregate}/{event}.test.ts`。操作名(`{event}`)は snake_case のまま〔出典: integration.md〕 | 書く |
| testid・画面の配線表・トークン | `app/src/domain/generated/` | 生成器が決める | 書かない(生成) |

- 画面をまたぐ形と画面固有の形を分け、`ui.module.css` に画面固有のクラスを足さない。〔出典: styling.md〕
- 1 つのファイルが複数の種類に当たるときは、種類ごとに分ける。例外は無い(注入する依存が無い画面も、`page.tsx` と `_screens/` に分ける)。〔FE-2〕〔NEW DECISION: PRIN-0002: 種類が 2 つあると置き場が 1 つに決まらない〕
- 1 ファイル 300 行を超えるときの宣言は ARCH-BE-0001 の E8 に従う。〔出典: ARCH-BE-0001-app-layer-structure.md〕
- 別の route の画面が、その部品と同じ問いを持つと分かったら(たとえば、1 つの route の語だけを知る部品が、複数の route の画面が扱う語を扱うようになったら)、FE-9 の置き場へ移し、元の場所には残さない。使う route の数そのものは基準にしない。置き場の誤りを直すのも、移すことに当たる。〔FE-9〕

## 名前

- ファイルと folder は kebab-case にする。例外は、仕様の id から生成器が決める名前(snake_case を含む)、手書き(`runner: manual`)の Server Action のファイル名(server-actions.md「配置と命名」に従う snake_case の `{event}.ts`)、手書きのセッションハーネスのテスト名(操作名を snake_case のまま使う `{aggregate}/{event}.test.ts`)、Next.js の規約の名前(`page.tsx` `layout.tsx` `[param]` `(name)`)、private とテストの folder 名だけである。〔FE-11〕〔出典: server-actions.md〕〔出典: integration.md〕〔NEW DECISION: PRIN-0002: route の外も同じ綴りに揃え、置き場ごとに名前を選び直さずに済むようにする〕
- 画面の関数は `render{Pascal(name)}Screen`、その依存の型は `{Pascal(name)}ScreenDeps` にする。`name` は `screen_spec` の `name`、`Pascal` は区切りを除いて各語の頭を大文字にする。本体は `page.tsx` に置かないので、画面の関数と依存の型は、依存が空でも必ずこの名前を持つ。〔FE-10〕
- `_` で始まる folder は route にならない private な folder、`__` で始まる folder はテストの folder である。〔FE-11〕
- folder 名に使える記号は、kebab-case の `-`、private・テストの印と生成器が決める snake_case の `_`、動的セグメント `[param]` の角括弧、ルートグループ `(name)` の丸括弧に限る。〔FE-11〕〔出典: screen-spec-writing.md〕〔NEW DECISION: PRIN-0002: 記号を見て private とテストの folder を見分けられるようにする〕
- スタイルは CSS Modules(`*.module.css`)と、素の要素の既定を書く `globals.css` だけにする。`style` 属性は書かない(styling.md)。〔出典: styling.md〕

## 画面の関数の形

- `_screens` の関数は async で、依存は 1 つの引数にまとめて `{Pascal(name)}ScreenDeps` で受ける。route のパラメータと依存の並び順は、固定しない(検査なし。known-gaps)。〔FE-2〕〔出典: screen-test.md〕〔FE-10〕〔NEW DECISION: PRIN-0003: テストから依存を差し替えるとき、引数の順を覚えずに済む〕
- 依存に入れるのは、読むもの(composition のクエリ関数)と、実行者を解く関数だけ(FE-3)。`requires_auth: true` の画面は `requireSession()` を関数の中で呼び、注入しない。ログインを要しない画面は呼ばない。〔FE-3〕〔出典: screen-spec-writing.md〕
- 関数は要素木を返す。`data-testid` は生成物 `testids.ts` から引き、文字列を直書きしない(screen-spec-writing.md、screen-test.md)。〔出典: screen-spec-writing.md〕〔出典: screen-test.md〕
- 画面の本体は、注入する依存が有っても無くても `_screens/` に置く。`page.tsx` に書くのは、既定の依存を作って渡すことだけにする。`page.tsx` は書かない層で、分岐・計算・権限の判定・状態の判定・test の file を置かない(定義と層の表は [test-layers.md](../../../../common/standards/test-layers.md))。〔FE-2〕〔FE-15〕〔FE-16〕
- 読み取りの失敗・0 件・見つからないときの表示は、宣言した `states.requires` に合わせる。状態表示がある部品の代わりに出る場合だけ、その部品の名前空間の `.error` / `.empty` / `.not_found` に置く(screen-test.md)。〔出典: screen-test.md〕

## 部品の決まり

- 部品は props で値と、Server Action に当たるコールバックを受ける。FE-20 の部品は実行器に渡す Server Action を直接 import してもよい。部品の中でデータを取らない。〔FE-23〕〔FE-20〕〔出典: action-runner.md〕
- `'use client'` は ARCH-FE-0001 FE-8 の 3 か所にだけ書く。client の部品が Server Action を呼ぶときは `action-runner` の部品を通す(FE-5)。〔FE-8〕〔FE-5〕
- 同じ route の部品同士、共有の部品同士は参照してよい。route の部品と共有の部品の間の依存は、route の部品から共有の部品へだけ向ける。〔FE-20〕〔NEW DECISION: PRIN-0003: 共有の部品を 1 つの route の配線から切り離してテストできるようにする〕
- フォームの制約(必須・最大長・型)は生成された入力スキーマから導き、画面に書き写さない(server-actions.md「フォームと Server Action は同じ導出スキーマを使う」)。〔出典: server-actions.md〕
- 部品に可視性や操作の可否について独自の業務判断を書かない。遷移ボタンは宣言した `actions` と生成された遷移表の交差から導く。予約 ID(`create` / `update` / `delete`)は交差から除き、screen-spec-writing.md の先読みの 3 条件を満たすときだけ生成表のガードを評価してよい。`unknown` ならボタンを隠さない。交差とこのガード評価は独自の判断に当たらない。〔FE-17〕〔出典: screen-spec-writing.md〕
- イベント → Server Action の索引は `as const satisfies Record<{遷移表由来のイベント}, Action | null>` で書き、tsc に全域性を数えさせる(`null` は、画面から発火する口が無い = system 専用のイベント)。〔NEW DECISION: PRIN-0003: キーが 1 つ欠けると、ボタンが黙って消えるためである〕
- 公開する関数・型・部品には説明のコメントを付ける。テストと生成物は除く(ARCH-BE-0001 E10)。〔出典: ARCH-BE-0001-app-layer-structure.md〕

## テスト 3 種の線

| テスト | 置き場 | 確かめること | 確かめないこと |
|---|---|---|---|
| 部品の単体テスト | 部品の隣 | props を変えたときの出力、client の中の純関数 | 画面の配線 |
| 画面テスト(screenTest) | `__screens__/` | 宣言した部品・遷移・操作の口が実装にあること | 可視性・操作の可否・見た目 |
| 通しテスト(セッションハーネス)・E2E | `src/app/__tests__/`、`app/e2e/` | Server Action 自体の cookie からの実行者の解決など、ブラウザでの挙動 | 宣言との突合 |

- 操作の通しテスト一般は `src/composition/__tests__/` に置く。この表で扱う通しテストは Server Action 自体の振る舞いを見るものに限る。〔FE-12〕〔出典: integration.md〕

screenTest の書き方は screen-test.md、可視性は統合テスト(実 RLS)、操作の可否は状態機械のユニットテストが守る。

## わざと壊す観点(画面を足したときの自己レビュー)

- 次の表で対象がある項目だけを 1 つずつ壊し、対応する検査が赤になることを確かめる。〔NEW DECISION: PRIN-0003: どの変更で検査が赤になったかを切り分ける〕
- 赤にならなかった項目は PR の本文に書く。対象が無い項目は PR の本文に「対象なし」と書く。〔NEW DECISION: PRIN-0004: 検査が見逃した項目と試す対象が無かった項目を区別して記録する〕

| 壊すもの | 落ちるべきもの |
|---|---|
| screenTest で描画するスロットの直下に、宣言した骨格にも部品の葉にも当たらない `data-testid` を足す | screenTest(`undeclaredTestIds`) |
| 実装が生成 testid のキーを直接参照している部品を `layout` から消し、仕様内の参照も外して再生成する。実装の参照は残す | tsc(参照先のキーが消える) |
| `satisfies Record` で全イベントを要求する索引から必須のキーを 1 つ消す | tsc(キーの不足) |
| screenTest の対象の状態・ロールで交差に入る遷移ボタンの葉を、描画結果から完全に消す(予約 ID は対象外) | screenTest のボタン集合の等値比較 |
| `.success` の遷移を残し、その操作を同じ画面の `actions` から消す(重ね表示も含む) | verify:S2 |
| 人間ロールが実行でき、`unexposed` に無い操作を全画面の `actions` から消す(重ね表示も含む) | verify:S10 |
| 実装の木がある製品で、仕様に無い route の `page.tsx` を足す、または宣言した route の唯一の `page.tsx` を消す | verify:S7(両方向) |

- `app/src/app/**` のうち書かない層(`page.tsx`、`layout.tsx`、`route.ts`、`_screens/`、`_actions/`)は、coverage の対象外にする。書く層の `_lib/` と `_components/` は、test の層の表のとおり 100% を求める(test-layers.md)。〔出典: route-handlers.md〕
- 除外の理由を製品の `app/vitest.config.mts`のコメントに記録する。〔NEW DECISION: PRIN-0004: 表示の分岐を行数で追わない理由を、設定を見直すときに辿れるようにする〕
- 製品の `screens/README.md` の `unexposed` を更新したら、`verify` で S10 のエラーと警告が残っていないことを確認する。キーの綴りを誤ると、まだ画面から起こせない操作の理由を読み取れない。〔出典: screen-spec-writing.md〕

## 検査が無いもの

次は機械が見ていない。known-gaps に「検査なし」として載せてある。

- `'use client'` の置き場(FE-8)、部品の置き場の 3 区分(FE-9)、画面の関数と依存の型の名前(FE-10)、folder 名の記号(「名前」の節)。
- 画面の関数の引数の並び、イベント索引での `satisfies` の使用、拒否の葉の使い分け(FE-5)。
- 部品の単体テストの置き場(FE-12)。
