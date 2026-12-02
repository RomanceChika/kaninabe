---
doc_type: decision
scope: common
id: ADR-0021
status: accepted
targets: [spec_dsl, verification]
date: 2026-12-02
norms: [PRIN-0001, PRIN-0003, PRIN-0006, PRIN-0007, ADR-0003, ADR-0012]
---

# ADR-0021: test case が入口のあとにカタログの実装も走らせるとき、`needs` でそのカタログを名指す

## Status

accepted (2026-12-02)

設計の PR の merge が採択である。review が収束しないうちは merge しない([development-flow.md](../../process/common/development-flow.md)「設計の PR を先に分ける場合」)。

---

## Context

### 背景

`implemented`(実装の範囲)を宣言した製品は、「仕様が名指しする test が無い」という**純粋な不在**を、持ち主が範囲の外にある間だけ外せる。持ち主は 1 つの test case につき 1 つで、その test case を書いた仕様の持ち主である(`tcOwnerOf`。操作・読み取り・画面・表・use case・走査の event・カタログ 1 枚)。ジョブと通知のカタログの test case にも、F14 の PR 1 でこの持ち主が付いた(J8 / N3。[known-gaps.md](../../../known-gaps.md) の 24)。

ところが、test は 1 つの持ち主の実装だけを走らせるとは限らない。

- 操作の統合テストが、その操作が積んだ outbox の行を、ジョブの worker まで通して確かめる。
- 認証フローの test が、サインインの後に走るジョブの worker を走らせる。
- 操作の test が、通知の handler まで走らせる。

test はこれらの実装が無いと通らない。しかし持ち主は 1 つなので、いまは次の 2 つのどちらかしか選べない。

- **test を最初に呼ぶ入口の仕様に置く。** 別の持ち主(ジョブ・通知の実装)が範囲の外のとき、その test は範囲の内の持ち主の test として求められ、書けない(実装が無いので通らない)ままエラーになる。製品は、範囲に入れる単位ごとに、その単位だけで通る test だけを持つよう仕様を並べ替えなければならない。
- **test を依存先の側の仕様へ動かす。** 動かした先の持ち主が範囲の外なら、test は外れる。しかし test が守る仕様(`spec_ids`)と持ち主が離れ、「この操作の test はどれか」を操作の仕様から引けなくなる。

### 前提条件

- test case の文法は 1 つのパーサー(`parse-test-case.ts`)が全種類の仕様で共有している。読むキーは `id` / `type` / `covers` / `spec_ids` / `implementation` / `by_role` の 6 つで、**未知のキーは断られず黙って無視される**。
- 範囲で外せるのは、`@tc` がどこにも無い**純粋な不在**だけである(`checkTestCaseTrace`)。「あるが食い違う」指摘と、仕様の中の検査は範囲に関係なく全部回る。
- 範囲の仕分け(`partitionByScope`)は、印(`absentFor`)の持ち主が持ち主の一覧にあり、`implemented` に宣言されていないときだけ、その error を報告へ移す。持ち主の一覧に無い id は範囲の外とは扱わず残す(厳しい側)。ビルドの関所の `findingsInScope` は同じ規則を使う。
- カタログは 1 枚が 1 つの持ち主で、中の 1 件ごとの範囲は持たない(known-gaps の 21)。
- 依存先が範囲の外にあるときの一般の規則(仕様が頼る仕様の依存)は、いまは手順と review である(known-gaps の 22)。

### トリアージの記録

[dsl-extension-triage.md](../../process/common/specification/playbooks/dsl-extension-triage.md) の手順 0〜4 を通した。

- **手順 0(1 行)**: test case が、入口の持ち主のあとに、別のカタログの実行時の実装も走らせるとき、その依存を宣言する場所が文法に無い。
- **手順 1(迂回パターン集)**: 該当する形は無い。既存の形も確かめた。
  - test を走らせる側の仕様に置く、または依存先の仕様へ動かす: 上の Context のとおり、どちらも持ち主と守る仕様のどちらかを壊す。
  - 保証台帳の行: 「起こりえないこと」の宣言で、test の依存の宣言ではない。
  - 範囲の宣言(`implemented`)の側に依存を書く: 範囲は持ち主の id の並びで、test 1 件の依存を持つ形ではない。範囲の側に持たせると、test の増減のたびに製品の宣言を直すことになる。
