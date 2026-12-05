---
doc_type: decision
scope: common
id: ADR-0024
status: accepted
targets: [spec_dsl, verification]
date: 2026-12-05
norms: [PRIN-0001, PRIN-0006, PRIN-0007, PRIN-0008, PRIN-0009, PRIN-0010, ADR-0003]
---

# ADR-0024: system だけが起こす作成を、遷移と同じ発火元の宣言で起こす — `{entity}.create` を `runs` と `scans` の値域に入れ、R2 は作成と遷移の入口を入口ごとに判定する

## Status

accepted (2026-12-05)

設計の PR の merge が採択である。review が収束しないうちは merge しない([development-flow.md](../../process/common/development-flow.md)「設計の PR を先に分ける場合」)。

---

## Context

### 背景

`access_spec` の `creates` に `by: system` の規則だけを持つ作成(以下、system の作成)は、「誰の指示で、どの入口から起きるか」を宣言する口を持たない。system だけが起こす**遷移**には、発火元の宣言が 2 つある —— `scans`(発火元は job の `fires` か auth の `sign_in[].runs`。J2 が 1 行にちょうど 1 つを見る)と受信の `emits`。ほかに、まだ実装しないことの理由つきの免除 `unscanned` がある(発火元ではない)。予約 ID `{entity}.create` はそのどれにも入れない。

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
- auth_spec の主語の軸は `absent`(行が無いことを表す値)を宣言する。体系はこの値を決め打ちせず、`absentValue(flow)`(`lib/model/auth/types.ts`)が軸の宣言から引く。R2 は、決定表の行が主語の軸だけで決まるとき、その行の `runs` を「追えた」に数えない(`tracedSources`)。サインインしただけで役が立つ形は、本人が自分に役を与える形だからである。
- いまの R2 は、入口を集約やイベントごとに 1 つ見つければ通す。`tracedCreator` は受信の行を 1 つ見つけた時点で返し、呼び手(`r2-ground-writers.ts` の `systemTrace` と `verifyGroundWriters`)は null でなければその書き込みを通す。遷移の `tracedSources` も、同じイベントを起こす決定表の行のうち条件つきの行だけを入口に並べ、条件の無い行は黙って落とす(job も、`due_from` の無いものは黙って落とす。受信の `emits` の行は全部並べる)。そのため、追える入口が 1 つあれば通る。J2 は、`runs` が何本の行で名指しても、auth 由来の発火元 1 つと数える(`j2-scan-origin.ts` の `signInEvents`)。
- 予約 ID の綴りは `create` に決め打ちである(action-spec-writing.md の予約 ID の節)。operation の閉世界(A11)は `{aggregate}/{event}.ts` を `{aggregate}.{event}` に写す。期待ファイルの主 export 名も、予約 ID から機械的に決まる(`code-structure-expectations.ts`)。

### トリアージの記録

[dsl-extension-triage.md](../../process/common/specification/playbooks/dsl-extension-triage.md) の手順 0〜4 を通した。

- **手順 0(1 行)**: auth_spec の `sign_in[].runs` と actions の README の `scans[].event` に `{entity}.create` を書きたいが、値域が state_spec のイベントだけである。あわせて、手順 0 の注意に当たる部分(入口の無い system の作成が黙って通る・追える入口が 1 つあると追えない入口まで通る)は表現力ではなく**検査の穴**なので、手順 3 の対象から外し、検査の追加として同じ決定に入れる(下の D3 と、D4 の (1)(2))。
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
- **起票の置き場**: playbook の手順 4 は `BACKLOG.md` またはストレステストの表を起票先に挙げているが、この木にどちらも無い。この木では、DSL の拡張は文書だけの設計の PR を先に出し、その PR に拡張の検討の結果を書く([development-flow.md](../../process/common/development-flow.md)「設計の PR を先に分ける場合」)。この ADR が起票である。playbook の参照はこの PR では直さない。この木に無いものを指す参照は [known-gaps.md](../../../known-gaps.md) の 12(`NOTES.md` / `BACKLOG` への参照を含む)として既に挙がっており、そこが「1 項ずつ別の変更で閉じる」としているためである。playbook の参照については、新しい項は足さない(実装の PR で known-gaps に足す 1 項は、別の残りの記録である。Tasks)。

---

## Decision

### 決定内容

