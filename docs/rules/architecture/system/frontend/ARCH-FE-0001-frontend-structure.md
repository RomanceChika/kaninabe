---
doc_type: architecture
scope: frontend
id: ARCH-FE-0001
norms: [PRIN-0001, PRIN-0002, PRIN-0003, PRIN-0007, PRIN-0009, PRIN-0013, ARCH-BE-0001, ARCH-BE-0013, ARCH-BE-0016]
decisions: [ADR-0006, ADR-0015]
---

# ARCH-FE-0001 — フロントエンドの構造(画面・部品・client 境界)

## 目的

UI 側(`app/src/app` の画面と `app/src/components`)の**中の構造**を 1 か所に定め、画面を足す作業が「置き場と形を選ぶ作業」にならず、決まった置き場に決まった形で置く作業になるようにする。置き場の判断を画面ごとに下し直すと、同じ部品が 2 か所に生え、server 専用の依存が client に混ざる。

---

## 概要

- **層は既存の 6 層である。** 層と依存方向の全体は、`app/` 全体の 1 つの依存グラフを扱う [ARCH-BE-0001](../backend/ARCH-BE-0001-app-layer-structure.md) が正である。この文書が持つのは、`src/app` と `src/components` の**内側**の置き場、client 境界、画面仕様からファイルへの対応、v3 での置き場である。
- **画面は仕様から導く。** 画面の構造と配線は `screen_spec` が正で、実装はその写像である(PRIN-0001)。見た目だけが実装の自由地帯で、色と余白はトークンから引く。
- **画面の本体は「依存を引数で受ける関数」**で、`page.tsx` は既定の依存を渡す入口である(注入する依存が無い画面は、分けずに本体も `page.tsx` に置いてよい。FE-2)。データは RSC で取り、画面と部品からの書き込みは Server Action だけで行う。
- **client 境界は 3 か所にある**(FE-8)。部品の置き場は、部品が何を知っているかで 3 段に決まる(FE-9)。
- 細かい決まり(名前・どの種類のファイルをどこへ)は [frontend-file-layout.md](../../../process/frontend/system/standards/conventions/frontend-file-layout.md) が持ち、手順は [add-screen.md](../../../process/frontend/system/playbooks/add-screen.md) が持つ。

---

## スコープ

- **対象**: 製品の `app/src/app`(画面・route・`_screens`・`_components`・`_lib`・`_styles`・画面のテストの置き場)と `app/src/components`、それが引く生成物の置き場(`app/src/domain/generated` の画面関係)。v3 の UI に関わる module の責務と、v3.0 が持たないものの名指し(「v3 での置き場」の節)。
- **対象外**: 層構成と依存方向の全体(ARCH-BE-0001)、Server Action の構造(ARCH-BE-0013)、読み取り経路(ARCH-BE-0016)、画面仕様の書き方(`screen-spec-writing.md`)、スタイル(`styling.md`)、画面テストの方式(`screen-test.md`)。kaninabe 自身のディレクトリ構成は、この文書ではなく [ARCH-0003](../common/ARCH-0003-kaninabe-repository-structure.md) が持つ。

---

## 構成

製品の UI 側の置き場。1 行が 1 か所で、生成か手書きかを分けて書く。