- **手順 2(別の見方)**: 依存先の持ち主を test の `spec_ids` から導けば足りるか。**足りない。** `spec_ids` はドメインの仕様 ID(イベント・規則・不変条件)を指し、持ち主(操作・カタログなど)とは別の名前空間である。`spec_ids` を持ち主の id に広げると、A8 の値域と意味が変わる。
- **手順 3(2 実例)**: 独立した 2 つの形で出る。(1) 認証フローの test が、サインイン後のジョブの worker まで走らせる。(2) 操作の test が、通知の handler まで走らせる。いずれも、この木の外の製品で実際に起きた形である。デモにはまだ同じ形の test は無い(延滞の報告は督促のジョブを積むが、積んだ行を worker まで通す test は持たない)。
- **手順 4**:
  1. 設計スケッチ: 下の Decision。
  2. 決定可能性: 影響しない。`needs` は持ち主の id の並びで、式ではない。検査は集合の所属を見るだけである。
  3. 検査: P15(error)。
  4. 迂回検討済み: 上のとおり。代替案は Alternatives Considered。

---

## Decision

### 決定内容

**D1 test case に任意のキー `needs:` を足す。** 全種類の仕様の `test_cases[]` で書ける(パーサーが 1 つなので、種類を限ると文法が 2 つになる)。

```yaml
# 例。デモにこの行は無い(操作の仕様の test_cases に足す形)
test_cases:
  - id: TC-LOAN-REPORT_OVERDUE-901
    type: integration
    covers: [success]
    spec_ids: [loan.report_overdue]
    needs: [job-catalog]          # 任意。この test が、入口の持ち主のあとに実装を走らせるカタログ
    implementation: app/src/composition/__tests__/loan/report-overdue-reminder.test.ts::延滞の報告のあと、積まれた督促を worker が処理する
```

- `needs` は 1 つ以上の持ち主の id の並びである。**書けるのは、入口のあとに走る実行時の実装(worker・handler・callback・adapter)を持つカタログの id だけである**: `job-catalog`・`notification-catalog`・`auth-flow`・`external-catalog`。`guarantee-catalog`(見張りテストの台帳で、走らせる実装を持たない)・`config-catalog`(環境の値で、実装ではない)・`design-tokens`(見た目の値で、実行時に走らない)は書けない。操作・読み取り・画面・表・use case・走査の event・不変条件の id は、test case の持ち主にはなるが `needs` には書けない(P15 が error。2 つ目の独立した実例が出たら広げる。dsl-extension-triage の 2 実例ルール)。新しいカタログの種類を足すときは、この性質で `needs` に書けるかを決める。
- 例の test は、最初に操作の Server Action を呼び(D4 の入口)、そのあとで worker が積まれた行を処理する。だから操作の仕様に置き、worker の側のカタログを `needs` に書く。
- 空の並び・並びでない値・重複は、パーサーが error にする。
- **test case のキーは閉じた集合になる**: `id` / `type` / `covers` / `by_role` / `spec_ids` / `needs` / `implementation`。未知のキー(`need:` `requires:` などの綴り違い)は error にする。いまは黙って無視されるので、綴り違いが「test を求め続ける」側に倒れるだけで隠れている。`needs` を足すと、綴り違いが「免除されない」側で気づかれない形(書いたつもりで効かない)になるので、同じ安全の議論として一緒に閉じる。

**D2 免除の規則。** 次の 7 つを fail-safe の規則として決める。

1. **免除は純粋な不在だけである。** `@tc` がどこにも無い指摘(`checkTestCaseTrace` の `pureAbsence`)だけが対象で、名前・ファイル・`spec_ids` の食い違いは `needs` があっても外れない。
2. **ANY。** 印のついた不在の指摘は、**自分の持ち主**が範囲の外にあるとき(これまでどおり)、**または `needs` のどれか 1 つ**が「P15 の検証を通ったカタログで、宣言されていない」ときに外れる。
3. **`needs` は印を作らない。** 持ち主が `null` の test case(仕組み自身の台帳、Z1 が `null` に上書きした保証台帳の行)は印を持たないので、`needs` があっても外れない。印は `checkTestCaseTrace` が付け、`absentFor()` だけが書く(`needs` はその印に載せるだけで、印の有無を決めない)。
4. **P15 が error にする id は免除しない。** 仕分けが「範囲の外」と数えるのは、P15 と同じ検証を通った id だけである: 上の 4 つのカタログのどれかで、持ち主の一覧にあり、その種類が `uses` にあって読めており、その test case 自身の持ち主ではない。持ち主の一覧に実在する id でも、4 つのカタログでないもの(範囲の外の表や操作など)は免除せず、待っている件数(D5)にも入れない。P15 の判定と仕分けの判定は 1 つの関数(`eligibleNeed`)を共有し、第 2 の判定を持たない。P15 が赤のとき、免除と件数が規則から外れることは無い。
   印の持ち主が持ち主の一覧に無い指摘は、`needs` でも外さない(仕分けの ⑤ と同じ厳しい側)。
