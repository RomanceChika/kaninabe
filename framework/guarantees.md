---
doc_type: guarantee_spec
scope: framework
id: framework-guarantee-catalog

vocabulary:
  enforcer:                      # 執行者の語彙(仕組み自身の事情。製品の台帳の語彙とは別に持つ。検査器は分岐しない)
    - id: type_system
      label: TypeScript の型(コンパイルで落ちる)
    - id: pure_function
      label: 純関数に切り出した判定(ユニットテストが実行できる)
    - id: differential_test
      label: 意味の正(TS)と写し(SQL)の差分テスト(fast-check + 実 DB)
    - id: parity_test
      label: 2 か所の写しが過不足なく一致することの突合
    - id: static_scan
      label: 静的走査(ファイルと import を読むテスト。型情報は使わない)
    - id: db_scenario_test
      label: 生成した SQL を実 DB に当て、決めた筋書きどおりの行集合が返ることを確かめる統合テスト

guarantees:
  - id: fw_engine_permit_required
    label: エンジンに聞かずに書けない(FireAllowed の偽造不可)
    enforced_by: [type_system]
    status: enforced
    canaries: [TC-FW-ENGINE-001]
    summary: 状態遷移の許可(FireAllowed)は非公開シンボルで封印されており、構造的に一致するオブジェクトを作っても代入・キャスト・satisfies のいずれでも通らない
  - id: fw_engine_follows_table
    label: 生成した表に無い遷移・作成・削除・編集は許さない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-TABLE-001, TC-FW-TABLE-002, TC-FW-TABLE-003, TC-FW-TABLE-004]
    summary: エンジン(canFire / canCreate / canDelete / canWrite)は渡された表に無いイベント・ロールを deny by default で拒否し、表に無い遷移・作成・削除・編集を許さない
  - id: fw_guard_semantics
    label: ガード式の評価は仕様の意味論どおりにしか成立しない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-GUARD-001]
    summary: ガード評価器は domain-spec-writing.md の演算子・型・評価不能の意味論どおりに成立・不成立・評価不能を判定する
  - id: fw_guard_sql_parity
    label: ガード式とロールの SQL 翻訳は TS の評価器と同じ判定を下す
    enforced_by: [differential_test]
    status: enforced
    canaries: [TC-FW-GUARDSQL-001, TC-FW-GUARDSQL-002]
    summary: 同じ 1 つの宣言を TS の評価器と DB の両方が読むので、ガード式の SQL 翻訳(lib/sql/guard-to-sql.ts)とロールの by の SQL 翻訳(lib/sql/roles-to-sql.ts)は、式と環境を fast-check で振って実 DB の `select <述語>` と TS の判定を突き合わせても一致する(不明 = NULL は両側で不成立に畳まれる)。振るのは boolean を含む全ての欄 × 全ての演算子であり、TS が常に不明にする組(boolean への in / 順序比較)は翻訳器が Result の失敗として断る。text の順序比較の照合順序は翻訳器が `collate "C"` で固定し、実行者のロール集合は implies の推移閉包で閉じたものを渡す
  - id: fw_url_format
    label: "URL の書式(format: url)の文法は、入力スキーマ・表の CHECK・実行時の判定で同じ答えを返し、設定の URL は宣言した scheme に合わない値を例外にする"
    enforced_by: [pure_function, differential_test]
    status: enforced
    canaries: [TC-FW-URL-001, TC-FW-URL-002, TC-FW-URL-003]
    summary: "`format: url` の文法(絶対 URL の http / https だけ。`javascript:` `data:`・スキームの無い綴り・プロトコル相対・ユーザー名つき・空白と制御文字・非 ASCII・長さ 2048 超を通さない)は検証器・生成器の kernel と実行時パッケージ `@kaninabe/runtime/url` の 2 か所に綴られ、受理と拒否の正解表を両方に当てて同じ答えを返す。生成される表の CHECK(`~`)は同じ綴りを Postgres に置くので、正解表の全行で DB と TS が一致することを実 DB で突き合わせる(後読み・括弧内のバックスラッシュなど ARE と JS で揺れうる構文を使わない)。設定の URL は `readConfigUrl` が宣言した scheme(https / 自分の機械への http だけ例外)に合わない値を例外にし、文面に値を出さない。ASVS V1.2.2 / V12.3.1"
  - id: fw_service_secret
    label: "サービスの認証の秘密は、下限に満たない値で口が開かず、固定長要約の比較で照合し、更新の間は新旧どちらも受ける"
    enforced_by: [pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-SECRET-001, TC-FW-SECRET-002, TC-FW-SECRET-003]
    summary: "`@kaninabe/runtime/secret` の `readServiceSecret` は、未設定・空・設定カタログの `strength.min_length` に満たない秘密を「設定されていない」ものとして閉じ(`undefined`)、下限以上の値だけを返す(下限が正の整数でない呼び出しは書き間違いとして例外にし、値は文面に出さない)。照合は `constantTimeEquals`(両辺を SHA-256 にして `timingSafeEqual`。長さが違っても例外にならず、比較は食い違った位置で早く終わらない。入力の長さに時間が依存しないとは主張しない。時間の実測はしていない)で、`matchesAnySecret` は現在の秘密と更新前の秘密(設定カタログの `previous`)の**全部と**比べる(どちらに一致したかを時間に出さない)ので、秘密の更新の間は新旧どちらを付けた呼び出しも受け、どちらでもなければ・受け付ける秘密が無ければ閉じる。受信の署名の検証(`verifyInboundSignature`)も鍵の並びを同じ部品で受ける。設定仕様検証の K6 が、カタログの `strength` を宣言した秘密を実装の木が `readServiceSecret` の関門(本物の import に束縛できる形)で読んでいること・下限がカタログと同じことを見る。ASVS V13.2.3・V11.2.2"
  - id: fw_regexp_escape
    label: 利用者の値を正規表現に入れるときの特殊文字のエスケープ(escapeRegExp)は、値を元の文字列にだけ一致させる
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-REGEXP-001]
    summary: "`@kaninabe/runtime/regexp` の `escapeRegExp` は、正規表現の特殊文字(`\\ ^ $ . * + ? ( ) [ ] { } |` と `/` `-`)をその文字そのものに一致させる。エスケープした値で組んだ `^…$` は、敵対的な値(`(a+)+$`・`.*`・`[a-z]*`・`a|b` など)でも元の文字列にだけ全体一致し、`u` フラグの下でも文字クラスの中でも範囲や量指定に化けない。アプリと仕組みの実行コードで `new RegExp(…)` のパターンに静的でない値を入れる唯一の道で、lint の `layer/no-dynamic-regexp` がこの部品を通した置換だけを通す(ASVS V1.2.9)"
  - id: fw_text_input
    label: 利用者が入力する文字列は、制御文字(改行・復帰・タブ以外の C0・DEL・C1)と対にならない surrogate を持たない(入力スキーマの生成器が文字列の欄を 1 か所で textInput() から始める)
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-TEXTINPUT-001]
    summary: "`@kaninabe/runtime/text-input` の `textInput()` は、`z.string()` に「改行・復帰・タブ以外の C0・DEL・C1・孤立した surrogate を含まない」検査を載せた文字列のスキーマで、`.trim()` `.min()` `.max()` `.regex()` などの鎖はそのまま続けられる。判定は code point で行い(対になった surrogate は 1 字の補助面として通る)、正規化はしない。入力スキーマの生成器は entity_spec の文字列(string / text)の欄を、行にも入力にも、欄ごとの記述なしに 1 か所でこの部品から始める(更新の入力スキーマは行のスキーマから借りるので、行にも要る)。NUL は Postgres の text が拒むため、通すと 500 になる(点検 17 回目 O17-3・18 回目 O18-2)。製品側の見張りは、入力スキーマの文字列の欄の閉じた表と実物の突合・操作の入力スキーマの全部の欄の NUL 拒否・手書きの `z.string(` の禁止(text-input-coverage.test.ts)"
  - id: fw_markdown_sanitize
    label: "書式つきの本文(format: markdown)の描画は、許可リストの外の要素・属性・URL を出力に残さず、描けない本文は例外を投げず素の文に縮退する"
    enforced_by: [pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-MD-001, TC-FW-MD-002, TC-FW-MD-003]
    summary: "`@kaninabe/runtime/markdown` の `renderMarkdown` は、生の HTML を構文木にする時点で捨て、`rehype-sanitize` に**許可リスト**(見出し・段落・改行・強調・削除・コード・整形済み・引用・リスト・区切り線・リンクの要素と、`a[href]`・`ol[start]`・`code[class=language-…]` の属性だけ。画像・表・フォーム・埋め込み・style・id・target・イベント属性は無い)を渡して通し、リンクは `safeHttpUrl`(絶対の http / https・ユーザー名なし)を通ったものだけアンカーとして残して(通らないものは文字だけ)`rel=\"noopener noreferrer\"` を付ける。XSS の定番・符号化の細工(実体参照・タブ・NUL・全角)・入れ子・変異 XSS を表にした敵対的な入力 85 本すべてで、出力が許可リストの外に出ないことを 1 つの検算器(要素・属性・href・要素の外の `<`)で見て、検算器自身が壊した出力で鳴ることも見る。深すぎる入れ子と解釈の天井(`format: markdown` の `max_length` の天井と同じ値)を超える本文は、解釈せず素の文の段落に縮退する(例外を投げない)。`MarkdownView` は `renderMarkdown` の出力だけを `dangerouslySetInnerHTML` に載せる唯一の部品で、引数は Markdown の元の文字列である。書式つきの本文として描く欄が `format: markdown` で宣言されているかは R15(描く口の走査)が見て、アプリのコードの `dangerouslySetInnerHTML` / `innerHTML` などの差し込み口と Markdown を自前で解く部品は ESLint の `layer/no-raw-html` が書けなくする(ASVS V1.3.1・V1.3.5。製品側の見張りは製品の台帳 url_scheme_safe)"
  - id: fw_bearer_value
    label: "持っていれば効く値(bearer)は列の既定値の CSPRNG(32 バイトの base64url)だけが作り、UUID を使わず、URL のパスにも監査ログにも載せず、寿命を宣言する"
    enforced_by: [pure_function, differential_test]
    status: enforced
    canaries: [TC-FW-BEARER-001, TC-FW-BEARER-002, TC-FW-BEARER-003]
    summary: "`bearer` を宣言した欄(`string`・`supplied_by: db`・`max_length` 43 以上)の値は、data_table の `defaults` の式 `translate(encode(gen_random_bytes(32), 'base64'::text), '+/='::text, '-_'::text)`(pgcrypto の CSPRNG の 32 バイト = 256 ビットを base64url の 43 字にしたもの)だけが作る。R16 は、`defaults` の式がこの綴りでない(UUID の式を含む)・`defaults` が無い・表の関数が値を引数(`p_{欄}` / `p_new_{欄}`)で受ける・画面の route の動的セグメントが欄を名指す(`:code` / `:{集約}_{欄}`)・寿命の宣言(`expires_at` と `used_at` の datetime の欄、または理由つきの `reusable`)が欠ける・名指した欄が実在しないか datetime でない、のどれも error にし、`reusable` は毎回 warning(受け入れた危険)で名指す。実 DB で式を 1,000 回評価して、43 字・base64url の文字だけ・重複なしを見て、`pg_get_expr` が返す綴りが宣言の綴りと一致することを突き合わせる。生成する作成の RPC は `bearer` の欄を監査ログ(`domain_events.payload`)に載せず(`redacted` にも載せない)、外部連携が `bearer` の欄を送ることは X7 が止める(ASVS V11.5.1・V14.2.1・V6.4.1)"
  - id: fw_neutralize_outbound
    label: "外へ送る自由文は、外部連携の宣言(sends.neutralize)した無害化の部品を通って送られ、部品は敵対的な本文でも危ない文脈へ値を渡さない"
    enforced_by: [pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-NEUTRALIZE-001, TC-FW-NEUTRALIZE-002]
    summary: "`@kaninabe/runtime/neutralize` の `neutralizeDiscordMentions`(`@everyone` / `@here` / `<@…>` の綴りを壊す)・`allowedDiscordMentionsOf`(呼んでよい相手をアダプタ自身が先頭に置いたメンションだけに絞る)・`stripControlChars`(改行・タブ・復帰以外の制御文字を除く)・`clampLength`(長さを上限に収める。サロゲートペアを割らない)は、効く型と触らない型を表で固定する。外部連携カタログの行は `sends.neutralize`(部品の宣言。`discord_mentions` / `control_chars` / `length:N`)か `sends.neutralize_none`(理由つき)を宣言し、X7 が、宣言した部品を手書きのアダプタが `@kaninabe/runtime/neutralize` の import に束縛された呼び出しで呼んでいること(`length:N` は第 2 引数が同じ数のリテラル)・`neutralize_none` なのに利用者が書ける文字列の欄を送っていないことを突き合わせる(ASVS V1.3.3)"
  - id: fw_engine_table_sanity
    label: 到達不能・行き止まり・非決定な遷移表はランタイムでも検出される
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-SANITY-001]
    summary: 遷移表の健全性(到達性・行き止まり・終端不変・決定性)は生成時だけでなくランタイムでも assertValidTable が検証する(既知解テストの初実物)
  - id: fw_refusal_maps_to_action_error
    label: エンジンの拒否理由は実装が文言を組み立てず、決まったエラーの種類へ写る
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-REFUSAL-001]
    summary: canFire / canCreate の拒否は toActionError / toCreateActionError が ActionError の 3 分類(guard_unsatisfied / forbidden / invariant_violated)へ機械的に写し、実装が理由文を独自に組み立てる箇所を持たない
  - id: fw_run_plan_outcome
    label: 実行器は書き込みの結末（コミットの状態・拒否の分類）を取りこぼさず、運ぶ値を変えない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-RUNPLAN-001, TC-FW-RUNPLAN-002, TC-FW-RUNPLAN-003, TC-FW-RUNPLAN-004, TC-FW-RUNPLAN-005, TC-FW-RUNPLAN-006, TC-FW-RUNPLAN-007, TC-FW-RUNPLAN-008, TC-FW-RUNPLAN-009]
    summary: 実行計画の実行器(run-plan)は、引数の供給元をいくつ並べても引数の順序と JSON が旧い実装と一致し、運ぶ値の正規化は正当な値の JSON を変えない(Date は ISO 8601・欄の undefined は鍵ごと運ばない)。通信の失敗・想定外の失敗は、コミットの状態を欄に残した DbInfrastructureError として投げ(ポートは 1 回だけ呼ぶ)、再送の読み直しでも outbox は unknown のままで「積んだ」と言わない。拒否の SQLSTATE は分類の語に写り、本文の接頭辞の後ろから落ちた操作の ID を取る。冪等キーは画面の実行器が送る送信の意図の鍵(UUID の形のときだけ。押し直しで同じ値)を使い、無ければ 1 呼び出しに 1 回作る。生成した Server Action は DB の失敗(DbInfrastructureError)を例外の境界の手前で書けたかどうか(not_committed / unknown)つきの一時的な失敗の値にし、それ以外の例外は投げ直す(点検 20 回目 B20-1)
  - id: fw_role_row_condition
    label: 実行者の行の条件(claim の値の集合・含意の先の条件)を満たさない実行者には、先読みもオラクルも役を立てない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-ROLECLAIM-001, TC-FW-ROLECLAIM-002, TC-FW-ROLECLAIM-003, TC-FW-ROLECLAIM-004, TC-FW-ROLECLAIM-005, TC-FW-ROLECLAIM-006, TC-FW-ROLECLAIM-007]
    summary: 既定のログインロールが行の条件(state / enum の欄が値の集合のどれか)を併記していれば、先読み(ロール解決の表)は行があるだけでは既定のロールを立てず、満たさない実行者は未ログインと同じロールになる。claim を持つロールを含意するロールは、束縛や配列から立っていても含意の先の条件を満たさなければ立たない(DB の述語 `自分の根拠 AND 含意の先の行の条件` の写し)。値の集合の claim は集合に入る値のときだけ立ち、boolean の claim は従来どおり真のときだけ立つ。RLS のオラクルも同じ規則で期待を計算する。セッションの写しは遅れうるので先読みは甘い側に外れうるが、権威は DB の述語である
  - id: fw_scope_walk_fail_safe
    label: 範囲の表を読んで持ち主を回す手書きのテストは、食い違いも空の一覧も黙って通さない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-SCOPEWALK-001, TC-FW-SCOPEWALK-002, TC-FW-SCOPEWALK-003, TC-FW-SCOPEWALK-004, TC-FW-SCOPEWALK-005]
    summary: 持ち主を 1 つずつ回す手書きのテストが範囲の表(`implemented-scope.ts` の `owners`)を読む助け `@kaninabe/runtime/testing/scope` の `walkInScope` は、回す id が表の id と食い違えば両側の id を名指して投げ(古い表・手で作った一覧・別の出どころを通さない)、回す id が空でも投げ(0 件の合格にしない)、製品が範囲を宣言していない(全部が真のはず)のに偽の値があれば投げる(表が壊れている)。製品が範囲を宣言した上で範囲の中が空なのは宣言なので、空の範囲の中を返す。範囲の中の持ち主に実装があるかは、返した範囲の中の全部についてテスト自身が確かめる(実装の実在で絞らない)。助けを使うことは決まりで、機械は確かめない(known-gaps 35)
  - id: fw_runtime_dependency_closed
    label: runtime の核はベンダーの依存もサーバー専用の印も持たず、ベンダー依存は adapters にだけ住み、依存は adapter → runtime の一方通行
    enforced_by: [static_scan]
    status: enforced
    canaries: [TC-FW-CLOSURE-001, TC-FW-CLOSURE-002]
    summary: 実行時パッケージ(`@kaninabe/runtime`)の宣言した依存にも配布するソースの import にも @supabase / PostgREST / server-only が無く、DB への口は中立のポートである。runtime の核(framework/runtime)はベンダーの依存(@supabase など)を持たず、ベンダー依存は adapters(framework/adapters/*)にだけ住む。依存は adapter → runtime の一方通行で、どの adapter もサーバー専用の印を持たない。PostgREST の adapter は @supabase も持たず(接続層は製品が渡す)、認証基盤ごとの adapter はその認証基盤のライブラリに依存してよい(静的な import の閉包を読む。配布物ではなくソースが正)
  - id: fw_peer_boundary_deps
    label: 製品と仕組みの境界を型や実体が渡るパッケージは、仕組みの peer 依存であり、仕組みの写しを持たない
    enforced_by: [static_scan]
    status: enforced
    canaries: [TC-FW-PEERDEPS-001, TC-FW-PEERDEPS-002, TC-FW-PEERDEPS-003]
    summary: セッションの adapter のデータベースのクライアント(`@supabase/supabase-js`)とセッションの補助(`@supabase/ssr`)、runtime の入力のスキーマの型を作る `zod` と、`testing/*` の入口が渡す `pg`・その型の `@types/pg`・`vitest`(この 3 つは optional)は、`peerDependencies` に版の範囲で書き、`dependencies` にも `optionalDependencies` にも置かず、仕組み自身のテストのために `devDependencies` に同じ範囲で置く(範囲は `^x.y.z` で、下限は lockfile が解く版に一致する)。仕組みのどのパッケージも、表の外のパッケージを peer にせず、境界を渡る名前を `dependencies` にも `optionalDependencies` にも持たない。さらに、各パッケージの配布物の型(dist の `.d.ts` / `.d.mts` / `.d.cts`)と配る `testing/` が import する素の指定子(`node:`・組み込み・`@types/node` と `@kaninabe/*` を除く)は、そのパッケージの `peerDependencies` にある(表が今日の名前だけを固定しないための、型の側からの見張り。`dist` が無ければ落ちる)。`file` 参照の依存はシンボリックリンクで仕組みが自分の写しを解くので、peer でなければクライアントのクラスが 2 つの写しに分かれて型検査が落ちる。製品への入れ方(`install-links=true`)で 1 つに畳まれることは、レジストリが要るので機械では見ていない(known-gaps 46)
  - id: fw_lint_install_layout
    label: 層の境界は、仕組みのパッケージがチェックアウトにあってもコピーとして入っていても、その import を同じに判定する
    enforced_by: [static_scan]
    status: enforced
    canaries: [TC-FW-LINTLAYOUT-001, TC-FW-LINTLAYOUT-002, TC-FW-LINTLAYOUT-003, TC-FW-LINTLAYOUT-004, TC-FW-LINTLAYOUT-005, TC-FW-LINTLAYOUT-006, TC-FW-LINTLAYOUT-007]
    summary: lint の設定は、仕組みのパッケージ(runtime・adapter・lint-config)の置き場を 1 つの表(`FRAMEWORK_HOMES`)から作り、チェックアウトの置き場(`framework/…`)と `install-links=true` で入れたコピー(`node_modules/@kaninabe/…`)のどちらに解決された import も同じ要素に分類する。コピーは外部モジュールなので、外部モジュールを広く許すポリシー(型だけの import・テストの軸の緩和)は `@kaninabe/**` を除き、仕組みへの import は要素だけで判定する。見張りは、`npm pack` が配る一覧どおりのコピーの木と、チェックアウトへのシンボリックリンクの木の両方に、本物の要素とポリシーを(`checkAllOrigins` を true にして)当てて ESLint を回す。公開の入口の全部が期待する要素に分類されること(コピーの形で素の外部モジュールが残らない)・層ごとの正しい import と誤った import の判定の一覧が 2 つの形で同じで誤ったものは両方で赤になり、元から許していた仕組み以外の外部モジュール(型だけの import と、テストの軸の 3 分類の値の import)は両方で緑のままであること(許可の行を消すと落ちる)・製品が自分のポリシーを足して組んだ設定(`boundarySetup(表)` が返す組みへの追加)では、足したポリシーだけが許す import が標準の設定の赤から緑に変わり、ほかの判定は変わらないこと・外部モジュールを許す選択子が全部 `source` を持ち仕組みのパッケージに当たらないこと(SDK の置き場のポリシーを含む)・仕組みの全パッケージが置き場の表に載っていること(新しいパッケージや adapter の改名で閉じる)を見る。チェックアウトの形では、パッケージの `src/<層>` に解決された import も仕組みの要素に分類される(製品の層に化けない)。`./testing/*` の入口は、ポリシーが名指すファイル分類の全部について、引けるか引けないかを決めた表(許す 5 分類・許さない 5 分類)と 1 対 1 でなければならず(分類が増えたのに決定が無いと赤)、許す分類は全部の入口を緑で、許さない分類は赤で見る。コピーの形では、`node_modules` の中のファイルを相対の指定子で直接指す import は、仕組みの全入口・仕組み以外のモジュールのどちらでも、型だけの import も含め、どの置き場(本番の層・テストの全分類)からも赤になる(相対の指定子は出どころが `..` と数えられ、`!@kaninabe/**` に当たらず素通りしていた。最後のポリシーが外部モジュールの出どころが相対のものを拒む)。他のパッケージマネージャの配置と、製品自身の設定は見ない(known-gaps 46)
  - id: fw_source_condition
    label: ソースを指す条件(`kaninabe-source`)はこのリポジトリのテストだけが付け、製品が付けても、仕組みが配るセットアップファイルのどちらかを読み込み、ワーカーの起動時の条件がその名を持ち、パッケージに `src` が無いときに限り、入口を読む前に名指しで止まる
    enforced_by: [pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-SRCCOND-001, TC-FW-SRCCOND-002, TC-FW-SRCCOND-003, TC-FW-SRCCOND-004, TC-FW-SRCCOND-005, TC-FW-SRCCOND-006, TC-FW-SRCCOND-007]
    summary: 実行時パッケージと adapter の `exports` は、ソースを指す条件を `kaninabe-source`(旧名 `test` は残らない)として持つ。写しの木(`install-links=true`)に `src` は無く、vitest は `ssr.resolve.conditions` をワーカーの `--conditions` に渡すので、製品がこの条件を付けると、`dist` の自己参照の `require` が入口によって `Cannot find module` で落ちる。仕組みが配る 2 つのセットアップファイル(`testing/local/setup-env.mts`・`testing/http/next-async-context.mts`)は先頭で `testing/source-condition.mts` を読み込む。止まるのは、そのどちらかが読み込まれ、かつワーカーの `process.execArgv` が条件を持ち、かつそのパッケージに `src` が無いときだけで、そのとき入口を読む前に「`ssr.resolve.conditions` から外せ」と止まる(判定は純関数。ワーカーの `execArgv` と `NODE_OPTIONS` の両方を読む)。この 2 つのどちらも読み込まないユニットテストは守りで止まらず、`dist` の自己参照の `require` が入口によって落ちるまで気づかない(規約どおり `setup-env` を setupFiles に置いた統合テストはこの守りを通る。置かない設定は見ない)。設定を書き出す生成器(題材の木へ書く vitest 設定)も同じ条件を書く。逆向きとして、このリポジトリの vitest 設定の全部(閉じた表)は条件を `ssr.resolve.conditions` に持つ(外れるとカバレッジがソースに戻らず閾値が掛からない)。写しの木の上の子の vitest で、守りの文言・守りが無いときの落ち方・条件が無いときの成功を実測する(重い組)
  - id: fw_lint_wiring
    label: 製品の ESLint の設定は、生成物の表(SDK の置き場・免除・構造)のとおりに配線されている
    enforced_by: [static_scan, pure_function]
    status: enforced
    canaries: [TC-FW-LINTWIRE-001, TC-FW-LINTWIRE-002, TC-FW-LINTWIRE-003, TC-FW-LINTWIRE-004, TC-FW-LINTWIRE-005, TC-FW-LINTWIRE-006, TC-FW-LINTWIRE-007]
    summary: 製品の `eslint.config.mjs` は生成物の表を手で配線するので、配線を外す・古い表を渡すと、検査だけが黙って緩む。対策は 2 段。①層の境界の設定は `boundarySetup(sdk-homes の表)`(`@kaninabe/lint-config/policies`)からしか手に入らない — 表の無い呼び出し・形の違う表は TypeError、空の表は通り、返す組みは既定 disallow・`checkAllOrigins` true・基盤のポリシーと表の SDK の置き場を持つ(表を要らない定数は公開の面に無い)。②生成した見張りテスト(`src/infrastructure/__tests__/generated/lint-wiring.unit.test.ts`。実装の木(置き場の配置の `source-root`)があり、実装の範囲に持ち主が 1 つでも入る製品が出す(`implemented` の宣言が無い製品は常に出す。SDK の表が空かどうかは関係なく、空でも出す。範囲に持ち主が 1 つも入らない(`implemented` が空の)製品では出さない)。DB は要らず、製品の根は自分の置き場から決める。出した本文を置き場のとおりの製品の木(チェックアウトの形とコピーの形)に置いて lint し、import が通ること(置き場の分類が許すこと)を見る)が、ESLint の `calculateConfigForFile`(`@kaninabe/lint-config/wiring` の `lintWiringProblems`)で、`framework-structure.json` の `layers` が宣言する層のフォルダ全部と SDK の置き場・クライアント UI のファイルの実効の設定を、表と突き合わせる — `boundaries/dependencies` が効き `checkAllOrigins` が true・既定 disallow で、ポリシーが `boundarySetup(...).options.policies` と完全に一致(足し引きしない)・SDK の置き場の分類が全部載り、外へ送る口の規則のオプションが `sdk-homes.json` の outbound と一致し、`layer/no-external-network` が、層のフォルダ・SDK の置き場・クライアント UI のファイルのどの代表でも、`outbound.homes` の外では効いて(切れていれば赤)、`outbound.homes` の下では免除として切れ(置き場の直下の代表だけでなく、下にあるどの代表でも、効いていれば赤)、免除した規則が該当ファイルで切れ、`layer/operation-naming` が効いている。`ignores` などで引けない代表は赤になる。食い違いは名指しで赤になる。見えないものは、`createLayerPlugin(構造)` の閉包の中身(載っていて規則が効くことまで)、代表のファイルの外(層のフォルダのさらに深い置き場・`generated` や `__tests__` の下)だけを狙った緩め。生成した見張りテストの `it` の直前の行は `// @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-007` を持ち、この id は `generated_role` に `lint-wiring-test` を書いた行(実装の参照を持たない)で宣言する — 同じ id を仕組みの根のテストと製品の木の両方に置くと、製品の verify が根をまたぐ重複で落ちるので、仕組みの根のテストはこの id を持たない(生成器が出す注釈の形は TC-FW-LINTWIRE-006 が見る)。役割のファイルが製品の木に無いとき —— 実装の木を宣言しない製品・`implemented` が空の製品(この 2 つは生成器が出さない)、それに generate をまだ回していない木・生成物を置いていない木(このリポジトリのデモ) —— は、その行はファイル無しで満たされる(実装が無いとは言わない)。消した・古いままの生成物は generate の鮮度の検査(`--check`)が赤にする
  - id: fw_generated_tests_traced
    label: 生成したテストファイルは、生成の後の木で、手書きのテストと同じ注釈の突合を通る
    enforced_by: [static_scan]
    status: enforced
    canaries: [TC-FW-GENTRACE-001, TC-FW-GENTRACE-002, TC-FW-GENTRACE-003, TC-FW-GENTRACE-004, TC-FW-GENTRACE-005, TC-FW-GENTRACE-006]
    summary: 題材の通し実行は verify を実装の木を置く前に回すので、生成器が出したテストに注釈(`@spec` / `@tc`)が無くても、通し実行は緑のままだった(製品は generate のあとに verify を回し、そこで A12 が赤になる)。実装の木のある全題材で、generate のあとの木へ全検査を回し直し、生成物の目録から突合が数える「テストファイル」の判定で引いた全ファイルに触れる error が 1 件も無いことを見る。触れるとは、指摘の位置がそのファイルである・反例の `places` / `file` がそのファイルのパスを含む(根をまたぐ重複は、先に見つけた側の位置だけを持ち、もう片方は `places` にだけ出る)・文面と反例に出る `TC-` の id をそのファイルが注釈に持つ、のどれかで、検証器の名前では絞らない。目録から引くので、次に注釈を付け忘れる生成器も対象になる。判定から除くのは 1 種類だけ — A6 の「宣言が無い `@tc`」(孤児。指摘の反例が `tc` / `file` / `test` の 3 欄の形で、文面では読まない)のうち、その id が、生成したテストが注釈に持つ id のうち仕組みの台帳の予約(`TC-FW-` 始まり)でないものであるもの。その id が製品の仕様の行に宣言されているか(生成器が宣言の無い id を出していないか)は、この木では判定できない(CLI の generate のあとの製品の verify の A6 が見る)。A16(assert が 1 つも無い)は台帳を要さずテストの本体だけで決まるので、除かない。反例の欄は、注釈が実際に在る場所を言うもの(`places` / `file`)だけを位置として読み、「あるはずの場所」を言う欄は読まない。注釈を消した木で A12 が赤になること、仕組みの台帳の id を生成したテストに複写した木と、台帳に無い `TC-FW-` の id を持たせた木と、製品の側の id の注釈を残したまま assert を全部消した木(A16)と、仕様に宣言のある製品の側の id を別の it の注釈に複写した木(A6 の重複。孤児の形の判定が緩むと隠れる)が赤になることを併せて見る(見張りが空振りしない)
  - id: fw_next_request_context
    label: 要求の文脈の中でしか動かないコードを試す道具は、cookie の読み書きと転送を値として観測できる
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-REQCTX-001, TC-FW-REQCTX-002, TC-FW-REQCTX-003, TC-FW-REQCTX-004, TC-FW-REQCTX-005, TC-FW-REQCTX-006]
    summary: 実行時パッケージの `@kaninabe/runtime/testing/http/next-request-context` の `runInNextRequestContext` は、渡した cookie とヘッダを要求のものとして `cookies()` / `headers()` に見せ、`cookies().set` / `delete` を属性つきで呼んだ順に `setCookies` として返し、`redirect()` を投げずに行き先の値(`redirect`)として返す(それまでに書いた cookie は残る。redirect でない例外はそのまま出る。文脈の外では `cookies()` が投げる)。Next.js の内部への依存はこの 1 か所に閉じ、有料の口の関門の観測(`paid-gate`)は同じ入口を通る。Next の内部(非公開)が無い版では、道具は内部の名前と動作を確かめた版(16.4.2)を挙げて投げる。有料の口の関門の観測は、口が転送したとき行き先を `thrown` に名指す
  - id: fw_refusal_codes_parity
    label: 拒否の分類の語は検証器・生成器と実行時パッケージで 1 つである
    enforced_by: [parity_test]
    status: enforced
    canaries: [TC-FW-REFUSALCODES-001, TC-FW-REFUSALCODES-002]
    summary: errcode と接頭辞の組、およびエンジンの拒否理由 → errcode の写像が、検証器・生成器の側(lib/sql/refusal-codes.ts。生成される plpgsql が使う)と実行時パッケージの側(refusal-codes.ts。実行時側の唯一の写し)で過不足なく一致する。ずれると「DB は 403 のつもり・アプリは競合と読む」が黙って作れる
  - id: fw_form_refresh_pure
    label: refresh で届いた他者の変更を、触っていない欄の再送で上書きしない判定は純関数として成り立つ
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-FORMREFRESH-001, TC-FW-FORMREFRESH-002, TC-FW-FORMREFRESH-003, TC-FW-FORMREFRESH-004, TC-FW-FORMREFRESH-005, TC-FW-FORMREFRESH-006]
    summary: 編集フォームの下書きを baseline との差で決める純関数(`reconcileFormDraft` / `changedFields` / `acceptSaved` / `held`)は、触っていない欄は最新へ追従し、触った欄は手元を守り、両方が変えた欄は競合として残して黙って解決しない。自分の保存の直後の refresh は競合にせず、保存してから最新が届くまでの旧い props での再描画でも欄は旧い値に戻らない。2 欄の全状態の列挙（729 通り）で、触っていない欄は dirty にならず、競合の集合は定義どおりで、冪等で、入力を書き換えない。画面がその判定を使っていること(配線)は製品の台帳の見張りテストが見る
  - id: fw_tenant_boundary_reads_actor_row
    label: テナント境界の RLS は実行者の行で判定し、親の列で書いた境界も他社の行を返さない
    enforced_by: [db_scenario_test, pure_function]
    status: enforced
    canaries: [TC-FW-TENANTRLS-001, TC-FW-TENANTRLS-002, TC-FW-TENANTRLS-003, TC-FW-TENANTRLS-004]
    summary: reads[].filters の右辺 actor.{欄} は、生成した RLS の中で security definer の補助関数 public.actor_{欄}() が実行者自身の行から読む(トークンの属性の写しは読まない)。だから運営が所属を付け替えたあとは、写しが古いトークンでも元のテナントの行を読めない。左辺に context で 2 段まで辿れる親の列({集約}.{列})を書いた境界は、参照の鎖をスカラー副問い合わせで辿って比べ、テナントの列を持たない子表でも他のテナントの行を返さない。実行者の集約そのものに境界を書いた表も、補助関数が所有者の権限で読むので再帰しない。生成する RLS の挙動テストのオラクルも同じ正(参照列の鎖を実 DB の行で辿り、実行者の行の欄と比べる)で期待を計算する
  - id: fw_browser_defense
    label: ブラウザ側の守りの組み方は、要求ごとの推測できない nonce と、出どころの確かめられない状態を変える要求の拒否から外れない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-BROWSER-001, TC-FW-BROWSER-002, TC-FW-BROWSER-003, TC-FW-BROWSER-004, TC-FW-BROWSER-005, TC-FW-BROWSER-006, TC-FW-BROWSER-007, TC-FW-BROWSER-008]
    summary: 実行時パッケージの `@kaninabe/runtime/http` は、文書の CSP の nonce を暗号論的な乱数 16 バイトで要求ごとに作り(UUID は使わない)、宣言した指令にだけ差し込み、開発中の源を本番に載せない。状態を変える要求は Sec-Fetch-Site の same-origin と、スキームとホストの両方が自分のオリジン(ホストは X-Forwarded-Host の先頭か Host、スキームは X-Forwarded-Proto の先頭か要求の URL)に一致する Origin の両方が揃ったときだけ通し、片方でも欠ければ理由を書かない 403 で閉じる(Next.js が Origin の無い Server Action を警告だけで通す分を足す)。進ませる文書の要求には同じ nonce の CSP を要求と応答の両方に載せ、応答にキャッシュの禁止を付ける。ログアウトの応答は Clear-Site-Data と no-store を付ける。生成した見張りテストが使う観測の道具(`@kaninabe/runtime/testing/http/route-isolation`)は、関門を後置した実装・関門の結果を捨てる実装・コメントに書いただけの実装・先に本文や外部に触れる実装を「閉じていない」と判定する(負例で固定。TC-FW-BROWSER-008)。値(どのヘッダを付けるか)はアプリの枠の後段の宣言が持ち、床を下回る宣言は後段の選択の契約が止める
  - id: fw_response_charset_and_safe_fetch
    label: 本文のある応答は charset つきの Content-Type で出て、外の URL を呼ぶ fetch は転送について行かない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-HTTPPARTS-001, TC-FW-HTTPPARTS-002, TC-FW-HTTPPARTS-003]
    summary: 実行時パッケージの `@kaninabe/runtime/http/response` の `jsonResponse` / `textResponse` は、本文のある応答の `Content-Type` を常に `application/json; charset=utf-8` / `text/plain; charset=utf-8` に決める(呼び出し側が別の値を渡しても上書きし、ステータスとほかのヘッダは残す。JSON にならない値は TypeError)。`@kaninabe/runtime/http/safe-fetch` の `safeFetch` は `redirect` を `"error"` に固定し(呼び出し側は変えられない・`Request` を渡しても勝つ)、実物のサーバーが 3xx を返しても転送先に届かず TypeError で失敗する(素の fetch は同じ呼び先でついて行く対照つき)。この 2 つを使わない書き方(`Response.json`・charset の無い本文つき `new Response`・グローバルの `fetch`)の禁止は、製品の台帳の response_charset_set と outbound_no_redirect が見る
  - id: fw_safe_redirect_parts
    label: 安全な転送の部品は、外のオリジンへ出る行き先を転送・遷移に渡さない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-SAFEREDIRECT-001, TC-FW-SAFEREDIRECT-002, TC-FW-SAFEREDIRECT-003, TC-FW-SAFEREDIRECT-004]
    summary: 転送を作れる仕組みの部品は 3 つ —— Route Handler の応答の `safeRedirectResponse`(`@kaninabe/runtime/http/redirect`)・サーバーの転送の `safeRedirect`(`@kaninabe/runtime/navigation`)・クライアントの遷移の `useSafeNavigate`(`@kaninabe/runtime/navigation/client`。push / replace / assign / refresh)。どれも行き先を核の `safeReturnPathOr`(`@kaninabe/runtime/url`)に通し、同じオリジンの相対パス(`/` で始まり、`//`・`/\`・スキーム・制御文字・正規化で `//` に畳まれる綴りでない)だけを `Location` / 転送の合図 / ルーターに渡す。通らない値は書いた人が決めた既定の行き先に置き換わり、既定の行き先も通らなければ例外にする(外へは倒さない)。`safeRedirectResponse` は呼び出し側の見出しの `Location` を決め直し `Refresh` を消す。**Route Handler の出口の関所 `guardRoute`**(`@kaninabe/runtime/http/route-guard`。点検 10 回目 B10-1)は、包んだ口が返した応答の `Location`(大文字小文字を問わない。組み方を問わない)が同じオリジンの相対パスでも宣言した外のオリジン(完全なオリジンの閉じた表。要るときにだけ読む)の絶対 URL でもなければ、口の応答を捨てて行き先・本文・応答に載った `Set-Cookie` の無い 500(`no-store`)を返し、セキュリティログに値を載せない `redirect_refused` を 1 行書く(`next/headers` の `cookies()` の書き込みは Next.js が後から足すので残る)。`Refresh` は値に関係なく止め、口が投げた転送の合図(`NEXT_REDIRECT`)の行き先も同じ判定に通す。応答の `Content-Type` は閉じた表(`application/json`・`text/plain`)だけを通し、表の外の型は口が理由つきで宣言したダウンロードの型(実行しない型の閉じた表)をダウンロードの見出し(`attachment`)つきで出すときだけ通す。ほかは同じ 500 と `response_type_refused` にする。包んだ口は `isGuardedRoute` が真になる(モジュールを読み込み直しても同じ印)。セッションの adapter の生の転送の部品は公開の入口から出さず、ログアウトとサインインの失敗の着地は同じ判定に通らなければ例外、サインインの開始は認証基盤のオリジンでない認可の URL を失敗の着地に倒す。製品のコードから生の転送の口を止めるのは製品の台帳の url_scheme_safe(ESLint の `layer/require-safe-redirect` と、全部の口を包むことの J2)が見る
  - id: fw_function_acl_closing_runs_on_empty_plan
    label: 関数の実行権限を閉じる migration は、呼べる側も必須の作成主体も空の計画でも型の解決で止まらずに流れる
    enforced_by: [db_scenario_test]
    status: enforced
    canaries: [TC-FW-FNACL-001]
    summary: 公開面を外へ出す能力が無く RLS 補助関数も無い構成では、面のロールから呼べる関数の宣言が空になり、必須の作成主体も空でありうる。生成器は宣言の配列・作成主体の並び・剥奪するロールの並びを空でも型の決まる text[] で出し、先頭の欠けた並び(array[, …])を出さないので、その計画から生成した migration は実 DB で流れる。型の付与だけを外した同じ SQL は要素の型が決まらず止まる(42P18)ことを対照にして、空の緑でないことを固定する
  - id: fw_session_cookie_policy
    label: 認証の cookie は全部が __Host- の HttpOnly・Secure・SameSite=Lax で書かれ、開始とログアウトの口は出どころを確かめる
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-SESSIONCOOKIE-001, TC-FW-SESSIONCOOKIE-002]
    summary: "セッションの adapter(`framework/adapters/supabase-session`)が書く cookie と消す cookie(セッションとその分割・PKCE の検証子・サインインの往復で運ぶ値)は、ライブラリが渡した属性の寿命だけを拾い、名前は `__Host-` で、`HttpOnly`・`Secure`・`SameSite=Lax`・`Path=/`・`Domain` なしに上書きされる(書き手は adapter の中にしか居ない)。PKCE の検証子はライブラリの既定(400 日)ではなく 10 分で切れる。移行前の既定の名前(`sb-{ref}-auth-token`)の残りも同じ属性で消す。サインインの開始とログアウトの口は、`Sec-Fetch-Site: same-origin` と自分のホストに一致する `Origin` の両方が無ければ 403 で、cookie を書かずセッションも閉じない。ログアウトの範囲はこの端末だけ(`scope=local`)で、認証基盤への問い合わせが失敗しても認証の cookie は全部消し、`Clear-Site-Data` を返す。製品のコードがこの形を崩す書き方(ブラウザの認証基盤のクライアント・`document.cookie`・トークンの欄の読み取り)の禁止は、製品の台帳の session_tokens_server_only が見る"
  - id: fw_mfa_write_boundary
    label: 多要素認証を要求するロールの実行者は、多要素認証を済ませていないセッションでは書き込みの入口を通れない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-MFA-001, TC-FW-MFA-002, TC-FW-MFA-003, TC-FW-MFA-004, TC-FW-MFA-005, TC-FW-MFA-006, TC-FW-MFA-007, TC-FW-MFA-008, TC-FW-MFA-009, TC-FW-MFA-010]
    summary: "認証フロー仕様が多要素認証を要求すると、生成された束(`runtime-bindings.ts` の `mfa`)が範囲(全員 / ロールの一覧)を運び、生成された Server Action はセッションが多要素認証を済ませたか(Supabase なら署名を確かめたクレームの `aal` が `aal2`。adapter の `sessionMfaVerified`)を解決して実行器へ渡す。実行器(run-plan)は判断と書き込みの前に、要求するロールが判断に立つサインインした実行者のセッションが済ませていなければ `forbidden`(印 `mfaRequired: true`)で返し、事実の読み取りも RPC の呼び出しもしない。範囲が全員なら対象の有無を読む前に止める。済ませたかを渡されなかった呼び出しは済ませていないとして扱う。内部実行(system の入口)・未ログイン・要求の対象外のロールの操作・要求を宣言しない製品は何も変わらない。実行器を通らない `runner: manual` の操作の手書きの Server Action は、同じ判定を `@kaninabe/runtime/template/mfa` の `refuseUnverifiedMfa`(呼び手が解いたロールを受ける口)で引く(呼んでいることは verify の H6 が構文木で見る)。cookie で認証する有料の口(Route Handler)も実行器を通らないので、共通の入口 `runPaidEntry`(`@kaninabe/runtime/http/paid-entry`)が認可の直後・本文を読む前に同じ判定を引き、済ませていないセッションは 403(`mfa_required`。事象は `mfa_refused`)で、本文を読まず・枠を消費せず・有料の処理を呼ばない(要求しない製品は変わらず、セッションの解決も引かない。解決を渡さない・投げるときは済ませていないとして止める)。口が生成した束と役を渡していることは製品側の検査 X8 が構文木で見る"
  - id: fw_security_log
    label: 拒否・認証・出どころの確認のログは、閉じた欄の ID と判断だけを 1 行で出し、個人の値を載せない
    enforced_by: [pure_function, type_system]
    status: enforced
    canaries: [TC-FW-SECLOG-001, TC-FW-SECLOG-002, TC-FW-SECLOG-003, TC-FW-SECLOG-004]
    summary: "実行時パッケージの `@kaninabe/runtime/security-log` は、Server Action の拒否(権限・多要素認証・入力・状態・ガード・不変条件の 6 つに割った事象)・サインインの開始と帰り道とログアウト・出どころを確かめられなかった要求を、事象の目録(`SECURITY_EVENTS`)の ID を持つ 1 行で出す(V16.3.1〜V16.3.3)。行は閉じた欄(`LogRecord` と `LOG_FIELDS` が型で 1 対 1)だけで、入力値・理由文・ロール ID・指摘のフィールド名・メールアドレス・トークン・cookie・経路を載せる欄も、受け取る口も無い。要求の識別子は形の合うヘッダだけを読み、配置先が付け直す `x-vercel-id` を利用者が送れる `x-request-id` より先に読む(行の偽造と肥大、ログの突き合わせを断たれることを防ぐ)。生成された Server Action は実行者をパースより先に解いて拒否を記録し、`runner: manual` の手書きの入口は verify の H7 が構文木で同じ形を見る。ログの保管先・保管日数・読める人の目録は設定カタログの `logging` が宣言し(K5)、転送先が本番で有効かは検査から見えないので毎回未検証と名指す"

  - id: fw_log_sink_optional
    label: ログのホストの外への転送はオプトインで、送れなくてもアプリを止めず、失敗の行にトークンも本文も載らない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-LOGSINK-001, TC-FW-LOGSINK-002, TC-FW-LOGSINK-003]
    summary: "実行時パッケージの `@kaninabe/runtime/log-sink` は、セキュリティの事象の行を標準出力に先に出したうえで、送り先(中立の `LogSink`。Axiom の綴りは adapter `@kaninabe/adapter-log-axiom` が持つ)が渡されたときだけ、応答の後に同じ瞬間の分を 1 回にまとめて送る(V16.4.3)。送り先が無ければ標準出力の口がそのまま返り、送る処理は 1 行も走らない(鍵が設定されたときだけ有効になるオプトイン。配線は製品の `composition/log-sink.ts`)。送り先が投げても・予約が投げても・失敗の行を出す口が投げても `write` は例外を出さず、失敗は理由の閉じた語(`misconfigured` / `unauthorized` / `rate_limited` / `rejected` / `server_error` / `timeout` / `network`)1 つだけの 1 行で名指し、トークン・行の中身・例外の文言は載せない。送る行は `LogRecord` のまま(欄を足さない)。adapter は送り先を `axiom.co` 配下に縛り、転送について行かず、3 秒で打ち切る。設定カタログの `logging.sink` は送り方と鍵の環境変数名を宣言し、K5 が、本番の置き場を宣言した製品にだけ転送先を求める(外す製品は理由つきの受け入れた危険として毎回名指す)"
  - id: fw_session_end_declared
    label: アカウントを止める遷移はセッションを終える効果を宣言し、生成する遷移の RPC は同じトランザクションで認証基盤を呼ぶ
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-SESSIONEND-001, TC-FW-SESSIONEND-002]
    summary: "認証フローの主語が状態機械のとき、終端の状態・`tone: negative` の状態へ行く遷移と、主語を匿名化する遷移は、ジョブカタログの `ends_sessions` の効果を `effects` に宣言していなければ J7 が error にする(効果が 1 本も宣言されていない製品でも。一時停止には求めない)。宣言は認証フローの主語の集約を指し、その状態機械の `effects` から積まれ、書き込みと同一トランザクションで実現される語で、`platform_call`(認証基盤の呼び出しを本文に持つ RPC。引数は uuid 1 つ)を名指しする。`realized_by` の RPC がそれを `calls` に宣言することは T19 が見る。生成する遷移の RPC は、効果を載せたイベントの `p_event_id` のときだけ、遷移と同じトランザクションの中で `platform_call` を呼ぶ本文になる(認証基盤の綴りは呼び先の本文に閉じ、生成物に出ない)。保証の範囲: 行を消した時点で `getUser` と更新は失敗し、発行済みのアクセストークンを PostgREST に直接使う経路も、全ての表の制限ポリシーが閉じる(fw_session_alive_rls)"
  - id: fw_logout_visible
    label: 認証の要る全画面が、ログアウトの遷移を持つ共有クロームを被る
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-LOGOUT-001]
    summary: "認証フロー仕様が `logout` を宣言したなら、`control`(ログアウトの操作の名前。共有クロームの `navigations[].on`)も宣言し、`requires_auth` の全画面がその遷移を持つ共有クロームを被る。被っていない画面は H8 が画面ごとに error にする(画面が自分で書いた同名の遷移は数えない)。見えることまでを見る — 押したら本当にログアウトするかは実装の木の見張りテストと E2E が持つ"
  - id: fw_session_server_validated
    label: セッションが生きているかの確かめは、署名を確かめただけのクレームではなく認証基盤への問い合わせを通る
    enforced_by: [pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-SESSIONVALID-001, TC-FW-SESSIONVALID-002]
    summary: "非対称の署名鍵ではクレームの検証が手元で終わり、セッションが終わった(ログアウト・無効化・全端末の終了)あともアクセストークンの期限まで署名は有効なままである。セッションの adapter の `sessionMfaVerified` は `aal2` を信じる前に `getUser`(認証基盤への問い合わせ)でセッションの存在を確かめ、終わっていれば済ませていないと答える。製品の実装とセッションの adapter は cookie から読んだだけの値(`getSession`)を使わず、署名だけを確かめるクレーム(`getClaims`)の読み取りは許可した 3 か所(多要素認証の水準・ログアウトの記録の実行者・いまの端末のセッション ID)だけにある。実行者の解決は `getUser` で行う。保証の範囲: 発行済みのアクセストークンを PostgREST に直接使う経路は、全ての表の制限ポリシーが「セッションの行が実在する」ことを要求して閉じる(fw_session_alive_rls)"
  - id: fw_session_admin_ops
    label: セッションの管理(一覧・終える)は欄を絞って返し、ID の形を確かめてから呼ぶ
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-SESSIONADMIN-001]
    summary: "セッションの adapter の `createSessionAdmin` は、メンバーのセッションの一覧(id・作成時刻・最後に使った時刻・User-Agent・IP だけ。RPC がほかの列を返しても通さない)・1 本終える・自分以外を終える・メンバーの全部を終える・全員を終える(除外は 1 人まで)を、特権 RPC の呼び出しとして持つ。ID が UUID の形でなければ呼ぶ前に落とし、認証基盤の応答は失敗の理由に載せない。メンバー ID を本人のセッションから導くのは呼ぶ側(製品の配線)の責務で、実 DB での挙動は製品の保証 `session_management` が見る"
  - id: fw_session_alive_rls
    label: 全ての表の RLS の migration が、ログインセッションの生死を要求する制限ポリシーを持ち、判定の関数は持ち主の権限・空の search_path で認証基盤のセッションの表を引く
    enforced_by: [pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-SESSIONALIVE-001, TC-FW-SESSIONALIVE-002, TC-FW-SESSIONALIVE-003]
    summary: "署名として有効なアクセストークンは、ログアウト・強制終了でセッションが終わった後も期限(既定 1 時間)まで残る。生成する RLS の migration は、表ごとに制限ポリシー `{表}_session_alive`(`as restrictive`・ログイン済みのロール宛て・`using ((select <土台のスキーマ>.session_alive()))`)を 1 本出し、許可ポリシーが何本あっても・何も無くても論理積になる(未ログインのロールには掛からない)。土台の関数 `session_alive` はプラットフォームの設定の `sessionAliveExpr`(トークンが運ぶセッションの識別子が認証基盤のセッションの表に実在し、期限内であること。識別子が無ければ偽)を `security definer`・空の `search_path` の関数に包み、実 DB の定義と権限まで期待表(api-expectations)が突き合わせる。期待ポリシー表は制限ポリシーを全数に含めるので、無い表・余分な表は policy-parity が落とす。保証の範囲: 止まるのは表の行の取得で、終了の確定より後に始まった要求から効く(期限の比較は `now()`、見え方は要求のトランザクションのスナップショット。走行中の 1 要求は開始時点の見え方で答えうる)。ログイン済みのロールが呼べる補助関数(実行者の解決・隠し列の述語)は例外として閉じたセッションでも答える — 表の行は返さないが、隠し列の述語の真偽は渡した行と本人の関係のオラクルとして残る(製品の保証 session_tokens_server_only が実 DB で見る)"
  - id: fw_platform_op_result
    label: 認証基盤の操作(platform_ops)の拒否は 3 種だけで、画面の文言は仕様の表から引き、記録には理由の語も入力値も載らない
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-PLATFORMOP-001]
    summary: "実行時パッケージの `@kaninabe/runtime/platform-op` は、認証基盤の操作の戻り値を成功か拒否 3 種(入力の検証・多要素認証・配線先が宣言した理由)に限る。画面に出す文言は仕様(`platform_ports` の `refusals`)の表から引き、宣言に無い理由は理由の語を出さず一般の文言にする。拒否の記録(`recordRefusal`)に載せる写しは分類と操作 ID だけで、理由の語も入力値も載せない。生成した入口・組み立ての根・画面の部品の関門の順序と対応表の整合は、製品側の検査 H9 と生成テストが見る"
  - id: fw_paid_entry
    label: 有料の口(呼び出しごとにお金を使う連携を呼ぶ Route Handler)は、認可 → 多要素認証 → 本文の上限 → 形の検査 → 枠の消費 → 有料の処理 の順を共通の入口が持ち、本文は上限を超えて読まず、枠は課金の前に消費する
    enforced_by: [pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-PAIDENTRY-001, TC-FW-PAIDENTRY-002, TC-FW-PAIDENTRY-003, TC-FW-PAIDENTRY-004, TC-FW-PAIDENTRY-005, TC-FW-PAIDENTRY-006, TC-FW-PAIDENTRY-007, TC-FW-PAIDENTRY-008, TC-FW-PAIDENTRY-009]
    summary: "実行時パッケージの `@kaninabe/runtime/http/paid-entry` の `runPaidEntry` は、有料の口の順序を 1 か所で持つ(V2.4.1・V15.2.2)。①認可(未ログインは 401・宣言した役を持たない人は 403。本文は 1 バイトも読まない)①b多要素認証(要求する製品で、済ませていないセッションは 403。本文は読まず、枠も消費せず、有料の処理も呼ばない。保証 fw_mfa_write_boundary)②本文の上限(`Content-Length` が上限を超えていれば読まずに 413。無い・偽っているときは読みながら数え、超えた最初の塊で打ち切って溜めない)③形の検査(壊れた JSON・UTF-8 でない本文・本文なし・形の不正は 400。枠は消費しない)④枠の消費(使い切りは 429・DB が役を持たない実行者を拒めば 403。有料の処理の前)⑤有料の処理(ここまで来たときだけ)。拒否は既存の事象の目録(`authz_refused` / `mfa_refused` / `input_rejected` / `invariant_refused`)で 1 行ずつ残り、入力・経路を載せない。上限が 1 以上の整数でなければ TypeError(上限のない口を作らない)。応答の本文は固定の語だけ。口がこの入口を実際の import で使い、上限・役を生成した定数表から読み、有料の連携に届く束縛を `handler` の中でしか使わないことと、枠を消費する RPC が役を DB の行で確かめて原子的に消費することは、製品側の検査 X8 が構文木と migration の本文で見る(口の宣言は R5-7)。形の許可表の外で開いた口も落とすため、製品の口を実物のまま叩く見張りテスト(未ログイン 401・役を持たない人 403 で、本文・枠の RPC・書き込み・有料の宛先に触れない)を生成する。その観測の道具(`@kaninabe/runtime/testing/http/paid-gate`)は、役を捨てる認可・meter を呼ばない消費の口を「閉じていない」と判定する(負例で固定。TC-FW-PAIDENTRY-009)"
  - id: fw_connection_path_closed
    label: 枠の adapter の公開の口は、どれもやり直しの口を通らない生の rpc・schema・表の書き込みを返さず受け取らず、生の口の型は外から名指せない
    enforced_by: [type_system, static_scan]
    status: enforced
    canaries: [TC-FW-CONNPATH-001, TC-FW-CONNPATH-002, TC-FW-CONNPATH-003, TC-FW-CONNPATH-004, TC-FW-CONNPATH-005, TC-FW-CONNPATH-006, TC-FW-CONNPATH-007]
    summary: "RPC と表の書き込みの道は、やり直しの口(`@kaninabe/adapter-postgrest` の `retryRollbacks` / `retryTableWrites`)が返した型の印つきの口(`RpcSource`・`TableWriteSource`・手書きの口 `HandwrittenRpc`)だけである(掴む順の手書きの本文はこの前提でやり直しに頼る)。`framework/adapters/*` の全部の adapter は `src/__tests__/public-surface.test.ts` に公開の口の閉じた表を持ち、照らし(`@kaninabe/adapter-postgrest/testing/closed-surface`)が TypeScript の型検査器で `package.json` の `exports` の全部の鍵(文字列の入口・`test` 条件の無い `types` / `import` / `require` / `default`・入れ子の条件も型検査器と同じ順に解く。`./testing/` の入口も外さない。解けない鍵 —— `*` の入口・型のファイルを指さない・ファイルが無い —— は赤)の全部の口(値と型)を数えて、表と両方向で一致すること・各口の型を型検査器で全部の多重定義の引数と戻り値・構築子・欄(export したクラスは継承の先から届く `protected` の欄も。`private` と `#名前` は外から届かないので外す)・添字まで上限の深さ(12 段。循環は 1 回で止まる)までたどり(型引数を持つ口は、表が書いた型引数の型と、宣言の型を型の引数の制約の上限で読んだものの両方。標準の型は TypeScript の lib と Node の実行時の型で、型引数だけをたどる)、たどった先の各型を規則 `RawPathRule`(`rpc` か `schema` の関数を持つのに型の印が無い・`from` のどれか 1 本の多重定義が `select` と書き換えのメソッドを返す・口とその直下が渡す `any`)に掛けて 1 つも当たらないことを見る。上限でまだ奥に関数が続く型・型検査器が解けない型・制約の上限を解けない条件型・どの段でも口が渡す `any` は「読み切れない」として赤で、表の `UnreadAddresses` の理由つきの行(住所 → 理由。当たる住所の無い行も赤)と、宣言の行 `UnreadDeclarations`(`パッケージ/ファイル#名前` → 理由。置き場まで照らし、同じ名前の別の宣言は受けない。受けるのはその宣言の中に書かれた欄・添字・引数・戻り値の奥だけ。当たらない行も赤)だけが受ける(どちらの行の中でも生の道は名指す)。セッションの adapter の行は Realtime(チャンネルとソケットの再帰の型)・Storage・読み取りの組み立て `from().select()`(絞り込みのたびに型引数が育つ再帰の型)・Edge Functions の `functions.invoke().error`(`any`)の 7 住所 × 接続層の形 2 つと、認証基盤の SDK の利用者・ID の情報の袋 `{ [key: string]: any }` の宣言 6 つ(`@supabase/auth-js` の `UserMetadata`・`UserAppMetadata`・`UserIdentity`・`JwtPayload`・`Pagination`・`CustomOAuthProvider`)で、`auth` のほかの所は行無しで底まで読み切れて生の道に届かない。Axiom の adapter は行を持たない。生の口の型(`RawRpc` / `RawTableWrite`)は入口が出さず、`exports` の名指しが深い住所を開かず、やり直しの口の入力の型は `object` なので、公開の口の型から生の形を引き出す道も無い(`as` で戻そうとしても名前が無い)。接続層に触る adapter は探り(`src/__tests__/surface-probe.ts`)を持ち、素通りの書き方の各行が書いた番号の型の誤りだけで落ちる(TS2305・TS2307・TS2694・TS2741・TS2345・TS2339)。保証の範囲: 構造の型を `as unknown as` で作り直す道(TypeScript の型では閉じられない)・製品が自分で `@supabase/supabase-js` を import して作る生のクライアント(製品の接続層の型が枠の読み取りだけの型であることは製品の台帳 TC-GUAR-RETRY-002/003 が見る)・表の `UnreadAddresses` の行が受けた住所の奥の、上限より深い所"
  - id: fw_wire_identity_sealed
    label: DB の関数が信用する実行者の識別(p_actor_id・p_actor_roles)は、手書きのリポジトリの口と受信口では、封じた識別からしか作れない
    enforced_by: [type_system, pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-WIREID-001, TC-FW-WIREID-002, TC-FW-WIREID-003, TC-FW-WIREID-004, TC-FW-WIREID-005, TC-FW-WIREID-006, TC-FW-WIREID-007, TC-FW-WIREID-008, TC-FW-WIREID-009, TC-FW-WIREID-010, TC-FW-WIREID-011]
    summary: "識別(`WireIdentity`)は非公開の封を持つ値で、手書きのリポジトリの口(`callWithIdentity`)と受信口へ渡す識別を本番で作れるのは、定型(遷移・編集の単行と一括)と受信口だけである。封は値そのものが持つ非公開の欄で、構造が同じ別の値・空のオブジェクト・複製・JSON の往復・Proxy・型の断言・構築子を直に呼んだ値・`Reflect.construct` や継承で作った値は、型としても実行時にも開けない(閉じる側に倒れる)。構築子の型を名指せても、封じる関数の外からは開ける識別を作れず、開ける・封じる別の口は構築子にも prototype にも届く場所に無く、prototype と構築子は書き換えられない。封じるときに、実行者 ID(`null` か空でない文字列)・ロール(空でない文字列の配列。穴のある配列は断る。添字で 1 度ずつ読んだ写しを検査して凍らせ、`Array.prototype[Symbol.iterator]` を書き換えても開く値は変わらない。読むたびに答えが変わる値でも、検査した値だけが開く)・認証の強さ(`single` / `multi` / `null`)を検査する。開ける口(`@kaninabe/runtime/actor/wire`)を import してよいのは adapter の識別の口のファイルだけで、封じる関数は本番の口に出ない。識別の型への断言は、実行時に開けないので害が無い(別の守りは置かない)。テストのためだけの封じる口(`@kaninabe/runtime/testing/identity` の `testIdentity`)が別にあり、これを守るのは型ではなくリンタ規則だけである。リンタ規則 `layer/no-wire-identity-keys` が持つ守りは 3 つ(`p_actor_*` の綴りを adapter の 2 ファイルの外に書く形・`actor/wire` の import・テストの口の import。後者は `@kaninabe/runtime/testing/identity` の指定か、最後の 2 区切りが `actor/testing-seal` の相対の指定を、静的・動的・再輸出・`require` のどれで引いても赤で、免除は無い)で、いずれもこの台帳の見張りテストの置き場の外のテスト(`legacy/spec-tools/__tests__/unit/gates/no-wire-identity-keys.test.ts`)が見るので、canaries には載せない(守りを持たない守りは無く、載せないだけである)。`JSON.stringify` は `{}` を返すので、ログに識別が漏れない。定型は判断に使った実行者 ID と解決済みロールを封じて `persist` に渡し(一括の編集は全対象の共通部分。system 起点は実行者 ID `null`・ロール `[system]`)、受信口は検証が通ったあとに実行者なし・ロールなしの識別を `apply` に渡す。DB の引数に `p_actor_*` を書くのは adapter の 2 ファイル(`identityArgs` と、`usecase.repository.ts` の暫定の例外)だけである。`identityArgs` は、6 つの場合(引数の表に無い関数名・呼び出し側が書いた `p_actor_*`・表に無い引数・対応の無い識別の引数・空のロール・封じていない識別)に、送る前(呼び出し側の値を 1 つも読む前)に断る。呼び出し側の引数は、自分の列挙できる欄と値を 1 度だけ写した写しを検査し、送る引数もその写しだけから作る(列挙のたびに答えが変わる引数でも、検査していない欄は送らない)。この性質は、送る関数(transport)が受け取る引数まで保つ: 封じてから開き、引数を組み立て、送る関数に渡すまでの道は、添字と欄名の代入だけで組み立て、展開構文・反復子・`Object.entries` / `Object.fromEntries`・`Array.prototype` の `map` / `filter` / `concat` / `push` / `some` / `includes` / `indexOf` / `slice` / `flat` に頼らない(adapter のテストが、これらと `Array.prototype[Symbol.iterator]` を敵対的な版に差し替えて確かめる)。それ以外の同じ realm の組み込みの差し替え(`Object.keys`・`Object.defineProperty`・`Reflect` など)は脅威の範囲に入れず、確かめていない。識別なしの `rpc` / `rpcOrThrow` の断りは、これとは別の条件で、**引数ではなく表だけ**で決まる: 表が `p_actor_*` を載せる関数だけを断り、表に無い関数名で識別を取らない関数(ジョブの取り出しなど)は通る。引数の表を渡していない口の `callWithIdentity` / `callWithIdentityOrThrow` は常に断る。4 つの口(`rpc` / `rpcOrThrow` / `callWithIdentity` / `callWithIdentityOrThrow`)の断りは、同期に投げず拒否された Promise で返る(adapter のテスト `identity-args.test.ts` と `handwritten-rpc.test.ts` が見る。この台帳の見張りテストの置き場の外なので、canaries には載せない)。保証の範囲: 連結や変数・`createRequire` の別名で組んだ指定や名前・正規化していない相対の指定(`../actor/./testing-seal`)・外から受けた引数の展開(実行時の拒否が受け持つ)・実行計画の実行器と、`usecase.repository.ts` の口(識別の口を通らず、同じ 2 つの値を自分で書く)・保存点の複合 RPC の口・引数の表(`signatures`)を渡していない口の識別なしの `rpc`(いずれも known-gaps に残す)・テンプレートの役割の関数が返すロールと、製品が渡す `actorId` の正しさ・`assurance` を送ること(まだ送らない)。ASVS V4.1.1"
  - id: fw_data_api_exposure_closed
    label: データ API が出すスキーマの設定を DB に書く文が生成され(接続ロールの設定を公開スキーマ(exposedSchema)の 1 つにし、この DB だけの行の公開スキーマの設定を消し、別の API の拡張を外す)、書き換えられなければ migration が止まる(適用して実効を確かめた範囲でだけ「閉じた」と言える)
    enforced_by: [pure_function, db_scenario_test]
    status: enforced
    canaries: [TC-FW-EXPOSURE-001, TC-FW-EXPOSURE-002, TC-FW-EXPOSURE-003, TC-FW-EXPOSURE-004]
    summary: "隠し列の保護は公開スキーマのビューにしか無く、ほかのスキーマや GraphQL の口は基表を素通りで読む。権限の migration(`grants_migration`)は末尾に公開面の閉世界の節を出す(`lib/sql/exposure-section.ts`): データ API の接続ロールの設定を公開スキーマだけにし、ロールとこの DB の組の行(ロール全体の設定より優先される)の公開スキーマの設定だけを消し、別の API の拡張を `cascade` なしで外し、API に設定とスキーマのキャッシュを読み直させる。節に例外の処理は無く、接続ロールが無い・書き換えられないときは migration が止まる。DB に入れた設定は設定ファイルと管理画面の値より優先されるが、設定を名指しの関数(`db-pre-config`)が上書きしうる(覆っていない)。期待は `acl-expectations.ts` の `exposureExpectation`(宣言が無い系でも出るが、その系では値を書く文は出ない。表を持つ系では T12 が宣言を必須にする)で、製品の parity テストが突き合わせた DB のカタログと照らす(ホスト先の実効の設定は保証しない)。ローカルの設定は H5 が集合の等しさで見る。強制しているのは、宣言して適用したときに DB へ書かれる設定である(生成 SQL の文と順序・設定の綴りの契約はユニットテスト)。実際の API が答える口(公開スキーマ以外の指定は PGRST106・この DB だけの行に公開スキーマの設定があっても公開スキーマだけ)は、ローカルの実 DB に当てる統合テストが見る(この木には `supabase/config.toml` が無く、CI では走らない。known-gaps)。本番の API が実際に答える口は `check:exposure`(`cli/check-exposure.ts`。公開の鍵だけで一覧・`public` の名指し・GraphQL を尋ね、0 = 一致 / 1 = 違反 / 2 = 確かめられない)が確かめる。読めない返事(最後まで読めていない返事と GraphQL の 404 を含む)は 2 で、0 にならない(返事のどの組み合わせでも 0 は全部が読めて一致のとき)。回した場所と時点の答えだけを言い、製品の deploy が呼んで初めて効く(known-gaps)。公開面を外へ出す製品は、宣言・適用・`check:exposure` が 0 の後に出す"
  - id: fw_manual_decision_compared
    label: "手書きの操作(runner: manual)の判定は、宣言が名指す RPC でだけ engine と突き合わされ、名指しの無い操作は黙らない"
    enforced_by: [pure_function, static_scan]
    status: enforced
    canaries: [TC-FW-EQMANUAL-001, TC-FW-EQMANUAL-002, TC-FW-EQMANUAL-003, TC-FW-EQMANUAL-004, TC-FW-EQMANUAL-005, TC-FW-EQMANUAL-006, TC-FW-EQMANUAL-007, TC-FW-EQMANUAL-008, TC-FW-EQMANUAL-009, TC-FW-EQMANUAL-010, TC-FW-EQMANUAL-011, TC-FW-EQMANUAL-012, TC-FW-EQMANUAL-013, TC-FW-EQMANUAL-014, TC-FW-EQMANUAL-015, TC-FW-EQMANUAL-016, TC-FW-EQMANUAL-017, TC-FW-EQMANUAL-018, TC-FW-EQMANUAL-019, TC-FW-EQMANUAL-020]
    summary: "`runner: manual` の操作は実行計画で走らないが、その判定を下す RPC が**宣言**で決まるなら、一致の証明(engine ⇔ RPC)の目録(`eqCatalog`)に判定だけを比べる操作として入る。手書きの操作は専用の RPC を自分で呼びうるので、命名規約で見つかる遷移 RPC を、その操作が呼ぶ RPC と**読まない**。操作と RPC を結ぶ宣言は、いまはジョブカタログの `realized_by`(同一トランザクションで実現される効果が、そのイベントで実現する RPC を名指す)だけで、入れる条件は 2 つ: `realized_by` が操作のイベントを、ちょうど 1 つの `shape: transition`(操作の集約の表に宣言された)の RPC(生成物の本文でも手書きの本文でも、標準の遷移の引数を持つ)に結んでいること、その RPC で計画の接地・引数・事実の 3 段が通ること(副作用の段は通さず、導出できるか・計画だけで足りるかも問わない)。計画はその名指された RPC で組み、命名規約には戻らない。判定だけの操作の計画は設計図(`eq-worlds.ts` の `eqDecisionPlans`)にだけ載り、計画が呼ぶ RPC は宣言が結ぶ RPC と同じで、`operation-plans.ts`・Server Action・Composition Root・生成の単体テスト・入力の形には載らない(生成された実行コードに判定だけの計画は入らない。手書きのコードが設計図の `eqDecisionPlans` を import するのを止める規則はまだ無い)。結べない操作(宣言が無い・同じイベントに複数の RPC が名指されている・名指された RPC が複合などで遷移の形でない・別の集約の表の RPC である・操作が遷移でない・カタログの一部の行が読めていない(読めない行が同じイベントに別の RPC を名指しているか分からないので、読めた名指しが 1 つでも比べない。id の重複で落ちた行も同じ)・ジョブカタログが読めず効果を持つイベントの名指しを確かめられない)と、3 段のどれかで止まる操作は目録に入らず、止まった段と理由つきで除外の一覧に載り、ハンドブックの「生成に乗らない操作」の表の「判定の突合」の列に出る(除外された操作が現れるのはこの列だけで、verify は数えない。比べる操作の欄は比べる RPC の名前を言い、data_table のモデルが読めず計画を組む入力が無いときは、欄が「比べるかを決められない」と理由つきで言う。理由の無い「比べない」は出ない)。入力のモデル(action_spec と data_table)が読めているとき、手書きの操作は全部、判定だけを比べる側か除外の一覧のどちらか 1 つにだけ載る(action_spec が読めて data_table のモデルが読めないときは、どちらの一覧も空で、手書きの操作はどちらにも載らない)。比べるのは判定だけで、RPC がそのイベントのために自分で行う効果は比べない。専用の複合 RPC を呼ぶ操作の判定は比べない(判定の突合の形がまだ無い)。宣言の口が無い手書きの操作は、判定を手書きの差分テストで比べる(known-gaps 48)。生成した遷移の RPC は機械の全イベントを受けるので、専用の RPC に結んだイベントも受けてしまう(known-gaps 49)"
  - id: fw_boundary_rows_checked
    label: 順序のある比較の境界は、人が別に書いた意図と突き合わされる
    enforced_by: [pure_function]
    status: enforced
    canaries: [TC-FW-BOUNDARY-001, TC-FW-BOUNDARY-002]
    summary: "ガードと規則の `when` の順序のある比較(`<` `<=` `>` `>=`)には、`boundaries` の行(両辺 `left` / `right` と、`left` を `right` の 1 つ手前 / ちょうど / 1 つ先に置いたときの式全体の結果 `before` / `at` / `after` と理由 `note`)が要り、V27 が式と突き合わせる。結果は評価器から借りず、比較の向きと `not` の数だけで決める(演算子を取り違えた式は意図と合わず止まる)。値域の外の点は `out_of_range` と書き(欄の `min` / `max` で断たれる点だけ)、点に届く割り当ては判定器で決める。文面は演算子も式の字面も評価した値も引用しない(変異の目録の `verify` 検出器が文面を指紋にするため)。覆わないもの: 不変条件の `formal`・`computes`・手書きのコード・画面と読み取りの `where`・`now` を持つ原子の DB 側の `at` の点(known-gaps 45)。覆いきらない形: 他の原子が比較の両辺を参照する式は、点に届くかを決められず V27 が止まる"
  - id: fw_fk_cycle_one_statement
    label: 必須で互いを指す外部キーの循環は、外部キーを遅延できる形にせず、1 つの文で入れる(world の作り手が循環を作れる)
    enforced_by: [pure_function, db_scenario_test]
    status: enforced
    canaries: [TC-FW-FKCYCLE-001, TC-FW-FKCYCLE-002, TC-FW-FKCYCLE-003, TC-FW-FKCYCLE-004, TC-FW-FKCYCLE-005, TC-FW-FKCYCLE-006, TC-FW-FKCYCLE-007]
    summary: "2 表以上が必須の外部キーで互いを指す循環は、2 つの文では入らない(`set constraints all deferred` は遅延できる外部キーにしか効かない)。world の作り手(`@kaninabe/runtime/testing/pg/insert-order`)は、行を「束」に分けて(遅延できない外部キーの強連結成分が 1 束・それ以外は 1 行)入れ、複数行の束はデータを変更する CTE の 1 つの文にして(値はすべて束縛変数)、普通の外部キーのまま循環の行を入れる。遅延できる外部キーの辺は束を割り、順序にも数えない。コミット時に効く制約トリガ(不変条件)は循環の world にも効き、悪い world はコミットで落ちる(`set constraints all deferred` は残す。入口は 2 つの作り手が共有する `insertWorld` 1 本で、遅延できる外部キーを持つ製品の行が先に入っても、コミットで揃う)。保証の範囲: 生成する RLS・一致の証明の world と、題材 `library` の分館と利用者カード(必須の循環)を `samples:db` が実 DB で実行する(`samples:db` だけが見るのは、生成した world 全体の実行。ローカルのスタックが要る。2 つの作り手が共有の入口 `insertWorld` で入れることは、実 DB を使わない単体テストが見る)。範囲の外(known-gaps): 循環を別々の文(別々の RPC)で作る書き込みの経路は宣言できない・循環の両側の行の BEFORE トリガが互いに相手の行を見る形は成り立たない(1 つの文の中でも行は 1 行ずつ入る)"
  - id: fw_generate_fixpoint
    label: 1 回の `generate` は今わかっている帰還辺(仕様のフロントマターの生成ブロック)について不動点に着き、6 題材で生成の後の鮮度の確認が空になる(実 CLI の `generate` の後の `generate:check` は 1 題材で 0)
    enforced_by: [pure_function, differential_test]
    status: enforced
    canaries: [TC-FW-GENFIX-001, TC-FW-GENFIX-002, TC-FW-GENFIX-003, TC-FW-GENFIX-004, TC-FW-GENFIX-005, TC-FW-GENFIX-006, TC-FW-GENFIX-007, TC-FW-GENFIX-008, TC-FW-GENFIX-009]
    summary: "仕様ファイルのフロントマターの中の生成ブロックは同じ実行の入力でもあるため、それを読む側(仕様の本文の表・ハンドブックの件数・検索の索引)は 1 回遅れていた。書き込みの `generate` は、実行が仕様の根の下のフロントマターを書き換えた間だけ実行を繰り返し(本文の生成ブロックだけの変更では繰り返さない。上限 3 回で、超えたら動き続けるファイルを名指して終了コード 1。上限は欠陥を止める栓で収束の証明ではなく、出力が入力に戻る辺として今わかっているのはこの 1 本で、ほかの辺を見つけるのは `generate` の後の鮮度の確認 `generate:check` である)、入口と通し実行は同じ `untilFixpoint` を呼ぶ。`--check` は 1 回のままで、書かずに違う file を数える。保証の範囲: 6 題材と、表の等価テストの印を足した題材・印の中が古い題材で、1 回の生成の後の鮮度の確認が**実際に走って**空になる(通し実行の結果は「確認した・違う file の一覧」か「確認しなかった・その理由」のどちらかで、モデルが組めない・依存の停止・書き込みの拒否のときは空の一覧を返さない)。範囲の外(known-gaps): 生成した file への検査の指摘がハンドブックに載る形・仕様の読み戻しに入る生成した route handler(今は無い)。ある回が失敗(終了コードが 0 でない・例外を投げた)なら、そこで繰り返しは止まり、その回の出力が報告され、終了コードが 0 でないか例外が出る"

test_cases:
  - id: TC-FW-BOUNDARY-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/boundary-rows-checked.test.ts::意図の行と合う式は通り、演算子を取り違えた式は止まる

  - id: TC-FW-BOUNDARY-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/boundary-rows-checked.test.ts::文面は演算子も式の字面も評価した値も引用しないので、どの演算子の取り違えでも同じ点は同じ文面になる

  - id: TC-FW-CLOSURE-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/runtime-dependency-closure.test.ts::runtime の宣言した依存にも、配布するソースの import にも、@supabase / PostgREST / server-only が 1 つも無い

  - id: TC-FW-CLOSURE-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/runtime-dependency-closure.test.ts::runtime の核はベンダーの依存(@supabase など)を持たず、ベンダー依存は adapters にだけ住む。依存は adapter → runtime の一方通行で、PostgREST の adapter は @supabase / server-only を持たない

  - id: TC-FW-PEERDEPS-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/peer-dependencies.test.ts::境界を渡るパッケージは、peer に lockfile の版を下限とする ^x.y.z で書き、devDependencies に同じ範囲で置き、dependencies にも optionalDependencies にも無い

  - id: TC-FW-PEERDEPS-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/peer-dependencies.test.ts::閉世界(peer は表と react / next だけで、境界を渡る名前はどのパッケージの dependencies にも無い)

  - id: TC-FW-PEERDEPS-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/peer-dependencies.test.ts::配布物の型と配る testing/ が import する素の指定子は、そのパッケージの peerDependencies にある

  - id: TC-FW-LINTLAYOUT-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::どちらの置き場の形でも、公開の入口の全部が期待する要素に分類される(素の外部モジュールが残らない)

  - id: TC-FW-LINTLAYOUT-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::層とテストの軸の import の判定の一覧は、2 つの置き場の形で同じで、誤った import は両方で赤、元から許していた仕組み以外の外部モジュールの import は両方で緑のまま

  - id: TC-FW-LINTLAYOUT-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::外部モジュールを許すポリシーの選択子は全部 source を持ち、仕組みのパッケージに当たらない

  - id: TC-FW-LINTLAYOUT-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::仕組みの全パッケージが置き場の表に載っている(新しいパッケージや adapter の改名で閉じる)

  - id: TC-FW-LINTLAYOUT-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::チェックアウトの形では、パッケージの src/<層> に解決された import も仕組みの要素に分類される(製品の層に化けない)

  - id: TC-FW-LINTLAYOUT-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::runtime の ./testing/* の入口は全部、実体がどこに住んでいても(src と dist の形・2 つの置き場の形で)テスト基盤の要素で、製品のテストは引け、本番のコードは引けない
  - id: TC-FW-LINTLAYOUT-007
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::node_modules の中へ歩き込む指定子は、どの置き場からも(型だけの import も、テストの分類も)、仕組みの全入口でも仕組み以外のモジュールでも赤になる

  - id: TC-FW-SRCCOND-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::src が無い写しの上で、ワーカーが条件を持つなら、3 つの書き方(--conditions x / --conditions=x / -C x)のどれでも名指しで報告する

  - id: TC-FW-SRCCOND-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::src がある(このリポジトリ)か、ワーカーが条件を持たないなら、報告しない

  - id: TC-FW-SRCCOND-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::仕組みが配る 2 つのセットアップファイルは、先頭の import で守りを読み込む

  - id: TC-FW-SRCCOND-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::vitest 設定の全部(閉じた表)が、条件を ssr.resolve.conditions に持つ(resolve.conditions だけでは効かない)

  - id: TC-FW-SRCCOND-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/source-condition-copy.test.ts::条件を付けると、守りの文言で止まる(Cannot find module ではない)。対照として、守りが無ければ落ち、条件が無ければ読める

  - id: TC-FW-SRCCOND-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::仕組みのどのパッケージの exports にも、旧名の test 条件は無く、ソースを指す条件は kaninabe-source だけである

  - id: TC-FW-SRCCOND-007
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::題材の木へ書き出す vitest 設定の 2 つの書き手は、conditions の 2 行ともに kaninabe-source を持ち、旧名の test を持たない
  - id: TC-FW-LINTWIRE-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::表の無い呼び出し・形の違う表は投げ、空の表は通り、設定は既定 disallow・checkAllOrigins・基盤のポリシーを持つ

  - id: TC-FW-LINTWIRE-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::`@kaninabe/lint-config/policies` の公開面に、表を要らない境界の設定の定数は無い

  - id: TC-FW-LINTWIRE-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::実装の木があり範囲に持ち主が入る題材(SDK の表が空の題材も)が表 3 つを読んで突き合わせる見張りを出し(出した本文は置き場のとおりに、チェックアウトとコピーの両方の形で製品の lint を通る)、実装の木が無ければ出さない

  - id: TC-FW-LINTWIRE-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::正しく配線した設定(表が空の製品も)は通り、配線の外し方(分類・outbound・checkAllOrigins・免除・境界の設定・層のフォルダだけの緩め・無視・足したポリシー)は名指しで落ちる

  - id: TC-FW-LINTWIRE-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::外へ送る口の規則は、どの代表でも outbound.homes の外で切れていれば赤・中で効いていれば赤で、中で切れているのは免除として赤にしない

  - id: TC-FW-LINTWIRE-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::生成した見張りテストは仕組みの台帳の id の注釈を `it` の直前の行に持つ(製品の台帳に行を書かせない)

  - id: TC-FW-LINTWIRE-007
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    generated_role: lint-wiring-test

  - id: TC-FW-GENTRACE-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::実装の木のある全題材で、生成したテストファイルに触れる error(全検査・位置か反例か注釈の id で判定)が 1 件も無い

  - id: TC-FW-GENTRACE-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは効いている(生成したテストファイルから注釈を消すと、A12 が赤になる)

  - id: TC-FW-GENTRACE-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは根をまたぐ重複に効いている(仕組みの台帳の id を生成したテストに複写すると、赤になる)

  - id: TC-FW-GENTRACE-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは予約の綴りの宣言漏れに効いている(生成したテストの TC-FW- の id が台帳に無いと、赤になる)

  - id: TC-FW-GENTRACE-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは中身の消えた生成テストに効いている(製品の側の id の注釈を残したまま assert を全部消すと、A16 が赤になる)

  - id: TC-FW-GENTRACE-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは製品の側の id の重複に効いている(生成したテストの製品の側の id を同じファイルの別の it の注釈に複写すると、A6 の重複が赤になる)

  - id: TC-FW-REQCTX-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/http/__tests__/next-request-context.test.ts::cookie と足したヘッダは文脈の中で読め、文脈の外では読めない

  - id: TC-FW-REQCTX-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/http/__tests__/next-request-context.test.ts::cookies().set と delete は、属性つきで呼んだ順に setCookies に返り、読み直すと書いた値が見える

  - id: TC-FW-REQCTX-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/http/__tests__/next-request-context.test.ts::redirect() は投げずに行き先の値として返り(それまでに書いた cookie も残る)、redirect でない例外はそのまま出る

  - id: TC-FW-REQCTX-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/http/__tests__/next-request-context.test.ts::有料の口の関門の観測は同じ入口を通る(cookie が口に届く)。関門は文脈の部品を自前で持たない

  - id: TC-FW-REQCTX-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/http/__tests__/next-request-context-missing.test.ts::使う部品(関数・メソッド)が無いと、内部の名前と動作を確かめた版を挙げて投げる

  - id: TC-FW-REQCTX-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/http/__tests__/next-request-context.test.ts::有料の口の関門の観測は、口が転送したとき行き先を thrown に名指す(転送を黙って捨てない)

  - id: TC-FW-ENGINE-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/engine/__tests__/fire-allowed.test.ts::遷移の中身を並べただけのオブジェクトは FireAllowed として代入できない"

  - id: TC-FW-FNACL-001
    type: integration
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/function-acl-empty-plan.integration.test.ts::呼べる側も必須の作成主体も空の計画から生成した SQL は、型の解決で止まらずに流れる(対照: 型の付与を外すと止まる)"

  - id: TC-FW-FORMREFRESH-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/form-refresh.test.ts::旧い判定は触っていない欄を送り、新しい判定は触った欄だけを送る

  - id: TC-FW-FORMREFRESH-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/form-refresh.test.ts::手元も最新も変えた欄は競合として残り、何度 refresh しても黙って解決しない

  - id: TC-FW-FORMREFRESH-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/form-refresh.test.ts::保存 → 追加入力 → refresh が届いても、自分の保存は競合にならず追加入力は残る

  - id: TC-FW-FORMREFRESH-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/form-refresh.test.ts::最新を取ると、手元の編集を捨てて最新になり、変更も競合も残らない

  - id: TC-FW-FORMREFRESH-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/form-refresh-held.test.ts::保存 → 旧 props のまま再描画しても値は旧値に戻らず、refresh のあとは通常の判定になる

  - id: TC-FW-FORMREFRESH-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/form-refresh-exhaustive.test.ts::729 通りの 2 欄の状態で、触っていない欄は dirty にならず、競合の集合は定義どおりで、冪等で、入力を書き換えない

  - id: TC-FW-GUARD-001
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/engine/__tests__/guard.test.ts::等値比較が成立すれば true を返す

  - id: TC-FW-URL-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/url.test.ts::format: url の文法は受理の型と拒否の型を表で網羅し、危ないスキーム・ユーザー名・空白・制御文字・非 ASCII・長すぎる値を通さない"

  - id: TC-FW-URL-002
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/url-format-parity.integration.test.ts::正解表の全行で、生成される CHECK の判定(DB)と実行時の判定(TS)が一致する"

  - id: TC-FW-URL-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/url.test.ts::設定の URL は宣言した scheme に合わない値を例外にし、文面に値を入れない(Webhook の URL は URL 自体が秘密)"

  - id: TC-FW-SECRET-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/inbound/__tests__/secret.test.ts::未設定・空・下限に満たない秘密は設定されていないものとして閉じ(undefined)、下限以上は値をそのまま返す。下限が正の整数でなければ書き間違いとして例外にし、値は文面に出さない"

  - id: TC-FW-SECRET-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/inbound/__tests__/secret.test.ts::現在の秘密と更新前の秘密のどちらにも一致を受け、どちらでもなければ・受け付ける秘密が無ければ閉じる(受信の署名の検証も、鍵の並びで同じ)"

  - id: TC-FW-SECRET-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/inbound/__tests__/secret.test.ts::秘密の照合は timingSafeEqual で行い、等しい文字列だけが true になる(長さが違っても例外にならない)。秘密を === / !== で比べる行が無い"

  - id: TC-FW-REGEXP-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/regexp.test.ts::エスケープした値は、元の文字列にだけ全体一致する(敵対的な値を含む)"

  - id: TC-FW-TEXTINPUT-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/text-input.test.ts::利用者が入力する文字列は、制御文字と孤立した surrogate を custom で拒み、改行・復帰・タブと対の surrogate は通す"

  - id: TC-FW-MD-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/markdown-guarantee.test.ts::敵対的な入力の表は全行で出力が許可リストの外に出ない(件数の固定。足したら数える)"

  - id: TC-FW-MD-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/rich-text-declared.test.ts::format: markdown でない欄を書式つきで描くと止まる"

  - id: TC-FW-MD-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/markdown.test.ts::解釈の長さの天井を超える本文は解釈せず素の文で出す(要素は p と br だけ)"

  - id: TC-FW-BEARER-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/bearer-declared.test.ts::UUID の式・値を渡す口・URL のパスに載る route・欠けた寿命の宣言は R16 が止める"

  - id: TC-FW-BEARER-002
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/bearer-default.integration.test.ts::実 DB で式を 1,000 回評価すると、43 字の base64url で重複せず、宣言の綴りと pg_get_expr の綴りが一致する"

  - id: TC-FW-BEARER-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/bearer-audit.test.ts::作成の監査ログに bearer の欄の値は載らない"

  - id: TC-FW-NEUTRALIZE-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/neutralize.test.ts::壊した本文は、メンションの綴りを 1 つも含まない"

  - id: TC-FW-NEUTRALIZE-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/neutralize-declared.test.ts::宣言した部品をアダプタが呼んでいなければ X7 が止める"

  - id: TC-FW-GUARDSQL-001
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/guard-sql-parity.integration.test.ts::文法の全構成要素と NULL を振っても実 DB の述語と TS の評価器が同じ判定を下す"

  - id: TC-FW-GUARDSQL-002
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/guard-sql-parity.integration.test.ts::グローバル・claim・1 段と 2 段の束縛・contains・implies を振っても実 DB の述語と解決済みロールが一致する"

  - id: TC-FW-REFUSAL-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/action-error.test.ts::表に無いイベントは状態で塞がれた拒否として写す

  - id: TC-FW-PLATFORMOP-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/platform-op.test.ts::宣言に無い理由は一般の文言になり、理由の語を画面に出さない

  - id: TC-FW-REFUSALCODES-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/refusal-codes-parity.test.ts::errcode と接頭辞の組が過不足なく一致する"

  - id: TC-FW-REFUSALCODES-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/refusal-codes-parity.test.ts::エンジンの拒否理由 → errcode の写像が過不足なく一致する"

  - id: TC-FW-ROLECLAIM-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/_template/actor-roles.test.ts::条件を満たさない実行者は、束縛が成立していても含意の先の条件を満たさないロールが付かない

  - id: TC-FW-ROLECLAIM-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/step-decision-roles.test.ts::条件を満たさない実行者は、配列から来たロールも claim・binding で立つロールも落ちる

  - id: TC-FW-ROLECLAIM-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/run-plan-decide-claims.test.ts::値の集合の claim: 集合に入る状態のときだけ立つ(ログインロールは立たず未ログインと同じ)"

  - id: TC-FW-ROLECLAIM-004
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/rls-oracle-claims.test.ts::含意の先の条件を満たさない人は、束縛が成立していても boolean の claim が真でも立たない(E2)

  - id: TC-FW-ROLECLAIM-005
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/rls-oracle-claims.test.ts::未ログインのロールの読み取りは、ログイン中の人にも同じに効く(条件を満たさない人・行が無い人も、見られるものが減らない)

  - id: TC-FW-ROLECLAIM-006
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/sql/__tests__/eq-subject-actor.test.ts::名指しした集約は、的ではなく実行者の行を指す(置き直しも実行者の行に当たり、実行者の行の値に載る)

  - id: TC-FW-ROLECLAIM-007
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/insert-order.test.ts::遅延できない外部キーの参照先を先に並べ直す(循環の遅延できる辺は後ろ向きに残す)

  - id: TC-FW-SCOPEWALK-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::回す側にだけある id と、表にだけある id を、両側とも名指す

  - id: TC-FW-SCOPEWALK-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::回す id が空なら投げる(0 件の合格にしない)

  - id: TC-FW-SCOPEWALK-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::宣言が無いのに、回す種類に偽の値があれば投げる(表が壊れている。範囲の中が空でも一部だけ偽でも)

  - id: TC-FW-SCOPEWALK-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::表にだけある id(回し忘れ)だけでも投げる

  - id: TC-FW-SCOPEWALK-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::回す側にだけある id だけでも投げる

  - id: TC-FW-RUNPLAN-001
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/_template/wire.test.ts::文字列・有限数・真偽・null はそのまま運ぶ

  - id: TC-FW-RUNPLAN-002
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/_template/run-plan-args-parity.test.ts::1 回の呼び出しに全供給元を並べても、引数の順序と JSON が旧い実装と一致する

  - id: TC-FW-RUNPLAN-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/commit-outcome.test.ts::通信の失敗・想定外の失敗は、コミットの状態を欄に残した DbInfrastructureError として投げる

  - id: TC-FW-RUNPLAN-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/commit-outcome.test.ts::再送の読み直し（同じキーで既存の結果が返る）でも outbox は unknown のまま・requestedEffects は要求の写しで「積んだ」とは言わない

  - id: TC-FW-RUNPLAN-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/_template/run-plan-commit.test.ts::単発も保存点も、通信の失敗は DbInfrastructureError で投げ、コミットの状態が欄に残る（ポートは 1 回だけ呼ぶ）

  - id: TC-FW-RUNPLAN-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/_template/run-plan-commit.test.ts::正当な値では、運ぶ JSON が正規化を入れる前と同じ（Date は ISO 8601・欄の undefined は鍵ごと運ばない）

  - id: TC-FW-RUNPLAN-007
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/refusal/__tests__/classify.test.ts::拒否の SQLSTATE は分類の語に写り、本文の接頭辞の後ろから落ちた操作の ID を取る(message / details / hint のどこでもよい)

  - id: TC-FW-RUNPLAN-008
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/intent.test.ts::意図の冪等キーは UUID の形のときだけ取り出し(小文字に揃える)、それ以外は使わない

  - id: TC-FW-RUNPLAN-009
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/operation/__tests__/intent.test.ts::DB の失敗だけを書けたかどうかつきの一時的な失敗の値にし、それ以外の例外は null(呼び手が記録して投げ直す)

  - id: TC-FW-SANITY-001
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/engine/__tests__/validate.test.ts::整合の取れた表では問題を報告しない

  - id: TC-FW-TABLE-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/engine/__tests__/machine.test.ts::表に無いイベントは unknown_event として拒否する

  - id: TC-FW-TABLE-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/engine/__tests__/create.test.ts::表に無いロールは作成できない（deny by default）

  - id: TC-FW-TABLE-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/engine/__tests__/delete.test.ts::表に無いロールは削除できない（deny by default）

  - id: TC-FW-TABLE-004
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/engine/__tests__/write.test.ts::表に無いロールは編集できない（deny by default）

  - id: TC-FW-SESSIONCOOKIE-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-cookie-policy.test.ts::サインインの開始とログアウトが書く cookie・消す cookie は、全部が __Host- の HttpOnly・Secure・SameSite=Lax・Path=/ で、Domain を持たず、検証子は 10 分で切れる

  - id: TC-FW-SESSIONCOOKIE-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-cookie-policy.test.ts::同じオリジンのページから出たと確かめられない要求は、開始もログアウトも 403 で、cookie を 1 本も書かず、セッションを閉じない

  - id: TC-FW-TENANTRLS-001
    type: integration
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/tenant-boundary-rls.integration.test.ts::親の集約の列で書いた境界は、生成した RLS で他社の行を返さない"

  - id: TC-FW-TENANTRLS-002
    type: integration
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/tenant-boundary-rls.integration.test.ts::実行者の所属を付け替えたあとは、写しが古いトークンでも元の会社の行を読めない"

  - id: TC-FW-TENANTRLS-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/rls-oracle-boundary.test.ts::親の列の境界は、参照列を辿った先の行の列で比べる(自分の会社の部門の予約だけが見える)

  - id: TC-FW-TENANTRLS-004
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: framework/runtime/src/domain/__tests__/rls-oracle-boundary.test.ts::比べる相手は実行者の行であり、セッションの写しではない(写しが古くても行に従う)
  - id: TC-FW-BROWSER-001
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/browser-defense.test.ts::nonce は乱数 16 バイトの base64 で、既定の乱数源では要求ごとに変わる"

  - id: TC-FW-BROWSER-002
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/browser-defense.test.ts::nonce は宣言した指令の先頭にだけ入り、開発の源は開発中にしか足さない"

  - id: TC-FW-BROWSER-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/browser-defense.test.ts::出どころを確かめられない状態を変える要求(Origin の無い Server Action・他サイトから)は、描画に進ませず 403 で閉じる"

  - id: TC-FW-BROWSER-004
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/browser-defense.test.ts::進ませる要求には同じ nonce の CSP を要求と応答の両方に載せ、応答にキャッシュの禁止を付ける"

  - id: TC-FW-BROWSER-005
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/request-origin.test.ts::Sec-Fetch-Site: same-origin と、自分のホストに一致する Origin の両方が揃ったときだけ同じオリジンと認める"

  - id: TC-FW-BROWSER-006
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/request-origin.test.ts::状態を変える要求で出どころを確かめられなければ 403(理由は書かない)、確かめられるか状態を変えない要求なら本体へ進む"

  - id: TC-FW-BROWSER-007
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/request-origin.test.ts::ログアウトの応答は 204 で、Clear-Site-Data と no-store を付ける"

  - id: TC-FW-MFA-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::要求するロールの実行者は、多要素認証を済ませていなければ判断にも書き込みにも届かずに拒否される"

  - id: TC-FW-MFA-002
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::多要素認証を済ませたセッションなら、要求するロールの実行者も書ける"

  - id: TC-FW-MFA-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::要求の対象外のロールの操作は、済ませていなくても通る(要求するロールを持つ人でも、その操作の判断に関わらなければ掛からない)"

  - id: TC-FW-MFA-004
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::サインインした実行者は、済ませていなければ対象を読む前に拒否される(対象の有無を明かさない)"

  - id: TC-FW-MFA-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::内部実行(system の入口)は要求の影響を受けない"

  - id: TC-FW-MFA-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::要求を宣言しない製品(外す宣言・認証フロー仕様を持たない)では、済ませていなくても何も変わらない"

  - id: TC-FW-MFA-007
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::実行器と同じ判定を、呼び手が解いたロールで引く(要求するロールが立ち済ませていなければ拒否・済ませれば通る・要求の無い製品では何もしない)"
  - id: TC-FW-MFA-008
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry-mfa.test.ts::要求する製品で、多要素認証を済ませていないセッションは 403(mfa_required)で、本文を読まず・形も枠も有料の処理も呼ばれない"
  - id: TC-FW-MFA-009
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry-mfa.test.ts::多要素認証を済ませたセッションは従来どおり 認可 → 形 → 枠の消費 → 有料の処理 の順に通る"
  - id: TC-FW-MFA-010
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry-mfa.test.ts::要求しない製品(外す宣言・IdP に任せる宣言・認証フロー仕様なし = bindings.mfa が無い)では何も変わらず、セッションの解決も引かない"

  - id: TC-FW-SECLOG-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/security-log.test.ts::拒否の分類(権限・多要素認証・入力・状態・ガード・不変条件)ごとに、閉じた欄だけの 1 行が出る"

  - id: TC-FW-SECLOG-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/security-log.test.ts::入力値・理由文・ロール ID・指摘のフィールド名は行に載らない"

  - id: TC-FW-SECLOG-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/security-log.test.ts::認証の事象は、目録の重大度で、事象・実行者・結末・要求の識別子だけが出る"

  - id: TC-FW-SECLOG-004
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/security-log.test.ts::出どころの拒否は、事象・分類・要求の識別子だけを持つ(経路は載せない)"

  - id: TC-FW-LOGSINK-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/log-sink.test.ts::送り先が無ければ標準出力の口がそのまま返る(送る処理は走らない)"

  - id: TC-FW-LOGSINK-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/log-sink.test.ts::送り先が投げても write は返り、network の失敗の 1 行になる(投げた文言は載らない)"

  - id: TC-FW-LOGSINK-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/log-sink.test.ts::標準出力の行は先に出て、セキュリティの事象の行だけが欄を変えずに送られる"

  - id: TC-FW-BROWSER-008
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/route-isolation.test.ts::関門を後置した実装・関門の結果を捨てる実装・コメントに書いただけの実装・先に本文や外部に触れる実装は、閉じていないと判定する"
  - id: TC-FW-HTTPPARTS-001
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/response.test.ts::application/json; charset=utf-8 を付け、ステータスとほかのヘッダを残す"

  - id: TC-FW-HTTPPARTS-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/safe-fetch.test.ts::呼び出し側は redirect を変えられない(型に無く、実行時に渡されても \"error\" に決め直す)"

  - id: TC-FW-HTTPPARTS-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/safe-fetch.test.ts::301・302・303・307・308 の転送について行かず TypeError で失敗する(転送先に届かない)"

  - id: TC-FW-SAFEREDIRECT-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/redirect.test.ts::外のオリジンへ出る行き先は Location に載らず、既定の行き先に置き換わる"

  - id: TC-FW-SAFEREDIRECT-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/navigation/__tests__/navigation.test.ts::外のオリジンへ出る行き先は転送せず、既定の行き先に置き換わる(恒久の転送も同じ)"

  - id: TC-FW-SAFEREDIRECT-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/navigation/__tests__/navigation.test.ts::push / replace / assign は外のオリジンへ出る行き先を渡さず、既定の行き先に置き換わる"

  - id: TC-FW-SAFEREDIRECT-004
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/route-guard.test.ts::口が返した応答の Location が同じオリジンの相対パスでなければ、行き先の無い 500 にしてログを 1 行書く(綴りを問わない)"

  - id: TC-FW-SESSIONEND-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::終端の状態へ行く遷移がセッションを終える効果を宣言していなければ J7 が止め、宣言すれば通る(一時停止には求めない)

  - id: TC-FW-SESSIONEND-002
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::生成する遷移の RPC は、効果を宣言したイベントでだけ、遷移と同じトランザクションの中で呼び出しを持つ

  - id: TC-FW-LOGOUT-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::ログアウトの遷移を持つ共有クロームを被っていない要ログインの画面を H8 が止め、被っていれば通る

  - id: TC-FW-SESSIONVALID-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::署名が有効で aal2 のアクセストークンでも、セッションが終わっていれば(getUser が落ちる)多要素認証を済ませたと答えない

  - id: TC-FW-SESSIONVALID-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::製品の実装とセッションの adapter は、cookie から読んだだけの値(getSession)を使わず、署名だけを確かめるクレーム(getClaims)は許可した 3 か所だけで読む

  - id: TC-FW-SESSIONALIVE-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-alive.test.ts::全ての表にログインセッションの生死を要求する制限ポリシーが 1 本ある(許可ポリシーの数・述語に依らない・ログイン済みのロールだけが宛先)
  - id: TC-FW-SESSIONALIVE-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-alive.test.ts::生死を答える土台の関数は、持ち主の権限・空の search_path で認証基盤のセッションの表を引き、識別子が無ければ偽になる式を持つ
  - id: TC-FW-SESSIONALIVE-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-alive.test.ts::宣言した全ての policies_migration が、その表の制限ポリシーを (select …) で包んで持つ(許可ポリシーだけの古い生成物を残さない)

  - id: TC-FW-CONNPATH-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::framework/adapters の全部の adapter が閉じた表を持ち、全部の入口の全部の口が載り、どの口も生の道を返さず受け取らない。接続層に触る adapter は探りの全行が書いた番号の誤りで落ちる"
  - id: TC-FW-CONNPATH-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::照らしは生の道を名指し、表の抜け・余り・指し違い・書き方の違い・入口の抜けを赤にする(正しい形は赤にしない)"
  - id: TC-FW-CONNPATH-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::期待した誤りの番号の照らしは、別の番号で落ちる行・落ちない行・番号の無い印・印の無い行の誤り・番号のほかの誤りを全部赤にする"
  - id: TC-FW-CONNPATH-004
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::照らしは全部の多重定義と上限の深さまでたどり、上限で読み切れない口は表の理由つきの行が無ければ赤にする(多重定義の 1 本目・4 段目より深い所・auth.admin の作り物・行の有無と形・循環・値だけの型・解けない型・ベンダーの型・どの段の渡す any・クラスの protected の欄)"
  - id: TC-FW-CONNPATH-005
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::照らしは exports の全部の鍵を数え、kaninabe-source 条件の無い入口(文字列・types / default・入れ子)も型の入口を解いて照らし、解けない鍵は赤にする(差分点検 fix27 C27-1)"
  - id: TC-FW-CONNPATH-006
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::型引数を持つ口は、表が書いた型引数の 1 点だけでなく宣言の型(型の引数を制約の上限)でもたどり、上限を解けない条件型は読み切れない(差分点検 fix27 C27-4)"
  - id: TC-FW-CONNPATH-007
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::宣言の行(置き場#名前)は、その宣言の中の読み切れないものだけを受け、同じ名前の別の宣言・宣言の外の any・行の中の生の道・当たらない行・理由の短い行は赤にする"
  - id: TC-FW-SESSIONADMIN-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::一覧は欄を絞って返し(トークンの類は通さない)、ID が UUID の形でなければ RPC を呼ばずに落とす
  - id: TC-FW-PAIDENTRY-001
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry.test.ts::通る要求は 認可 → 形 → 枠の消費 → 有料の処理 の順に進み、処理の応答がそのまま返る"
  - id: TC-FW-PAIDENTRY-002
    type: unit
    covers: [invariant]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry.test.ts::枠を使い切っていれば 429 で、有料の処理は 1 度も呼ばれない(課金の前に断る)"
  - id: TC-FW-PAIDENTRY-003
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry.test.ts::未ログインは 401、役を持たない人は 403 で、本文は 1 バイトも読まず・形も枠も処理も呼ばれない"
  - id: TC-FW-PAIDENTRY-004
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry.test.ts::壊れた JSON・UTF-8 でない本文・本文なし・形の不正は 400 で、枠は消費しない(使えない入力で枠を減らさない)"
  - id: TC-FW-PAIDENTRY-005
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry.test.ts::Content-Length が上限を超えていれば 413 で、本文を 1 バイトも読まず、形も枠も処理も呼ばれない"
  - id: TC-FW-PAIDENTRY-006
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry.test.ts::Content-Length が無い(塊で流れる)本文は、上限を超えた最初の塊で読みを打ち切り、残りの塊を引かない"
  - id: TC-FW-PAIDENTRY-007
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry.test.ts::Content-Length が実際より小さく偽られていても、読みながら数えて 413 にする"
  - id: TC-FW-PAIDENTRY-008
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-entry.test.ts::maxBodyBytes が 1 以上の整数でなければ、何も呼ばずに TypeError(上限なしで動く口にしない)"
  - id: TC-FW-PAIDENTRY-009
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/http/__tests__/paid-gate.test.ts::役を捨てる認可(点検 5 回目 B5-2 の probe4): 未ログインでも通り、本文を読み、枠の RPC と有料の宛先に触れる → 漏れを全部名指す"

  - id: TC-FW-WIREID-001
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::封じていない値(同じ形の別の値・空のオブジェクト・複製・型の断言・値でないもの)は、実行時にも識別として開けない"

  - id: TC-FW-WIREID-002
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::実行者 ID・ロール・認証の強さが決まった形でなければ、封じずに WireIdentityError で止める"

  - id: TC-FW-WIREID-003
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/transition-identity.test.ts::persist が受け取る識別は、command.actorId と判断に使った解決済みロールを運ぶ(認証の強さは null)"

  - id: TC-FW-WIREID-004
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/update-fields-identity.test.ts::persist が受け取る識別は、command.actorId と編集の判断に使った解決済みロールを運ぶ(認証の強さは null)"

  - id: TC-FW-WIREID-005
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/_template/update-identity.test.ts::識別のロールは全対象の解決結果の共通部分で、並びは最初の対象のもの(実行者 ID は command.actorId)"

  - id: TC-FW-WIREID-006
    type: unit
    covers: [success]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/inbound/__tests__/run-inbound-identity.test.ts::署名の検証が通ったあと、apply は実行者なし・ロールなし・認証の強さなしの識別を受け取る"

  - id: TC-FW-WIREID-007
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::構築子を直に呼んでも・Reflect.construct でも・継承しても、開ける識別は作れない(識別の値も検査も素通りしない)"

  - id: TC-FW-WIREID-008
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::構築子にも prototype にも、開ける・封じる別の口が届く場所に無い(欄の名前を数えて、許す集合に固定する)"

  - id: TC-FW-WIREID-009
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::prototype や構築子に手を入れて挙動を変えられない(書き込みは止まるか効かず、開いた値も JSON.stringify も変わらない)"

  - id: TC-FW-WIREID-010
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::封じた識別が開く値は、検査した値と同じである(読むたびに答えが変わるロールでも、検査していない値は開かない)"

  - id: TC-FW-WIREID-011
    type: unit
    covers: [forbidden]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::ロールは添字で 1 度ずつ読み(開くときは読まない)、Array.prototype の反復を書き換えても封じる値も開く値も変わらない"

  - id: TC-FW-EXPOSURE-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/exposure-section.test.ts::公開面の節は、別の API の拡張を外し・接続ロールの公開スキーマの設定を exposedSchema だけにし・API に読み直させる文を、この順に出す"

  - id: TC-FW-EXPOSURE-002
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/exposure-closed.integration.test.ts::生成した公開面の節を実 DB に当てると、接続ロールの設定は公開スキーマだけになり、別の API の拡張は消え、API は公開スキーマ以外の指定を拒む"

  - id: TC-FW-EXPOSURE-003
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/exposure-probe.integration.test.ts::閉じた状態は 0、公開スキーマ以外が手で開けられると 1(public)、GraphQL が答えると 1、公開の鍵でない鍵は 2 で、生成した節を当てると 0 に戻る"

  - id: TC-FW-EXPOSURE-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/exposure-probe-verdict.test.ts::どの返事の組み合わせでも、0 は 3 つが全部「読めて一致」のときだけ"

  - id: TC-FW-EQMANUAL-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::realized_by が遷移の RPC に結んだ runner: manual の遷移は、同じ RPC を共用する計画で走る操作と同じ集約の目録に、判定だけの操作として入る(組み合わせの数は計画で走るときと同じ)"

  - id: TC-FW-EQMANUAL-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::手書きの理由が同一トランザクションの副作用でも、realized_by が結んだ遷移の RPC で判定の計画は副作用の段を通さず組まれて目録に入る(ジョブカタログが読めないときは名指しを確かめられず、比べない)"

  - id: TC-FW-EQMANUAL-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::外の API の失敗を契約にする操作と、計画だけでは足りない印を持つ操作も、段が通れば目録に入る(入れる条件は導出できるかではなく段である)"

  - id: TC-FW-EQMANUAL-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::呼ぶ RPC が宣言されていない・RPC が規約に乗らず判定まで組めない手書きの操作は、目録に入らず、止まった段と理由つきで除外の一覧に載る"

  - id: TC-FW-EQMANUAL-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-generated.test.ts::判定だけの操作の計画は、実行計画・Server Action・Composition Root・生成の単体テスト・入力の形のどれにも載らない"

  - id: TC-FW-EQMANUAL-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-generated.test.ts::設計図(eq-worlds.ts)の eqDecisionPlans は判定だけの操作の全部を持ち、アダプタが渡す計画の鍵は world の操作と過不足なく一致する(鍵は重ならない)"

  - id: TC-FW-EQMANUAL-007
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::判定だけの操作の拒否の返し方は RPC の宣言から決まる(生成物の本文は named・手書きの本文は unnamed・複合は none)"

  - id: TC-FW-EQMANUAL-008
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::比べられる操作が全部 runner: manual の集約も目録の行と生成テストを持つ(結べない手書きの作成は比べない)"

  - id: TC-FW-EQMANUAL-009
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::判定だけの操作のテスト名はそれと分かり、作成の送り直しは出さず、番号は操作 ID 順の 1 本の並びで決まる"

  - id: TC-FW-EQMANUAL-010
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::手書きの操作は全部、判定だけを比べる側か除外の一覧のどちらか 1 つにだけ載る"

  - id: TC-FW-EQMANUAL-011
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::比べる操作は「判定だけ比べる」と比べる RPC、宣言が無い操作は理由、world を組めない集約の操作は T11 を指す"

  - id: TC-FW-EQMANUAL-012
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::data_table のモデルが読めないときは、手書きの操作の欄が決められない旨と理由を言い、理由の無い「比べない」は 1 行も出ない(どの欄も 4 つの文のどれか)"

  - id: TC-FW-EQMANUAL-013
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::realized_by が結ばない手書きの操作は、命名規約の RPC があっても比べず、宣言が無いと言う(設計図にも生成テストにも出ない)"

  - id: TC-FW-EQMANUAL-014
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::realized_by が遷移の RPC に結んだ操作は、その名指された RPC で比べる(命名規約と別の名前でも)"

  - id: TC-FW-EQMANUAL-015
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::realized_by が専用の複合 RPC に結んだ操作は、命名規約の遷移 RPC に戻らず、比べないと言う(返却の専用 RPC の形)"

  - id: TC-FW-EQMANUAL-016
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::同じイベントに別々の RPC が名指されたら、どれも選ばず比べない(同じ RPC を 2 つの効果が名指すのは 1 つに数える)"

  - id: TC-FW-EQMANUAL-017
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::設計図の計画の RPC は宣言が結ぶ RPC と同じで、欄は比べる RPC か理由を言い、手書きの操作は全部ちょうど 1 つの側に載る"

  - id: TC-FW-EQMANUAL-018
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::realized_by が別の集約の表に宣言された遷移の RPC に結んだ操作は、その RPC で比べず、操作の集約の表の RPC ではないと言う(名前が規約でも)"

  - id: TC-FW-EQMANUAL-019
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::読めない行(realized_by の形が違う・realized_by に文字列でない名指しがある・id が不正・行がマッピングでない・jobs がリストでない)があるとき、読めた名指しが 1 つでも、比べず「確かめられない」と言う(生成の一覧にもハンドブックの欄にも)"

  - id: TC-FW-EQMANUAL-020
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::id が重複して落ちた行(先の行が残る)も、読めない行として数え、残った名指しだけでは比べない"

  - id: TC-FW-FKCYCLE-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/insert-cycle.test.ts::遅延できない外部キーで互いを指す 2 行は 1 つの束になり、遅延できる辺は束を割らず辺にも数えない"

  - id: TC-FW-FKCYCLE-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/insert-cycle.test.ts::3 行の循環は 1 つの束・自分自身への参照は 1 行の束・循環に関わらない行は 1 行ずつ元の順で束に巻き込まれない"

  - id: TC-FW-FKCYCLE-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/insert-cycle.test.ts::循環の 2 行は 1 つの文(データを変更する CTE)で、値はすべて束縛変数であり文字列に埋め込まれない"

  - id: TC-FW-FKCYCLE-004
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/fk-cycle-world.integration.test.ts::2 つの外部キーが遅延できない(普通の)ままで、循環の 2 行が 1 つの文で入る。2 つの文に分けると同じ 2 行は落ちる"

  - id: TC-FW-FKCYCLE-005
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/fk-cycle-world.integration.test.ts::コミット時に効く制約トリガ(不変条件)は、1 つの文で入れた循環の world にも効いて、悪い world はコミットで落ちる"

  - id: TC-FW-FKCYCLE-006
    type: integration
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/fk-cycle-world.integration.test.ts::遅延できる外部キーの辺は順序に数えず、world を入れる入口が遅延を効かせるので、後から入る行を指す行が先に入ってもコミットで揃う"

  - id: TC-FW-FKCYCLE-007
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "framework/runtime/src/domain/__tests__/insert-cycle.test.ts::RLS の world の作り手も一致の証明の world の作り手も、begin・遅延・循環の 1 文・commit の順に同じ入口で流す"

  - id: TC-FW-GENFIX-001
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::6 題材を 1 回の生成にかけた後、同じ木への鮮度の確認で違う file が 1 つも無い"

  - id: TC-FW-GENFIX-002
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::表の等価テストの印を足した題材は、1 回の生成で印の中も本文の「テストケース」の表も揃い、鮮度の確認に違う file が無い"

  - id: TC-FW-GENFIX-003
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::印の中の行が古い(題材の変更の前に生成したまま)題材は、1 回の生成で行も表も今の題名になり、鮮度の確認に違う file が無い"

  - id: TC-FW-GENFIX-004
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::仕様のフロントマターを 1 度だけ書き換える実行は 2 回で止まり、書き換え続ける実行は 3 回で止まって、動いているファイルを名指す"

  - id: TC-FW-GENFIX-005
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::繰り返すのは仕様の根の下のフロントマターが変わったときだけ(表・操作・ユースケースの仕様を問わない)で、本文の生成ブロックの変更と根の外の変更は繰り返さない"

  - id: TC-FW-GENFIX-006
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint-cli.test.ts::書き込みの 1 回の後に --check は終了コード 0 で木を変えず、下流だけが古い木では --check は書かずに終了コード 1 でそのファイルを名指す"

  - id: TC-FW-GENFIX-007
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::終了コードが 0 でない回があれば、そこで繰り返しは止まり、その回の出力とその終了コードが報告される(後の回は走らない)"

  - id: TC-FW-GENFIX-008
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::回が出力してから例外を投げても、その回の出力は報告され、例外はそのまま出る"

  - id: TC-FW-GENFIX-009
    type: unit
    covers: [other]
    spec_ids: [framework-guarantee-catalog]
    implementation: "legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::鮮度の確認が走らなかった(モデルが組めない・依存の停止・書き込みの拒否)結果は、違う file が無いことを意味しない"

---

# 仕組みの保証台帳

仕組み自身が「起こりえない」と言い切る事実の目録(`framework/` の下の見張りテストの宣言)。製品の保証台帳(`specs/backend/guarantees.md`)とは別の台帳で、**製品が外せない義務**である(製品の `uses` や宣言からは選べない)。

- 保証 ID は `fw_` 始まり・テストケース ID は `TC-FW-` 始まり・文書 ID は `framework-guarantee-catalog` に予約してある。製品の台帳はこれらを使えない(Z0 が検査する)
- 見張りテストは仕組みの根の下(`framework/runtime/src` と `legacy/spec-tools/__tests__/guarantees`)に置く。突合は Z3(仕組みの走査 ⇔ この台帳)が、製品の木の有無に依らず行う
- 書き方の正: `docs/rules/process/backend/specification/standards/guarantee-spec-writing.md`

<!-- AUTO-GENERATED:guarantee-body -->
### 保証の全数(見張りテストを宣言していない保証は無い — enforced は canaries が必ず 1 つ以上ある)

| 保証 ID | 何が起こりえないか | 執行者 | 状態 | 見張りテスト | summary |
| --- | --- | --- | --- | --- | --- |
| `fw_engine_permit_required` | エンジンに聞かずに書けない(FireAllowed の偽造不可) | type_system(TypeScript の型(コンパイルで落ちる)) | enforced | `TC-FW-ENGINE-001` | 状態遷移の許可(FireAllowed)は非公開シンボルで封印されており、構造的に一致するオブジェクトを作っても代入・キャスト・satisfies のいずれでも通らない |
| `fw_engine_follows_table` | 生成した表に無い遷移・作成・削除・編集は許さない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-TABLE-001`, `TC-FW-TABLE-002`, `TC-FW-TABLE-003`, `TC-FW-TABLE-004` | エンジン(canFire / canCreate / canDelete / canWrite)は渡された表に無いイベント・ロールを deny by default で拒否し、表に無い遷移・作成・削除・編集を許さない |
| `fw_guard_semantics` | ガード式の評価は仕様の意味論どおりにしか成立しない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-GUARD-001` | ガード評価器は domain-spec-writing.md の演算子・型・評価不能の意味論どおりに成立・不成立・評価不能を判定する |
| `fw_guard_sql_parity` | ガード式とロールの SQL 翻訳は TS の評価器と同じ判定を下す | differential_test(意味の正(TS)と写し(SQL)の差分テスト(fast-check + 実 DB)) | enforced | `TC-FW-GUARDSQL-001`, `TC-FW-GUARDSQL-002` | 同じ 1 つの宣言を TS の評価器と DB の両方が読むので、ガード式の SQL 翻訳(lib/sql/guard-to-sql.ts)とロールの by の SQL 翻訳(lib/sql/roles-to-sql.ts)は、式と環境を fast-check で振って実 DB の `select <​述語>` と TS の判定を突き合わせても一致する(不明 = NULL は両側で不成立に畳まれる)。振るのは boolean を含む全ての欄 × 全ての演算子であり、TS が常に不明にする組(boolean への in / 順序比較)は翻訳器が Result の失敗として断る。text の順序比較の照合順序は翻訳器が `collate "C"` で固定し、実行者のロール集合は implies の推移閉包で閉じたものを渡す |
| `fw_url_format` | URL の書式(format: url)の文法は、入力スキーマ・表の CHECK・実行時の判定で同じ答えを返し、設定の URL は宣言した scheme に合わない値を例外にする | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), differential_test(意味の正(TS)と写し(SQL)の差分テスト(fast-check + 実 DB)) | enforced | `TC-FW-URL-001`, `TC-FW-URL-002`, `TC-FW-URL-003` | `format: url` の文法(絶対 URL の http / https だけ。`javascript:` `data:`・スキームの無い綴り・プロトコル相対・ユーザー名つき・空白と制御文字・非 ASCII・長さ 2048 超を通さない)は検証器・生成器の kernel と実行時パッケージ `@kaninabe/runtime/url` の 2 か所に綴られ、受理と拒否の正解表を両方に当てて同じ答えを返す。生成される表の CHECK(`~`)は同じ綴りを Postgres に置くので、正解表の全行で DB と TS が一致することを実 DB で突き合わせる(後読み・括弧内のバックスラッシュなど ARE と JS で揺れうる構文を使わない)。設定の URL は `readConfigUrl` が宣言した scheme(https / 自分の機械への http だけ例外)に合わない値を例外にし、文面に値を出さない。ASVS V1.2.2 / V12.3.1 |
| `fw_service_secret` | サービスの認証の秘密は、下限に満たない値で口が開かず、固定長要約の比較で照合し、更新の間は新旧どちらも受ける | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-SECRET-001`, `TC-FW-SECRET-002`, `TC-FW-SECRET-003` | `@kaninabe/runtime/secret` の `readServiceSecret` は、未設定・空・設定カタログの `strength.min_length` に満たない秘密を「設定されていない」ものとして閉じ(`undefined`)、下限以上の値だけを返す(下限が正の整数でない呼び出しは書き間違いとして例外にし、値は文面に出さない)。照合は `constantTimeEquals`(両辺を SHA-256 にして `timingSafeEqual`。長さが違っても例外にならず、比較は食い違った位置で早く終わらない。入力の長さに時間が依存しないとは主張しない。時間の実測はしていない)で、`matchesAnySecret` は現在の秘密と更新前の秘密(設定カタログの `previous`)の**全部と**比べる(どちらに一致したかを時間に出さない)ので、秘密の更新の間は新旧どちらを付けた呼び出しも受け、どちらでもなければ・受け付ける秘密が無ければ閉じる。受信の署名の検証(`verifyInboundSignature`)も鍵の並びを同じ部品で受ける。設定仕様検証の K6 が、カタログの `strength` を宣言した秘密を実装の木が `readServiceSecret` の関門(本物の import に束縛できる形)で読んでいること・下限がカタログと同じことを見る。ASVS V13.2.3・V11.2.2 |
| `fw_regexp_escape` | 利用者の値を正規表現に入れるときの特殊文字のエスケープ(escapeRegExp)は、値を元の文字列にだけ一致させる | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-REGEXP-001` | `@kaninabe/runtime/regexp` の `escapeRegExp` は、正規表現の特殊文字(`\ ^ $ . * + ? ( ) [ ] {​ ​} \|` と `/` `-`)をその文字そのものに一致させる。エスケープした値で組んだ `^…$` は、敵対的な値(`(a+)+$`・`.*`・`[a-z]*`・`a\|b` など)でも元の文字列にだけ全体一致し、`u` フラグの下でも文字クラスの中でも範囲や量指定に化けない。アプリと仕組みの実行コードで `new RegExp(…)` のパターンに静的でない値を入れる唯一の道で、lint の `layer/no-dynamic-regexp` がこの部品を通した置換だけを通す(ASVS V1.2.9) |
| `fw_text_input` | 利用者が入力する文字列は、制御文字(改行・復帰・タブ以外の C0・DEL・C1)と対にならない surrogate を持たない(入力スキーマの生成器が文字列の欄を 1 か所で textInput() から始める) | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-TEXTINPUT-001` | `@kaninabe/runtime/text-input` の `textInput()` は、`z.string()` に「改行・復帰・タブ以外の C0・DEL・C1・孤立した surrogate を含まない」検査を載せた文字列のスキーマで、`.trim()` `.min()` `.max()` `.regex()` などの鎖はそのまま続けられる。判定は code point で行い(対になった surrogate は 1 字の補助面として通る)、正規化はしない。入力スキーマの生成器は entity_spec の文字列(string / text)の欄を、行にも入力にも、欄ごとの記述なしに 1 か所でこの部品から始める(更新の入力スキーマは行のスキーマから借りるので、行にも要る)。NUL は Postgres の text が拒むため、通すと 500 になる(点検 17 回目 O17-3・18 回目 O18-2)。製品側の見張りは、入力スキーマの文字列の欄の閉じた表と実物の突合・操作の入力スキーマの全部の欄の NUL 拒否・手書きの `z.string(` の禁止(text-input-coverage.test.ts) |
| `fw_markdown_sanitize` | 書式つきの本文(format: markdown)の描画は、許可リストの外の要素・属性・URL を出力に残さず、描けない本文は例外を投げず素の文に縮退する | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-MD-001`, `TC-FW-MD-002`, `TC-FW-MD-003` | `@kaninabe/runtime/markdown` の `renderMarkdown` は、生の HTML を構文木にする時点で捨て、`rehype-sanitize` に**許可リスト**(見出し・段落・改行・強調・削除・コード・整形済み・引用・リスト・区切り線・リンクの要素と、`a[href]`・`ol[start]`・`code[class=language-…]` の属性だけ。画像・表・フォーム・埋め込み・style・id・target・イベント属性は無い)を渡して通し、リンクは `safeHttpUrl`(絶対の http / https・ユーザー名なし)を通ったものだけアンカーとして残して(通らないものは文字だけ)`rel="noopener noreferrer"` を付ける。XSS の定番・符号化の細工(実体参照・タブ・NUL・全角)・入れ子・変異 XSS を表にした敵対的な入力 85 本すべてで、出力が許可リストの外に出ないことを 1 つの検算器(要素・属性・href・要素の外の `<​`)で見て、検算器自身が壊した出力で鳴ることも見る。深すぎる入れ子と解釈の天井(`format: markdown` の `max_length` の天井と同じ値)を超える本文は、解釈せず素の文の段落に縮退する(例外を投げない)。`MarkdownView` は `renderMarkdown` の出力だけを `dangerouslySetInnerHTML` に載せる唯一の部品で、引数は Markdown の元の文字列である。書式つきの本文として描く欄が `format: markdown` で宣言されているかは R15(描く口の走査)が見て、アプリのコードの `dangerouslySetInnerHTML` / `innerHTML` などの差し込み口と Markdown を自前で解く部品は ESLint の `layer/no-raw-html` が書けなくする(ASVS V1.3.1・V1.3.5。製品側の見張りは製品の台帳 url_scheme_safe) |
| `fw_bearer_value` | 持っていれば効く値(bearer)は列の既定値の CSPRNG(32 バイトの base64url)だけが作り、UUID を使わず、URL のパスにも監査ログにも載せず、寿命を宣言する | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), differential_test(意味の正(TS)と写し(SQL)の差分テスト(fast-check + 実 DB)) | enforced | `TC-FW-BEARER-001`, `TC-FW-BEARER-002`, `TC-FW-BEARER-003` | `bearer` を宣言した欄(`string`・`supplied_by: db`・`max_length` 43 以上)の値は、data_table の `defaults` の式 `translate(encode(gen_random_bytes(32), 'base64'::text), '+/='::text, '-_'::text)`(pgcrypto の CSPRNG の 32 バイト = 256 ビットを base64url の 43 字にしたもの)だけが作る。R16 は、`defaults` の式がこの綴りでない(UUID の式を含む)・`defaults` が無い・表の関数が値を引数(`p_{​欄}` / `p_new_{​欄}`)で受ける・画面の route の動的セグメントが欄を名指す(`:code` / `:{​集約}_{​欄}`)・寿命の宣言(`expires_at` と `used_at` の datetime の欄、または理由つきの `reusable`)が欠ける・名指した欄が実在しないか datetime でない、のどれも error にし、`reusable` は毎回 warning(受け入れた危険)で名指す。実 DB で式を 1,000 回評価して、43 字・base64url の文字だけ・重複なしを見て、`pg_get_expr` が返す綴りが宣言の綴りと一致することを突き合わせる。生成する作成の RPC は `bearer` の欄を監査ログ(`domain_events.payload`)に載せず(`redacted` にも載せない)、外部連携が `bearer` の欄を送ることは X7 が止める(ASVS V11.5.1・V14.2.1・V6.4.1) |
| `fw_neutralize_outbound` | 外へ送る自由文は、外部連携の宣言(sends.neutralize)した無害化の部品を通って送られ、部品は敵対的な本文でも危ない文脈へ値を渡さない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-NEUTRALIZE-001`, `TC-FW-NEUTRALIZE-002` | `@kaninabe/runtime/neutralize` の `neutralizeDiscordMentions`(`@everyone` / `@here` / `<​@…>` の綴りを壊す)・`allowedDiscordMentionsOf`(呼んでよい相手をアダプタ自身が先頭に置いたメンションだけに絞る)・`stripControlChars`(改行・タブ・復帰以外の制御文字を除く)・`clampLength`(長さを上限に収める。サロゲートペアを割らない)は、効く型と触らない型を表で固定する。外部連携カタログの行は `sends.neutralize`(部品の宣言。`discord_mentions` / `control_chars` / `length:N`)か `sends.neutralize_none`(理由つき)を宣言し、X7 が、宣言した部品を手書きのアダプタが `@kaninabe/runtime/neutralize` の import に束縛された呼び出しで呼んでいること(`length:N` は第 2 引数が同じ数のリテラル)・`neutralize_none` なのに利用者が書ける文字列の欄を送っていないことを突き合わせる(ASVS V1.3.3) |
| `fw_engine_table_sanity` | 到達不能・行き止まり・非決定な遷移表はランタイムでも検出される | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-SANITY-001` | 遷移表の健全性(到達性・行き止まり・終端不変・決定性)は生成時だけでなくランタイムでも assertValidTable が検証する(既知解テストの初実物) |
| `fw_refusal_maps_to_action_error` | エンジンの拒否理由は実装が文言を組み立てず、決まったエラーの種類へ写る | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-REFUSAL-001` | canFire / canCreate の拒否は toActionError / toCreateActionError が ActionError の 3 分類(guard_unsatisfied / forbidden / invariant_violated)へ機械的に写し、実装が理由文を独自に組み立てる箇所を持たない |
| `fw_run_plan_outcome` | 実行器は書き込みの結末（コミットの状態・拒否の分類）を取りこぼさず、運ぶ値を変えない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-RUNPLAN-001`, `TC-FW-RUNPLAN-002`, `TC-FW-RUNPLAN-003`, `TC-FW-RUNPLAN-004`, `TC-FW-RUNPLAN-005`, `TC-FW-RUNPLAN-006`, `TC-FW-RUNPLAN-007`, `TC-FW-RUNPLAN-008`, `TC-FW-RUNPLAN-009` | 実行計画の実行器(run-plan)は、引数の供給元をいくつ並べても引数の順序と JSON が旧い実装と一致し、運ぶ値の正規化は正当な値の JSON を変えない(Date は ISO 8601・欄の undefined は鍵ごと運ばない)。通信の失敗・想定外の失敗は、コミットの状態を欄に残した DbInfrastructureError として投げ(ポートは 1 回だけ呼ぶ)、再送の読み直しでも outbox は unknown のままで「積んだ」と言わない。拒否の SQLSTATE は分類の語に写り、本文の接頭辞の後ろから落ちた操作の ID を取る。冪等キーは画面の実行器が送る送信の意図の鍵(UUID の形のときだけ。押し直しで同じ値)を使い、無ければ 1 呼び出しに 1 回作る。生成した Server Action は DB の失敗(DbInfrastructureError)を例外の境界の手前で書けたかどうか(not_committed / unknown)つきの一時的な失敗の値にし、それ以外の例外は投げ直す(点検 20 回目 B20-1) |
| `fw_role_row_condition` | 実行者の行の条件(claim の値の集合・含意の先の条件)を満たさない実行者には、先読みもオラクルも役を立てない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-ROLECLAIM-001`, `TC-FW-ROLECLAIM-002`, `TC-FW-ROLECLAIM-003`, `TC-FW-ROLECLAIM-004`, `TC-FW-ROLECLAIM-005`, `TC-FW-ROLECLAIM-006`, `TC-FW-ROLECLAIM-007` | 既定のログインロールが行の条件(state / enum の欄が値の集合のどれか)を併記していれば、先読み(ロール解決の表)は行があるだけでは既定のロールを立てず、満たさない実行者は未ログインと同じロールになる。claim を持つロールを含意するロールは、束縛や配列から立っていても含意の先の条件を満たさなければ立たない(DB の述語 `自分の根拠 AND 含意の先の行の条件` の写し)。値の集合の claim は集合に入る値のときだけ立ち、boolean の claim は従来どおり真のときだけ立つ。RLS のオラクルも同じ規則で期待を計算する。セッションの写しは遅れうるので先読みは甘い側に外れうるが、権威は DB の述語である |
| `fw_scope_walk_fail_safe` | 範囲の表を読んで持ち主を回す手書きのテストは、食い違いも空の一覧も黙って通さない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-SCOPEWALK-001`, `TC-FW-SCOPEWALK-002`, `TC-FW-SCOPEWALK-003`, `TC-FW-SCOPEWALK-004`, `TC-FW-SCOPEWALK-005` | 持ち主を 1 つずつ回す手書きのテストが範囲の表(`implemented-scope.ts` の `owners`)を読む助け `@kaninabe/runtime/testing/scope` の `walkInScope` は、回す id が表の id と食い違えば両側の id を名指して投げ(古い表・手で作った一覧・別の出どころを通さない)、回す id が空でも投げ(0 件の合格にしない)、製品が範囲を宣言していない(全部が真のはず)のに偽の値があれば投げる(表が壊れている)。製品が範囲を宣言した上で範囲の中が空なのは宣言なので、空の範囲の中を返す。範囲の中の持ち主に実装があるかは、返した範囲の中の全部についてテスト自身が確かめる(実装の実在で絞らない)。助けを使うことは決まりで、機械は確かめない(known-gaps 35) |
| `fw_runtime_dependency_closed` | runtime の核はベンダーの依存もサーバー専用の印も持たず、ベンダー依存は adapters にだけ住み、依存は adapter → runtime の一方通行 | static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-CLOSURE-001`, `TC-FW-CLOSURE-002` | 実行時パッケージ(`@kaninabe/runtime`)の宣言した依存にも配布するソースの import にも @supabase / PostgREST / server-only が無く、DB への口は中立のポートである。runtime の核(framework/runtime)はベンダーの依存(@supabase など)を持たず、ベンダー依存は adapters(framework/adapters/*)にだけ住む。依存は adapter → runtime の一方通行で、どの adapter もサーバー専用の印を持たない。PostgREST の adapter は @supabase も持たず(接続層は製品が渡す)、認証基盤ごとの adapter はその認証基盤のライブラリに依存してよい(静的な import の閉包を読む。配布物ではなくソースが正) |
| `fw_peer_boundary_deps` | 製品と仕組みの境界を型や実体が渡るパッケージは、仕組みの peer 依存であり、仕組みの写しを持たない | static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-PEERDEPS-001`, `TC-FW-PEERDEPS-002`, `TC-FW-PEERDEPS-003` | セッションの adapter のデータベースのクライアント(`@supabase/supabase-js`)とセッションの補助(`@supabase/ssr`)、runtime の入力のスキーマの型を作る `zod` と、`testing/*` の入口が渡す `pg`・その型の `@types/pg`・`vitest`(この 3 つは optional)は、`peerDependencies` に版の範囲で書き、`dependencies` にも `optionalDependencies` にも置かず、仕組み自身のテストのために `devDependencies` に同じ範囲で置く(範囲は `^x.y.z` で、下限は lockfile が解く版に一致する)。仕組みのどのパッケージも、表の外のパッケージを peer にせず、境界を渡る名前を `dependencies` にも `optionalDependencies` にも持たない。さらに、各パッケージの配布物の型(dist の `.d.ts` / `.d.mts` / `.d.cts`)と配る `testing/` が import する素の指定子(`node:`・組み込み・`@types/node` と `@kaninabe/*` を除く)は、そのパッケージの `peerDependencies` にある(表が今日の名前だけを固定しないための、型の側からの見張り。`dist` が無ければ落ちる)。`file` 参照の依存はシンボリックリンクで仕組みが自分の写しを解くので、peer でなければクライアントのクラスが 2 つの写しに分かれて型検査が落ちる。製品への入れ方(`install-links=true`)で 1 つに畳まれることは、レジストリが要るので機械では見ていない(known-gaps 46) |
| `fw_lint_install_layout` | 層の境界は、仕組みのパッケージがチェックアウトにあってもコピーとして入っていても、その import を同じに判定する | static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-LINTLAYOUT-001`, `TC-FW-LINTLAYOUT-002`, `TC-FW-LINTLAYOUT-003`, `TC-FW-LINTLAYOUT-004`, `TC-FW-LINTLAYOUT-005`, `TC-FW-LINTLAYOUT-006`, `TC-FW-LINTLAYOUT-007` | lint の設定は、仕組みのパッケージ(runtime・adapter・lint-config)の置き場を 1 つの表(`FRAMEWORK_HOMES`)から作り、チェックアウトの置き場(`framework/…`)と `install-links=true` で入れたコピー(`node_modules/@kaninabe/…`)のどちらに解決された import も同じ要素に分類する。コピーは外部モジュールなので、外部モジュールを広く許すポリシー(型だけの import・テストの軸の緩和)は `@kaninabe/**` を除き、仕組みへの import は要素だけで判定する。見張りは、`npm pack` が配る一覧どおりのコピーの木と、チェックアウトへのシンボリックリンクの木の両方に、本物の要素とポリシーを(`checkAllOrigins` を true にして)当てて ESLint を回す。公開の入口の全部が期待する要素に分類されること(コピーの形で素の外部モジュールが残らない)・層ごとの正しい import と誤った import の判定の一覧が 2 つの形で同じで誤ったものは両方で赤になり、元から許していた仕組み以外の外部モジュール(型だけの import と、テストの軸の 3 分類の値の import)は両方で緑のままであること(許可の行を消すと落ちる)・製品が自分のポリシーを足して組んだ設定(`boundarySetup(表)` が返す組みへの追加)では、足したポリシーだけが許す import が標準の設定の赤から緑に変わり、ほかの判定は変わらないこと・外部モジュールを許す選択子が全部 `source` を持ち仕組みのパッケージに当たらないこと(SDK の置き場のポリシーを含む)・仕組みの全パッケージが置き場の表に載っていること(新しいパッケージや adapter の改名で閉じる)を見る。チェックアウトの形では、パッケージの `src/<​層>` に解決された import も仕組みの要素に分類される(製品の層に化けない)。`./testing/*` の入口は、ポリシーが名指すファイル分類の全部について、引けるか引けないかを決めた表(許す 5 分類・許さない 5 分類)と 1 対 1 でなければならず(分類が増えたのに決定が無いと赤)、許す分類は全部の入口を緑で、許さない分類は赤で見る。コピーの形では、`node_modules` の中のファイルを相対の指定子で直接指す import は、仕組みの全入口・仕組み以外のモジュールのどちらでも、型だけの import も含め、どの置き場(本番の層・テストの全分類)からも赤になる(相対の指定子は出どころが `..` と数えられ、`!@kaninabe/**` に当たらず素通りしていた。最後のポリシーが外部モジュールの出どころが相対のものを拒む)。他のパッケージマネージャの配置と、製品自身の設定は見ない(known-gaps 46) |
| `fw_source_condition` | ソースを指す条件(`kaninabe-source`)はこのリポジトリのテストだけが付け、製品が付けても、仕組みが配るセットアップファイルのどちらかを読み込み、ワーカーの起動時の条件がその名を持ち、パッケージに `src` が無いときに限り、入口を読む前に名指しで止まる | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-SRCCOND-001`, `TC-FW-SRCCOND-002`, `TC-FW-SRCCOND-003`, `TC-FW-SRCCOND-004`, `TC-FW-SRCCOND-005`, `TC-FW-SRCCOND-006`, `TC-FW-SRCCOND-007` | 実行時パッケージと adapter の `exports` は、ソースを指す条件を `kaninabe-source`(旧名 `test` は残らない)として持つ。写しの木(`install-links=true`)に `src` は無く、vitest は `ssr.resolve.conditions` をワーカーの `--conditions` に渡すので、製品がこの条件を付けると、`dist` の自己参照の `require` が入口によって `Cannot find module` で落ちる。仕組みが配る 2 つのセットアップファイル(`testing/local/setup-env.mts`・`testing/http/next-async-context.mts`)は先頭で `testing/source-condition.mts` を読み込む。止まるのは、そのどちらかが読み込まれ、かつワーカーの `process.execArgv` が条件を持ち、かつそのパッケージに `src` が無いときだけで、そのとき入口を読む前に「`ssr.resolve.conditions` から外せ」と止まる(判定は純関数。ワーカーの `execArgv` と `NODE_OPTIONS` の両方を読む)。この 2 つのどちらも読み込まないユニットテストは守りで止まらず、`dist` の自己参照の `require` が入口によって落ちるまで気づかない(規約どおり `setup-env` を setupFiles に置いた統合テストはこの守りを通る。置かない設定は見ない)。設定を書き出す生成器(題材の木へ書く vitest 設定)も同じ条件を書く。逆向きとして、このリポジトリの vitest 設定の全部(閉じた表)は条件を `ssr.resolve.conditions` に持つ(外れるとカバレッジがソースに戻らず閾値が掛からない)。写しの木の上の子の vitest で、守りの文言・守りが無いときの落ち方・条件が無いときの成功を実測する(重い組) |
| `fw_lint_wiring` | 製品の ESLint の設定は、生成物の表(SDK の置き場・免除・構造)のとおりに配線されている | static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)), pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-LINTWIRE-001`, `TC-FW-LINTWIRE-002`, `TC-FW-LINTWIRE-003`, `TC-FW-LINTWIRE-004`, `TC-FW-LINTWIRE-005`, `TC-FW-LINTWIRE-006`, `TC-FW-LINTWIRE-007` | 製品の `eslint.config.mjs` は生成物の表を手で配線するので、配線を外す・古い表を渡すと、検査だけが黙って緩む。対策は 2 段。①層の境界の設定は `boundarySetup(sdk-homes の表)`(`@kaninabe/lint-config/policies`)からしか手に入らない — 表の無い呼び出し・形の違う表は TypeError、空の表は通り、返す組みは既定 disallow・`checkAllOrigins` true・基盤のポリシーと表の SDK の置き場を持つ(表を要らない定数は公開の面に無い)。②生成した見張りテスト(`src/infrastructure/__tests__/generated/lint-wiring.unit.test.ts`。実装の木(置き場の配置の `source-root`)があり、実装の範囲に持ち主が 1 つでも入る製品が出す(`implemented` の宣言が無い製品は常に出す。SDK の表が空かどうかは関係なく、空でも出す。範囲に持ち主が 1 つも入らない(`implemented` が空の)製品では出さない)。DB は要らず、製品の根は自分の置き場から決める。出した本文を置き場のとおりの製品の木(チェックアウトの形とコピーの形)に置いて lint し、import が通ること(置き場の分類が許すこと)を見る)が、ESLint の `calculateConfigForFile`(`@kaninabe/lint-config/wiring` の `lintWiringProblems`)で、`framework-structure.json` の `layers` が宣言する層のフォルダ全部と SDK の置き場・クライアント UI のファイルの実効の設定を、表と突き合わせる — `boundaries/dependencies` が効き `checkAllOrigins` が true・既定 disallow で、ポリシーが `boundarySetup(...).options.policies` と完全に一致(足し引きしない)・SDK の置き場の分類が全部載り、外へ送る口の規則のオプションが `sdk-homes.json` の outbound と一致し、`layer/no-external-network` が、層のフォルダ・SDK の置き場・クライアント UI のファイルのどの代表でも、`outbound.homes` の外では効いて(切れていれば赤)、`outbound.homes` の下では免除として切れ(置き場の直下の代表だけでなく、下にあるどの代表でも、効いていれば赤)、免除した規則が該当ファイルで切れ、`layer/operation-naming` が効いている。`ignores` などで引けない代表は赤になる。食い違いは名指しで赤になる。見えないものは、`createLayerPlugin(構造)` の閉包の中身(載っていて規則が効くことまで)、代表のファイルの外(層のフォルダのさらに深い置き場・`generated` や `__tests__` の下)だけを狙った緩め。生成した見張りテストの `it` の直前の行は `// @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-007` を持ち、この id は `generated_role` に `lint-wiring-test` を書いた行(実装の参照を持たない)で宣言する — 同じ id を仕組みの根のテストと製品の木の両方に置くと、製品の verify が根をまたぐ重複で落ちるので、仕組みの根のテストはこの id を持たない(生成器が出す注釈の形は TC-FW-LINTWIRE-006 が見る)。役割のファイルが製品の木に無いとき —— 実装の木を宣言しない製品・`implemented` が空の製品(この 2 つは生成器が出さない)、それに generate をまだ回していない木・生成物を置いていない木(このリポジトリのデモ) —— は、その行はファイル無しで満たされる(実装が無いとは言わない)。消した・古いままの生成物は generate の鮮度の検査(`--check`)が赤にする |
| `fw_generated_tests_traced` | 生成したテストファイルは、生成の後の木で、手書きのテストと同じ注釈の突合を通る | static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-GENTRACE-001`, `TC-FW-GENTRACE-002`, `TC-FW-GENTRACE-003`, `TC-FW-GENTRACE-004`, `TC-FW-GENTRACE-005`, `TC-FW-GENTRACE-006` | 題材の通し実行は verify を実装の木を置く前に回すので、生成器が出したテストに注釈(`@spec` / `@tc`)が無くても、通し実行は緑のままだった(製品は generate のあとに verify を回し、そこで A12 が赤になる)。実装の木のある全題材で、generate のあとの木へ全検査を回し直し、生成物の目録から突合が数える「テストファイル」の判定で引いた全ファイルに触れる error が 1 件も無いことを見る。触れるとは、指摘の位置がそのファイルである・反例の `places` / `file` がそのファイルのパスを含む(根をまたぐ重複は、先に見つけた側の位置だけを持ち、もう片方は `places` にだけ出る)・文面と反例に出る `TC-` の id をそのファイルが注釈に持つ、のどれかで、検証器の名前では絞らない。目録から引くので、次に注釈を付け忘れる生成器も対象になる。判定から除くのは 1 種類だけ — A6 の「宣言が無い `@tc`」(孤児。指摘の反例が `tc` / `file` / `test` の 3 欄の形で、文面では読まない)のうち、その id が、生成したテストが注釈に持つ id のうち仕組みの台帳の予約(`TC-FW-` 始まり)でないものであるもの。その id が製品の仕様の行に宣言されているか(生成器が宣言の無い id を出していないか)は、この木では判定できない(CLI の generate のあとの製品の verify の A6 が見る)。A16(assert が 1 つも無い)は台帳を要さずテストの本体だけで決まるので、除かない。反例の欄は、注釈が実際に在る場所を言うもの(`places` / `file`)だけを位置として読み、「あるはずの場所」を言う欄は読まない。注釈を消した木で A12 が赤になること、仕組みの台帳の id を生成したテストに複写した木と、台帳に無い `TC-FW-` の id を持たせた木と、製品の側の id の注釈を残したまま assert を全部消した木(A16)と、仕様に宣言のある製品の側の id を別の it の注釈に複写した木(A6 の重複。孤児の形の判定が緩むと隠れる)が赤になることを併せて見る(見張りが空振りしない) |
| `fw_next_request_context` | 要求の文脈の中でしか動かないコードを試す道具は、cookie の読み書きと転送を値として観測できる | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-REQCTX-001`, `TC-FW-REQCTX-002`, `TC-FW-REQCTX-003`, `TC-FW-REQCTX-004`, `TC-FW-REQCTX-005`, `TC-FW-REQCTX-006` | 実行時パッケージの `@kaninabe/runtime/testing/http/next-request-context` の `runInNextRequestContext` は、渡した cookie とヘッダを要求のものとして `cookies()` / `headers()` に見せ、`cookies().set` / `delete` を属性つきで呼んだ順に `setCookies` として返し、`redirect()` を投げずに行き先の値(`redirect`)として返す(それまでに書いた cookie は残る。redirect でない例外はそのまま出る。文脈の外では `cookies()` が投げる)。Next.js の内部への依存はこの 1 か所に閉じ、有料の口の関門の観測(`paid-gate`)は同じ入口を通る。Next の内部(非公開)が無い版では、道具は内部の名前と動作を確かめた版(16.4.2)を挙げて投げる。有料の口の関門の観測は、口が転送したとき行き先を `thrown` に名指す |
| `fw_refusal_codes_parity` | 拒否の分類の語は検証器・生成器と実行時パッケージで 1 つである | parity_test(2 か所の写しが過不足なく一致することの突合) | enforced | `TC-FW-REFUSALCODES-001`, `TC-FW-REFUSALCODES-002` | errcode と接頭辞の組、およびエンジンの拒否理由 → errcode の写像が、検証器・生成器の側(lib/sql/refusal-codes.ts。生成される plpgsql が使う)と実行時パッケージの側(refusal-codes.ts。実行時側の唯一の写し)で過不足なく一致する。ずれると「DB は 403 のつもり・アプリは競合と読む」が黙って作れる |
| `fw_form_refresh_pure` | refresh で届いた他者の変更を、触っていない欄の再送で上書きしない判定は純関数として成り立つ | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-FORMREFRESH-001`, `TC-FW-FORMREFRESH-002`, `TC-FW-FORMREFRESH-003`, `TC-FW-FORMREFRESH-004`, `TC-FW-FORMREFRESH-005`, `TC-FW-FORMREFRESH-006` | 編集フォームの下書きを baseline との差で決める純関数(`reconcileFormDraft` / `changedFields` / `acceptSaved` / `held`)は、触っていない欄は最新へ追従し、触った欄は手元を守り、両方が変えた欄は競合として残して黙って解決しない。自分の保存の直後の refresh は競合にせず、保存してから最新が届くまでの旧い props での再描画でも欄は旧い値に戻らない。2 欄の全状態の列挙（729 通り）で、触っていない欄は dirty にならず、競合の集合は定義どおりで、冪等で、入力を書き換えない。画面がその判定を使っていること(配線)は製品の台帳の見張りテストが見る |
| `fw_tenant_boundary_reads_actor_row` | テナント境界の RLS は実行者の行で判定し、親の列で書いた境界も他社の行を返さない | db_scenario_test(生成した SQL を実 DB に当て、決めた筋書きどおりの行集合が返ることを確かめる統合テスト), pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-TENANTRLS-001`, `TC-FW-TENANTRLS-002`, `TC-FW-TENANTRLS-003`, `TC-FW-TENANTRLS-004` | reads[].filters の右辺 actor.{​欄} は、生成した RLS の中で security definer の補助関数 public.actor_{​欄}() が実行者自身の行から読む(トークンの属性の写しは読まない)。だから運営が所属を付け替えたあとは、写しが古いトークンでも元のテナントの行を読めない。左辺に context で 2 段まで辿れる親の列({​集約}.{​列})を書いた境界は、参照の鎖をスカラー副問い合わせで辿って比べ、テナントの列を持たない子表でも他のテナントの行を返さない。実行者の集約そのものに境界を書いた表も、補助関数が所有者の権限で読むので再帰しない。生成する RLS の挙動テストのオラクルも同じ正(参照列の鎖を実 DB の行で辿り、実行者の行の欄と比べる)で期待を計算する |
| `fw_browser_defense` | ブラウザ側の守りの組み方は、要求ごとの推測できない nonce と、出どころの確かめられない状態を変える要求の拒否から外れない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-BROWSER-001`, `TC-FW-BROWSER-002`, `TC-FW-BROWSER-003`, `TC-FW-BROWSER-004`, `TC-FW-BROWSER-005`, `TC-FW-BROWSER-006`, `TC-FW-BROWSER-007`, `TC-FW-BROWSER-008` | 実行時パッケージの `@kaninabe/runtime/http` は、文書の CSP の nonce を暗号論的な乱数 16 バイトで要求ごとに作り(UUID は使わない)、宣言した指令にだけ差し込み、開発中の源を本番に載せない。状態を変える要求は Sec-Fetch-Site の same-origin と、スキームとホストの両方が自分のオリジン(ホストは X-Forwarded-Host の先頭か Host、スキームは X-Forwarded-Proto の先頭か要求の URL)に一致する Origin の両方が揃ったときだけ通し、片方でも欠ければ理由を書かない 403 で閉じる(Next.js が Origin の無い Server Action を警告だけで通す分を足す)。進ませる文書の要求には同じ nonce の CSP を要求と応答の両方に載せ、応答にキャッシュの禁止を付ける。ログアウトの応答は Clear-Site-Data と no-store を付ける。生成した見張りテストが使う観測の道具(`@kaninabe/runtime/testing/http/route-isolation`)は、関門を後置した実装・関門の結果を捨てる実装・コメントに書いただけの実装・先に本文や外部に触れる実装を「閉じていない」と判定する(負例で固定。TC-FW-BROWSER-008)。値(どのヘッダを付けるか)はアプリの枠の後段の宣言が持ち、床を下回る宣言は後段の選択の契約が止める |
| `fw_response_charset_and_safe_fetch` | 本文のある応答は charset つきの Content-Type で出て、外の URL を呼ぶ fetch は転送について行かない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-HTTPPARTS-001`, `TC-FW-HTTPPARTS-002`, `TC-FW-HTTPPARTS-003` | 実行時パッケージの `@kaninabe/runtime/http/response` の `jsonResponse` / `textResponse` は、本文のある応答の `Content-Type` を常に `application/json; charset=utf-8` / `text/plain; charset=utf-8` に決める(呼び出し側が別の値を渡しても上書きし、ステータスとほかのヘッダは残す。JSON にならない値は TypeError)。`@kaninabe/runtime/http/safe-fetch` の `safeFetch` は `redirect` を `"error"` に固定し(呼び出し側は変えられない・`Request` を渡しても勝つ)、実物のサーバーが 3xx を返しても転送先に届かず TypeError で失敗する(素の fetch は同じ呼び先でついて行く対照つき)。この 2 つを使わない書き方(`Response.json`・charset の無い本文つき `new Response`・グローバルの `fetch`)の禁止は、製品の台帳の response_charset_set と outbound_no_redirect が見る |
| `fw_safe_redirect_parts` | 安全な転送の部品は、外のオリジンへ出る行き先を転送・遷移に渡さない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-SAFEREDIRECT-001`, `TC-FW-SAFEREDIRECT-002`, `TC-FW-SAFEREDIRECT-003`, `TC-FW-SAFEREDIRECT-004` | 転送を作れる仕組みの部品は 3 つ —— Route Handler の応答の `safeRedirectResponse`(`@kaninabe/runtime/http/redirect`)・サーバーの転送の `safeRedirect`(`@kaninabe/runtime/navigation`)・クライアントの遷移の `useSafeNavigate`(`@kaninabe/runtime/navigation/client`。push / replace / assign / refresh)。どれも行き先を核の `safeReturnPathOr`(`@kaninabe/runtime/url`)に通し、同じオリジンの相対パス(`/` で始まり、`//`・`/\`・スキーム・制御文字・正規化で `//` に畳まれる綴りでない)だけを `Location` / 転送の合図 / ルーターに渡す。通らない値は書いた人が決めた既定の行き先に置き換わり、既定の行き先も通らなければ例外にする(外へは倒さない)。`safeRedirectResponse` は呼び出し側の見出しの `Location` を決め直し `Refresh` を消す。**Route Handler の出口の関所 `guardRoute`**(`@kaninabe/runtime/http/route-guard`。点検 10 回目 B10-1)は、包んだ口が返した応答の `Location`(大文字小文字を問わない。組み方を問わない)が同じオリジンの相対パスでも宣言した外のオリジン(完全なオリジンの閉じた表。要るときにだけ読む)の絶対 URL でもなければ、口の応答を捨てて行き先・本文・応答に載った `Set-Cookie` の無い 500(`no-store`)を返し、セキュリティログに値を載せない `redirect_refused` を 1 行書く(`next/headers` の `cookies()` の書き込みは Next.js が後から足すので残る)。`Refresh` は値に関係なく止め、口が投げた転送の合図(`NEXT_REDIRECT`)の行き先も同じ判定に通す。応答の `Content-Type` は閉じた表(`application/json`・`text/plain`)だけを通し、表の外の型は口が理由つきで宣言したダウンロードの型(実行しない型の閉じた表)をダウンロードの見出し(`attachment`)つきで出すときだけ通す。ほかは同じ 500 と `response_type_refused` にする。包んだ口は `isGuardedRoute` が真になる(モジュールを読み込み直しても同じ印)。セッションの adapter の生の転送の部品は公開の入口から出さず、ログアウトとサインインの失敗の着地は同じ判定に通らなければ例外、サインインの開始は認証基盤のオリジンでない認可の URL を失敗の着地に倒す。製品のコードから生の転送の口を止めるのは製品の台帳の url_scheme_safe(ESLint の `layer/require-safe-redirect` と、全部の口を包むことの J2)が見る |
| `fw_function_acl_closing_runs_on_empty_plan` | 関数の実行権限を閉じる migration は、呼べる側も必須の作成主体も空の計画でも型の解決で止まらずに流れる | db_scenario_test(生成した SQL を実 DB に当て、決めた筋書きどおりの行集合が返ることを確かめる統合テスト) | enforced | `TC-FW-FNACL-001` | 公開面を外へ出す能力が無く RLS 補助関数も無い構成では、面のロールから呼べる関数の宣言が空になり、必須の作成主体も空でありうる。生成器は宣言の配列・作成主体の並び・剥奪するロールの並びを空でも型の決まる text[] で出し、先頭の欠けた並び(array[, …])を出さないので、その計画から生成した migration は実 DB で流れる。型の付与だけを外した同じ SQL は要素の型が決まらず止まる(42P18)ことを対照にして、空の緑でないことを固定する |
| `fw_session_cookie_policy` | 認証の cookie は全部が __Host- の HttpOnly・Secure・SameSite=Lax で書かれ、開始とログアウトの口は出どころを確かめる | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-SESSIONCOOKIE-001`, `TC-FW-SESSIONCOOKIE-002` | セッションの adapter(`framework/adapters/supabase-session`)が書く cookie と消す cookie(セッションとその分割・PKCE の検証子・サインインの往復で運ぶ値)は、ライブラリが渡した属性の寿命だけを拾い、名前は `__Host-` で、`HttpOnly`・`Secure`・`SameSite=Lax`・`Path=/`・`Domain` なしに上書きされる(書き手は adapter の中にしか居ない)。PKCE の検証子はライブラリの既定(400 日)ではなく 10 分で切れる。移行前の既定の名前(`sb-{ref}-auth-token`)の残りも同じ属性で消す。サインインの開始とログアウトの口は、`Sec-Fetch-Site: same-origin` と自分のホストに一致する `Origin` の両方が無ければ 403 で、cookie を書かずセッションも閉じない。ログアウトの範囲はこの端末だけ(`scope=local`)で、認証基盤への問い合わせが失敗しても認証の cookie は全部消し、`Clear-Site-Data` を返す。製品のコードがこの形を崩す書き方(ブラウザの認証基盤のクライアント・`document.cookie`・トークンの欄の読み取り)の禁止は、製品の台帳の session_tokens_server_only が見る |
| `fw_mfa_write_boundary` | 多要素認証を要求するロールの実行者は、多要素認証を済ませていないセッションでは書き込みの入口を通れない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-MFA-001`, `TC-FW-MFA-002`, `TC-FW-MFA-003`, `TC-FW-MFA-004`, `TC-FW-MFA-005`, `TC-FW-MFA-006`, `TC-FW-MFA-007`, `TC-FW-MFA-008`, `TC-FW-MFA-009`, `TC-FW-MFA-010` | 認証フロー仕様が多要素認証を要求すると、生成された束(`runtime-bindings.ts` の `mfa`)が範囲(全員 / ロールの一覧)を運び、生成された Server Action はセッションが多要素認証を済ませたか(Supabase なら署名を確かめたクレームの `aal` が `aal2`。adapter の `sessionMfaVerified`)を解決して実行器へ渡す。実行器(run-plan)は判断と書き込みの前に、要求するロールが判断に立つサインインした実行者のセッションが済ませていなければ `forbidden`(印 `mfaRequired: true`)で返し、事実の読み取りも RPC の呼び出しもしない。範囲が全員なら対象の有無を読む前に止める。済ませたかを渡されなかった呼び出しは済ませていないとして扱う。内部実行(system の入口)・未ログイン・要求の対象外のロールの操作・要求を宣言しない製品は何も変わらない。実行器を通らない `runner: manual` の操作の手書きの Server Action は、同じ判定を `@kaninabe/runtime/template/mfa` の `refuseUnverifiedMfa`(呼び手が解いたロールを受ける口)で引く(呼んでいることは verify の H6 が構文木で見る)。cookie で認証する有料の口(Route Handler)も実行器を通らないので、共通の入口 `runPaidEntry`(`@kaninabe/runtime/http/paid-entry`)が認可の直後・本文を読む前に同じ判定を引き、済ませていないセッションは 403(`mfa_required`。事象は `mfa_refused`)で、本文を読まず・枠を消費せず・有料の処理を呼ばない(要求しない製品は変わらず、セッションの解決も引かない。解決を渡さない・投げるときは済ませていないとして止める)。口が生成した束と役を渡していることは製品側の検査 X8 が構文木で見る |
| `fw_security_log` | 拒否・認証・出どころの確認のログは、閉じた欄の ID と判断だけを 1 行で出し、個人の値を載せない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), type_system(TypeScript の型(コンパイルで落ちる)) | enforced | `TC-FW-SECLOG-001`, `TC-FW-SECLOG-002`, `TC-FW-SECLOG-003`, `TC-FW-SECLOG-004` | 実行時パッケージの `@kaninabe/runtime/security-log` は、Server Action の拒否(権限・多要素認証・入力・状態・ガード・不変条件の 6 つに割った事象)・サインインの開始と帰り道とログアウト・出どころを確かめられなかった要求を、事象の目録(`SECURITY_EVENTS`)の ID を持つ 1 行で出す(V16.3.1〜V16.3.3)。行は閉じた欄(`LogRecord` と `LOG_FIELDS` が型で 1 対 1)だけで、入力値・理由文・ロール ID・指摘のフィールド名・メールアドレス・トークン・cookie・経路を載せる欄も、受け取る口も無い。要求の識別子は形の合うヘッダだけを読み、配置先が付け直す `x-vercel-id` を利用者が送れる `x-request-id` より先に読む(行の偽造と肥大、ログの突き合わせを断たれることを防ぐ)。生成された Server Action は実行者をパースより先に解いて拒否を記録し、`runner: manual` の手書きの入口は verify の H7 が構文木で同じ形を見る。ログの保管先・保管日数・読める人の目録は設定カタログの `logging` が宣言し(K5)、転送先が本番で有効かは検査から見えないので毎回未検証と名指す |
| `fw_log_sink_optional` | ログのホストの外への転送はオプトインで、送れなくてもアプリを止めず、失敗の行にトークンも本文も載らない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-LOGSINK-001`, `TC-FW-LOGSINK-002`, `TC-FW-LOGSINK-003` | 実行時パッケージの `@kaninabe/runtime/log-sink` は、セキュリティの事象の行を標準出力に先に出したうえで、送り先(中立の `LogSink`。Axiom の綴りは adapter `@kaninabe/adapter-log-axiom` が持つ)が渡されたときだけ、応答の後に同じ瞬間の分を 1 回にまとめて送る(V16.4.3)。送り先が無ければ標準出力の口がそのまま返り、送る処理は 1 行も走らない(鍵が設定されたときだけ有効になるオプトイン。配線は製品の `composition/log-sink.ts`)。送り先が投げても・予約が投げても・失敗の行を出す口が投げても `write` は例外を出さず、失敗は理由の閉じた語(`misconfigured` / `unauthorized` / `rate_limited` / `rejected` / `server_error` / `timeout` / `network`)1 つだけの 1 行で名指し、トークン・行の中身・例外の文言は載せない。送る行は `LogRecord` のまま(欄を足さない)。adapter は送り先を `axiom.co` 配下に縛り、転送について行かず、3 秒で打ち切る。設定カタログの `logging.sink` は送り方と鍵の環境変数名を宣言し、K5 が、本番の置き場を宣言した製品にだけ転送先を求める(外す製品は理由つきの受け入れた危険として毎回名指す) |
| `fw_session_end_declared` | アカウントを止める遷移はセッションを終える効果を宣言し、生成する遷移の RPC は同じトランザクションで認証基盤を呼ぶ | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-SESSIONEND-001`, `TC-FW-SESSIONEND-002` | 認証フローの主語が状態機械のとき、終端の状態・`tone: negative` の状態へ行く遷移と、主語を匿名化する遷移は、ジョブカタログの `ends_sessions` の効果を `effects` に宣言していなければ J7 が error にする(効果が 1 本も宣言されていない製品でも。一時停止には求めない)。宣言は認証フローの主語の集約を指し、その状態機械の `effects` から積まれ、書き込みと同一トランザクションで実現される語で、`platform_call`(認証基盤の呼び出しを本文に持つ RPC。引数は uuid 1 つ)を名指しする。`realized_by` の RPC がそれを `calls` に宣言することは T19 が見る。生成する遷移の RPC は、効果を載せたイベントの `p_event_id` のときだけ、遷移と同じトランザクションの中で `platform_call` を呼ぶ本文になる(認証基盤の綴りは呼び先の本文に閉じ、生成物に出ない)。保証の範囲: 行を消した時点で `getUser` と更新は失敗し、発行済みのアクセストークンを PostgREST に直接使う経路も、全ての表の制限ポリシーが閉じる(fw_session_alive_rls) |
| `fw_logout_visible` | 認証の要る全画面が、ログアウトの遷移を持つ共有クロームを被る | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-LOGOUT-001` | 認証フロー仕様が `logout` を宣言したなら、`control`(ログアウトの操作の名前。共有クロームの `navigations[].on`)も宣言し、`requires_auth` の全画面がその遷移を持つ共有クロームを被る。被っていない画面は H8 が画面ごとに error にする(画面が自分で書いた同名の遷移は数えない)。見えることまでを見る — 押したら本当にログアウトするかは実装の木の見張りテストと E2E が持つ |
| `fw_session_server_validated` | セッションが生きているかの確かめは、署名を確かめただけのクレームではなく認証基盤への問い合わせを通る | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-SESSIONVALID-001`, `TC-FW-SESSIONVALID-002` | 非対称の署名鍵ではクレームの検証が手元で終わり、セッションが終わった(ログアウト・無効化・全端末の終了)あともアクセストークンの期限まで署名は有効なままである。セッションの adapter の `sessionMfaVerified` は `aal2` を信じる前に `getUser`(認証基盤への問い合わせ)でセッションの存在を確かめ、終わっていれば済ませていないと答える。製品の実装とセッションの adapter は cookie から読んだだけの値(`getSession`)を使わず、署名だけを確かめるクレーム(`getClaims`)の読み取りは許可した 3 か所(多要素認証の水準・ログアウトの記録の実行者・いまの端末のセッション ID)だけにある。実行者の解決は `getUser` で行う。保証の範囲: 発行済みのアクセストークンを PostgREST に直接使う経路は、全ての表の制限ポリシーが「セッションの行が実在する」ことを要求して閉じる(fw_session_alive_rls) |
| `fw_session_admin_ops` | セッションの管理(一覧・終える)は欄を絞って返し、ID の形を確かめてから呼ぶ | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-SESSIONADMIN-001` | セッションの adapter の `createSessionAdmin` は、メンバーのセッションの一覧(id・作成時刻・最後に使った時刻・User-Agent・IP だけ。RPC がほかの列を返しても通さない)・1 本終える・自分以外を終える・メンバーの全部を終える・全員を終える(除外は 1 人まで)を、特権 RPC の呼び出しとして持つ。ID が UUID の形でなければ呼ぶ前に落とし、認証基盤の応答は失敗の理由に載せない。メンバー ID を本人のセッションから導くのは呼ぶ側(製品の配線)の責務で、実 DB での挙動は製品の保証 `session_management` が見る |
| `fw_session_alive_rls` | 全ての表の RLS の migration が、ログインセッションの生死を要求する制限ポリシーを持ち、判定の関数は持ち主の権限・空の search_path で認証基盤のセッションの表を引く | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-SESSIONALIVE-001`, `TC-FW-SESSIONALIVE-002`, `TC-FW-SESSIONALIVE-003` | 署名として有効なアクセストークンは、ログアウト・強制終了でセッションが終わった後も期限(既定 1 時間)まで残る。生成する RLS の migration は、表ごとに制限ポリシー `{​表}_session_alive`(`as restrictive`・ログイン済みのロール宛て・`using ((select <​土台のスキーマ>.session_alive()))`)を 1 本出し、許可ポリシーが何本あっても・何も無くても論理積になる(未ログインのロールには掛からない)。土台の関数 `session_alive` はプラットフォームの設定の `sessionAliveExpr`(トークンが運ぶセッションの識別子が認証基盤のセッションの表に実在し、期限内であること。識別子が無ければ偽)を `security definer`・空の `search_path` の関数に包み、実 DB の定義と権限まで期待表(api-expectations)が突き合わせる。期待ポリシー表は制限ポリシーを全数に含めるので、無い表・余分な表は policy-parity が落とす。保証の範囲: 止まるのは表の行の取得で、終了の確定より後に始まった要求から効く(期限の比較は `now()`、見え方は要求のトランザクションのスナップショット。走行中の 1 要求は開始時点の見え方で答えうる)。ログイン済みのロールが呼べる補助関数(実行者の解決・隠し列の述語)は例外として閉じたセッションでも答える — 表の行は返さないが、隠し列の述語の真偽は渡した行と本人の関係のオラクルとして残る(製品の保証 session_tokens_server_only が実 DB で見る) |
| `fw_platform_op_result` | 認証基盤の操作(platform_ops)の拒否は 3 種だけで、画面の文言は仕様の表から引き、記録には理由の語も入力値も載らない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-PLATFORMOP-001` | 実行時パッケージの `@kaninabe/runtime/platform-op` は、認証基盤の操作の戻り値を成功か拒否 3 種(入力の検証・多要素認証・配線先が宣言した理由)に限る。画面に出す文言は仕様(`platform_ports` の `refusals`)の表から引き、宣言に無い理由は理由の語を出さず一般の文言にする。拒否の記録(`recordRefusal`)に載せる写しは分類と操作 ID だけで、理由の語も入力値も載せない。生成した入口・組み立ての根・画面の部品の関門の順序と対応表の整合は、製品側の検査 H9 と生成テストが見る |
| `fw_paid_entry` | 有料の口(呼び出しごとにお金を使う連携を呼ぶ Route Handler)は、認可 → 多要素認証 → 本文の上限 → 形の検査 → 枠の消費 → 有料の処理 の順を共通の入口が持ち、本文は上限を超えて読まず、枠は課金の前に消費する | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-PAIDENTRY-001`, `TC-FW-PAIDENTRY-002`, `TC-FW-PAIDENTRY-003`, `TC-FW-PAIDENTRY-004`, `TC-FW-PAIDENTRY-005`, `TC-FW-PAIDENTRY-006`, `TC-FW-PAIDENTRY-007`, `TC-FW-PAIDENTRY-008`, `TC-FW-PAIDENTRY-009` | 実行時パッケージの `@kaninabe/runtime/http/paid-entry` の `runPaidEntry` は、有料の口の順序を 1 か所で持つ(V2.4.1・V15.2.2)。①認可(未ログインは 401・宣言した役を持たない人は 403。本文は 1 バイトも読まない)①b多要素認証(要求する製品で、済ませていないセッションは 403。本文は読まず、枠も消費せず、有料の処理も呼ばない。保証 fw_mfa_write_boundary)②本文の上限(`Content-Length` が上限を超えていれば読まずに 413。無い・偽っているときは読みながら数え、超えた最初の塊で打ち切って溜めない)③形の検査(壊れた JSON・UTF-8 でない本文・本文なし・形の不正は 400。枠は消費しない)④枠の消費(使い切りは 429・DB が役を持たない実行者を拒めば 403。有料の処理の前)⑤有料の処理(ここまで来たときだけ)。拒否は既存の事象の目録(`authz_refused` / `mfa_refused` / `input_rejected` / `invariant_refused`)で 1 行ずつ残り、入力・経路を載せない。上限が 1 以上の整数でなければ TypeError(上限のない口を作らない)。応答の本文は固定の語だけ。口がこの入口を実際の import で使い、上限・役を生成した定数表から読み、有料の連携に届く束縛を `handler` の中でしか使わないことと、枠を消費する RPC が役を DB の行で確かめて原子的に消費することは、製品側の検査 X8 が構文木と migration の本文で見る(口の宣言は R5-7)。形の許可表の外で開いた口も落とすため、製品の口を実物のまま叩く見張りテスト(未ログイン 401・役を持たない人 403 で、本文・枠の RPC・書き込み・有料の宛先に触れない)を生成する。その観測の道具(`@kaninabe/runtime/testing/http/paid-gate`)は、役を捨てる認可・meter を呼ばない消費の口を「閉じていない」と判定する(負例で固定。TC-FW-PAIDENTRY-009) |
| `fw_connection_path_closed` | 枠の adapter の公開の口は、どれもやり直しの口を通らない生の rpc・schema・表の書き込みを返さず受け取らず、生の口の型は外から名指せない | type_system(TypeScript の型(コンパイルで落ちる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-CONNPATH-001`, `TC-FW-CONNPATH-002`, `TC-FW-CONNPATH-003`, `TC-FW-CONNPATH-004`, `TC-FW-CONNPATH-005`, `TC-FW-CONNPATH-006`, `TC-FW-CONNPATH-007` | RPC と表の書き込みの道は、やり直しの口(`@kaninabe/adapter-postgrest` の `retryRollbacks` / `retryTableWrites`)が返した型の印つきの口(`RpcSource`・`TableWriteSource`・手書きの口 `HandwrittenRpc`)だけである(掴む順の手書きの本文はこの前提でやり直しに頼る)。`framework/adapters/*` の全部の adapter は `src/__tests__/public-surface.test.ts` に公開の口の閉じた表を持ち、照らし(`@kaninabe/adapter-postgrest/testing/closed-surface`)が TypeScript の型検査器で `package.json` の `exports` の全部の鍵(文字列の入口・`test` 条件の無い `types` / `import` / `require` / `default`・入れ子の条件も型検査器と同じ順に解く。`./testing/` の入口も外さない。解けない鍵 —— `*` の入口・型のファイルを指さない・ファイルが無い —— は赤)の全部の口(値と型)を数えて、表と両方向で一致すること・各口の型を型検査器で全部の多重定義の引数と戻り値・構築子・欄(export したクラスは継承の先から届く `protected` の欄も。`private` と `#名前` は外から届かないので外す)・添字まで上限の深さ(12 段。循環は 1 回で止まる)までたどり(型引数を持つ口は、表が書いた型引数の型と、宣言の型を型の引数の制約の上限で読んだものの両方。標準の型は TypeScript の lib と Node の実行時の型で、型引数だけをたどる)、たどった先の各型を規則 `RawPathRule`(`rpc` か `schema` の関数を持つのに型の印が無い・`from` のどれか 1 本の多重定義が `select` と書き換えのメソッドを返す・口とその直下が渡す `any`)に掛けて 1 つも当たらないことを見る。上限でまだ奥に関数が続く型・型検査器が解けない型・制約の上限を解けない条件型・どの段でも口が渡す `any` は「読み切れない」として赤で、表の `UnreadAddresses` の理由つきの行(住所 → 理由。当たる住所の無い行も赤)と、宣言の行 `UnreadDeclarations`(`パッケージ/ファイル#名前` → 理由。置き場まで照らし、同じ名前の別の宣言は受けない。受けるのはその宣言の中に書かれた欄・添字・引数・戻り値の奥だけ。当たらない行も赤)だけが受ける(どちらの行の中でも生の道は名指す)。セッションの adapter の行は Realtime(チャンネルとソケットの再帰の型)・Storage・読み取りの組み立て `from().select()`(絞り込みのたびに型引数が育つ再帰の型)・Edge Functions の `functions.invoke().error`(`any`)の 7 住所 × 接続層の形 2 つと、認証基盤の SDK の利用者・ID の情報の袋 `{​ ​[key: ​string]: ​any ​}` の宣言 6 つ(`@supabase/auth-js` の `UserMetadata`・`UserAppMetadata`・`UserIdentity`・`JwtPayload`・`Pagination`・`CustomOAuthProvider`)で、`auth` のほかの所は行無しで底まで読み切れて生の道に届かない。Axiom の adapter は行を持たない。生の口の型(`RawRpc` / `RawTableWrite`)は入口が出さず、`exports` の名指しが深い住所を開かず、やり直しの口の入力の型は `object` なので、公開の口の型から生の形を引き出す道も無い(`as` で戻そうとしても名前が無い)。接続層に触る adapter は探り(`src/__tests__/surface-probe.ts`)を持ち、素通りの書き方の各行が書いた番号の型の誤りだけで落ちる(TS2305・TS2307・TS2694・TS2741・TS2345・TS2339)。保証の範囲: 構造の型を `as unknown as` で作り直す道(TypeScript の型では閉じられない)・製品が自分で `@supabase/supabase-js` を import して作る生のクライアント(製品の接続層の型が枠の読み取りだけの型であることは製品の台帳 TC-GUAR-RETRY-002/003 が見る)・表の `UnreadAddresses` の行が受けた住所の奥の、上限より深い所 |
| `fw_wire_identity_sealed` | DB の関数が信用する実行者の識別(p_actor_id・p_actor_roles)は、手書きのリポジトリの口と受信口では、封じた識別からしか作れない | type_system(TypeScript の型(コンパイルで落ちる)), pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-WIREID-001`, `TC-FW-WIREID-002`, `TC-FW-WIREID-003`, `TC-FW-WIREID-004`, `TC-FW-WIREID-005`, `TC-FW-WIREID-006`, `TC-FW-WIREID-007`, `TC-FW-WIREID-008`, `TC-FW-WIREID-009`, `TC-FW-WIREID-010`, `TC-FW-WIREID-011` | 識別(`WireIdentity`)は非公開の封を持つ値で、手書きのリポジトリの口(`callWithIdentity`)と受信口へ渡す識別を本番で作れるのは、定型(遷移・編集の単行と一括)と受信口だけである。封は値そのものが持つ非公開の欄で、構造が同じ別の値・空のオブジェクト・複製・JSON の往復・Proxy・型の断言・構築子を直に呼んだ値・`Reflect.construct` や継承で作った値は、型としても実行時にも開けない(閉じる側に倒れる)。構築子の型を名指せても、封じる関数の外からは開ける識別を作れず、開ける・封じる別の口は構築子にも prototype にも届く場所に無く、prototype と構築子は書き換えられない。封じるときに、実行者 ID(`null` か空でない文字列)・ロール(空でない文字列の配列。穴のある配列は断る。添字で 1 度ずつ読んだ写しを検査して凍らせ、`Array.prototype[Symbol.iterator]` を書き換えても開く値は変わらない。読むたびに答えが変わる値でも、検査した値だけが開く)・認証の強さ(`single` / `multi` / `null`)を検査する。開ける口(`@kaninabe/runtime/actor/wire`)を import してよいのは adapter の識別の口のファイルだけで、封じる関数は本番の口に出ない。識別の型への断言は、実行時に開けないので害が無い(別の守りは置かない)。テストのためだけの封じる口(`@kaninabe/runtime/testing/identity` の `testIdentity`)が別にあり、これを守るのは型ではなくリンタ規則だけである。リンタ規則 `layer/no-wire-identity-keys` が持つ守りは 3 つ(`p_actor_*` の綴りを adapter の 2 ファイルの外に書く形・`actor/wire` の import・テストの口の import。後者は `@kaninabe/runtime/testing/identity` の指定か、最後の 2 区切りが `actor/testing-seal` の相対の指定を、静的・動的・再輸出・`require` のどれで引いても赤で、免除は無い)で、いずれもこの台帳の見張りテストの置き場の外のテスト(`legacy/spec-tools/__tests__/unit/gates/no-wire-identity-keys.test.ts`)が見るので、canaries には載せない(守りを持たない守りは無く、載せないだけである)。`JSON.stringify` は `{​}` を返すので、ログに識別が漏れない。定型は判断に使った実行者 ID と解決済みロールを封じて `persist` に渡し(一括の編集は全対象の共通部分。system 起点は実行者 ID `null`・ロール `[system]`)、受信口は検証が通ったあとに実行者なし・ロールなしの識別を `apply` に渡す。DB の引数に `p_actor_*` を書くのは adapter の 2 ファイル(`identityArgs` と、`usecase.repository.ts` の暫定の例外)だけである。`identityArgs` は、6 つの場合(引数の表に無い関数名・呼び出し側が書いた `p_actor_*`・表に無い引数・対応の無い識別の引数・空のロール・封じていない識別)に、送る前(呼び出し側の値を 1 つも読む前)に断る。呼び出し側の引数は、自分の列挙できる欄と値を 1 度だけ写した写しを検査し、送る引数もその写しだけから作る(列挙のたびに答えが変わる引数でも、検査していない欄は送らない)。この性質は、送る関数(transport)が受け取る引数まで保つ: 封じてから開き、引数を組み立て、送る関数に渡すまでの道は、添字と欄名の代入だけで組み立て、展開構文・反復子・`Object.entries` / `Object.fromEntries`・`Array.prototype` の `map` / `filter` / `concat` / `push` / `some` / `includes` / `indexOf` / `slice` / `flat` に頼らない(adapter のテストが、これらと `Array.prototype[Symbol.iterator]` を敵対的な版に差し替えて確かめる)。それ以外の同じ realm の組み込みの差し替え(`Object.keys`・`Object.defineProperty`・`Reflect` など)は脅威の範囲に入れず、確かめていない。識別なしの `rpc` / `rpcOrThrow` の断りは、これとは別の条件で、**引数ではなく表だけ**で決まる: 表が `p_actor_*` を載せる関数だけを断り、表に無い関数名で識別を取らない関数(ジョブの取り出しなど)は通る。引数の表を渡していない口の `callWithIdentity` / `callWithIdentityOrThrow` は常に断る。4 つの口(`rpc` / `rpcOrThrow` / `callWithIdentity` / `callWithIdentityOrThrow`)の断りは、同期に投げず拒否された Promise で返る(adapter のテスト `identity-args.test.ts` と `handwritten-rpc.test.ts` が見る。この台帳の見張りテストの置き場の外なので、canaries には載せない)。保証の範囲: 連結や変数・`createRequire` の別名で組んだ指定や名前・正規化していない相対の指定(`../actor/./testing-seal`)・外から受けた引数の展開(実行時の拒否が受け持つ)・実行計画の実行器と、`usecase.repository.ts` の口(識別の口を通らず、同じ 2 つの値を自分で書く)・保存点の複合 RPC の口・引数の表(`signatures`)を渡していない口の識別なしの `rpc`(いずれも known-gaps に残す)・テンプレートの役割の関数が返すロールと、製品が渡す `actorId` の正しさ・`assurance` を送ること(まだ送らない)。ASVS V4.1.1 |
| `fw_data_api_exposure_closed` | データ API が出すスキーマの設定を DB に書く文が生成され(接続ロールの設定を公開スキーマ(exposedSchema)の 1 つにし、この DB だけの行の公開スキーマの設定を消し、別の API の拡張を外す)、書き換えられなければ migration が止まる(適用して実効を確かめた範囲でだけ「閉じた」と言える) | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), db_scenario_test(生成した SQL を実 DB に当て、決めた筋書きどおりの行集合が返ることを確かめる統合テスト) | enforced | `TC-FW-EXPOSURE-001`, `TC-FW-EXPOSURE-002`, `TC-FW-EXPOSURE-003`, `TC-FW-EXPOSURE-004` | 隠し列の保護は公開スキーマのビューにしか無く、ほかのスキーマや GraphQL の口は基表を素通りで読む。権限の migration(`grants_migration`)は末尾に公開面の閉世界の節を出す(`lib/sql/exposure-section.ts`): データ API の接続ロールの設定を公開スキーマだけにし、ロールとこの DB の組の行(ロール全体の設定より優先される)の公開スキーマの設定だけを消し、別の API の拡張を `cascade` なしで外し、API に設定とスキーマのキャッシュを読み直させる。節に例外の処理は無く、接続ロールが無い・書き換えられないときは migration が止まる。DB に入れた設定は設定ファイルと管理画面の値より優先されるが、設定を名指しの関数(`db-pre-config`)が上書きしうる(覆っていない)。期待は `acl-expectations.ts` の `exposureExpectation`(宣言が無い系でも出るが、その系では値を書く文は出ない。表を持つ系では T12 が宣言を必須にする)で、製品の parity テストが突き合わせた DB のカタログと照らす(ホスト先の実効の設定は保証しない)。ローカルの設定は H5 が集合の等しさで見る。強制しているのは、宣言して適用したときに DB へ書かれる設定である(生成 SQL の文と順序・設定の綴りの契約はユニットテスト)。実際の API が答える口(公開スキーマ以外の指定は PGRST106・この DB だけの行に公開スキーマの設定があっても公開スキーマだけ)は、ローカルの実 DB に当てる統合テストが見る(この木には `supabase/config.toml` が無く、CI では走らない。known-gaps)。本番の API が実際に答える口は `check:exposure`(`cli/check-exposure.ts`。公開の鍵だけで一覧・`public` の名指し・GraphQL を尋ね、0 = 一致 / 1 = 違反 / 2 = 確かめられない)が確かめる。読めない返事(最後まで読めていない返事と GraphQL の 404 を含む)は 2 で、0 にならない(返事のどの組み合わせでも 0 は全部が読めて一致のとき)。回した場所と時点の答えだけを言い、製品の deploy が呼んで初めて効く(known-gaps)。公開面を外へ出す製品は、宣言・適用・`check:exposure` が 0 の後に出す |
| `fw_manual_decision_compared` | 手書きの操作(runner: manual)の判定は、宣言が名指す RPC でだけ engine と突き合わされ、名指しの無い操作は黙らない | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), static_scan(静的走査(ファイルと import を読むテスト。型情報は使わない)) | enforced | `TC-FW-EQMANUAL-001`, `TC-FW-EQMANUAL-002`, `TC-FW-EQMANUAL-003`, `TC-FW-EQMANUAL-004`, `TC-FW-EQMANUAL-005`, `TC-FW-EQMANUAL-006`, `TC-FW-EQMANUAL-007`, `TC-FW-EQMANUAL-008`, `TC-FW-EQMANUAL-009`, `TC-FW-EQMANUAL-010`, `TC-FW-EQMANUAL-011`, `TC-FW-EQMANUAL-012`, `TC-FW-EQMANUAL-013`, `TC-FW-EQMANUAL-014`, `TC-FW-EQMANUAL-015`, `TC-FW-EQMANUAL-016`, `TC-FW-EQMANUAL-017`, `TC-FW-EQMANUAL-018`, `TC-FW-EQMANUAL-019`, `TC-FW-EQMANUAL-020` | `runner: manual` の操作は実行計画で走らないが、その判定を下す RPC が**宣言**で決まるなら、一致の証明(engine ⇔ RPC)の目録(`eqCatalog`)に判定だけを比べる操作として入る。手書きの操作は専用の RPC を自分で呼びうるので、命名規約で見つかる遷移 RPC を、その操作が呼ぶ RPC と**読まない**。操作と RPC を結ぶ宣言は、いまはジョブカタログの `realized_by`(同一トランザクションで実現される効果が、そのイベントで実現する RPC を名指す)だけで、入れる条件は 2 つ: `realized_by` が操作のイベントを、ちょうど 1 つの `shape: transition`(操作の集約の表に宣言された)の RPC(生成物の本文でも手書きの本文でも、標準の遷移の引数を持つ)に結んでいること、その RPC で計画の接地・引数・事実の 3 段が通ること(副作用の段は通さず、導出できるか・計画だけで足りるかも問わない)。計画はその名指された RPC で組み、命名規約には戻らない。判定だけの操作の計画は設計図(`eq-worlds.ts` の `eqDecisionPlans`)にだけ載り、計画が呼ぶ RPC は宣言が結ぶ RPC と同じで、`operation-plans.ts`・Server Action・Composition Root・生成の単体テスト・入力の形には載らない(生成された実行コードに判定だけの計画は入らない。手書きのコードが設計図の `eqDecisionPlans` を import するのを止める規則はまだ無い)。結べない操作(宣言が無い・同じイベントに複数の RPC が名指されている・名指された RPC が複合などで遷移の形でない・別の集約の表の RPC である・操作が遷移でない・カタログの一部の行が読めていない(読めない行が同じイベントに別の RPC を名指しているか分からないので、読めた名指しが 1 つでも比べない。id の重複で落ちた行も同じ)・ジョブカタログが読めず効果を持つイベントの名指しを確かめられない)と、3 段のどれかで止まる操作は目録に入らず、止まった段と理由つきで除外の一覧に載り、ハンドブックの「生成に乗らない操作」の表の「判定の突合」の列に出る(除外された操作が現れるのはこの列だけで、verify は数えない。比べる操作の欄は比べる RPC の名前を言い、data_table のモデルが読めず計画を組む入力が無いときは、欄が「比べるかを決められない」と理由つきで言う。理由の無い「比べない」は出ない)。入力のモデル(action_spec と data_table)が読めているとき、手書きの操作は全部、判定だけを比べる側か除外の一覧のどちらか 1 つにだけ載る(action_spec が読めて data_table のモデルが読めないときは、どちらの一覧も空で、手書きの操作はどちらにも載らない)。比べるのは判定だけで、RPC がそのイベントのために自分で行う効果は比べない。専用の複合 RPC を呼ぶ操作の判定は比べない(判定の突合の形がまだ無い)。宣言の口が無い手書きの操作は、判定を手書きの差分テストで比べる(known-gaps 48)。生成した遷移の RPC は機械の全イベントを受けるので、専用の RPC に結んだイベントも受けてしまう(known-gaps 49) |
| `fw_boundary_rows_checked` | 順序のある比較の境界は、人が別に書いた意図と突き合わされる | pure_function(純関数に切り出した判定(ユニットテストが実行できる)) | enforced | `TC-FW-BOUNDARY-001`, `TC-FW-BOUNDARY-002` | ガードと規則の `when` の順序のある比較(`<​` `<​=` `>` `>=`)には、`boundaries` の行(両辺 `left` / `right` と、`left` を `right` の 1 つ手前 / ちょうど / 1 つ先に置いたときの式全体の結果 `before` / `at` / `after` と理由 `note`)が要り、V27 が式と突き合わせる。結果は評価器から借りず、比較の向きと `not` の数だけで決める(演算子を取り違えた式は意図と合わず止まる)。値域の外の点は `out_of_range` と書き(欄の `min` / `max` で断たれる点だけ)、点に届く割り当ては判定器で決める。文面は演算子も式の字面も評価した値も引用しない(変異の目録の `verify` 検出器が文面を指紋にするため)。覆わないもの: 不変条件の `formal`・`computes`・手書きのコード・画面と読み取りの `where`・`now` を持つ原子の DB 側の `at` の点(known-gaps 45)。覆いきらない形: 他の原子が比較の両辺を参照する式は、点に届くかを決められず V27 が止まる |
| `fw_fk_cycle_one_statement` | 必須で互いを指す外部キーの循環は、外部キーを遅延できる形にせず、1 つの文で入れる(world の作り手が循環を作れる) | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), db_scenario_test(生成した SQL を実 DB に当て、決めた筋書きどおりの行集合が返ることを確かめる統合テスト) | enforced | `TC-FW-FKCYCLE-001`, `TC-FW-FKCYCLE-002`, `TC-FW-FKCYCLE-003`, `TC-FW-FKCYCLE-004`, `TC-FW-FKCYCLE-005`, `TC-FW-FKCYCLE-006`, `TC-FW-FKCYCLE-007` | 2 表以上が必須の外部キーで互いを指す循環は、2 つの文では入らない(`set constraints all deferred` は遅延できる外部キーにしか効かない)。world の作り手(`@kaninabe/runtime/testing/pg/insert-order`)は、行を「束」に分けて(遅延できない外部キーの強連結成分が 1 束・それ以外は 1 行)入れ、複数行の束はデータを変更する CTE の 1 つの文にして(値はすべて束縛変数)、普通の外部キーのまま循環の行を入れる。遅延できる外部キーの辺は束を割り、順序にも数えない。コミット時に効く制約トリガ(不変条件)は循環の world にも効き、悪い world はコミットで落ちる(`set constraints all deferred` は残す。入口は 2 つの作り手が共有する `insertWorld` 1 本で、遅延できる外部キーを持つ製品の行が先に入っても、コミットで揃う)。保証の範囲: 生成する RLS・一致の証明の world と、題材 `library` の分館と利用者カード(必須の循環)を `samples:db` が実 DB で実行する(`samples:db` だけが見るのは、生成した world 全体の実行。ローカルのスタックが要る。2 つの作り手が共有の入口 `insertWorld` で入れることは、実 DB を使わない単体テストが見る)。範囲の外(known-gaps): 循環を別々の文(別々の RPC)で作る書き込みの経路は宣言できない・循環の両側の行の BEFORE トリガが互いに相手の行を見る形は成り立たない(1 つの文の中でも行は 1 行ずつ入る) |
| `fw_generate_fixpoint` | 1 回の `generate` は今わかっている帰還辺(仕様のフロントマターの生成ブロック)について不動点に着き、6 題材で生成の後の鮮度の確認が空になる(実 CLI の `generate` の後の `generate:check` は 1 題材で 0) | pure_function(純関数に切り出した判定(ユニットテストが実行できる)), differential_test(意味の正(TS)と写し(SQL)の差分テスト(fast-check + 実 DB)) | enforced | `TC-FW-GENFIX-001`, `TC-FW-GENFIX-002`, `TC-FW-GENFIX-003`, `TC-FW-GENFIX-004`, `TC-FW-GENFIX-005`, `TC-FW-GENFIX-006`, `TC-FW-GENFIX-007`, `TC-FW-GENFIX-008`, `TC-FW-GENFIX-009` | 仕様ファイルのフロントマターの中の生成ブロックは同じ実行の入力でもあるため、それを読む側(仕様の本文の表・ハンドブックの件数・検索の索引)は 1 回遅れていた。書き込みの `generate` は、実行が仕様の根の下のフロントマターを書き換えた間だけ実行を繰り返し(本文の生成ブロックだけの変更では繰り返さない。上限 3 回で、超えたら動き続けるファイルを名指して終了コード 1。上限は欠陥を止める栓で収束の証明ではなく、出力が入力に戻る辺として今わかっているのはこの 1 本で、ほかの辺を見つけるのは `generate` の後の鮮度の確認 `generate:check` である)、入口と通し実行は同じ `untilFixpoint` を呼ぶ。`--check` は 1 回のままで、書かずに違う file を数える。保証の範囲: 6 題材と、表の等価テストの印を足した題材・印の中が古い題材で、1 回の生成の後の鮮度の確認が**実際に走って**空になる(通し実行の結果は「確認した・違う file の一覧」か「確認しなかった・その理由」のどちらかで、モデルが組めない・依存の停止・書き込みの拒否のときは空の一覧を返さない)。範囲の外(known-gaps): 生成した file への検査の指摘がハンドブックに載る形・仕様の読み戻しに入る生成した route handler(今は無い)。ある回が失敗(終了コードが 0 でない・例外を投げた)なら、そこで繰り返しは止まり、その回の出力が報告され、終了コードが 0 でないか例外が出る |

### まだ執行されていない保証

無し(すべて enforced)。

### テストケース

| ID | type | covers | spec_ids | implementation |
| --- | --- | --- | --- | --- |
| TC-FW-BOUNDARY-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/boundary-rows-checked.test.ts::意図の行と合う式は通り、演算子を取り違えた式は止まる` |
| TC-FW-BOUNDARY-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/boundary-rows-checked.test.ts::文面は演算子も式の字面も評価した値も引用しないので、どの演算子の取り違えでも同じ点は同じ文面になる` |
| TC-FW-CLOSURE-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/runtime-dependency-closure.test.ts::runtime の宣言した依存にも、配布するソースの import にも、@supabase / PostgREST / server-only が 1 つも無い` |
| TC-FW-CLOSURE-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/runtime-dependency-closure.test.ts::runtime の核はベンダーの依存(@supabase など)を持たず、ベンダー依存は adapters にだけ住む。依存は adapter → runtime の一方通行で、PostgREST の adapter は @supabase / server-only を持たない` |
| TC-FW-PEERDEPS-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/peer-dependencies.test.ts::境界を渡るパッケージは、peer に lockfile の版を下限とする ^x.y.z で書き、devDependencies に同じ範囲で置き、dependencies にも optionalDependencies にも無い` |
| TC-FW-PEERDEPS-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/peer-dependencies.test.ts::閉世界(peer は表と react / next だけで、境界を渡る名前はどのパッケージの dependencies にも無い)` |
| TC-FW-PEERDEPS-003 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/peer-dependencies.test.ts::配布物の型と配る testing/ が import する素の指定子は、そのパッケージの peerDependencies にある` |
| TC-FW-LINTLAYOUT-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::どちらの置き場の形でも、公開の入口の全部が期待する要素に分類される(素の外部モジュールが残らない)` |
| TC-FW-LINTLAYOUT-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::層とテストの軸の import の判定の一覧は、2 つの置き場の形で同じで、誤った import は両方で赤、元から許していた仕組み以外の外部モジュールの import は両方で緑のまま` |
| TC-FW-LINTLAYOUT-003 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::外部モジュールを許すポリシーの選択子は全部 source を持ち、仕組みのパッケージに当たらない` |
| TC-FW-LINTLAYOUT-004 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::仕組みの全パッケージが置き場の表に載っている(新しいパッケージや adapter の改名で閉じる)` |
| TC-FW-LINTLAYOUT-005 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::チェックアウトの形では、パッケージの src/<​層> に解決された import も仕組みの要素に分類される(製品の層に化けない)` |
| TC-FW-LINTLAYOUT-006 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::runtime の ./testing/* の入口は全部、実体がどこに住んでいても(src と dist の形・2 つの置き場の形で)テスト基盤の要素で、製品のテストは引け、本番のコードは引けない` |
| TC-FW-LINTLAYOUT-007 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-install-layout.test.ts::node_modules の中へ歩き込む指定子は、どの置き場からも(型だけの import も、テストの分類も)、仕組みの全入口でも仕組み以外のモジュールでも赤になる` |
| TC-FW-SRCCOND-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::src が無い写しの上で、ワーカーが条件を持つなら、3 つの書き方(--conditions x / --conditions=x / -C x)のどれでも名指しで報告する` |
| TC-FW-SRCCOND-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::src がある(このリポジトリ)か、ワーカーが条件を持たないなら、報告しない` |
| TC-FW-SRCCOND-003 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::仕組みが配る 2 つのセットアップファイルは、先頭の import で守りを読み込む` |
| TC-FW-SRCCOND-004 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::vitest 設定の全部(閉じた表)が、条件を ssr.resolve.conditions に持つ(resolve.conditions だけでは効かない)` |
| TC-FW-SRCCOND-005 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/source-condition-copy.test.ts::条件を付けると、守りの文言で止まる(Cannot find module ではない)。対照として、守りが無ければ落ち、条件が無ければ読める` |
| TC-FW-SRCCOND-006 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::仕組みのどのパッケージの exports にも、旧名の test 条件は無く、ソースを指す条件は kaninabe-source だけである` |
| TC-FW-SRCCOND-007 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/source-condition.test.ts::題材の木へ書き出す vitest 設定の 2 つの書き手は、conditions の 2 行ともに kaninabe-source を持ち、旧名の test を持たない` |
| TC-FW-LINTWIRE-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::表の無い呼び出し・形の違う表は投げ、空の表は通り、設定は既定 disallow・checkAllOrigins・基盤のポリシーを持つ` |
| TC-FW-LINTWIRE-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::`@kaninabe/lint-config/policies` の公開面に、表を要らない境界の設定の定数は無い` |
| TC-FW-LINTWIRE-003 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::実装の木があり範囲に持ち主が入る題材(SDK の表が空の題材も)が表 3 つを読んで突き合わせる見張りを出し(出した本文は置き場のとおりに、チェックアウトとコピーの両方の形で製品の lint を通る)、実装の木が無ければ出さない` |
| TC-FW-LINTWIRE-004 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::正しく配線した設定(表が空の製品も)は通り、配線の外し方(分類・outbound・checkAllOrigins・免除・境界の設定・層のフォルダだけの緩め・無視・足したポリシー)は名指しで落ちる` |
| TC-FW-LINTWIRE-005 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::外へ送る口の規則は、どの代表でも outbound.homes の外で切れていれば赤・中で効いていれば赤で、中で切れているのは免除として赤にしない` |
| TC-FW-LINTWIRE-006 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/lint-wiring.test.ts::生成した見張りテストは仕組みの台帳の id の注釈を `it` の直前の行に持つ(製品の台帳に行を書かせない)` |
| TC-FW-LINTWIRE-007 | unit | other | framework-guarantee-catalog | `generated_role: lint-wiring-test` |
| TC-FW-GENTRACE-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::実装の木のある全題材で、生成したテストファイルに触れる error(全検査・位置か反例か注釈の id で判定)が 1 件も無い` |
| TC-FW-GENTRACE-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは効いている(生成したテストファイルから注釈を消すと、A12 が赤になる)` |
| TC-FW-GENTRACE-003 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは根をまたぐ重複に効いている(仕組みの台帳の id を生成したテストに複写すると、赤になる)` |
| TC-FW-GENTRACE-004 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは予約の綴りの宣言漏れに効いている(生成したテストの TC-FW- の id が台帳に無いと、赤になる)` |
| TC-FW-GENTRACE-005 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは中身の消えた生成テストに効いている(製品の側の id の注釈を残したまま assert を全部消すと、A16 が赤になる)` |
| TC-FW-GENTRACE-006 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generated-tests-traced.test.ts::見張りは製品の側の id の重複に効いている(生成したテストの製品の側の id を同じファイルの別の it の注釈に複写すると、A6 の重複が赤になる)` |
| TC-FW-REQCTX-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/next-request-context.test.ts::cookie と足したヘッダは文脈の中で読め、文脈の外では読めない` |
| TC-FW-REQCTX-002 | unit | other | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/next-request-context.test.ts::cookies().set と delete は、属性つきで呼んだ順に setCookies に返り、読み直すと書いた値が見える` |
| TC-FW-REQCTX-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/next-request-context.test.ts::redirect() は投げずに行き先の値として返り(それまでに書いた cookie も残る)、redirect でない例外はそのまま出る` |
| TC-FW-REQCTX-004 | unit | other | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/next-request-context.test.ts::有料の口の関門の観測は同じ入口を通る(cookie が口に届く)。関門は文脈の部品を自前で持たない` |
| TC-FW-REQCTX-005 | unit | other | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/next-request-context-missing.test.ts::使う部品(関数・メソッド)が無いと、内部の名前と動作を確かめた版を挙げて投げる` |
| TC-FW-REQCTX-006 | unit | other | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/next-request-context.test.ts::有料の口の関門の観測は、口が転送したとき行き先を thrown に名指す(転送を黙って捨てない)` |
| TC-FW-ENGINE-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/engine/__tests__/fire-allowed.test.ts::遷移の中身を並べただけのオブジェクトは FireAllowed として代入できない` |
| TC-FW-FNACL-001 | integration | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/function-acl-empty-plan.integration.test.ts::呼べる側も必須の作成主体も空の計画から生成した SQL は、型の解決で止まらずに流れる(対照: 型の付与を外すと止まる)` |
| TC-FW-FORMREFRESH-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/form-refresh.test.ts::旧い判定は触っていない欄を送り、新しい判定は触った欄だけを送る` |
| TC-FW-FORMREFRESH-002 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/form-refresh.test.ts::手元も最新も変えた欄は競合として残り、何度 refresh しても黙って解決しない` |
| TC-FW-FORMREFRESH-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/form-refresh.test.ts::保存 → 追加入力 → refresh が届いても、自分の保存は競合にならず追加入力は残る` |
| TC-FW-FORMREFRESH-004 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/form-refresh.test.ts::最新を取ると、手元の編集を捨てて最新になり、変更も競合も残らない` |
| TC-FW-FORMREFRESH-005 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/form-refresh-held.test.ts::保存 → 旧 props のまま再描画しても値は旧値に戻らず、refresh のあとは通常の判定になる` |
| TC-FW-FORMREFRESH-006 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/form-refresh-exhaustive.test.ts::729 通りの 2 欄の状態で、触っていない欄は dirty にならず、競合の集合は定義どおりで、冪等で、入力を書き換えない` |
| TC-FW-GUARD-001 | unit | success | framework-guarantee-catalog | `framework/runtime/src/domain/engine/__tests__/guard.test.ts::等値比較が成立すれば true を返す` |
| TC-FW-URL-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/url.test.ts::format: url の文法は受理の型と拒否の型を表で網羅し、危ないスキーム・ユーザー名・空白・制御文字・非 ASCII・長すぎる値を通さない` |
| TC-FW-URL-002 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/url-format-parity.integration.test.ts::正解表の全行で、生成される CHECK の判定(DB)と実行時の判定(TS)が一致する` |
| TC-FW-URL-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/url.test.ts::設定の URL は宣言した scheme に合わない値を例外にし、文面に値を入れない(Webhook の URL は URL 自体が秘密)` |
| TC-FW-SECRET-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/inbound/__tests__/secret.test.ts::未設定・空・下限に満たない秘密は設定されていないものとして閉じ(undefined)、下限以上は値をそのまま返す。下限が正の整数でなければ書き間違いとして例外にし、値は文面に出さない` |
| TC-FW-SECRET-002 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/inbound/__tests__/secret.test.ts::現在の秘密と更新前の秘密のどちらにも一致を受け、どちらでもなければ・受け付ける秘密が無ければ閉じる(受信の署名の検証も、鍵の並びで同じ)` |
| TC-FW-SECRET-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/inbound/__tests__/secret.test.ts::秘密の照合は timingSafeEqual で行い、等しい文字列だけが true になる(長さが違っても例外にならない)。秘密を === / !== で比べる行が無い` |
| TC-FW-REGEXP-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/regexp.test.ts::エスケープした値は、元の文字列にだけ全体一致する(敵対的な値を含む)` |
| TC-FW-TEXTINPUT-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/text-input.test.ts::利用者が入力する文字列は、制御文字と孤立した surrogate を custom で拒み、改行・復帰・タブと対の surrogate は通す` |
| TC-FW-MD-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/markdown-guarantee.test.ts::敵対的な入力の表は全行で出力が許可リストの外に出ない(件数の固定。足したら数える)` |
| TC-FW-MD-002 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/rich-text-declared.test.ts::format: markdown でない欄を書式つきで描くと止まる` |
| TC-FW-MD-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/markdown.test.ts::解釈の長さの天井を超える本文は解釈せず素の文で出す(要素は p と br だけ)` |
| TC-FW-BEARER-001 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/bearer-declared.test.ts::UUID の式・値を渡す口・URL のパスに載る route・欠けた寿命の宣言は R16 が止める` |
| TC-FW-BEARER-002 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/bearer-default.integration.test.ts::実 DB で式を 1,000 回評価すると、43 字の base64url で重複せず、宣言の綴りと pg_get_expr の綴りが一致する` |
| TC-FW-BEARER-003 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/bearer-audit.test.ts::作成の監査ログに bearer の欄の値は載らない` |
| TC-FW-NEUTRALIZE-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/neutralize.test.ts::壊した本文は、メンションの綴りを 1 つも含まない` |
| TC-FW-NEUTRALIZE-002 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/neutralize-declared.test.ts::宣言した部品をアダプタが呼んでいなければ X7 が止める` |
| TC-FW-GUARDSQL-001 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/guard-sql-parity.integration.test.ts::文法の全構成要素と NULL を振っても実 DB の述語と TS の評価器が同じ判定を下す` |
| TC-FW-GUARDSQL-002 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/guard-sql-parity.integration.test.ts::グローバル・claim・1 段と 2 段の束縛・contains・implies を振っても実 DB の述語と解決済みロールが一致する` |
| TC-FW-REFUSAL-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/action-error.test.ts::表に無いイベントは状態で塞がれた拒否として写す` |
| TC-FW-PLATFORMOP-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/platform-op.test.ts::宣言に無い理由は一般の文言になり、理由の語を画面に出さない` |
| TC-FW-REFUSALCODES-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/refusal-codes-parity.test.ts::errcode と接頭辞の組が過不足なく一致する` |
| TC-FW-REFUSALCODES-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/refusal-codes-parity.test.ts::エンジンの拒否理由 → errcode の写像が過不足なく一致する` |
| TC-FW-ROLECLAIM-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/actor-roles.test.ts::条件を満たさない実行者は、束縛が成立していても含意の先の条件を満たさないロールが付かない` |
| TC-FW-ROLECLAIM-002 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/step-decision-roles.test.ts::条件を満たさない実行者は、配列から来たロールも claim・binding で立つロールも落ちる` |
| TC-FW-ROLECLAIM-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-decide-claims.test.ts::値の集合の claim: 集合に入る状態のときだけ立つ(ログインロールは立たず未ログインと同じ)` |
| TC-FW-ROLECLAIM-004 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/rls-oracle-claims.test.ts::含意の先の条件を満たさない人は、束縛が成立していても boolean の claim が真でも立たない(E2)` |
| TC-FW-ROLECLAIM-005 | unit | success | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/rls-oracle-claims.test.ts::未ログインのロールの読み取りは、ログイン中の人にも同じに効く(条件を満たさない人・行が無い人も、見られるものが減らない)` |
| TC-FW-ROLECLAIM-006 | unit | success | framework-guarantee-catalog | `framework/runtime/src/sql/__tests__/eq-subject-actor.test.ts::名指しした集約は、的ではなく実行者の行を指す(置き直しも実行者の行に当たり、実行者の行の値に載る)` |
| TC-FW-ROLECLAIM-007 | unit | success | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/insert-order.test.ts::遅延できない外部キーの参照先を先に並べ直す(循環の遅延できる辺は後ろ向きに残す)` |
| TC-FW-SCOPEWALK-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::回す側にだけある id と、表にだけある id を、両側とも名指す` |
| TC-FW-SCOPEWALK-002 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::回す id が空なら投げる(0 件の合格にしない)` |
| TC-FW-SCOPEWALK-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::宣言が無いのに、回す種類に偽の値があれば投げる(表が壊れている。範囲の中が空でも一部だけ偽でも)` |
| TC-FW-SCOPEWALK-004 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::表にだけある id(回し忘れ)だけでも投げる` |
| TC-FW-SCOPEWALK-005 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/walk-in-scope.test.ts::回す側にだけある id だけでも投げる` |
| TC-FW-RUNPLAN-001 | unit | success | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/wire.test.ts::文字列・有限数・真偽・null はそのまま運ぶ` |
| TC-FW-RUNPLAN-002 | unit | success | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-args-parity.test.ts::1 回の呼び出しに全供給元を並べても、引数の順序と JSON が旧い実装と一致する` |
| TC-FW-RUNPLAN-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/commit-outcome.test.ts::通信の失敗・想定外の失敗は、コミットの状態を欄に残した DbInfrastructureError として投げる` |
| TC-FW-RUNPLAN-004 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/commit-outcome.test.ts::再送の読み直し（同じキーで既存の結果が返る）でも outbox は unknown のまま・requestedEffects は要求の写しで「積んだ」とは言わない` |
| TC-FW-RUNPLAN-005 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-commit.test.ts::単発も保存点も、通信の失敗は DbInfrastructureError で投げ、コミットの状態が欄に残る（ポートは 1 回だけ呼ぶ）` |
| TC-FW-RUNPLAN-006 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-commit.test.ts::正当な値では、運ぶ JSON が正規化を入れる前と同じ（Date は ISO 8601・欄の undefined は鍵ごと運ばない）` |
| TC-FW-RUNPLAN-007 | unit | other | framework-guarantee-catalog | `framework/runtime/src/refusal/__tests__/classify.test.ts::拒否の SQLSTATE は分類の語に写り、本文の接頭辞の後ろから落ちた操作の ID を取る(message / details / hint のどこでもよい)` |
| TC-FW-RUNPLAN-008 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/intent.test.ts::意図の冪等キーは UUID の形のときだけ取り出し(小文字に揃える)、それ以外は使わない` |
| TC-FW-RUNPLAN-009 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/intent.test.ts::DB の失敗だけを書けたかどうかつきの一時的な失敗の値にし、それ以外の例外は null(呼び手が記録して投げ直す)` |
| TC-FW-SANITY-001 | unit | success | framework-guarantee-catalog | `framework/runtime/src/domain/engine/__tests__/validate.test.ts::整合の取れた表では問題を報告しない` |
| TC-FW-TABLE-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/engine/__tests__/machine.test.ts::表に無いイベントは unknown_event として拒否する` |
| TC-FW-TABLE-002 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/engine/__tests__/create.test.ts::表に無いロールは作成できない（deny by default）` |
| TC-FW-TABLE-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/engine/__tests__/delete.test.ts::表に無いロールは削除できない（deny by default）` |
| TC-FW-TABLE-004 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/engine/__tests__/write.test.ts::表に無いロールは編集できない（deny by default）` |
| TC-FW-SESSIONCOOKIE-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-cookie-policy.test.ts::サインインの開始とログアウトが書く cookie・消す cookie は、全部が __Host- の HttpOnly・Secure・SameSite=Lax・Path=/ で、Domain を持たず、検証子は 10 分で切れる` |
| TC-FW-SESSIONCOOKIE-002 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-cookie-policy.test.ts::同じオリジンのページから出たと確かめられない要求は、開始もログアウトも 403 で、cookie を 1 本も書かず、セッションを閉じない` |
| TC-FW-TENANTRLS-001 | integration | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/tenant-boundary-rls.integration.test.ts::親の集約の列で書いた境界は、生成した RLS で他社の行を返さない` |
| TC-FW-TENANTRLS-002 | integration | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/tenant-boundary-rls.integration.test.ts::実行者の所属を付け替えたあとは、写しが古いトークンでも元の会社の行を読めない` |
| TC-FW-TENANTRLS-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/rls-oracle-boundary.test.ts::親の列の境界は、参照列を辿った先の行の列で比べる(自分の会社の部門の予約だけが見える)` |
| TC-FW-TENANTRLS-004 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/rls-oracle-boundary.test.ts::比べる相手は実行者の行であり、セッションの写しではない(写しが古くても行に従う)` |
| TC-FW-BROWSER-001 | unit | success | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/browser-defense.test.ts::nonce は乱数 16 バイトの base64 で、既定の乱数源では要求ごとに変わる` |
| TC-FW-BROWSER-002 | unit | success | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/browser-defense.test.ts::nonce は宣言した指令の先頭にだけ入り、開発の源は開発中にしか足さない` |
| TC-FW-BROWSER-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/browser-defense.test.ts::出どころを確かめられない状態を変える要求(Origin の無い Server Action・他サイトから)は、描画に進ませず 403 で閉じる` |
| TC-FW-BROWSER-004 | unit | success | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/browser-defense.test.ts::進ませる要求には同じ nonce の CSP を要求と応答の両方に載せ、応答にキャッシュの禁止を付ける` |
| TC-FW-BROWSER-005 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/request-origin.test.ts::Sec-Fetch-Site: same-origin と、自分のホストに一致する Origin の両方が揃ったときだけ同じオリジンと認める` |
| TC-FW-BROWSER-006 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/request-origin.test.ts::状態を変える要求で出どころを確かめられなければ 403(理由は書かない)、確かめられるか状態を変えない要求なら本体へ進む` |
| TC-FW-BROWSER-007 | unit | other | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/request-origin.test.ts::ログアウトの応答は 204 で、Clear-Site-Data と no-store を付ける` |
| TC-FW-MFA-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::要求するロールの実行者は、多要素認証を済ませていなければ判断にも書き込みにも届かずに拒否される` |
| TC-FW-MFA-002 | unit | success | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::多要素認証を済ませたセッションなら、要求するロールの実行者も書ける` |
| TC-FW-MFA-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::要求の対象外のロールの操作は、済ませていなくても通る(要求するロールを持つ人でも、その操作の判断に関わらなければ掛からない)` |
| TC-FW-MFA-004 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::サインインした実行者は、済ませていなければ対象を読む前に拒否される(対象の有無を明かさない)` |
| TC-FW-MFA-005 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::内部実行(system の入口)は要求の影響を受けない` |
| TC-FW-MFA-006 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::要求を宣言しない製品(外す宣言・認証フロー仕様を持たない)では、済ませていなくても何も変わらない` |
| TC-FW-MFA-007 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/run-plan-mfa.test.ts::実行器と同じ判定を、呼び手が解いたロールで引く(要求するロールが立ち済ませていなければ拒否・済ませれば通る・要求の無い製品では何もしない)` |
| TC-FW-MFA-008 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry-mfa.test.ts::要求する製品で、多要素認証を済ませていないセッションは 403(mfa_required)で、本文を読まず・形も枠も有料の処理も呼ばれない` |
| TC-FW-MFA-009 | unit | success | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry-mfa.test.ts::多要素認証を済ませたセッションは従来どおり 認可 → 形 → 枠の消費 → 有料の処理 の順に通る` |
| TC-FW-MFA-010 | unit | other | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry-mfa.test.ts::要求しない製品(外す宣言・IdP に任せる宣言・認証フロー仕様なし = bindings.mfa が無い)では何も変わらず、セッションの解決も引かない` |
| TC-FW-SECLOG-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/security-log.test.ts::拒否の分類(権限・多要素認証・入力・状態・ガード・不変条件)ごとに、閉じた欄だけの 1 行が出る` |
| TC-FW-SECLOG-002 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/security-log.test.ts::入力値・理由文・ロール ID・指摘のフィールド名は行に載らない` |
| TC-FW-SECLOG-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/security-log.test.ts::認証の事象は、目録の重大度で、事象・実行者・結末・要求の識別子だけが出る` |
| TC-FW-SECLOG-004 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/security-log.test.ts::出どころの拒否は、事象・分類・要求の識別子だけを持つ(経路は載せない)` |
| TC-FW-LOGSINK-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/log-sink.test.ts::送り先が無ければ標準出力の口がそのまま返る(送る処理は走らない)` |
| TC-FW-LOGSINK-002 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/log-sink.test.ts::送り先が投げても write は返り、network の失敗の 1 行になる(投げた文言は載らない)` |
| TC-FW-LOGSINK-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/log-sink.test.ts::標準出力の行は先に出て、セキュリティの事象の行だけが欄を変えずに送られる` |
| TC-FW-BROWSER-008 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/route-isolation.test.ts::関門を後置した実装・関門の結果を捨てる実装・コメントに書いただけの実装・先に本文や外部に触れる実装は、閉じていないと判定する` |
| TC-FW-HTTPPARTS-001 | unit | success | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/response.test.ts::application/json; charset=utf-8 を付け、ステータスとほかのヘッダを残す` |
| TC-FW-HTTPPARTS-002 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/safe-fetch.test.ts::呼び出し側は redirect を変えられない(型に無く、実行時に渡されても "error" に決め直す)` |
| TC-FW-HTTPPARTS-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/safe-fetch.test.ts::301・302・303・307・308 の転送について行かず TypeError で失敗する(転送先に届かない)` |
| TC-FW-SAFEREDIRECT-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/redirect.test.ts::外のオリジンへ出る行き先は Location に載らず、既定の行き先に置き換わる` |
| TC-FW-SAFEREDIRECT-002 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/navigation/__tests__/navigation.test.ts::外のオリジンへ出る行き先は転送せず、既定の行き先に置き換わる(恒久の転送も同じ)` |
| TC-FW-SAFEREDIRECT-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/navigation/__tests__/navigation.test.ts::push / replace / assign は外のオリジンへ出る行き先を渡さず、既定の行き先に置き換わる` |
| TC-FW-SAFEREDIRECT-004 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/route-guard.test.ts::口が返した応答の Location が同じオリジンの相対パスでなければ、行き先の無い 500 にしてログを 1 行書く(綴りを問わない)` |
| TC-FW-SESSIONEND-001 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::終端の状態へ行く遷移がセッションを終える効果を宣言していなければ J7 が止め、宣言すれば通る(一時停止には求めない)` |
| TC-FW-SESSIONEND-002 | unit | success | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::生成する遷移の RPC は、効果を宣言したイベントでだけ、遷移と同じトランザクションの中で呼び出しを持つ` |
| TC-FW-LOGOUT-001 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::ログアウトの遷移を持つ共有クロームを被っていない要ログインの画面を H8 が止め、被っていれば通る` |
| TC-FW-SESSIONVALID-001 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::署名が有効で aal2 のアクセストークンでも、セッションが終わっていれば(getUser が落ちる)多要素認証を済ませたと答えない` |
| TC-FW-SESSIONVALID-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::製品の実装とセッションの adapter は、cookie から読んだだけの値(getSession)を使わず、署名だけを確かめるクレーム(getClaims)は許可した 3 か所だけで読む` |
| TC-FW-SESSIONALIVE-001 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-alive.test.ts::全ての表にログインセッションの生死を要求する制限ポリシーが 1 本ある(許可ポリシーの数・述語に依らない・ログイン済みのロールだけが宛先)` |
| TC-FW-SESSIONALIVE-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-alive.test.ts::生死を答える土台の関数は、持ち主の権限・空の search_path で認証基盤のセッションの表を引き、識別子が無ければ偽になる式を持つ` |
| TC-FW-SESSIONALIVE-003 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-alive.test.ts::宣言した全ての policies_migration が、その表の制限ポリシーを (select …) で包んで持つ(許可ポリシーだけの古い生成物を残さない)` |
| TC-FW-CONNPATH-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::framework/adapters の全部の adapter が閉じた表を持ち、全部の入口の全部の口が載り、どの口も生の道を返さず受け取らない。接続層に触る adapter は探りの全行が書いた番号の誤りで落ちる` |
| TC-FW-CONNPATH-002 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::照らしは生の道を名指し、表の抜け・余り・指し違い・書き方の違い・入口の抜けを赤にする(正しい形は赤にしない)` |
| TC-FW-CONNPATH-003 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::期待した誤りの番号の照らしは、別の番号で落ちる行・落ちない行・番号の無い印・印の無い行の誤り・番号のほかの誤りを全部赤にする` |
| TC-FW-CONNPATH-004 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::照らしは全部の多重定義と上限の深さまでたどり、上限で読み切れない口は表の理由つきの行が無ければ赤にする(多重定義の 1 本目・4 段目より深い所・auth.admin の作り物・行の有無と形・循環・値だけの型・解けない型・ベンダーの型・どの段の渡す any・クラスの protected の欄)` |
| TC-FW-CONNPATH-005 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::照らしは exports の全部の鍵を数え、kaninabe-source 条件の無い入口(文字列・types / default・入れ子)も型の入口を解いて照らし、解けない鍵は赤にする(差分点検 fix27 C27-1)` |
| TC-FW-CONNPATH-006 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::型引数を持つ口は、表が書いた型引数の 1 点だけでなく宣言の型(型の引数を制約の上限)でもたどり、上限を解けない条件型は読み切れない(差分点検 fix27 C27-4)` |
| TC-FW-CONNPATH-007 | unit | forbidden | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/connection-path-closed.test.ts::宣言の行(置き場#名前)は、その宣言の中の読み切れないものだけを受け、同じ名前の別の宣言・宣言の外の any・行の中の生の道・当たらない行・理由の短い行は赤にする` |
| TC-FW-SESSIONADMIN-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/session-lifecycle.test.ts::一覧は欄を絞って返し(トークンの類は通さない)、ID が UUID の形でなければ RPC を呼ばずに落とす` |
| TC-FW-PAIDENTRY-001 | unit | success | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry.test.ts::通る要求は 認可 → 形 → 枠の消費 → 有料の処理 の順に進み、処理の応答がそのまま返る` |
| TC-FW-PAIDENTRY-002 | unit | invariant | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry.test.ts::枠を使い切っていれば 429 で、有料の処理は 1 度も呼ばれない(課金の前に断る)` |
| TC-FW-PAIDENTRY-003 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry.test.ts::未ログインは 401、役を持たない人は 403 で、本文は 1 バイトも読まず・形も枠も処理も呼ばれない` |
| TC-FW-PAIDENTRY-004 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry.test.ts::壊れた JSON・UTF-8 でない本文・本文なし・形の不正は 400 で、枠は消費しない(使えない入力で枠を減らさない)` |
| TC-FW-PAIDENTRY-005 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry.test.ts::Content-Length が上限を超えていれば 413 で、本文を 1 バイトも読まず、形も枠も処理も呼ばれない` |
| TC-FW-PAIDENTRY-006 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry.test.ts::Content-Length が無い(塊で流れる)本文は、上限を超えた最初の塊で読みを打ち切り、残りの塊を引かない` |
| TC-FW-PAIDENTRY-007 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry.test.ts::Content-Length が実際より小さく偽られていても、読みながら数えて 413 にする` |
| TC-FW-PAIDENTRY-008 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-entry.test.ts::maxBodyBytes が 1 以上の整数でなければ、何も呼ばずに TypeError(上限なしで動く口にしない)` |
| TC-FW-PAIDENTRY-009 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/http/__tests__/paid-gate.test.ts::役を捨てる認可(点検 5 回目 B5-2 の probe4): 未ログインでも通り、本文を読み、枠の RPC と有料の宛先に触れる → 漏れを全部名指す` |
| TC-FW-WIREID-001 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::封じていない値(同じ形の別の値・空のオブジェクト・複製・型の断言・値でないもの)は、実行時にも識別として開けない` |
| TC-FW-WIREID-002 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::実行者 ID・ロール・認証の強さが決まった形でなければ、封じずに WireIdentityError で止める` |
| TC-FW-WIREID-003 | unit | success | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/transition-identity.test.ts::persist が受け取る識別は、command.actorId と判断に使った解決済みロールを運ぶ(認証の強さは null)` |
| TC-FW-WIREID-004 | unit | success | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/update-fields-identity.test.ts::persist が受け取る識別は、command.actorId と編集の判断に使った解決済みロールを運ぶ(認証の強さは null)` |
| TC-FW-WIREID-005 | unit | success | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/_template/update-identity.test.ts::識別のロールは全対象の解決結果の共通部分で、並びは最初の対象のもの(実行者 ID は command.actorId)` |
| TC-FW-WIREID-006 | unit | success | framework-guarantee-catalog | `framework/runtime/src/inbound/__tests__/run-inbound-identity.test.ts::署名の検証が通ったあと、apply は実行者なし・ロールなし・認証の強さなしの識別を受け取る` |
| TC-FW-WIREID-007 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::構築子を直に呼んでも・Reflect.construct でも・継承しても、開ける識別は作れない(識別の値も検査も素通りしない)` |
| TC-FW-WIREID-008 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::構築子にも prototype にも、開ける・封じる別の口が届く場所に無い(欄の名前を数えて、許す集合に固定する)` |
| TC-FW-WIREID-009 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::prototype や構築子に手を入れて挙動を変えられない(書き込みは止まるか効かず、開いた値も JSON.stringify も変わらない)` |
| TC-FW-WIREID-010 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::封じた識別が開く値は、検査した値と同じである(読むたびに答えが変わるロールでも、検査していない値は開かない)` |
| TC-FW-WIREID-011 | unit | forbidden | framework-guarantee-catalog | `framework/runtime/src/operation/__tests__/actor/wire-identity.test.ts::ロールは添字で 1 度ずつ読み(開くときは読まない)、Array.prototype の反復を書き換えても封じる値も開く値も変わらない` |
| TC-FW-EXPOSURE-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/exposure-section.test.ts::公開面の節は、別の API の拡張を外し・接続ロールの公開スキーマの設定を exposedSchema だけにし・API に読み直させる文を、この順に出す` |
| TC-FW-EXPOSURE-002 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/exposure-closed.integration.test.ts::生成した公開面の節を実 DB に当てると、接続ロールの設定は公開スキーマだけになり、別の API の拡張は消え、API は公開スキーマ以外の指定を拒む` |
| TC-FW-EXPOSURE-003 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/exposure-probe.integration.test.ts::閉じた状態は 0、公開スキーマ以外が手で開けられると 1(public)、GraphQL が答えると 1、公開の鍵でない鍵は 2 で、生成した節を当てると 0 に戻る` |
| TC-FW-EXPOSURE-004 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/exposure-probe-verdict.test.ts::どの返事の組み合わせでも、0 は 3 つが全部「読めて一致」のときだけ` |
| TC-FW-EQMANUAL-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::realized_by が遷移の RPC に結んだ runner: manual の遷移は、同じ RPC を共用する計画で走る操作と同じ集約の目録に、判定だけの操作として入る(組み合わせの数は計画で走るときと同じ)` |
| TC-FW-EQMANUAL-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::手書きの理由が同一トランザクションの副作用でも、realized_by が結んだ遷移の RPC で判定の計画は副作用の段を通さず組まれて目録に入る(ジョブカタログが読めないときは名指しを確かめられず、比べない)` |
| TC-FW-EQMANUAL-003 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::外の API の失敗を契約にする操作と、計画だけでは足りない印を持つ操作も、段が通れば目録に入る(入れる条件は導出できるかではなく段である)` |
| TC-FW-EQMANUAL-004 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::呼ぶ RPC が宣言されていない・RPC が規約に乗らず判定まで組めない手書きの操作は、目録に入らず、止まった段と理由つきで除外の一覧に載る` |
| TC-FW-EQMANUAL-005 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-generated.test.ts::判定だけの操作の計画は、実行計画・Server Action・Composition Root・生成の単体テスト・入力の形のどれにも載らない` |
| TC-FW-EQMANUAL-006 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-generated.test.ts::設計図(eq-worlds.ts)の eqDecisionPlans は判定だけの操作の全部を持ち、アダプタが渡す計画の鍵は world の操作と過不足なく一致する(鍵は重ならない)` |
| TC-FW-EQMANUAL-007 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::判定だけの操作の拒否の返し方は RPC の宣言から決まる(生成物の本文は named・手書きの本文は unnamed・複合は none)` |
| TC-FW-EQMANUAL-008 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::比べられる操作が全部 runner: manual の集約も目録の行と生成テストを持つ(結べない手書きの作成は比べない)` |
| TC-FW-EQMANUAL-009 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::判定だけの操作のテスト名はそれと分かり、作成の送り直しは出さず、番号は操作 ID 順の 1 本の並びで決まる` |
| TC-FW-EQMANUAL-010 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::手書きの操作は全部、判定だけを比べる側か除外の一覧のどちらか 1 つにだけ載る` |
| TC-FW-EQMANUAL-011 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::比べる操作は「判定だけ比べる」と比べる RPC、宣言が無い操作は理由、world を組めない集約の操作は T11 を指す` |
| TC-FW-EQMANUAL-012 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-compared.test.ts::data_table のモデルが読めないときは、手書きの操作の欄が決められない旨と理由を言い、理由の無い「比べない」は 1 行も出ない(どの欄も 4 つの文のどれか)` |
| TC-FW-EQMANUAL-013 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::realized_by が結ばない手書きの操作は、命名規約の RPC があっても比べず、宣言が無いと言う(設計図にも生成テストにも出ない)` |
| TC-FW-EQMANUAL-014 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::realized_by が遷移の RPC に結んだ操作は、その名指された RPC で比べる(命名規約と別の名前でも)` |
| TC-FW-EQMANUAL-015 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::realized_by が専用の複合 RPC に結んだ操作は、命名規約の遷移 RPC に戻らず、比べないと言う(返却の専用 RPC の形)` |
| TC-FW-EQMANUAL-016 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::同じイベントに別々の RPC が名指されたら、どれも選ばず比べない(同じ RPC を 2 つの効果が名指すのは 1 つに数える)` |
| TC-FW-EQMANUAL-017 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::設計図の計画の RPC は宣言が結ぶ RPC と同じで、欄は比べる RPC か理由を言い、手書きの操作は全部ちょうど 1 つの側に載る` |
| TC-FW-EQMANUAL-018 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::realized_by が別の集約の表に宣言された遷移の RPC に結んだ操作は、その RPC で比べず、操作の集約の表の RPC ではないと言う(名前が規約でも)` |
| TC-FW-EQMANUAL-019 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::読めない行(realized_by の形が違う・realized_by に文字列でない名指しがある・id が不正・行がマッピングでない・jobs がリストでない)があるとき、読めた名指しが 1 つでも、比べず「確かめられない」と言う(生成の一覧にもハンドブックの欄にも)` |
| TC-FW-EQMANUAL-020 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/manual-decision-binding.test.ts::id が重複して落ちた行(先の行が残る)も、読めない行として数え、残った名指しだけでは比べない` |
| TC-FW-FKCYCLE-001 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/insert-cycle.test.ts::遅延できない外部キーで互いを指す 2 行は 1 つの束になり、遅延できる辺は束を割らず辺にも数えない` |
| TC-FW-FKCYCLE-002 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/insert-cycle.test.ts::3 行の循環は 1 つの束・自分自身への参照は 1 行の束・循環に関わらない行は 1 行ずつ元の順で束に巻き込まれない` |
| TC-FW-FKCYCLE-003 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/insert-cycle.test.ts::循環の 2 行は 1 つの文(データを変更する CTE)で、値はすべて束縛変数であり文字列に埋め込まれない` |
| TC-FW-FKCYCLE-004 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/fk-cycle-world.integration.test.ts::2 つの外部キーが遅延できない(普通の)ままで、循環の 2 行が 1 つの文で入る。2 つの文に分けると同じ 2 行は落ちる` |
| TC-FW-FKCYCLE-005 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/fk-cycle-world.integration.test.ts::コミット時に効く制約トリガ(不変条件)は、1 つの文で入れた循環の world にも効いて、悪い world はコミットで落ちる` |
| TC-FW-FKCYCLE-006 | integration | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/fk-cycle-world.integration.test.ts::遅延できる外部キーの辺は順序に数えず、world を入れる入口が遅延を効かせるので、後から入る行を指す行が先に入ってもコミットで揃う` |
| TC-FW-FKCYCLE-007 | unit | other | framework-guarantee-catalog | `framework/runtime/src/domain/__tests__/insert-cycle.test.ts::RLS の world の作り手も一致の証明の world の作り手も、begin・遅延・循環の 1 文・commit の順に同じ入口で流す` |
| TC-FW-GENFIX-001 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::6 題材を 1 回の生成にかけた後、同じ木への鮮度の確認で違う file が 1 つも無い` |
| TC-FW-GENFIX-002 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::表の等価テストの印を足した題材は、1 回の生成で印の中も本文の「テストケース」の表も揃い、鮮度の確認に違う file が無い` |
| TC-FW-GENFIX-003 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::印の中の行が古い(題材の変更の前に生成したまま)題材は、1 回の生成で行も表も今の題名になり、鮮度の確認に違う file が無い` |
| TC-FW-GENFIX-004 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::仕様のフロントマターを 1 度だけ書き換える実行は 2 回で止まり、書き換え続ける実行は 3 回で止まって、動いているファイルを名指す` |
| TC-FW-GENFIX-005 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::繰り返すのは仕様の根の下のフロントマターが変わったときだけ(表・操作・ユースケースの仕様を問わない)で、本文の生成ブロックの変更と根の外の変更は繰り返さない` |
| TC-FW-GENFIX-006 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint-cli.test.ts::書き込みの 1 回の後に --check は終了コード 0 で木を変えず、下流だけが古い木では --check は書かずに終了コード 1 でそのファイルを名指す` |
| TC-FW-GENFIX-007 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::終了コードが 0 でない回があれば、そこで繰り返しは止まり、その回の出力とその終了コードが報告される(後の回は走らない)` |
| TC-FW-GENFIX-008 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::回が出力してから例外を投げても、その回の出力は報告され、例外はそのまま出る` |
| TC-FW-GENFIX-009 | unit | other | framework-guarantee-catalog | `legacy/spec-tools/__tests__/guarantees/generate-fixpoint.test.ts::鮮度の確認が走らなかった(モデルが組めない・依存の停止・書き込みの拒否)結果は、違う file が無いことを意味しない` |
<!-- /AUTO-GENERATED:guarantee-body -->
