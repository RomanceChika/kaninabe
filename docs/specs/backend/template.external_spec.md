---
doc_type: external_spec
scope: backend
id: external-catalog                 # 固定。1 プロジェクト 1 カタログなので導出元が無い

vocabulary:                          # 相手の名前の語彙(このアプリの事情。検査器は分岐しない)
  service:
    - id: "{service ID}"              # 例: discord / anthropic / notion / line
      label: "{表示名}"
      adapter_root: "app/src/infrastructure/{service}"   # この service のアダプタが住むディレクトリ(X1 の閉世界の単位)
      # sdk_packages: ["{SDK のパッケージ名}"]   # この service の SDK(包みの名前か `@scope/*`)。値で import できるのは adapter_root の下と client_ui だけ(X1 (d) と ESLint の層の境界)
      # client_ui:                               # SDK の UI 部品を値で引いてよい、自サイトの口とだけ話すクライアントの部品(任意)
      #   - file: "app/src/app/{...}/_components/{file}.tsx"
      #     packages: ["{sdk_packages に当たる包みの名前}"]

integrations:                        # 外部連携の全数
  - id: "{連携 ID}"                   # スネークケース・一意
    service: "{vocabulary.service の id}"
    direction: outbound              # outbound(こちらから呼ぶ) | inbound(向こうから届く)
    effect: read                     # read | write。write なら idempotency が必須
    port: "{業務側の IF 名}"          # 例: DeliveryPort。X1 がアダプタのファイル内に実在を見る
    adapter: "app/src/infrastructure/{service}/{file}.ts"   # X1 が実在を見る
    config: ["{config カタログの id}"]  # 1 つ以上。X2 が実在と requirement の食い違いを見る
    degrade: not_configured          # refuse | not_configured | fallback
    degrade_summary: "{鍵が無いときの挙動}"   # not_configured | fallback は必須
    timeout_ms: 5000                 # direction: outbound は必須(正の整数)
    retry: none                      # none | job | inline
    # retry_max: 3                    # retry: inline のときだけ必須(正の整数)
    # idempotency: "{冪等キーの作り方}" # effect: write のときだけ必須
    sends:                           # 外へ出す情報。実在するフィールドに接地できないものは text にだけ書く
      fields: ["{entity}.{field}"]    # entity_spec に実在するフィールドへの参照(X3 が見る)
      text: "{散文での補足。fields で言い切れない内容、または fields の代わり}"
      neutralize: [control_chars]     # 送る自由文を通す無害化の部品(discord_mentions / control_chars / length:N)。送る行(outbound)は必須(X7 がアダプタの呼び出しを見る)
      # neutralize_none: "{無害化する自由文を送らない理由}"   # neutralize の代わり。利用者が書ける文字列の欄を送る行には書けない
    # endpoints: ["/api/{...}"]       # この連携を使う手書きの口(Route Handler)の URL。direction: outbound の行だけが持てる(任意)。実装の木に口が要る(J2)
    # spend: paid                     # 呼び出しごとに費用のかかる連携(endpoints を持つ送信の行だけ)。書くなら abuse・meter・authz が要る(R5-7)
    # meter: "{枠を消費する RPC}"      # data_table の kind: rpc の関数。本文が authz の役を DB の行で確かめ、消費を 1 文で原子的に行う(X8)
    # authz: { kind: role, role: "{実行者の行の条件(claim)を持つグローバルロール}" }   # public は書けない(R5-7)
    # abuse:                          # 有料の口の濫用の歯止めの宣言(値は生成物 PAID_ENTRIES になり、口が共通の入口へ渡す)
    #   max_body_bytes: { "/api/{...}": 262144 }   # endpoints の全部に必須(口ごとの本文の上限。バイト)
    #   quota: { source: "{config の id}", per: 1 day, key: actor }   # source の代わりに max: n も書ける
    summary: "{何をする連携かを 1 行で}"
  # --- 同期の外部書き込み(invocation: user_sync。利用者の操作の中で外部に物を作り、結果を同じ応答で返す) ---
  # 下の軸は全部必須。省略(= outbox)なら上の行の形のまま。操作側は action_spec の `external: {連携 ID}`、
  # 掃除の job_spec の行 2 本は製品が書く(予約の行を取る処理・外部の呼び出し・掃除の本体は生成物)
  # - id: "{連携 ID}"
  #   service: "{vocabulary.service の id}"
  #   direction: outbound
  #   effect: write
  #   invocation: user_sync            # outbox(既定) | user_sync
  #   port: "{issue の IF 名}"          # 例: RoomPassIssuer。その操作の生成された実行からだけ呼ばれる
  #   reconcile_port: "{find / revoke の IF 名}"   # 例: RoomPassReconciler。掃除の配線と遅れた確定の取り消しからだけ呼ばれる。どちらの方式でも必須
  #   adapter: "app/src/infrastructure/{service}/{file}.ts"   # port と reconcile_port の両方を実装する(X1)
  #   config: ["{config カタログの id}"]
  #   degrade: refuse
  #   timeout_ms: 4000
  #   retry: none                      # user_sync は none 固定(再試行は利用者の再操作)
  #   idempotency: "{冪等キーの作り方 または 目印の載せ方}"
  #   idempotency_source: external_key # external_key(外部が冪等キーを受ける) | reconcile(受けない。目印で突き合わせる)
  #   reservation:                     # 予約の行(ドメインの entity)。confirm / fail / expire / recover は by: [system]・from: pending だけ
  #     entity: "{予約の entity}"       # 業務キーの uniqueness(where は pending と confirmed に絞る)が二重を止める(X9)
  #     owner_field: "{entity}.{欄}"    # 作成のとき実行者の欄から入る
  #     pending: "{state 名}"
  #     confirm: "{machine}.{event}"
  #     fail: "{machine}.{event}"
  #     expire: "{machine}.{event}"
  #     recover: "{machine}.{event}"
  #     reconcile_field: "{entity}.{欄}"   # 回収の期限。reconcile_after_ms から入る
  #     checked_field: "{entity}.{欄}"     # 不在が確かめられた時刻(system だけが書く)
  #     released_field: "{entity}.{欄}"    # 外部の物の片づけが済んだ時刻(生成された external の段と掃除だけが書く)
  #     inflight_field: "{entity}.{欄}"    # 呼び出しの世代と同時 1 つの鍵。最初の呼び出しは作成の書き込み自体が now + B で入れる(inflight_after_ms は無い)。呼び直しは take_generation(生成された external の段だけが書く)
  #     expires_field: "{entity}.{欄}"     # 期限切れの期限。expires_after_ms から入る
  #     result_fields: ["{entity}.{結果の欄}"]   # 確定が書く結果の列(system 専用 writes)
  #     reconcile_after_ms: 120000     # > timeout_ms + request_budget_ms、かつ > B + S + W(下の contract)
  #     expires_after_ms: 300000       # > reconcile_after_ms + cleanup.interval_ms
  #     request_budget_ms: 30000       # 実行基盤が 1 回のリクエストに許す最長の時間(検証器の外の宣言。ハンドブックに値が出る)
  #   cleanup:
  #     reconcile_job: "{job_spec の行の id}"   # fires: {recover}・due_from: {entity}.{reconcile_field}
  #     expire_job: "{job_spec の行の id}"      # fires: {expire}・due_from: {entity}.{expires_field}
  #     interval_ms: 60000
  #   contract:                        # 外部の実際の約束。宣言できない外部は user_sync を使えない
  #     receive_ms: 5000               # 呼び出しの開始から外部が受け取るまでの最長(S = receive_ms + settle_ms)
  #     settle_ms: 10000               # 受け取ってから反映か取りやめまでの最長
  #     key_ttl_ms: 86400000           # external_key だけ・必須。> expires_after_ms
  #     # list_visibility_ms: 30000    # reconcile だけ・必須。作られた物が一覧に見えるまでの最長(W)
  #   sends:
  #     fields: ["{entity}.{field}"]
  #     neutralize: [control_chars]
  #   summary: "{何を発行する連携かを 1 行で}"
  #   # reconcile の variant は idempotency_source: reconcile にして、key_ttl_ms の代わりに list_visibility_ms を書く。
  #   # アダプタは予約の行の id を外部の物の目印(名前・メタデータ・注記)に載せる。目印を載せられない外部は user_sync を使えない
  # --- 受け取る側(direction: inbound)。下の軸は全部必須で、timeout_ms は書けない ---
  # - id: "{連携 ID}"
  #   service: "{vocabulary.service の id}"
  #   direction: inbound
  #   effect: write
  #   port: "{受信アダプタの IF 名}"    # 例: PaymentNoticeReceiver。配線は create{この名前}() を呼ぶ
  #   adapter: "app/src/infrastructure/{service}/{file}.ts"
  #   config: ["{署名の鍵の config id}"]
  #   degrade: refuse                 # signature が none でなければ refuse(鍵が無ければ口を閉じる)
  #   retry: none
  #   idempotency: "{外部イベント ID を event_id_table の一意制約に載せる}"
  #   signature: hmac_sha256          # hmac_sha256 | provider_sdk | none
  #   signature_key: "{config の id}"  # 鍵は位置ではなく名前で指す(none のときは書かない)
  #   # signature_reason: "{なぜ署名が要らないか}"   # signature: none のときだけ必須
  #   event_id_table: "table-{表}"     # 単一列の一意索引をちょうど 1 本持つ data_table(X5)
  #   emits: "{machine}.{event}"      # by に system を含み、from がちょうど 1 つでガードが無い遷移
  #   migration: "{14 桁}_inbound_{連携 ID}.sql"   # 記録と遷移を 1 tx で起こす RPC の生成先
  #   on_conflict: retry              # retry(5xx で再送させる) | ack(2xx で閉じる)。既定は無い
  #   # max_body_bytes: 65536         # 受け取る本文の上限(任意。省略は 65536。緩めるのは宣言だけ)
  #   sends:
  #     text: "受信のみ。外へ出す情報は無い"
  #   summary: "{何を受け取る口かを 1 行で}"