5. **推移しない。** `needs: [B]` が見るのは B が宣言されているかだけで、B の test case が何を `needs` に書いているかは辿らない。走らせるカタログは全部書く。
6. **`implemented` が無ければ効かない。** 宣言が無い(`declared: false`)とは「全部が範囲の中」であり、`needs` は何も免除しない(形は P15 が見る)。
7. **免除は自然に切れる。** 自分の持ち主と、`needs` に書いたカタログのすべてが宣言されると、その test case はまた求められる。切るための操作も、更新するための操作も無い。

仕分けの規則は、これまでの 1 つの比較に `needs` の分を足すだけである。

```ts
// eligibleNeed: P15 が error にしない id だけを真にする(4 つのカタログ・一覧にある・uses にあり読めている・自分自身でない)
const outOfScope = (id: string) => eligibleNeed(id, mark) && !declared.has(id);
relieve = mark !== undefined && known.has(key(mark)) && (!declared.has(mark.id) || (mark.needs ?? []).some(outOfScope));
```

- 印の型は `ScopeOwner` を広げず、別の型(`AbsenceMark`)で `needs` を持たせる。
- `findingsInScope`(ビルドの関所)は同じ関数を呼ぶので、同じ規則になる。第 2 の規則を持たない。
- 生成器は、仕様の YAML の test case の行(生成ブロックが書き出す行)に `needs` を**書き足さない**。生成ブロックの行に手で足した `needs` は次の `generate` で消える。人が手で書いた test case の `needs` を、生成される文書の表に**表示する**ことは別の話で、D6 が決める。生成テストの file の出し入れは、これまでどおり印(`ownedBy` / `requiring`)が決め、`needs` を読まない。

**D3 P15(error)。 `needs` の形を見る。** `lib/scope/` に新しい検証器を置く。`implemented` を宣言しているかに**依らず**回す(P13 は宣言が無ければ何も言わないが、P15 はそれを真似ない)。綴り違いを、製品が範囲を宣言する前に見つけるためである。

| 当たる場合 | 文面(位置は test case) |
|---|---|
| id が持ち主の一覧に無い、またはその種類が `uses` に無い | `{TC} の needs の {id} は実装の範囲の持ち主ではありません` |
| id が上の 4 つのカタログのどれでもない持ち主 | `{TC} の needs の {id} は、入口のあとに走る実装を持つカタログではありません(needs に書けるのは job-catalog・notification-catalog・auth-flow・external-catalog だけです)` |
| id がその test case 自身の持ち主 | `{TC} の needs に、この test case 自身の持ち主 {id} が入っています` |
| test case が仕組み自身の台帳の行 | `{TC} は仕組みの台帳の行なので needs を書けません` |

- P15 の指摘は印を持たず、範囲で外れない。`tests.available` に依らず回る。
- 持ち主の種類が head で読めなかった(`unloaded`)ときは、「知らない id」とは言わず、`{TC} の needs の {id} は、{kind} が読めなかったため確かめられませんでした` と言う(重さは P14 の同じ場合に合わせて error)。
- 空の並び・重複・キーの閉集合の指摘は、その仕様の読み込みの検査が出す(A0 = action_spec と走査、Q0 = 読み取り、S0 = 画面、T0 = 表、Y0 = use case、H0 = 認証、X0 = 外部連携、Z0 = 保証台帳、J0 = ジョブ、N0 = 通知)。P15 は持ち主の一覧と `uses` と test case の持ち主だけを見る。
- P15 は、`needs` に書いたカタログの実装を、その test が**実際に走らせているか**は見ない(見ない設計である。ヒューリスティックを発明しない)。これは review の確認事項として残す。