| 置き場 | 持つもの | 生成 / 手書き |
|---|---|---|
| `app/src/app/{route}/page.tsx` | route の入口。既定の依存を渡して画面の関数を呼ぶだけ(分岐を持たない)。注入する依存が無い画面は本体もここに置いてよい | 手書き(`route` の実在は verify:S7 が両方向に見る) |
| `app/src/app/_screens/{screen-name}.tsx` | 画面の本体。依存を引数で受ける async 関数 | 手書き |
| `app/src/app/_screens/generated/` | 仕様から生成した画面の部品(legacy の生成器の製品だけ。v3.0 では出さない) | 生成 |
| `app/src/app/{route}/_components/` | 製品の語・route・状態のどれかを手で持ち、その route の画面だけに属する部品(client を含む) | 手書き |
| `app/src/app/_components/` | この製品の語・route・状態のどれかを手で持ち、複数の route の画面が同じ問いをしうる部品 | 手書き |
| `app/src/components/` | 再利用部品(層の規則は FE-6)と、Server Action の実行器(`action-runner/`) | 手書き |
| `app/src/components/**/generated/` | 仕様から生成した部品(legacy の生成器の製品だけ。v3.0 では出さない) | 生成 |
| `app/src/app/_actions/` | Server Action(ARCH-BE-0013)。ディレクトリ名は FE-32 に従う(保存点は `usecase/` の下) | 生成(宣言された例外だけ手書き) |
| `app/src/app/_actions/usecase/{name}/` | 保存点の Server Action(server-actions.md)。FE-32 に従う | 生成 |
| `app/src/app/_lib/` | UI だけが使う小さな関数(FE-19) | 手書き |
| `app/src/app/_styles/` | 画面をまたぐ CSS Modules。値はトークンから引く | 手書き |
| `app/src/app/__screens__/` | 画面テスト(screenTest)とその道具立て | 手書き |
| `app/src/app/__tests__/` | Server Action 自体のセッション処理などを確かめる通しテスト | 手書き |
| `app/src/domain/generated/` | `testids.ts` `screens.ts` `tokens.{css,ts}` など(画面関係) | 生成(コミットする。ADR-0006) |
| `docs/specs/frontend/{screens,chrome,usecases,design}/` | 画面・クローム・ユースケース・トークンの仕様 | 手書き(正) |

---

## フロー

画面 1 枚の流れは次の一方向である。

1. `screen_spec`(`docs/specs/frontend/screens/`)が構造と配線を宣言する。
2. `generate` が `testids.ts` と `screens.ts`(部品・遷移・操作の一覧)を書く。
3. `page.tsx` が既定の依存を渡して `_screens/{screen-name}.tsx` の関数を呼ぶ(注入する依存が無い画面は、`page.tsx` の中で完結してよい)。関数は読み取りのクエリ関数(composition)を呼んで要素木を返す。
4. 操作は部品(client)が `action-runner` を通して Server Action を呼び、結果の拒否を表示し、成功したあとの遷移と再取得は action-runner.md が決める(宣言した遷移の有無だけでは決まらない)。
5. screenTest が、宣言(`screens.ts`)と描画結果(`data-testid` と `href`)を突き合わせる。

---

## 制約・不変条件

検査の欄の `matrix:` は enforcement-matrix.md の ID、`verify:` は screen-spec-writing.md の検証チェックの ID を指す。各行に、決まりの根拠と、守る検査(または「検査なし」)がある。`NEW DECISION` は出典となる文書が無く、従う原則と理由を書いた新しい決定である。

### 出典のある決まり