test_cases: []                       # 任意。書けば X4 が @tc と突合する(他カタログと同じ形)
  # needs: [job-catalog]   # 任意。入口のあとに別のカタログの実装も走らせる test case だけが書く（job-catalog | notification-catalog | auth-flow | external-catalog。書き方は action-spec-writing.md §needs）
---

<!--
記入ガイド

- プレースホルダ("{...}")は実値に置き換え、引用符は不要になったら外す。
- **ここに書かないもの**(書くと正が割れる):
    アダプタの実装(SDK 呼び出し・認証・レスポンス変換)  → アダプタ本体(TypeScript)が正
    値そのもの(URL・トークン・キー)                    → config_spec の領分(値は書かない)
    相手の本文の形(JSON のキー・イベント ID の在りか)  → アダプタ(port の実装)が正
- **`direction: inbound`(受け取る側)は受け取る側の軸が全部必須**である(`signature` +
  `signature_key` / `event_id_table` / `emits` / `migration` / `on_conflict`)。揃って初めて
  受信口を生成できるので、部分的には書けない。行を 1 本足すと
  `app/src/app/api/inbound/{連携}/route.ts` と `app/src/composition/inbound/{連携}.ts` と
  `supabase/migrations/{migration}`(**記録と遷移を 1 トランザクションで起こす RPC**)が
  **生成される** —— 手で書くのは本文を読むアダプタだけである
  (external-spec-writing.md §受け取る側の軸)。