**D1 値域を広げる。新しい key は足さない。** `{entity}.create` を、auth_spec の `sign_in[].runs` と actions の README の `scans[].event` に書けるようにする。条件は、その entity の `creates` に、内部実行のロール(role_spec の `kind: system`)の規則があることである。主語の集約の作成は、**主語の軸の値が `absentValue(flow)`(軸が宣言する「行が無い」値。文字列の決め打ちではない)の行の `runs` にだけ**書ける(行がある人について行を作る形を宣言させない)。主語でない集約の作成は、主語の軸の値に関係なく `runs` に書ける。ただし、その作成が役の根拠の欄を立てるなら、R2 の判定(D4)は主語の集約の作成と同じく要る。job の `fires` と受信の `emits` は遷移のままにする(作成を起こす実例が無い。受信の作成は既に `event_id_table` が持つ)。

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

**D2 作成の `scans` の行の発火元の数え方は、遷移と同じ(J2)。** `scans` の作成の行にも、発火元がちょうど 1 つ要る(J2)。数え方は遷移と同じで、`runs` は何本の行で名指しても auth 由来の 1 つである。作成は job の `fires` に書けない(D1)ので、作成の行の発火元は auth の `runs` だけで、作成について「発火元が 2 つ」は起こらない。作成の行で J2 が見る誤りは「発火元が 0」(`runs` の書き忘れ)だけである。R2 の判定(作成も遷移も入口ごと)は D4 に書く。

**D3 A10 の母集合に system の作成を足す(検査の穴を閉じる)。** A10 が見るのは**宣言の網羅**で、権限の根拠は見ない(それは R2 の持ち分で、D4)。母集合は「`by` に system を含む遷移」に「内部実行のロールの規則を持つ作成」を足したものである。作成の充足は次の 4 つのどれかである。

- `scans` の行(発火元は D2)。
- `unscanned` の理由つきの免除。**発火元ではない**。実装済みの経路を確かめたことにせず、R2 は別に止まる。
- 受信の `event_id_table`。ただし、有効な受信の宣言(`direction: inbound` の行)から、その entity に解決済みの記録の表に限る(表が実在し、その表の entity が作る集約であること。表の形の残りは X5 が見る)。
- 写しの snapshot。ただし、V12 と同じく有効な対応先の写し(遷移の `effects[].snapshot.to` がその entity を指し、その entity が `mirror: true` を宣言している)に限る。写しが A10 を充たすことと、R2 で通ることは別である。役の根拠の欄を持たない写しは、A10 の充足に数えるだけで R2 の対象にならない(いまと同じ)。役の根拠の欄を持つ写しは、A10 を充たしても、R2 が「未対応」として error にする(D4 の (4))。なお、`creates` に内部実行の規則を持たない写し(規則が 0 本か、access_spec が無いもの。V25 はこれを許し、snapshot の写像先に `creates` の規則を求める検査は無い)は、A10 の母集合(内部実行の規則を持つ作成)に入らない。

掃除漏れの警告(`scans` / `unscanned` に書いた id が system の操作でない・実在しない)も、作成の id を既知の集合に入れて見る。

**D4 R2 は、役の根拠を書く system の操作(作成も遷移も)について、宣言された入口(auth の `runs`・job の `fires`・受信の `emits`・`event_id_table`)を入口ごとに判定し、写しの snapshot は未対応として拒む。変える点は 4 つである。**

「入口が 1 つ宣言されている」ことと「役を立てる経路が全部追える」ことは別の問いで、R2 が通すのは後者のときだけである。宣言された入口のうち追える入口が 1 つあると追えない入口まで通る形は、作成でも遷移でも同じ型の権限の穴なので、宣言された入口について型で閉じる。写しの snapshot は、在ると分かっている発火元だが、権限の根拠をまだ確かめない(snapshot を起こす遷移の入口まで辿らない)ので、追える入口にも、黙って落とす入口にも数えず、(4) で未対応として拒む。宣言された入口を持たない経路(下の system の編集の借用)は、この ADR では閉じない。いまの `tracedCreator` の「1 つ見つけたら返す」形と、`tracedSources` の「追えない入口を黙って落とす」形は、どちらもそのまま使わない。