| # | 段 | 決まり | 出典 | 検査 |
|---|---|---|---|---|
| FE-1 | MUST | 画面の構造と配線(読むもの・起こす操作・遷移・配置・排他・重ね表示)は `screen_spec` に宣言し、実装は宣言から導く。宣言と実装を二重に持たない | PRIN-0001, PRIN-0007, screen-spec-writing.md | verify S 群、screenTest |
| FE-2 | MUST / MAY | 依存を注入する画面の本体は `_screens/{screen-name}.tsx` の「依存を引数で受ける関数」で、`page.tsx` は既定の依存を渡すだけにする。注入する依存が無い画面は分けず `page.tsx` のままにしてよい(分ける理由は、テストから依存を差し替えることだけ) | ARCH-BE-0001 実装配置, screen-test.md | 一部は検査なし: 関数の形。screenTest は描画結果を見る |
| FE-3 | MUST | 注入する依存は「読むもの」と「実行者は誰か」だけにする。未セッションの行き先(`requireSession()`)は注入しない | screen-test.md | 検査なし(screenTest が `requires_auth` の宣言との突合で間接に見る) |
| FE-4 | MUST NOT | `useEffect` の中でデータを取らない | ARCH-BE-0013, enforcement-matrix.md | 一部は検査なし: matrix:S3 の `no-restricted-syntax` が見るのは `fetch` だけ |
| FE-5 | MUST | 画面と部品からの書き込みは Server Action だけで行い(route-handlers.md が宣言する 6 種類の口 — ジョブ・受信 Webhook・認証の `callback` / `start` / `logout`・外部連携の `endpoints` — は別である。逐次配信の口は応答の形だけの例外で、状態を変える操作を移さない)、`src/app/**` は Server Action を `action-runner` の部品を通してだけ呼ぶ。拒否の表示はその部品の `.error` に置く。生成部品は生成された葉の表に従い、`kind: table` の行の保存拒否は `row_error`、ボタンの拒否は `error` を使う | ARCH-BE-0013, action-runner.md, screen-test.md, route-handlers.md | 一部は検査なし: 拒否の葉の使い分け。直接呼びの禁止は matrix:S4 |
| FE-6 | MUST NOT | `src/components` は `src/operation`・`src/infrastructure`・`src/composition`、Supabase クライアント、`server-only` モジュールを import しない(既存の禁止境界の引き継ぎ。`src/domain` の値まで import してよいかは、下の注のとおり決めない。ARCH-BE-0001 の文面は、依存してよいのを domain の型と zod スキーマだけとする) | ARCH-BE-0001 E1/E3 | 一部は検査なし: domain の型と値の区別。層の境界は matrix:B8 |
| FE-7 | MUST NOT | 生成物(`app/src/domain/generated/`、`generated/` の下)を手で編集しない。色・余白・時間の生値を CSS に書かない。JSX に `style` 属性を書かない | ADR-0006, styling.md | 生成物は `generate:check`、CSS の生値は matrix:G1、JSX の `style` 属性は matrix:G4 |
| FE-13 | MUST | `src/app/**/page.tsx` と `_screens/{screen-name}.tsx` から他の層への依存は `src/composition`、`src/domain`、`src/components` に限る。`src/operation` と `src/infrastructure` は直接参照しない | ARCH-BE-0001 依存方向 | matrix:B1、matrix:B7 |
| FE-14 | MUST NOT | `src/components/**` からは FE-6 に挙げたものに加え、`src/app/**` も import しない | ARCH-BE-0001 依存方向 | matrix:B8 |
| FE-15 | MUST | `page.tsx` には既定の依存を渡して画面の関数を呼ぶところを置く(注入する依存が無いときは FE-2) | ARCH-BE-0001 実装配置, screen-test.md | 検査なし(入口の責務) |
| FE-16 | MUST NOT | `page.tsx` に分岐・権限の判定・状態の判定を置かない。画面の関数にも、先読みの線引きを守らない判定は置かない | screen-test.md, screen-spec-writing.md 先読みの線引き | 検査なし(分岐・判定の置き場) |
| FE-17 | MUST NOT | 部品に可視性や操作の可否について独自の業務判断を書かない。宣言した `actions` と生成された遷移表の交差を取ること、予約 ID について先読みの 3 条件を満たして生成表のガードを評価することは、独自の判断に当たらない | screen-test.md, screen-spec-writing.md 先読みの線引き | 検査なし(screenTest が比較するのは予約 ID を除く遷移ボタンの集合) |
| FE-18 | MUST | 外へ送る口は宣言された置き場だけにする | enforcement-matrix.md | matrix:S3(ESLint の `layer/no-external-network`) |
| FE-24 | MUST | `screen_spec` の `name` をハイフン区切りにしたものを `screen-name` とし、本体は `_screens/{screen-name}.tsx`(FE-2 の例外を除く)、画面テストは `__screens__/{screen-name}.test.tsx` に置く | screen-test.md 配置・命名, ARCH-BE-0001 実装配置 | 検査なし(名前) |
| FE-25 | MUST | 画面をまたぐ部品の形は `app/src/app/_styles/ui.module.css` に置く。画面固有の形はその画面の隣、`src/components` の部品のスタイルはその部品の隣に置く | styling.md | 検査なし(置き場) |
| FE-26 | MUST | v3.0 で関門のある page の最初の `await` は `gatePage` にする | DECIDED (v3 design, R97), arch/v3/interfaces.md §23 | 検査なし(未実装。設計上は `targets/next` が手書きの page の順を検査) |
| FE-27 | MUST | v3.0 の画面と部品は手書きにする。page・画面の入口・部品の結線を生成せず、生成する部品の種類を画面仕様に宣言しない | DECIDED (v3 design, R37) | 検査なし(未実装。設計上は `lower/screens` が生成部品の宣言を `unsupported` (`ui_parts`) として報告) |
| FE-28 | MUST | v3.0 の `host-next` は `./navigation/client` だけを client に公開し、ほかの入口は `server-only` にする | DECIDED (v3 design, R97), arch/v3/interfaces.md §23 | 検査なし(client に公開する入口) |
| FE-29 | MUST | 依存を注入する画面の本体は RSC の async 関数とし、読み取りは composition のクエリ関数を呼び、要素木を返す | ARCH-BE-0016, screen-test.md | 一部は検査なし: 読み取り経路。screenTest は描画結果を見る |
| FE-30 | MUST | 操作の拒否を表示し、成功後の遷移と再取得は `src/components/action-runner/` の実行器に委ねる | action-runner.md, screen-spec-writing.md | 検査なし(遷移と再取得の使い分け) |
| FE-31 | MUST | 画面関係の生成物をコミットし、screenTest では、生成物の宣言と描画結果の `data-testid`・リンクの `href` を突き合わせる | ADR-0006, screen-spec-writing.md, screen-test.md | `generate:check`、screenTest |
| FE-32 | MUST | Server Action は `src/app/_actions/{entity}/{event}.ts` に生成する。`{entity}` は操作の `handles` の前半。集約のディレクトリ名と異なるときは `handles` を優先する。`usecase_spec` の保存点は `src/app/_actions/usecase/{name}/{save}.ts` に生成する(server-actions.md「保存点の Server Action は生成物である」)。手書きは宣言された例外に限る | ARCH-BE-0013, server-actions.md | `generate:check`、手書きの宣言は verify |

