---
doc_type: decision
scope: common
id: ADR-0024
status: accepted
targets: [spec_dsl, verification]
date: 2026-12-05
norms: [PRIN-0001, PRIN-0006, PRIN-0007, PRIN-0008, PRIN-0009, PRIN-0010, ADR-0003]
---

# ADR-0024: system だけが起こす作成を、遷移と同じ発火元の宣言で起こす — `{entity}.create` を `runs` と `scans` の値域に入れる

## Status

accepted (2026-12-05)

設計の PR の merge が採択である。review が収束しないうちは merge しない([development-flow.md](../../process/common/development-flow.md)「設計の PR を先に分ける場合」)。

---

## Context

### 背景

`access_spec` の `creates` に `by: system` の規則だけを持つ作成(以下、system の作成)は、「誰の指示で、どの入口から起きるか」を宣言する口を持たない。system だけが起こす**遷移**には口が 3 つある —— `scans`(発火元は job の `fires` か auth の `sign_in[].runs`。J2 が 1 行にちょうど 1 つを見る)、受信の `emits`、理由つきの `unscanned`。予約 ID `{entity}.create` はそのどれにも入れない。

穴は 2 種類あり、性質が違う。

**検査の穴(書いたのに何も言われない)。**

- A4 は人間ロールの作成だけを見る(`lib/trace/verifiers/a4-handler-coverage.ts`)。A10 の母集合は `listSystemEvents`(遷移だけ。`a10-system-scan-coverage.ts` の `systemScanRun`)。そのため、入口の無い system の作成はどの検査の母集合にも入らず、`creates: - by: system` と書くだけで黙って通る。
- R2 は、system の作成が役の根拠の欄を書く経路を、入力に無い欄についても作る(`lib/risk/verifiers/r2-sites.ts` の `createSites` の `create_system`。役を立てる初期値は `create_initial` が別に見る)。ただし `create_system` は `auto` の欄と `supplied_by: db` の欄を除く。そのため、役の根拠が `auto` の欄(行の id を実行者の識別に結ぶ形)だけのとき、その行を作る system の作成について R2 は何も見ない。

**表現の穴(書きたいのに書けない)。**

- R2 が system の作成について認める入口は、受信の `event_id_table` の表だけである(`r2-trace.ts` の `tracedCreator`)。サインインの決定表の `runs` で作成を起こす形は書けない。`runs` の値は state_spec のイベントに限られる(`lib/auth/verifiers/h1-branch-totality.ts` の `checkRuns` が `findEvent` で引く)。
- Server Action を落とす判定 `isSystemOnlyOperation`(`lib/usecase/operation-plan-marks.ts`)は遷移だけを見る。作成について false を返す理由として「規則が 1 本も無い形と system だけの形が同じ宣言になりうる」と書いてあるが、`creates` が空であることと、空でなく全部 system であることはモデルの上で区別できる。そのため、system の作成に action_spec を置くと、生成器(`code-operation-app.ts`)と期待ファイルの木(`code-structure-expectations.ts`)が、どの実行者も通れない Server Action を作り、期待する。
- action_spec を置かなければ、その作成は実装の範囲(`product.md` の `implemented`)に書ける id を持たない。持ち主の一覧(`lib/scope/owners.ts`)に載るのは action の id と `scans` のイベントだけである(P13)。
- A7 は内部実行のロールを義務から外す(`lib/trace/required-roles.ts`)。そのため、system が許されている操作の `by_role: system` の成功ケースを「許されたロールではない」として落とす(`a7-semantic-coverage.ts`)。これは作成に限らず、system だけの遷移に action_spec を置いたときも同じである。

product から届いた実例は、サインインの帰り道で、行の無い人の行を内部実行が作る形だった。上の全部に同時に当たる。

### 前提条件