- **`emits` に `action_spec` は要らない。** `by` が system だけのイベントは Server Action の
  入口を持たないためである(actions/README.md)。
- `timeout_ms` は `direction: outbound` の行に必須(X0)。**実装にタイムアウトが無いアダプタは
  実装へ足す**(宣言と実装の食い違いを作らない)。
- `degrade: not_configured | fallback` の行は `degrade_summary` と `config`(1 つ以上)が必須。
  `refuse` は `config`(1 つ以上)が必須(X0)。挙げた `config` の `requirement` は degrade と
  食い違ってはならない(X2。`refuse` なら `required`、`not_configured` / `fallback` なら
  `optional_degrades` か `production_only`)。
- `endpoints` は、ブラウザから叩かれてサーバーの側でこの連携を呼ぶ**手書きの口**(AI の応答の
  逐次配信など)の URL を並べる(`direction: outbound` の行だけ・任意)。**実装の木の HTTP の入口は、
  ジョブの endpoint・受信口・認証の callback・ここの endpoints のどれかに宣言されていなければ
  ならない**(J2 の閉世界)ので、手書きの口から連携を使うなら書く。受信口は生成物で URL が
  `/api/inbound/{連携 ID}` に決まっているので、`direction: inbound` の行は持てない。
- `spend: paid` は、ブラウザから叩かれる口(`endpoints`)が費用のかかる連携を呼ぶときに書く。書いたら
  `abuse`(口ごとの `max_body_bytes` と回数の枠 `quota`)・`meter`(枠を消費する RPC)・`authz`(口を使える役)が要る(R5-7)。
  値は生成物(`PAID_ENTRIES`)になり、**口は共通の入口 `runPaidEntry`(`@kaninabe/runtime/http/paid-entry`)で包んでそこから読む**。
  本文を読む前に上限で落とし・課金の前に枠を消費することは入口が持ち、口が入口を使っていること・有料の処理が
  `handler` の中だけにあること・`meter` の RPC が役を DB の行で確かめて原子的に消費することは X8 が見る。受信の行・
  `endpoints` の無い行には書けない(R5-8)。
- `effect: write` の行は `idempotency` が必須(X0)。
- **`invocation: user_sync`**(同期の外部書き込み)は 5 つの条件がひと組で必須(`reservation` / `cleanup` / `contract` / `reconcile_port` / `retry: none` / `idempotency_source` が `external_key` か `reconcile`)。X0・X9 が見る。条件と不等式の正は external-spec-writing.md §同期の書き込み。`outbox`(既定)に戻せば従来の形。
- 送る行(`direction: outbound`)は `sends.neutralize`(部品の宣言)か `sends.neutralize_none`(理由)を必ず書く。宣言した部品をアダプタが `@kaninabe/runtime/neutralize` から呼ぶ(X7)。
- `sends.fields` は `{entity}.{field}` の形で entity_spec に実在するフィールドを指す(X3)。
  生成した文面・要約など実在するフィールドに接地できない情報は `sends.text` に書く。
- `vocabulary.service` の `adapter_root` 配下のディレクトリ(`app/src/infrastructure/` 直下)は、
  集約名(entity_spec の entity / state machine 名)・`supabase`・`jobs`・語彙の `adapter_root`
  のいずれかに分類できなければならない(X1)。アダプタを増やしたら、まずここに `service` を足す。
- 書き方の正: docs/rules/process/backend/specification/standards/external-spec-writing.md
-->

# 外部連携カタログ — 外の誰と何をやり取りするか

{手書き散文は標識(否定・線引き)のみ。}

<!-- AUTO-GENERATED:external-body -->
（この見本では空のまま。実ファイルでは npm run generate が宣言の展開を差し込む）
<!-- /AUTO-GENERATED:external-body -->