- **(1) auth の `runs` は行ごとに判定する。** 役の根拠を書く system の操作(作成の経路と、遷移・遷移の入力・`records_actor` の経路)について、R2 は `runs` にその操作(`{entity}.create` か `{machine}.{event}`)を持つ決定表の行を全部挙げ、行ごとに「主語以外の軸の条件を持つか」を見る。持たない行が 1 つでもあれば、その行を名指して error にする(条件つきの行が別にあっても通さない)。
- **(2) ほかの発火元も入口ごとに数える。** いまの `tracedSources` / `tracedCreator` の判定を入口ごとに揃えたときに変わるのは、job の `fires` だけである。
  - 受信の `emits`(遷移)と `event_id_table`(作成。D3 の条件を満たすもの): **変わらない。** いまも、宣言の行はどれも追える入口に数えられ、黙って落とされる行は無い。
  - job の `fires`(遷移): いまは `due_from` を宣言した job だけを入口に数え、`due_from` の無い job は黙って落とす。そのため、同じ遷移に追える入口が別にあれば通り、入口が 1 つも追えないときだけ error になる。入口ごとに揃えたあとは、`due_from` の無い job が `fires` で起こす遷移は、ほかに追える入口があっても、その job を名指して error になる。J2 は 1 つの `scans` の行に発火元を 1 つしか許さない(job の `fires` と auth の `runs` は同じ遷移に並ばない)ので、変わるのは、同じ遷移を受信の `emits` も起こす形だけである。作成は `fires` に書けない(D1)ので、作成には効かない。
  - 編集の規則(`writes` の `by: system` の行と、編集の `computes`)が、同じ欄を書く内部実行の遷移の入口を借りる判定は、この ADR では形を変えない(閉じない。Negative と範囲外)。借りる先の遷移に追えない入口があれば、その遷移自身が (1) か (2) で error になる。
- **(3) `create_system` は、役の根拠である `auto` の欄も経路に数える**(行の id が実行者の識別に結ばれる形では、行を作ることが役を立てることだからである。根拠でない `auto` の欄は、今までどおり経路にならない)。写しの集約の `auto` の欄は (4) が扱う。
- **(3) の補遺: `create_system` は、state の種類を除く claim の欄も経路に数える。** 実装の準備で、`create_system` が claim の欄を外していることが分かった。claim の欄が経路になるのは、初期状態か既定値が役を立てるとき(`create_initial`)だけなので、claim の欄を内部実行の作成が決める形は、R2 のどの経路にも載らない。state の種類を除く claim の欄は、既定値があっても(役を立てない既定値でも、`required` でなくても)、`auto` の欄と同じく、行を作ることが役を立てることなので経路に数える。既定値は制約ではなく、内部実行の実装が別の値を書けるからである(binding の欄で既定値が免除にならないのと同じ扱いで、免除は `supplied_by: db` だけ)。**この免除は `create_system` の経路だけの話である。** 既存の `create_initial`(`grantingInitial`)は、DB が供給する claim の欄を「値を仕様から追えない」として今までどおり数える。つまり `supplied_by: db` の claim の欄は `create_system` には数えず、`create_initial` の判定が残る(入口の無い内部実行の作成が作るなら、指摘は `create_initial` の 1 件で、`create_system` の指摘は出ない)。既定値が役を立てる欄は今までどおり `create_initial` で 1 件、action_spec の `input` が書く欄は `create_input` で数え、二重に数えない。state の種類の claim の欄は初期状態を状態機械が決めるので数えず、`create_initial` だけが判定する(初期状態が役を立てなければ指摘は無い)。写しの集約は (4) が扱う。
- **(4) 役の根拠の欄を持つ行を写しの snapshot が作る形は、R2 が「未対応」として error にする。** 対象は、役の根拠の欄(claim の欄・binding の欄・`actor.{欄}` の欄)を 1 本でも持つ写しの集約(`mirror: true` で、遷移の `effects[].snapshot.to` がその entity を指すもの)である。error は「snapshot を持つ遷移(`{machine}.{event}` の `effects[].snapshot`)× 写しの集約」の組に 1 件で、写しの宣言(`mirror: true` と `snapshot.to`)から出し、作成の経路からは出さない。文はその遷移と写しの集約を名指し、snapshot の入口を R2 がまだ確かめないことを言う。その写しの作成の経路から出ていた error((1) の `runs` の行・(3) の `create_system`・`create_initial`)は (4) に置き換え、同じ写しについて二重に出さない。snapshot がその根拠の欄に値を写さない形(`snapshot.fields` にその欄が無く、初期値も役を立てない)でも拒む。snapshot は列の対応を変えれば役を立てる値を写しうるし、R2 は欄ごとに値の由来を追う判定を持たないからである。ほかに追える入口(`runs` の行・受信の `event_id_table`)が同じ集約に宣言されていても通さない。入口ごとの判定の原則どおり、snapshot という経路自体が残るからである。直し方は 2 つだけである。
  - (a) snapshot で作る行が役を立てないようにする(写しの集約の欄を役の根拠にしない)。
  - (b) その作成を追える入口(主語以外の軸の条件を持つ `runs` の行・有効な受信の `event_id_table`)に移し、該当の snapshot を外す。

  別の入口を足すだけでは直らない(snapshot が残る限り、error は残る)。役の根拠の欄を持たない写しは R2 の対象にならず、A10 の充足に数えることも変えない(D3)。

  いまの R2 との差は次のとおりである。いまの R2 は snapshot を知らない(`r2-sites.ts` と `r2-trace.ts` に写しの扱いが無い)。写しの作成が R2 の経路になるかは、写しが `creates` に内部実行の規則を持つかで分かれる。V25 は写しの `creates` に内部実行以外の規則を許さないが、規則が 0 本の写しや access_spec の無い写しも許し、snapshot の写像先に `creates` の規則を求める検査は無い。
  - **写しが `creates` に内部実行の規則を持つとき**: 写しの作成は `createSites` の作成の経路として数えられ、`tracedCreator`(受信の `event_id_table` だけを見る)で判定される。
    - `auto` でない binding の欄と `actor.{欄}` の欄: いまは `create_system` の経路になり、写しの表が受信の記録の表でなければ**既に error** である(文は入口一般の案内で、snapshot を名指さない)。決定のあとも error のままで、(4) の 1 件に置き換え、文と直し方を snapshot 向けにする。写しの表が受信の記録の表を兼ねる形は、いまは通るが、決定のあとは通さない。
    - claim の欄で、初期状態か既定値が役を立てるもの(`supplied_by: db` の claim の欄を含む): いまは `create_initial` の経路で、同じく**既に error** である。決定のあとは (4) の 1 件に置き換える。
    - 役の根拠である `auto` の欄: いまは経路にならず通る。決定のあとは新しく error になる((3) で数える経路だが、写しでは (4) の 1 件として出す)。
    - claim の欄で初期値が役を立てないもの、claim でない `supplied_by: db` の欄: いまは経路にならず通る。決定のあとは新しく error になる。
  - **写しが `creates` に内部実行の規則を持たないとき**(規則が 0 本・access_spec が無い): 作成の経路が 1 本もできないので、いまは根拠の欄の種類によらず**全部黙って通る**。決定のあとは、(4) が写しの宣言から出すので、**全部新しく error** になる。