- 第一級の形を既に持つ system の作成は 2 つある。受信の `event_id_table`(題材 stores の入金通知の表)と、写しの集約(`mirror: true`)を遷移の `effects[].snapshot` が作る形(ADR-0008)である。
- auth_spec の主語の軸は `absent`(行が無いことを表す値)を持つ。R2 は、決定表の行が主語の軸だけで決まるとき、その行の `runs` を「追えた」に数えない(`tracedSources`)。サインインしただけで役が立つ形は、本人が自分に役を与える形だからである。
- 予約 ID の綴りは `create` に決め打ちである(action-spec-writing.md の予約 ID の節)。operation の閉世界(A11)は `{aggregate}/{event}.ts` を `{aggregate}.{event}` に写す。期待ファイルの主 export 名も、予約 ID から機械的に決まる(`code-structure-expectations.ts`)。

### トリアージの記録

[dsl-extension-triage.md](../../process/common/specification/playbooks/dsl-extension-triage.md) の手順 0〜4 を通した。

- **手順 0(1 行)**: auth_spec の `sign_in[].runs` と actions の README の `scans[].event` に `{entity}.create` を書きたいが、値域が state_spec のイベントだけである。あわせて、手順 0 の注意に当たる部分(入口の無い system の作成が黙って通る)は表現力ではなく**検査の穴**なので、手順 3 の対象から外し、検査の追加として同じ決定に入れる(下の D3)。
- **手順 1(迂回パターン集)**: P-1〜P-12 に当たるものは無い。P-2(`by: [system]` の遷移に割る)は、作成が遷移ではないので乗らない。別の集約の遷移を起こす手書きの走査の中で作成を行う形(過去に採られた迂回)は、作成がどの宣言にも現れず、迂回の限界の「意図がどこにも残らない」に当たる。
- **手順 2(別の見方)**:
  - **運用**: はい。作成を人の操作(行の無い本人が押す作成。認証済みの既定ロールの `creates` と、役の根拠の欄を名指す `self_assign`)に切り出せる。ただし、作成を許す外の事実(決定表の主語以外の軸。在籍の確認など)は `creates[].when` に書けないので、条件が宣言から消える。迂回の限界に当たるので採らない。
  - **セキュリティ(不在による安全)**: いいえ。行を持たずに済む形にはならない(行が役の根拠そのものである)。
  - **キャッシュ・告知の安定性**: 当たらない。
- **手順 3(2 実例)**: 「system の作成には宣言された入口が要る」という要求は、独立した 2 つの形で既にある(受信の `event_id_table` と写しの snapshot)。どちらもこの木の中で第一級の口を持つ。サインインの決定表が作成を起こす形は、product の 1 実例だけである。それでも起票するのは、手順 3 の例外(権限は実装とテストに固着してから直すと全面改修になる)に当たるからである。R2 は役の根拠の欄を誰が書くかの検査で、入口を宣言できないまま product が実装すると、手書きの入口が権限の経路として固まる。2 つ目の実例が現れたら、記法を再点検する。
- **手順 4**:
  1. 設計スケッチ: 下の Decision。新しい key は足さず、既存の key の値域を広げる。
  2. 決定可能性: 影響しない。`runs` と `scans` の値は有限の id の集合のままで、検査は id の実在と規則の照合だけである。
  3. 検査: H1・A10・J2・R2・A7(すべて error)。
  4. 迂回検討済み: 上のとおり該当なし。代替案は Alternatives Considered。
- **起票の置き場**: playbook の手順 4 は `BACKLOG.md` またはストレステストの表を起票先に挙げているが、この木にどちらも無い。この木では、DSL の拡張は文書だけの設計の PR を先に出し、その PR に拡張の検討の結果を書く([development-flow.md](../../process/common/development-flow.md)「設計の PR を先に分ける場合」)。この ADR が起票である。playbook の参照はこの PR では直さない。この木に無いものを指す参照は [known-gaps.md](../../../known-gaps.md) の 12(`NOTES.md` / `BACKLOG` への参照を含む)として既に挙がっており、そこが「1 項ずつ別の変更で閉じる」としているためである。新しい項は足さない。

---

## Decision

### 決定内容