**D4 置き場の規則。** test case は、**その test が最初に呼ぶ入口**の持ち主の仕様に置く(操作の Server Action・読み取り・画面・ジョブの worker・通知の handler・認証の callback)。入口を呼んだ後に走る実装が上の 4 つのカタログのものなら、そのカタログを `needs` に書く。それ以外の持ち主(操作・走査の event など)の実装を走らせる test は、その持ち主が範囲に入るまで求められ続ける(Option 8)。`spec_ids` は他の仕様の規則を指してよい。

- 督促の handler を最初に呼ぶ test は、ジョブのカタログ(`jobs.md`)に置く。`spec_ids: [loan.report_overdue]` で操作の規則を指してよい。
- 延滞の報告の Server Action を呼び、そのあと worker に積まれた行を処理させる test は、操作の仕様(`loan-report_overdue-action`)に置き、`needs: [job-catalog]` を書く(D1 の例)。

**D5 報告。** 範囲の外の仕様の要約の行(`verify` の進捗行)に、`needs` で待っている test の件数を足す。**`implemented` を宣言した製品では必ず出す**(件数、または下の未判定)。宣言が無い製品には範囲の要約の行そのものが無く(`partitionByScope` の `report` が `null`)、`needs` は何も免除しない(D2 の 6)ので、何も出さない。P15 は宣言が無くても回る(D3)。内訳の id は `--list-out-of-scope` を付けたときだけ出す(公開される log に持ち主の id を載せない規則と同じ)。

- 数えるのは、**`needs` だけを理由に**外れた指摘(自分の持ち主は範囲の中)である。自分の持ち主が範囲の外で外れたものは、これまでの件数に入り、`needs` の件数には入らない。
- `--list-out-of-scope` では `{TC} → {待っている持ち主の id}` を並べる。
- **「確かめて 0 件」と「確かめられなかった」を分けて出す。** 実装の木を走査できない構成(`tests.available` が偽)では、J8 / N3 などの trace の検査は不在の指摘を出さないので、待っている件数は数えられない。そのときは件数の 0 を出さず、「`needs` で待っている test は未判定(実装の木を走査できませんでした)」と出す。件数(0 を含む)を出すのは、走査できたときだけである。
- 製品は release の前にこの件数を読む。未判定の表示は、0 件の確認としては扱わない。

**D6 生成物の表示。** test case の表(`spec-body`・`job-body`・`notification-body`・`auth-body`・`external-body`・`guarantee-body`・`data-table-body`)は、`needs` がある行にだけ、`spec_ids` の欄の後ろに ` (needs: a, b)` を足す。列は足さない。`needs` を持たない test case の出力は 1 byte も変わらない。

**D7 release の条件。** この ADR は、免除の件数が 0 でなければ release の検査を赤にする規則を**足さない**。範囲を宣言した製品で件数(または未判定)を毎回見せ、一覧を `--list-out-of-scope` で見せるところまでを framework が持ち、release の条件(「release の範囲の仕様とそれが頼る仕様が全部範囲に入っている」)は、これまでどおり製品の手順(known-gaps の 22)に残す。理由は 2 つある。

- 「待っている test がある」状態は、範囲を広げている途中の正常な状態で、framework は製品の release の範囲を知らない。
- 件数を赤にすると、範囲を宣言した製品が、release の範囲の外の依存で止まる。`implemented` の宣言そのものが release の範囲を表す、とは決められない(release の範囲は別の宣言になる。これは release の条件の設計の側で決める)。

**これは穴である**: 免除された test が残ったまま release できてしまうことを、機械は止めない。止めるのは製品の手順と review である。known-gaps の 22 の一部として書き残す。

**D8 導入の順序。** 設計の PR(この ADR)→ PR 2b。

- **PR 2b**: 基準の commit(test と fixture。赤)→ 実装。
  - パーサー: `needs` の読み取り・空・重複・test case のキーの閉集合。**キーの閉集合は PR 2b の最初の commit の組として入れる**(release note が単独で名指せるように)。
  - 台帳: `needs` を持つ構造的な上位の型(`TcRegistryEntry` に欄を足さず、`OwnedTcRegistryEntry` と同じ流儀の 1 つの読み口 `needsOf`)。
  - 印と仕分け: `absentFor` の `needs`・`partitionByScope`・`findingsInScope`・要約の件数(未判定の表示を含む。`implemented` の宣言が無いときは要約を出さず、P15 だけが回ることも test で固定する)。基準の test は、`needs` の id の境界を 1 つずつ固定する: 4 つのカタログの各々・一覧に無い id・`uses` に無い種類・読めなかった種類・自分自身の持ち主・4 つのカタログでない実在の持ち主(範囲の外の表や操作)。後ろの 5 つは免除されず、件数にも入らないこと。
  - P15。
  - 生成物の表示(D6)。