FE-6 は、文書・lint・実物が揃っていない。ARCH-BE-0001 は「型と zod スキーマだけ」と書き、lint は domain 層と `@kaninabe/runtime` の form・result・転送の部品まで許し(型と値を区別しない)、action-runner.md と navigation.md は生成物の値と runtime の部品を使う部品を定め、実物は domain の値(route・ラベル・状態機械)を import する部品を持つ。食い違いは両方を書いて決めず、[known-gaps.md](../../../../known-gaps.md) に載せる。

### 新しい決定(NEW DECISION)

| # | 段 | 決まり | 従う原則 | 理由 | 検査 |
|---|---|---|---|---|---|
| FE-8 | MUST | `'use client'` を書いてよいのは次の 3 か所だけにする: `src/components/**`、`src/app/**/_components/**`(`src/app/_components` を含む)、生成物の置き場(`src/app/_screens/generated/**`、`src/components/**/generated/**`)。`page.tsx`・`layout.tsx`・`_screens/{screen-name}.tsx`・`_actions`・`_lib` には書かない | PRIN-0003, PRIN-0009 | 画面の本体が client になると、サーバー専用の依存と認可の判定点が client に混ざる。実物の directive はこの 3 か所の内側にある(製品の木の survey。repository の外で、known-gaps に載る) | 検査なし(known-gaps) |
| FE-9 | MUST | 部品は、使う者の数ではなく、その部品が何を知っているかで置き場を決める。「知っている」とは、製品の語・route・状態を手で書いて持つことで、生成物(`screenRoutes`、`screens.ts` など)を名前で引くだけの部品(navigation.md の `NavLink`、`action-runner/` の部品)は、知っていることに数えない。(1) この製品の語・route・状態を知らず、props と FE-6 が許す依存だけで動く部品は `src/components/`(置き場は部品が知っていることだけで決まり、domain の値を import してよいかという FE-6 の未決には依らない)。(2) 製品の語・route・状態のどれかを手で持ち、その route の画面だけが持つ問い(その route の語と状態)に属する部品は、その route の `_components/`。(3) 製品の語・route・状態のどれかを手で持ち、複数の route の画面が同じ問いをしうる部品は `src/app/_components/`。迷ったら「別の route の画面が、同じ問いを部品にしうるか」で決め、しうるなら (3) か (1)。別の route の画面が同じ問いを持つと分かったとき、または置き場の誤りに気づいたときだけ移し、元の場所には残さない。同じ部品を 2 か所に置かない | PRIN-0007, PRIN-0002 | 同じ概念が 2 か所に生えると、直しが片方にだけ入る。使う者の数で置くと、使い手が 1 人増えるたびに部品が動く。概念で決めれば、置き場は部品の中身から決まる | 検査なし(known-gaps。既存の構造テストは生成部品の二重実装だけ) |
| FE-10 | MUST | 画面の関数は `render{Pascal(name)}Screen`、その依存の型は `{Pascal(name)}ScreenDeps` と名づける(`name` は `screen_spec` の `name`。FE-2 に従って本体を `page.tsx` に置いた場合は、その default export が画面の関数を兼ね、この名前を持たない) | PRIN-0002, PRIN-0007 | 仕様の名前から機械的に導ければ、名前を選ぶ作業が無くなる。実物の画面の関数はこの名前に従っている(製品の木の survey。repository の外で、known-gaps に載る) | 検査なし(known-gaps) |
| FE-11 | MUST | route の folder とファイルは kebab-case(生成器が仕様の id から決める名前、server-actions.md「配置と命名」に従う手書きの Server Action のファイル名、integration.md に従う手書きのセッションハーネスの `{event}.test.ts`、Next.js の規約の名前を除く)、動的セグメントは `[param]`、ルートグループは `(name)`。route にならない private な folder は `_` で始める(`_screens` `_components` `_lib` `_styles` `_actions`)、テストの folder は `__` で始める | PRIN-0002 | Next.js の規約に合わせ、private な folder とルートグループを名前で見分けられるようにする | 一部は検査なし: 名前。verify:S7 は `page.tsx` と `route` の一致を見る |
| FE-12 | MUST | 部品の単体テストはその部品の隣(`{name}.test.ts` か `{name}.test.tsx`)、screenTest は `src/app/__screens__/`、Server Action 自体のセッション処理などを確かめる通しテストは `src/app/__tests__/` に置き、混ぜない。一般の通しテストは integration.md に従って `src/composition/__tests__/` に置き、FE-12 の対象から外す | PRIN-0003, PRIN-0002 | 走るコマンドが違うテストを同じ folder に置くと、どれが何で走るか分からなくなる | 検査なし(screen-test.md が `__screens__` と `__tests__` の線を文で持つ) |
| FE-19 | MUST | 画面(`page.tsx` と `_screens/{screen-name}.tsx`)が `src/app` の中で使う部品と小さな関数の置き場は `src/app/**/_components` と `src/app/_lib` にする。`_lib` は整形・エラーの写像など UI 専用の関数に限り、業務判断を置かない | PRIN-0002 | 画面の本体を開いたとき、表示を担う部品と整形などの関数をそれぞれ同じ場所から辿れるようにする | 検査なし(UI 専用の関数と部品の置き場) |
| FE-20 | MUST | `src/app/**/_components/**` から `src` の層への依存先だけを定める。外部 package(`react`・`next`・`@kaninabe/runtime` など)はこの一覧の対象外とする。依存先は `src/components`、`src/domain`、`src/app/_lib` と次の部品、および実行器に渡す Server Action に限る。スタイルの CSS Modules(`src/app/_styles/ui.module.css` と、その部品か画面の隣の `*.module.css`)は FE-25 のとおり import してよい。同じ route の `_components` 同士、共有の `src/app/_components` 同士は参照してよい。両者の間は route の部品から共有の部品へだけ参照してよい。server 専用のモジュールと Supabase クライアントは import しない。client の部品は `action-runner` の実行器に渡すために `src/app/_actions/**` から Server Action を import してよい。直接呼ばない(action-runner.md、FE-5) | PRIN-0003, PRIN-0009 | 共有する部品が 1 つの route に依存すると、ほかの route のテストにもその画面の依存が要る。server 専用の依存は client に混ぜず、操作の口だけを渡す | 検査なし(直接呼びは FE-5) |
| FE-21 | MUST | `src/components/**` の部品同士の参照は `src/components` の内側に閉じる(層をまたぐ依存は FE-6 と FE-14) | PRIN-0003 | 再利用部品を組み合わせても、製品の画面を用意せずにテストできるようにする | 検査なし(層の境界は matrix:B8) |
| FE-22 | MUST | `_components` に表示と操作の受け取りを置く | PRIN-0003 | 画面の読み取りと切り離して、表示と操作の口を確かめられるようにする | 検査なし(部品の責務) |
| FE-23 | MUST | 部品は値と Server Action に当たるコールバックを props で受ける。FE-20 の部品は実行器に渡す Server Action を直接 import してもよい。部品の中でデータを取らない | PRIN-0003 | 画面に渡した偽のクエリだけで読み取りを差し替え、部品は props を変えるだけでテストできるようにする | 検査なし(props とデータ取得) |