**D1 値域を広げる。新しい key は足さない。** `{entity}.create` を、auth_spec の `sign_in[].runs` と actions の README の `scans[].event` に書けるようにする。条件は、その entity の `creates` に、内部実行のロール(role_spec の `kind: system`)の規則があることである。主語の集約の作成は、**主語の軸の値が `absent` の行の `runs` にだけ**書ける(行がある人について行を作る形を宣言させない)。job の `fires` と受信の `emits` は遷移のままにする(作成を起こす実例が無い。受信の作成は既に `event_id_table` が持つ)。

記法の例(題材は図書館。利用者の行が無く、窓口の手続きを済ませた人の行を、サインインが作る):

```yaml
# docs/specs/domain/patron/access.md
creates:
  - by: system                     # サインインの帰り道だけが行を作る

# docs/specs/backend/auth.md
sign_in:
  - id: no_patron_after_desk
    card: none                     # 主語の軸 = absent
    desk: done                     # 主語以外の軸の条件(R2 はこれがある行だけを追える)
    runs: [patron.create]
    lands: catalog

# docs/specs/backend/actions/README.md
scans:
  - event: patron.create
    implementation: app/src/operation/patron/create.ts
    test_cases:
      - id: TC-PATRON-CREATE-001
        type: integration
        covers: [success]
        spec_ids: [patron.create]
        implementation: app/src/composition/__tests__/patron/create.test.ts::窓口の手続きを済ませた人の行がサインインで作られる
```

`handles: patron.create` の action_spec は、その作成を実行計画に載せたいときだけ書く(遷移と同じ扱い)。

**D2 遷移と同じ規則を当てる。** `scans` の作成の行にも、発火元(job の `fires` か auth の `runs`)がちょうど 1 つ要る(J2)。R2 は、`runs` で作成を起こす決定表の行のうち、主語以外の軸の条件を持つ行だけを「追えた」に数える。

**D3 A10 の母集合に system の作成を足す(検査の穴を閉じる)。** 母集合は「`by` に system を含む遷移」に「内部実行のロールの規則を持つ作成」を足したものである。作成の充足は、`scans`・`unscanned`(理由つき)・その entity を表に持つ受信の `event_id_table`・その entity を写す遷移の `effects[].snapshot` のどれかである。掃除漏れの警告(`scans` / `unscanned` に書いた id が system の操作でない・実在しない)も、作成の id を既知の集合に入れて見る。

**D4 R2 が作成の入口を読む。変える点は 2 つだけである。** (1) `tracedCreator` は、受信の `event_id_table` に加えて、`runs` に `{entity}.create` を持つ決定表の行(主語以外の軸の条件つき)を入口として数える。(2) `create_system` は、役の根拠である `auto` の欄も経路に数える(行の id が実行者の識別に結ばれる形では、行を作ることが役を立てることだからである。根拠でない `auto` の欄は、今までどおり経路にならない)。変えない点: 入力に無い欄を数えること(既にそうである)、役を立てる初期値を `create_initial` が見ること(同じ欄を二重に数えない)、`supplied_by: db` の欄を除くこと(値を決めるのは DB で、書き手ではない)。写しの集約を作る snapshot は R2 の入口に足さない(範囲外)。

**D5 Server Action を落とす判定を作成に広げる。** `isSystemOnlyOperation` は、作成について「`creates` が空でなく、規則がすべて内部実行のロール」なら true を返す。生成器はその作成の Server Action を書かず、期待ファイルの木も期待しない。Composition Root は、action_spec があれば従来どおり作る(走査の実装から呼ぶ配線)。

**D6 A7 は system の成功ケースを過剰としない。** 内部実行のロールが許されている操作(遷移の `by`・`creates` / `writes` / `deletes` の `by` に居る)では、`by_role: system` の `success` のケースを「許されたロールではない」として落とさない。system を義務にしないことは変えない(action-spec-writing.md の `by_role` の節)。遷移にも同じく効く。