変えない点: 入力に無い欄を数えること(既にそうである)、役を立てる初期値を `create_initial` が見ること(同じ欄を二重に数えない)、`supplied_by: db` の欄を除くこと(値を決めるのは DB で、書き手ではない)、主語の軸だけで決まる行を追えたことにしないこと。写しの集約を作る snapshot を、追える入口として辿る対応は足さない(範囲外。(4) は未対応として拒むだけである)。

**D5 Server Action を落とす判定を作成に広げる。** `isSystemOnlyOperation` は、作成について「`creates` が空でなく、規則がすべて内部実行のロール」なら true を返す。生成器はその作成の Server Action を書かず、期待ファイルの木も期待しない。Composition Root は、action_spec があれば従来どおり作る(走査の実装から呼ぶ配線)。

**D6 A7 は system の成功ケースを過剰としない。** 内部実行のロールが許されている操作(遷移の `by`・`creates` / `writes` / `deletes` の `by` に居る)では、`by_role: system` の `success` のケースを「許されたロールではない」として落とさない。system を義務にしないことは変えない(action-spec-writing.md の `by_role` の節)。遷移にも同じく効く。実装の形は、**義務の集合(人間ロールだけ。今のまま)と、許される集合(義務の集合に、操作が許す内部実行のロールを足したもの)を分ける**ことだけである。不足は義務の集合で、過剰は許される集合で見る。

**D7 名前は予約 ID に決め打ちである。** 作成の置き場と名前は `create` だけで、別名(`register` など)は A11 の閉世界の外になる。主 export 名も予約 ID から決まる: operation は `create{Entity}`、Composition Root は `createCreate{Entity}`(Server Action の `create{Entity}Action` は、D5 の作成では生成されない)。実装の PR で、この決め打ちを action-spec-writing.md の予約 ID の節に書く。