- 製品へは pin の PR で届く。pin の前に、test case のキーが閉集合の 7 つに収まっていることを確かめる(綴り違いや未知のキーが、閉じた版で error になる)。`needs` を書けるのは、キーを知る版へ pin した後である。
- PR 1(J8 / N3 とカタログの持ち主)が先に入っていること。

### 適用範囲

- 仕様の語彙: 全種類の `test_cases[]` に任意の `needs`。
- 検証: P15(error)の新設。`@tc` の突合・仕分け・要約が `needs` を読む。
- `needs` を持たない製品・test case の生成物と検査の結果は変わらない。
- test case のキーの閉集合は、`needs` を書かない製品にも効く(未知のキーを持つ製品は、その pin で error になる)。

---

## Consequences

### Positive（メリット）

- test case を、守る仕様と最初に呼ぶ入口の持ち主に置いたまま、範囲を段階的に広げられる。
- 免除は fail-safe の側に倒れる: 純粋な不在だけ・P15 が error にする id(一覧に無い id・4 つのカタログでない id・読めていない種類・自分自身)は免除しない・推移しない・印を作らない・宣言が無ければ効かない。`needs` の綴り違いは P15 と閉じたキーの集合が見つける。
- 範囲を宣言した製品では、免除の件数(または未判定)が毎回見える。release の前に、待っている test を読める。
- 決定可能性は変わらない(ADR-0003 の決定は動かない)。

### Negative（デメリット・トレードオフ）

- **test が `needs` のカタログの実装を本当に走らせているかは、機械が見ない。** review の確認事項である。書き忘れは、その持ち主が範囲の外のとき test が通らずに残る(求められる側)ので安全の側に倒れる。書きすぎは、test が実際には走らせない持ち主を待って、免除を余分に長引かせる(P15 は自分の持ち主・未知の id・書けない種類の id は止めるが、実在する別のカタログを余分に書くのは止められない)。
- release の検査は、免除の件数で赤にならない(D7)。穴として残る。`needs` に書けるのはカタログだけだが、製品が範囲の外に置き続けるカタログを名指した test は、免除されたまま残る。件数として毎回見え、review の確認事項になる。
- test case のキーの閉集合は、未知のキーを持つ製品を pin で error にする。pin の前の確認が要る(D8)。
- 製品は、`needs` の宣言の分だけ、test case の書き方を覚える。

### Neutral（その他の影響）

- 持ち主の一覧・印の持ち主・`implemented` に書ける id は、これまでの 1 つの一覧のままである。新しい種類の持ち主は増えない。
- ジョブ・通知の test case の `spec_ids` の実在の突合(known-gaps の 24 の残り)は、この ADR の外である。

---

## Alternatives Considered

### Option 1: test を依存先の仕様へ動かす(`needs` を足さない)

- **Pros**: DSL を変えない。
- **Cons**: test と、守る仕様(`spec_ids`)が持ち主で離れる。操作の仕様から、その操作の test を引けない。
- **Why rejected**: 置き場の規則(D4)が、持ち主と守る仕様の両方を保てない。

### Option 2: 範囲の宣言(`implemented`)の側に、test の依存を書く

- **Pros**: test case の文法を変えない。
- **Cons**: 範囲は持ち主の id の並びで、test 1 件の依存を持てない。test の増減のたびに製品の宣言を直す。
- **Why rejected**: 依存は test の性質で、範囲の性質ではない。

### Option 3: `spec_ids` から依存先の持ち主を導く

- **Pros**: 新しいキーが要らない。
- **Cons**: `spec_ids` はドメインの仕様 ID(A8 の値域)で、持ち主の id とは別の名前空間である。値域を広げると A8 の意味が変わり、持ち主を持たない保証台帳の行などで曖昧になる。
- **Why rejected**: 意味が重なると、どちらの検査も何を見るか言えなくなる。

### Option 4: ALL(`needs` のすべてが範囲の外のときだけ免除する)

- **Pros**: 免除が狭い。
- **Cons**: test は、依存先のどれが欠けても通らない。1 つでも範囲の外にあれば test は通らず、免除しなければ範囲を広げる途中の製品が止まる。
- **Why rejected**: 免除の目的(通らない test を求めない)に合わない。