**D7 名前は予約 ID に決め打ちである。** 作成の置き場と名前は `create` だけで、別名(`register` など)は A11 の閉世界の外になる。主 export 名も予約 ID から決まる: operation は `create{Entity}`、Composition Root は `createCreate{Entity}`(Server Action の `create{Entity}Action` は、D5 の作成では生成されない)。実装の PR で、この決め打ちを action-spec-writing.md の予約 ID の節に書く。

### 各検査と生成物への効き

| 検査・生成物 | いま | この決定のあと |
|---|---|---|
| H1(`runs`) | state_spec のイベントで、`by` に system | それに加えて、内部実行の規則を持つ `{entity}.create`。主語の集約の作成は主語が `absent` の行だけ |
| J2(`scans` の発火元) | 遷移の `scans` の行ごとに発火元がちょうど 1 つ | 作成の `scans` の行にも同じ規則を当てる(`runs` の集合を読むだけで、形は変わらない) |
| A10 | `by` に system を含む遷移 | それに加えて内部実行の規則を持つ作成。充足は D3 の 4 つ |
| R2 | 作成の入口は受信の `event_id_table` だけ。`create_system` は入力に無い欄も数えるが、`auto` の欄と `supplied_by: db` の欄を除く | `runs` の作成を入口に数える(主語以外の軸つき)。役の根拠である `auto` の欄も数える。`supplied_by: db` の除外と `create_initial` は変えない |
| A7 | `by_role: system` を過剰として落とす | system が許されている操作では落とさない(義務にはしない) |
| A15 | 計画が導出できる操作は `runner` を書けない | 変えない。作成の計画は、action_spec があるときだけ導出の対象になる |
| P13 | 持ち主は action の id と `scans` のイベント | 変えない。作成の `scans` の行が持ち主になり、action_spec の無い system の作成を実装の範囲に書ける |
| A11 | `{aggregate}/{event}.ts` は全イベントと予約 ID に対応 | 変えない |
| Server Action の生成と期待 | system だけの遷移を落とす | D5 の作成も落とす |
| 期待ファイルの木の operation | `runner: manual` の操作と `scans` のイベント | 変えない(作成の `scans` の行が operation の期待を生む) |

### 既存の product への効き

- 入口の無い system の作成は、新しく A10 の error になる。直し方は 3 つのどれかである: 発火元(auth の `runs`)と `scans` の行を書く、受信の `event_id_table` か写しの snapshot で作られることを確かめる、まだ実装しないなら `unscanned` に理由を書く。
- 役の根拠が `auto` の欄である行を内部実行が作る product は、その作成が新しく R2 の経路に数えられる(D4 の (2))。入口が追えなければ新しく R2 の error になる。写しの集約(`mirror: true`)がそういう欄を持つ場合も同じで、snapshot は入口に数えないので error になる。直し方は、追える入口(主語以外の軸の条件を持つ `runs` の行・受信の `event_id_table`)を宣言するか、作る行が役を立てないようにするかである。
- system の作成に action_spec を置いていた product は、次の generate でその Server Action が生成物から消え、期待ファイルの木からも消える。
- `by_role: system` を書けずに外していた成功ケースは、書けるようになる(書かなくてもよい)。
- この木の題材 6 つとデモ製品では、system の規則を持つ作成は題材 stores の入金通知の表だけで、受信の `event_id_table` で充足し、追える。この決定で新しい error は出ない見込みである(実装の PR で verify を回して確かめる)。
- 実装の PR は version を上げ、PR の本文の `## Action for a product` に、上の product への効きを書く([development-flow.md](../../process/common/development-flow.md)「版を上げる PR の本文」)。新しい検査を warning から入れる道(同じ節の「実装を複数の PR に分けるとき」)は使わない。入口の無い system の作成は権限の経路が仕様から見えない形で、黙らせたまま版を出さない。

### 範囲外