---

## 実装配置

- path: `app/src/app/`、`app/src/components/`、`app/src/domain/generated/`(画面関係)、`docs/specs/frontend/`
- pattern: `app/src/app/_screens/{screen-name}.tsx`(FE-24)、`app/src/app/__screens__/{screen-name}.test.tsx`、`app/src/app/{route}/_components/{part-name}.tsx`
- 細かい名前と「どの種類のファイルをどこへ」の表は [frontend-file-layout.md](../../../process/frontend/system/standards/conventions/frontend-file-layout.md) が持つ。

---

## 境界・レイヤーに関する追加情報

### 依存方向(UI 側だけ)

層をまたぐ依存は ARCH-BE-0001 の表と FE-6・FE-13・FE-14、UI 側の置き場ごとの依存は FE-19〜FE-21 にある。

### 置いてよいもの / 置いてはいけないもの

`page.tsx` は FE-15・FE-16、部品は FE-22・FE-17・FE-23 にある。

---

### v3 での置き場(DECIDED: v3 design, R37)

v3 の設計は、UI を **v3.0 と v3.1 に分けている**(`arch/v3/interfaces.md` の §18.2・§19.7・§23・§24)。この文書は、その決定に従って 2 つに分け、v3.1 の中身は決めない。

#### v3.0 に在るもの