**D8 人と system の両方が `creates` に居る作成(混在)。** 人の側と system の側の検査が両方残る。人の側は A4(action_spec が要る)と A7(人間ロールごとの成功ケース)、system の側は A10(入口の宣言)と R2(役を立てるなら入口ごとの判定)である。Server Action を落とすのは、system 専用の作成(D5)のときだけで、混在の作成は人の入口として Server Action を持つ。

```yaml
# 混在の例(題材は図書館。司書が窓口で作ることも、サインインが作ることもある)
creates:
  - by: librarian                  # 人の側: A4 / A7。Server Action は生成される
  - by: system                     # system の側: A10(runs と scans)/ R2
```

### 各検査と生成物への効き

| 検査・生成物 | いま | この決定のあと |
|---|---|---|
| H1(`runs`) | state_spec のイベントで、`by` に system | それに加えて、内部実行の規則を持つ `{entity}.create`。主語の集約の作成は主語が `absentValue(flow)` の行だけ。主語でない集約の作成は主語の値に依らない |
| J2(`scans` の発火元) | 遷移の `scans` の行ごとに発火元がちょうど 1 つ | 作成の `scans` の行にも同じ規則を当てる(`runs` は何行でも 1 つと数える。作成は `fires` に書けないので、作成の行で起きる誤りは発火元 0 だけ) |
| A10 | `by` に system を含む遷移 | それに加えて内部実行の規則を持つ作成。充足は D3 の 4 つ(`unscanned` は免除で発火元ではない。受信は有効な inbound の宣言から解決済みの記録の表、snapshot は有効な対応先の写しに限る)。宣言の網羅だけを見て、権限の根拠は見ない |
| R2 | 作成の入口は受信の `event_id_table` だけで、1 つ見つけたら通す。snapshot は知らない。遷移は追える入口(条件つきの `runs` の行・受信の `emits`・`due_from` つきの job)が 1 つあれば通し、追えない入口は黙って落とす。`create_system` は入力に無い欄も数えるが、`auto` の欄と `supplied_by: db` の欄を除く | 作成も遷移も入口ごとに判定する。`runs` にその操作を持つ行を全部挙げ、条件の無い行があればその行を名指す error。受信の `emits` / `event_id_table` は変わらない。`due_from` の無い job の `fires` は、ほかに追える入口があっても、その job を名指す error。役の根拠である `auto` の欄も数える。`supplied_by: db` の除外と `create_initial` は変えない。役の根拠の欄を持つ写しの集約を snapshot が作る形は、snapshot を持つ遷移 × 写しの集約の組に 1 件の「未対応」の error を写しの宣言から出す(ほかに追える入口があっても、snapshot が根拠の欄に値を写さなくても通さない。その写しの作成の経路の error は出さず、二重にしない。`creates` に内部実行の規則を持つ写しでは、いま error の形は文と直し方を snapshot 向けにし、いま通る形(`auto` の根拠の欄など)は新しく error。規則を持たない写しは、いまは全部通り、決定のあとは全部 error)。根拠の欄を持たない写しは対象外のまま |
| A7 | `by_role: system` を過剰として落とす | 義務の集合(人間ロール)と許される集合(それに操作が許す内部実行のロールを足したもの)を分ける。system が許されている操作では落とさない(義務にはしない) |
| A15 | 計画が導出できる操作は `runner` を書けない | 変えない。作成の計画は、action_spec があるときだけ導出の対象になる |
| P13 | 持ち主は action の id と `scans` のイベント | 変えない。作成の `scans` の行が持ち主になり、action_spec の無い system の作成を実装の範囲に書ける |
| A11 | `{aggregate}/{event}.ts` は全イベントと予約 ID に対応 | 変えない |
| Server Action の生成と期待 | system だけの遷移を落とす | D5 の作成(system 専用)も落とす。混在の作成(D8)は落とさない |
| 期待ファイルの木の operation | `runner: manual` の操作と `scans` のイベント | 変えない(作成の `scans` の行が operation の期待を生む) |

### 既存の product への効き