- 外へ送る自由文の無害化(X7)が、欄を誰が書くか・欄の形を見ずに「利用者が書ける」と判定する件は、別の PR で直す(錨つきの閉じた `pattern` で自由文かどうかを判定する形)。
- ログの語彙が閉じていて、サインインの帰り道の失敗や縮退した依存を構造化して出す口が足りない件は、runtime と adapter の別の PR で扱う。
- 生成する入力スキーマが文字列の長さを UTF-16 の単位で数え、表の CHECK が code point で数える食い違いは、生成器の別の PR で扱う。
- OAuth の帰り道(GET)で、この端末のセッションを閉じて cookie を消す口が adapter に無い件は、runtime と adapter の別の PR で扱う。
- 写しの集約を作る snapshot を R2 の入口として追うこと(snapshot を起こす遷移の発火元まで辿る形)は、実例が出たときに別の決定で扱う。

### 適用範囲

- framework: 検証器・生成器(H1・J2・A10・R2・A7・`isSystemOnlyOperation`)、書き方の文書(action-spec-writing.md・auth-spec-writing.md・domain-spec-writing.md の `creates`)、検査の対応表(C21・C32)、題材の 1 つ。
- product: 入口の無い system の作成を持つ product は、pin の PR で入口か `unscanned` を書く。
- この PR は ADR と一覧の登録だけで、文書の本文と code を変えない。

---

## Consequences

### Positive（メリット）

- system の作成が、遷移と同じ 3 つの口(`scans`・受信・`unscanned`)のどれかで必ず宣言され、入口の無い作成が黙って通らなくなる。
- サインインの帰り道で行を作る形を、R2 が「誰の指示で、どの条件で」として追える。
- 実行者が通れない Server Action を生成しない。action_spec の無い system の作成にも、実装の範囲に書ける id ができる。
- 新しい key を足さないので、読む人が覚える語は増えない。

### Negative（デメリット・トレードオフ）

- **識別の主体から来る値は宣言されない。** サインインで作る行のどの欄が認証の主体(行の id・外のアカウントの id)から来るかは、仕様に書く場所が無い。それを埋めるのは走査の実装で、review の規則で守る。外へ送る自由文の判定(範囲外の 1 行目)とも関わるが、この ADR は扱わない。
- **主語の軸だけで決まる行の作成は、R2 が追えない。** 主語が `absent` で、ほかの軸の条件を持たない行の `runs` が、役の根拠の欄を立てる作成を起こすと、R2 の error になる(サインインしただけで役が立つ形)。直す道は、作成を許す外の事実を軸として決定表に足すか、作る行が役を立てないようにするかである。根拠の欄を何も立てない作成は、R2 の対象にならない。
- 予約 ID が発火元の宣言(イベントの名前空間)に入るので、`runs` / `scans` を `findEvent` で読む箇所を全部 `groundOperation` に替える必要がある(読み落とすと、作成の行が知らない id として扱われる)。
- 実例は 1 つの product と、この木の 2 つの既存の形である。2 つ目の product の実例で記法を再点検する。

### Neutral（その他の影響）

- 受信の `event_id_table` と写しの snapshot による作成は、宣言も検査の結果も変わらない(A10 の充足に数えるだけ)。
- job の `fires` と受信の `emits` の値域は変えない。

---

## Alternatives Considered

### Option 1: auth_spec の主語の軸に、行を作る宣言を足す(`provision`)

- **Pros**: 主語の行を作ることと、識別の主体から来る欄(id・外のアカウントの id)を、閉じた形で 1 か所に宣言できる。上の Negative の 1 つ目を閉じられる。
- **Cons**: サインインの主語の作成にしか効かない。新しい語彙(軸の下の節と、欄の対応)が大きい。A10・Server Action・P13 の直しは、この ADR と同じだけ要る。
- **Why rejected**: 実例が 1 つの段階で、効く範囲の狭い新しい語彙を足すことになる。値域を広げる形なら語を増やさずに同じ検査を閉じられ、識別の主体の欄の宣言は 2 つ目の実例が出たときに足せる(この決定はそれを妨げない)。

### Option 2: 作成の規則に入口を書く(`creates[].origin`)