| module | 場所 | UI に関わる責務 | 出さないもの |
|---|---|---|---|
| `spec` の unit `ui` | `compiler/spec` | `screen_spec` `chrome_spec` `usecase_spec` ユーザー体験の台帳 トークンの読み | |
| `lower` の unit `screens` | `compiler/lower` | 画面の計画(`ScreenPlans`: route・遷移・到達・testid) | 部品の種類・フォーム・確認の計画 |
| `rules` の unit `ui` | `compiler/rules` | 画面仕様の検査 | |
| `targets` の unit `next` | `compiler/targets` | Server Action・composition・HTTP の入口・要求の関門のデータ・防御の設定・host-config の test | page・画面の入口・部品の結線 |
| `host-next` | `packages/hosts/next` | `gatePage`・navigation・防御ヘッダ(client 向けの入口は `./navigation/client` だけ。ほかは `server-only`) | |
| `runtime` の `./input`・`./markdown` | `packages/runtime` | 手書きの画面の補助(form・form-changes・intent)と markdown の sanitiser | form-refresh の補助(v3.1) |
| `testkit` の `./screen` | `packages/testkit` | `renderToMarkup`・`testIdsIn`(DOM を使わない) | |

関門の順、生成しない範囲、client 向けの入口は FE-26〜FE-28 にある。

#### v3.1 に送ったもの(予約。この文書は決めない)

`plan-ui`(部品・フォーム・確認・結線の計画)、`@kaninabe/ui`(UI の実行時)、部品の emitter、form-refresh の補助(`@kaninabe/ui` とともに)。v3.1 の設計の中身は、ここでは決めない。

#### `plan-ui` の名前

`plan-ui` の名前は v3.1 に予約する(R37)。v3.0 では縮めた形の `lower/screens` を置く(`arch/v3/interfaces.md` の R37 とその周辺の裁定。repository の中では確かめられない)。

legacy の生成器の製品が持つ生成の画面部品(`_screens/generated`、`components/usecase/generated`)は、v3.0 では出ない。移すときの扱いは決めず、[known-gaps.md](../../../../known-gaps.md) に載せる。

---

## 実装のきまり・コード例

この文書は本文にコードを持たず、リンクで渡す。細かい決まりは frontend-file-layout.md、手順は add-screen.md にある。

**検証。**
各行を守る検査は「制約・不変条件」の「検査」の列にある。文書の test(`tests/rule-hierarchy/frontend-structure.test.mjs`)は、2 表の番号の内訳と空欄、出典の文書名・path と id、設計の裁定番号と節番号の `arch/v3/interfaces.md` での実在、従う原則の id、出典と検査の欄に未知の語が残らないことを見る。番号のある検査は上記の接頭辞ごとに出典の表と突き合わせる。ESLint のルール名は見ない。出典が決まりのどこまでを支えるか、検査がどこまでを守るかは review で確かめる(PRIN-0013)。