- 入口の無い system の作成は、新しく A10 の error になる。直し方は 3 つのどれかである: 発火元(auth の `runs`)と `scans` の行を書く、有効な受信の `event_id_table` か有効な対応先の写しの snapshot で作られることを確かめる(写しが役の根拠の欄を持つなら、R2 が別に止まる。下の写しの項)、まだ実装しないなら `unscanned` に理由を書く。`unscanned` は A10 を黙らせる免除であって入口ではなく、その作成が役を立てるなら R2 は別に止まる。
- 同じ作成を複数の決定表の行の `runs` で起こしている product は、条件の無い行が 1 つでもあれば、役を立てる作成について新しく R2 の error になる(D4 の (1))。直し方は、その行に主語以外の軸の条件を足すか、その行から `runs` を外すかである。
- **遷移も同じである。** 条件つきの行と条件の無い行の両方が、役の根拠を書く同じ遷移を `runs` に持つ product は、新しく R2 の error になる(いまは条件つきの行があるので通っている)。直し方は同じく、条件の無い行に主語以外の軸の条件を足すか、その行から `runs` を外すかである。
- 役の根拠を書く遷移を、`due_from` の無い job の `fires` と受信の `emits` の両方で起こしている product は、新しく R2 の error になる(D4 の (2))。直し方は、その job に `due_from` を宣言するか、`fires` を外すかである。
- 役の根拠が `auto` の欄である行を内部実行が作る product は、その作成が新しく R2 の経路に数えられる(D4 の (3))。入口が追えなければ新しく R2 の error になる。直し方は、追える入口(主語以外の軸の条件を持つ `runs` の行・受信の `event_id_table`)を宣言するか、作る行が役を立てないようにするかである。写しの集約は次の項による。
- 役の根拠の欄を持つ写しの集約を snapshot が作る product は、R2 の「未対応」の error になる(D4 の (4))。error は snapshot を持つ遷移 × 写しの集約の組に 1 件で、snapshot がその欄に値を写さない形でも出る。
  - 写しが `creates` に内部実行の規則を持つとき: `auto` でない binding・`actor.{欄}` の欄と、役を立てる初期値の claim の欄では既に error で、(4) の 1 件に置き換わり、文と直し方が snapshot 向けに変わる。役の根拠である `auto` の欄、初期値が役を立てない claim の欄、claim でない `supplied_by: db` の欄では、新しく error になる。写しの表が受信の記録の表を兼ねて通っていた形も、新しく error になる。
  - 写しが `creates` に内部実行の規則を持たないとき(規則が 0 本・access_spec が無い): いまは根拠の欄の種類によらず全部通っており、決定のあとは全部新しく error になる。

  直し方は 2 つだけで、snapshot で作る行が役を立てないようにするか、その作成を追える入口に移して該当の snapshot を外すかである。別の入口を足すだけでは直らない。
- system の作成に action_spec を置いていた product は、次の generate でその Server Action が生成物から消え、期待ファイルの木からも消える。
- `by_role: system` を書けずに外していた成功ケースは、書けるようになる(書かなくてもよい)。
- この木の題材 6 つとデモ製品では、system の規則を持つ作成は題材 stores の入金通知の表だけで、受信の `event_id_table` で充足し、追える。遷移については、auth の `runs` を持つ題材もデモ製品も無く(デモと題材 library の決定表の行はどれも `runs` を持たない。auth_spec を持つのはデモ・library・stores だけ)、job の `fires` を持つ jobs.md も無い。受信の `emits` は題材 stores の 1 本だけで、ほかの発火元と並ばない。写しの集約(`mirror: true`)は、題材にもデモ製品にも無い(テンプレートだけに現れる)。この決定で新しい error は出ない見込みである(grep と読みによる見積もり。実装の PR で verify を回して確かめる)。
- 実装の PR は version を上げ、PR の本文の `## Action for a product` に、上の product への効きを書く([development-flow.md](../../process/common/development-flow.md)「版を上げる PR の本文」)。新しい検査を warning から入れる道(同じ節の「実装を複数の PR に分けるとき」)は使わない。入口の無い system の作成は権限の経路が仕様から見えない形で、黙らせたまま版を出さない。

### 範囲外

- 外へ送る自由文の無害化(X7)が、欄を誰が書くか・欄の形を見ずに「利用者が書ける」と判定する件は、別の PR で直す(錨つきの閉じた `pattern` で自由文かどうかを判定する形)。
- ログの語彙が閉じていて、サインインの帰り道の失敗や縮退した依存を構造化して出す口が足りない件は、runtime と adapter の別の PR で扱う。
- 生成する入力スキーマが文字列の長さを UTF-16 の単位で数え、表の CHECK が code point で数える食い違いは、生成器の別の PR で扱う。
- OAuth の帰り道(GET)で、この端末のセッションを閉じて cookie を消す口が adapter に無い件は、runtime と adapter の別の PR で扱う。
- system の編集の経路が、同じ欄を書く遷移の入口を借りて R2 を通る形(Negative の同じ型の残り)を閉じること。system の編集に入口を宣言する口を足す、別の拡張になる。
- 写しの集約を作る snapshot を R2 の入口として追うこと(snapshot を起こす遷移の発火元まで辿る形)は、実例が出たときに別の決定で扱う。それまでは、役の根拠の欄を持つ写しを R2 が未対応として拒む(D4 の (4))。