- **Pros**: 権限の隣に「どこから起きるか」が書かれ、access_spec だけを読めば分かる。
- **Cons**: 遷移では、入口の宣言はカタログ(auth・job・外部連携)からイベントを指す向きにある。作成だけ逆向きの宣言を持つと、両方向の突き合わせが要り、同じ事実が 2 か所に書かれる(PRIN-0007)。
- **Why rejected**: 遷移と非対称になり、正が 2 つに割れる。

### Option 3: 人の作成に形を変える(本人が押す作成)

- **Pros**: DSL を変えない。A4・A7・P13 は今のまま通る。
- **Cons**: 作成を許す外の事実が `creates[].when` に書けず、宣言から消える(迂回の限界)。識別の主体から来る値を、人の入力として受ける形になる。
- **Why rejected**: 手順 2 の運用の見方で検討し、意図が宣言に残らないため採らなかった。

---

## Implementation

### Tasks

- [ ] 設計の PR(この ADR と一覧の登録)の review の収束と merge
- [ ] 実装の PR。基準の commit を先に置く: 書き方の文書(action-spec-writing.md の A10 の節と予約 ID の節に D3・D5・D7、`by_role` の節に D6。auth-spec-writing.md の `runs` に D1・D2。domain-spec-writing.md の `creates` に入口の案内)、検査の対応表(C21・C32)、題材の実例と検査器の単体テスト
  - 題材の実例: 題材 library に、上の例と同じ形(主語が `absent` で窓口の手続きの軸の条件を持つ行が `runs: [patron.create]`、`creates: - by: system`、`scans` の行)を 1 つ足す。負例は、主語の軸だけの行の `runs`・入口の無い system の作成・`scans` に発火元が 2 つの行
- [ ] 同じ PR の実装: H1 の `checkRuns`・J2・A10・R2(`tracedCreator` と `createSites`)・A7・`isSystemOnlyOperation`。`runs` / `scans` を読む箇所は `groundOperation` で引く
- [ ] 同じ PR で、生成器の doc コメントに残る別の製品の語(期待ファイルの木の operation の節)を一般の語に書き換える
- [ ] 同じ PR で version を上げ、`## Action for a product` を書く

### Timeline

- 開始: 2026-12-05(設計の PR)
- 完了予定: 未定(設計の PR → 実装の PR の順に、1 度に 1 本)

---

## Related Decisions

- **Supersedes**: None
- **Superseded by**: None
- **Related**: [ADR-0003](./ADR-0003-constrained-spec-dsl.md)(表現力の制限。値域を広げるが、決定可能性は動かさない)・[ADR-0008](./ADR-0008-snapshot-mapping-declaration.md)(写しの snapshot による作成。A10 の充足に数える)・[ADR-0017](./ADR-0017-http-entry-declarations.md)(認証の帰り道の口の宣言)
- **Blocks**: None
- **Blocked by**: None

---

## References

- [dsl-extension-triage.md](../../process/common/specification/playbooks/dsl-extension-triage.md)
- [action-spec-writing.md](../../process/backend/specification/standards/action-spec-writing.md)(予約 ID・`by_role`・A10)
- [auth-spec-writing.md](../../process/backend/specification/standards/auth-spec-writing.md)(`runs`・H1)
- [domain-spec-writing.md](../../process/common/specification/standards/domain-spec-writing.md)(`creates`)
- [external-spec-writing.md](../../process/backend/specification/standards/external-spec-writing.md)(受信の `event_id_table` と `emits`)
- [enforcement-matrix.md](../../process/backend/system/standards/conventions/enforcement/enforcement-matrix.md)(C21・C32)
- [development-flow.md](../../process/common/development-flow.md)(設計の PR を先に分ける場合・版を上げる PR の本文)
- [known-gaps.md](../../../known-gaps.md)(12)

---

## Notes

- 用語: runs・scans・absent・Server Action・Composition Root・snapshot は英語のまま使う。新しい日本語の造語は足さない。
- この ADR の記法の例は、題材の図書館の語だけで書く。実例を届けた product の語・事実は書かない。