### Option 5: 推移を辿る(B の test case の `needs` も数える)

- **Pros**: 書く量が減る。
- **Cons**: 免除の理由が、他の test case の宣言に依って変わる。どれが理由かを review で読めない。
- **Why rejected**: 走らせるカタログを全部書かせる方が、読めて、fail-safe である。

### Option 6: 免除の件数が 0 でなければ release の検査を赤にする

- **Pros**: 免除が残ったまま release できる穴を塞ぐ。
- **Cons**: framework は製品の release の範囲を知らない。範囲を広げている途中の正常な状態も止める。
- **Why rejected**: D7 のとおり。release の条件の設計の側で決める。

### Option 7: 未知のキーを引き続き黙って無視する

- **Pros**: 既存の製品に影響しない。
- **Cons**: `need:` のような綴り違いが「効かない免除」になっても気づけない。
- **Why rejected**: `needs` を足す変更と同じ安全の議論の中にある(D1)。

### Option 8: `needs` に任意の持ち主の id を書かせる

- **Pros**: 規則が 1 つである(`implemented` に書ける id と同じ)。
- **Cons**: 範囲の中の操作の test が、決して宣言されない画面などを `needs` に書くと、その test はいつまでも免除されたままになる(余分に書いても P15 は止められない)。
- **Why rejected**: 実例はカタログ(ジョブの worker・通知の handler)だけで、広げる根拠が無い。2 つ目の独立した実例が出たら広げる。カタログでも、実行時に走る実装を持たないもの(保証台帳・設定・デザイントークン)は、名指す正しい場面が無いので含めない。

---

## Implementation

### Tasks

- [ ] 設計の PR(この ADR・書き方の文書の 1 行の案内・known-gaps の 22 の書き換え)の review の収束と merge
- [ ] PR 2b の基準の commit(パーサー・台帳・印・仕分け・要約・P15・生成物の表示の test と fixture。赤)→ 実装
- [ ] PR 2b の中で、書き方の文書(action-spec-writing の `test_cases`)に `needs` の節を足し、案内の 1 行を置き換える。検査の対応表(C21 の A 群の文: 閉じたキー・C26 の P15 と仕分けの規則)と development-flow の「実装の範囲」を、検査が実在するようになったときに書く(この PR では、まだ無い検査を主張しない)
- [ ] known-gaps の 22 の書き換え(この PR で行う: `needs` が見る辺と、release の件数が穴であること)
- [ ] pin の PR の前に、製品の test case のキーが閉集合に収まっていることを確かめる

### Timeline

- 開始: 2026-12-02(設計の PR)
- 完了予定: 未定(PR 2b は PR 1 が merge され、release された後)

---

## Related Decisions

- **Supersedes**: None
- **Superseded by**: None
- **Related**: [ADR-0003](./ADR-0003-constrained-spec-dsl.md)(表現力の制限。キーを 1 つ足すが、式は足さない)・[ADR-0012](./ADR-0012-db-as-authority.md)(DB が権威。持ち主の宣言と実装の突合の背景)・[ADR-0020](./ADR-0020-boundary-rows.md)(同じ形の設計の PR)
- **Blocks**: None
- **Blocked by**: F14 PR 1(J8 / N3 とジョブ・通知のカタログの持ち主)

---

## References

- [dsl-extension-triage.md](../../process/common/specification/playbooks/dsl-extension-triage.md)
- [action-spec-writing.md](../../process/backend/specification/standards/action-spec-writing.md)(`test_cases` の節。`needs` の書き方は PR 2b で入る)
- [development-flow.md](../../process/common/development-flow.md)(実装の範囲・設計の PR を先に分ける場合)
- [known-gaps.md](../../../known-gaps.md)(21・22・24)

---

## Notes

- **この PR は、まだ無い検査の行を対応表に足さない。** P15・test case のキーの閉集合・`needs` を読む仕分けは PR 2b で入る。enforcement-matrix の C21(A 群)と C26(P 群・仕分け)は、検査が実在する PR 2b で書き換える。実在しない検査を表に載せると、表が嘘を言う。
- **用語。** `needs` / `owner` / `excused` は、仕様のキーと検査の語としてそのまま英語で使う。新しい日本語の造語は足さない。
- **免除の件数を数える範囲は、`needs` だけが理由のものに限る。** 自分の持ち主も範囲の外のときは、`needs` が無くても外れたので、`needs` の件数に入れない(`needs` が実際に効いた分だけを数える)。