### 適用範囲

- framework: 検証器・生成器(H1・J2・A10・R2・A7・`isSystemOnlyOperation`)、書き方の文書(action-spec-writing.md・auth-spec-writing.md・domain-spec-writing.md の `creates`)、検査の対応表(C21・C32)、題材の 1 つ。
- product: 入口の無い system の作成を持つ product は、pin の PR で入口か `unscanned` を書く。
- この PR は ADR と一覧の登録だけで、文書の本文と code を変えない。

---

## Consequences

### Positive（メリット）

- system の作成が、発火元の宣言(`scans` と auth の `runs`・有効な受信の記録の表・有効な写しの snapshot)か、理由つきの免除(`unscanned`)のどれかで必ず宣言され、入口の無い作成が黙って通らなくなる(A10 は宣言の網羅、R2 は権限の根拠を見る)。
- サインインの帰り道で行を作る形を、R2 が「誰の指示で、どの条件で」として追える。
- 実行者が通れない Server Action を生成しない。action_spec の無い system の作成にも、実装の範囲に書ける id ができる。
- 新しい key を足さないので、読む人が覚える語は増えない。

### Negative（デメリット・トレードオフ）

- **同じ型の残り: system の編集の経路は、遷移の入口を借りて通る。** R2 の `systemTrace`(`r2-ground-writers.ts`)は、`writes` の `by: system` の行と編集の `computes` の経路について、同じ根拠の欄を、同じ内部実行の書き手が、遷移・遷移の入力・`records_actor` の経路で書く遷移が 1 つあり、その遷移に追える入口があれば通す。編集(`{entity}.update`)そのものには入口を宣言する口が無いので、system の編集を誰が呼ぶかは宣言されない。この ADR で閉じないのは、system の編集に入口を宣言する口を足すことが別の拡張だからである(範囲外)。いま取れる道は、遷移だけが書く列なら `writes` の `by: system` の行から `access_spec` の `transition_writes` へ移すことである(編集の経路を作らない宣言。R2 の error の suggestion も、`writes` の経路についてこの形を案内している。編集の `computes` の経路には案内しない)。
- **識別の主体から来る値は宣言されない。** サインインで作る行のどの欄が認証の主体(行の id・外のアカウントの id)から来るかは、仕様に書く場所が無い。それを埋めるのは走査の実装で、review の規則で守る。外へ送る自由文の判定(範囲外の 1 行目)とも関わるが、この ADR は扱わない。
- **主語の軸だけで決まる行の作成は、R2 が追えない。** 主語が `absentValue(flow)` の値で、ほかの軸の条件を持たない行の `runs` が、役の根拠の欄を立てる作成を起こすと、R2 の error になる(サインインしただけで役が立つ形)。直す道は、作成を許す外の事実を軸として決定表に足すか、作る行が役を立てないようにするかである。根拠の欄を何も立てない作成は、R2 の対象にならない。
- **「主語以外の軸の条件がある」は構造の条件で、その軸が権限を許す外の事実を確かめた証明ではない。** R2 が見るのは、決定表の行が主語以外の軸の値を条件に持つことまでである。その軸の値を実装が本当にその外の事実(窓口の手続きの記録など)から決めているかは、仕様からは見えない。それは実装の review と、その軸の値を決める code の test の範囲である。
- **写しの snapshot は、R2 では在ると分かっているが根拠を確かめない発火元のままである。** 役の根拠の欄を持つ写しは、snapshot を起こす遷移の入口が追えるものでも、R2 が未対応として拒む(D4 の (4))。そういう写しを持ちたい product は、行が役を立てないようにするか、追える入口に移すかを選ぶことになる。辿る対応は範囲外である。
- 予約 ID が発火元の宣言(イベントの名前空間)に入るので、`runs` / `scans` を `findEvent` で読む箇所を全部 `groundOperation` に替える必要がある(読み落とすと、作成の行が知らない id として扱われる)。
- 実例は 1 つの product と、この木の 2 つの既存の形である。2 つ目の product の実例で記法を再点検する。

### Neutral（その他の影響）

- 有効な受信の `event_id_table` による作成は、宣言を書き足す必要が無く、A10 の充足に数えられる。R2 の判定もいまと同じく受信の宣言で追える。
- 有効な写しの snapshot による作成も、宣言を書き足す必要が無く、A10 の充足に数えられる。役の根拠の欄を持たない写しは、R2 の対象にならない(いまと同じ)。役の根拠の欄を持つ写しは、R2 が snapshot を「在ると分かっているが根拠を確かめない発火元」として未対応の error にする(D4 の (4)。既存の product への効きの写しの項)。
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
- [ ] 実装の PR。基準の commit を先に置く: 書き方の文書(action-spec-writing.md の A10 の節と予約 ID の節に D3・D5・D7・D8、`by_role` の節に D6。auth-spec-writing.md の `runs` に D1・D2。domain-spec-writing.md の `creates` に入口の案内)、検査の対応表(C21・C32)、題材の実例と検査器の単体テスト
  - 題材の実例: 題材 library に、上の例と同じ形(主語が `absent` で窓口の手続きの軸の条件を持つ行が `runs: [patron.create]`、`creates: - by: system`、`scans` の行)を 1 つ足す。作成の新しい負例は 4 つ: 発火元の無い作成の `scans` の行(J2)、同じ作成を起こす複数の `runs` の行のうち条件の無い行がある形(R2)、主語の軸だけの行の `runs`(R2)、入口の無い system の作成(A10)。遷移の新しい負例も置く: 役の根拠を書く同じ遷移を、条件つきの行と条件の無い行の両方が `runs` に持つ形(R2)と、`due_from` の無い job の `fires` と受信の `emits` の両方で起こす形(R2)。「`scans` の行に発火元が 2 つ」は作成では作れない(作成は `fires` に書けない)ので、遷移の既存の test の持ち分のままにする。写しの負例と正例も置く: 役の根拠の欄を持つ写しの集約を snapshot が作る形(R2。`creates` に内部実行の規則を持つ写しと持たない写しの両方、snapshot がその欄に値を写さない形、ほかに追える入口を足しても error のままであること、組に 1 件で作成の経路の error と二重に出ないことを見る)と、役の根拠の欄を持たない写しが A10 を充たして R2 を通る形。混在の作成(D8)の正例も 1 つ置き、人の側の A4 / A7 と system の側の A10 / R2 が両方効くことを見る
- [ ] 同じ PR の実装: H1 の `checkRuns`(主語の作成は `absentValue(flow)` の行だけ)・J2・A10(充足の 4 つの条件)・R2(`tracedCreator` と `tracedSources` を入口ごとの判定に変え、作成と遷移の両方で追えない入口を名指す。`createSites` の `create_system` に役の根拠の `auto` の欄を足す。役の根拠の欄を持つ写しの集約の snapshot を、snapshot を持つ遷移 × 写しの集約の組に 1 件の未対応の error として写しの宣言(`mirror: true` と `snapshot.to`)から出し、その写しの作成の経路の error((1)・(3)・`create_initial`)は出さない)・A7(義務の集合と許される集合を分ける)・`isSystemOnlyOperation`。`runs` / `scans` を読む箇所は `groundOperation` で引く
- [ ] 同じ PR で、known-gaps に同じ型の残り(system の編集の経路が遷移の入口を借りて R2 を通り、編集を誰が呼ぶかが宣言されないこと)を 1 項足す
- [ ] 同じ PR で、生成器の doc コメントに残る別の製品の語(期待ファイルの木の operation の節)を一般の語に書き換える
- [ ] 同じ PR で version を上げ、`## Action for a product` を書く

### Timeline

- 開始: 2026-12-05(設計の PR)
- 完了予定: 未定(設計の PR → 実装の PR の順に、1 度に 1 本)

---

## Related Decisions

- **Supersedes**: None
- **Superseded by**: None
- **Related**: [ADR-0003](./ADR-0003-constrained-spec-dsl.md)(表現力の制限。値域を広げるが、決定可能性は動かさない)・[ADR-0008](./ADR-0008-snapshot-mapping-declaration.md)(写しの snapshot による作成。A10 の充足に数え、役の根拠の欄を持つ写しは R2 が未対応として拒む)・[ADR-0017](./ADR-0017-http-entry-declarations.md)(認証の帰り道の口の宣言)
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
