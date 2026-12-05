---
doc_type: decision
scope: common
id: ADR-0025
status: accepted
targets: [spec_dsl, verification]
date: 2026-12-05
norms: [PRIN-0001, PRIN-0008, PRIN-0009, ADR-0003]
---

# ADR-0025: 利用者の操作が起こす外部への書き込みを、同期の呼び出しとして宣言する — `external_spec` に `invocation: user_sync` を足し、予約の行・利用者による再操作・掃除・冪等の根拠・呼び出しの境界をひと組で必須にする

## Status

accepted (2026-12-05)

設計の PR の merge が採択である。review が収束しないうちは merge しない([development-flow.md](../../process/common/development-flow.md)「設計の PR を先に分ける場合」)。

---

## Context

### 背景

ARCH-BE-0014 は、外部の状態を変える呼び出しを outbox ジョブ経由 + 冪等キーに限り、同期で呼べるのは読み取りと LLM の応答だけとしている。この決まりが前提にしたのは、**システムが自動で再試行する書き込み**である。ワーカーは少なくとも 1 回の実行(at-least-once)なので、再実行が害にならないよう冪等キーが要る、という筋である。

**前提にしていない書き込みがある。** 利用者が押した操作の中で外部に 1 つ物を作り、その結果(コードや URL)を同じ応答で返す形である(題材 library なら、閲覧室の入室コードを外部の入退室サービスに発行して画面に出す)。この形では、失敗したときの再試行は利用者の再操作であり、ワーカーの再実行ではない。いまの決まりの中で書けるのは、行 + ジョブを同じトランザクションで作り、ワーカーが外部を呼んで結果を埋める形だけである。応答のあとの即時実行でふだんは数秒で済むが、画面は「準備中」を持ち、結果を見に行く動きが要る。

**同期で呼ぶ向きを足すだけでは危ない。** 外部の呼び出しとドメインの書き込みは 1 つのトランザクションに入らないので、次の壊れ方が出る。

- 利用者の連打や再読み込みで、同じ物が二重に作られる。
- 外部には作られたが、結果を行に書く前にリクエストが死ぬ(孤児)。
- 応答が返らず、外部に作られたかどうかが分からない(曖昧な失敗)。
- 外部が遅いとき、利用者のリクエストがその分待つ。

### 前提条件

- 外部の状態を変える呼び出しの安全性は、「二重に反映されない」「孤児が永久に残らない」「失敗がどこにも隠れない」の 3 つで見る(PRIN-0009 の失敗を隠さない向き)。
- 仕組みは特定の外部サービスの性質に依存しない。外部が冪等キーを受ける場合と受けない場合の両方で、同じ形が成り立つ必要がある。

### トリアージの記録

[dsl-extension-triage.md](../../process/common/specification/playbooks/dsl-extension-triage.md) の順に判定した。

1. **迂回パターン集と突き合わせ、形を変えて解けるか。** 行 + ジョブの形(今の決まり)で解ける。ただし結果が同じ応答で返らず、画面に「準備中」と見に行きが要る。これは仕様の痩せではなく、利用者の待ち方の変更である。**迂回は解として残す**(`invocation` を書かなければ今のまま)。迂回パターン集に、同期の外部書き込みに当たる型は無い。
2. **別の関心事の見方。** 安全性の見方では、同期の呼び出しが危ないのは「再試行の主体が曖昧なこと」であり、同期そのものではない。主体を利用者に固定し、二重・孤児・曖昧な失敗に 1 つずつ歯止めを置けば、同期でも前の決まりと同じ 3 つの安全性を保てる。
3. **2 実例ルール。** 実在する実例は 1 つ(外部が冪等キーを受けない発行)である。2 つ目は一般に知られた形(外部が冪等キーを受ける書き込み)で、この木にも製品にも実例が無い。それでも**先に決める理由を書く**: この軸が無いと、製品は action から外部を直に呼ぶ即席の同期書き込みを足し、二重・孤児・曖昧な失敗の歯止めを各自が(または誰も)実装する。後から足すと、先に入った即席の形を直す移行が要る。これは安全性に関わる軸を、無いまま使わせない側へ倒す例外である。題材 library に、キーを受ける形と受けない形の宣言を 1 つずつ足して接地する(Tasks)。

---

## Decision

### 決定内容

**`external_spec` の `direction: outbound` かつ `effect: write` の行に、呼び方の軸 `invocation`(`outbox` / `user_sync`)を足す。** 省略は `outbox` で、いまの決まりのままである(opt-in。既存の製品は動かない)。

**これは製品固有の抜け道ではなく、kaninabe が標準の経路として用意する形である。** 製品が書くのは、(1) 外部連携の行(`invocation: user_sync` と、外部が冪等キーを受けるかどうか)、(2) 予約の行の entity の state と業務キー(ドメインの宣言)、(3) 操作の宣言(action_spec の `external: {連携 id}`)、(4) 外部と話すアダプタ、(5) 掃除の 2 本の job_spec の行(カタログの閉世界なので、宣言は製品が書く。`implementation` が指す本体は生成された配線で、Cron の結線は J2・J3 の既存の決まりのまま)だけである。**予約の行を取る処理・二重を止める確認・外部の呼び出しの振り分け・`external_failure` のエラー・掃除の 2 本は、宣言から生成され、実行は `@kaninabe/runtime` の 1 つの段取りが持つ**(受信口と同じ形。製品は段取りを手で書かない)。`runner: manual` も例外の口も使わない。

`user_sync` の行だけが、その port の書き込みの口(`issue`)を、`external` を宣言した操作の**生成された実行**から同期で呼べる。次の 5 つの条件がひと組で必須である。

**1. 予約の行を先に取る(`reservation`)。** 外部を呼ぶ前に、同じ DB の書き込みで予約の行(ドメインの entity。state `pending`)を作る。**二重の発行を止めるのは、その entity の業務キーの `uniqueness`**(例: 同じ利用者・同じ対象について 1 本)で、`where` を `pending` と `confirmed` の state に絞る。**予約の行の id が主キーで一意であることは、二重を止めない**。`where` に絞るので、`fail` で行を閉じれば一意の枠が開く。テナントの境界は通常の `keys` の規則に従う。確定(結果を行に入れて `confirmed`)は外部を呼んだあとの別の書き込みである。**予約・確定・失敗・期限切れ・回収はすべて通常の遷移・作成として state_spec と access_spec に宣言し、利用者や製品が使う新しい書き込みの口は作らない**(世代を扱う内部の RPC `take_generation` / `confirm_external` / `fail_external` は、生成された `external` の段だけが呼ぶ生成専用の口で、これは許す)。行は `reservation: { entity, owner_field, pending, confirm, fail, expire, recover, reconcile_field, checked_field, released_field, inflight_field, expires_field, result_fields, reconcile_after_ms, expires_after_ms, request_budget_ms }` で、state・event・列の名前を指す。**`confirm`・`fail`・`expire`・`recover` は `by: [system]` だけ**で(生成された実行が内部の実行者として起こす。利用者が結果の欄を書ける口を access_spec に作らない。X9 が見る)、`from` は `pending` だけ(**条件付きの遷移**。行を読んだあとの結果は、`pending` のまま残っている行にだけ効く)。予約を作る作成だけが利用者のロールの規則を持つ。`owner_field` は予約を作る利用者の識別を入れる列で、**作成のとき実行者の欄から入る**(利用者が値を渡せない。X9 が見る)。**`result_fields` は確定が書く結果の列(コードなど)で、system 専用の `writes` の列であり、`confirm` の更新が世代の一致・`pending` の条件と同じ 1 回の条件付きの更新で state と一緒に書く(X9 が人間のロールの規則が無いことを見る)。`reconcile_field` / `expires_field` / `inflight_field` は null 可の列だが、**最初の呼び出しは予約を作る書き込み自体が始める**: その書き込みが `inflight_field` に `now + B`(最初の呼び出しの世代。`inflight_after_ms` は無い)を、`reconcile_field` と `expires_field` に DB の時計と宣言の `reconcile_after_ms` / `expires_after_ms` から入れる(`take_generation` は呼び直しにだけ使う)。第 2 部(PR B)が入ると、`pending` の行で 3 つの列が null のものは無くなる。**第 1 部の X9 はこの null にならないことを機械では見ない**(見るのは予約の表が `ddl_migration` を持つことだけ)。**表の check 制約は、それを満たす値を書く生成される作成の書き込みと一緒に第 2 部で入れる**(null だと走査に拾われず永久に残る)。**`inflight_field` は、生成される作成の書き込み(PR B)が入れる**ので、この check の対象には含めない。**生成された実行は、内部の実行者(system)を、この `external` の段の中でだけ使う**。この識別は生成された段からだけ到達でき、製品のコードからは呼べない。

**2. 再試行は利用者である(ジョブのリトライは無い)。** `retry: none` に固定する。失敗は、共有の 3 分類(`guard_unsatisfied` / `forbidden` / `invariant_violation`)のほかに、固有のエラー種別 `external_failure` として操作の結果に載り、画面は再操作を促せる。**失敗は 2 種類に分け、アダプタが型で返す**(`rejected` = 外部が作らなかったと確かに返した / `unknown` = それ以外すべて)。タイムアウト・接続断・応答の欠落・**同じキーの呼び出しがまだ進行中という応答(409 等)**は `unknown` である。アダプタが `rejected` を返してよいのは外部の明示の拒否だけで、判断がつかなければ `unknown`(X6(c) と X1 の拡張が、`issue` の戻りがこの型であることを見る)。

- **呼び出しは同時に 1 つだけである(`inflight_field`)。** **呼び直し**を始めるたびに(最初の呼び出しは予約を作る書き込み自体が始める)、**条件付きの書き込み**(`inflight_field` が現在より前のときだけ。2 つの呼び直しが同時に通らない)で `inflight_field` に `now + B`(`B = timeout_ms + request_budget_ms`)を書く。**前の呼び出しが終わりうる時刻(`inflight_field`)より前は、呼び直しを始めない**(画面は「処理中です」を出す)。最後の呼び出しの開始時刻は `inflight_field − B` で、アダプタは自前の記録を持たない。**呼び出しを始める側が書いた `inflight_field` の値が、その呼び出しの世代である**。呼び直しの取得は 1 回の条件付きの更新で、`pending`・`owner_field` が今の実行者・呼び出しの締め切りの前・`inflight_field` が現在より前(時刻は常に DB の時計で比べる)、を同時に確かめ、`inflight_field` を新しい値に書き換える。`confirm` と `fail` の更新は、**自分が取った世代(`inflight_field` の値)と今の値が一致するときだけ**効く(呼び直しが世代を取っていれば、先の呼び出しの結果はこの更新で拒まれる。遅れた確定の競合の規則へ回る)。`inflight_field` と `released_field` は、system 専用の `writes` の規則で、生成された `external` の段だけが書く。これで、ある呼び出しの結果が出た時点で、同じ予約に並行して動いている呼び出しは無い。
- **同じ id の再操作が既存の行を返すとき**、それだけでは `issue` を呼ばない: `confirmed` なら保存した結果を返し外部は呼ばない。`pending` なら `take_generation` を試み、成功したときだけ同じキー(`external_key`)で `issue` を呼び、結果を新しい世代で `confirm` / `fail` する。失敗(別の世代が進行中・別の持ち主・呼び直しの締め切りの後・`reconcile` の外部)なら `issue` を呼ばず、`external_failure` の「確認中」(in-progress の種別)で答える(`reconcile` は呼び直さないので、`pending` への再操作は常に「確認中」)。`failed` なら保存した結果を返す(`expired` という state は無い。`expire` の遷移は `failed` へ行く)。
- **`rejected`**: **その予約の最初の呼び出し**(予約を作った直後の呼び出し)が `rejected` なら(上の `inflight_field` により、他の呼び出しが並行して動いていないことは保証されている)、実行が `fail` の遷移で予約の行を閉じ、`released_field` を書き、一意の枠を開ける。再操作は新しい予約である。**呼び直し(同じ予約の 2 回目以降)の `rejected` では閉じない**: 以前の `unknown` の呼び出しが外部で未確定のままかもしれず、今回の拒否はそれを不成立にしないので、行は `pending` のまま残り、掃除が予約単位で決める(最初の呼び出し以外で枠を開けるのは、掃除の確かめだけ)。
- **`unknown`**: 行は `pending` のまま残し、**枠は開けない**。再操作の**呼び出しを始められる締め切りは、`reconcile_field` から、呼び出しが終わりうる最長の時間 `B = timeout_ms + request_budget_ms` と、外部が受け取って反映を確定するまでの時間 `S = receive_ms + settle_ms`、物が一覧に見えるまでの時間 `W`(`reconcile` なら `list_visibility_ms`、`external_key` なら 0)を引いた時刻**(予約を作るとき `reconcile_after_ms` から入る `reconcile_field` が基準)である。つまり、最後の呼び出しは遅くとも `reconcile_field − S − W` までに終わり、掃除が確かめるときには、その呼び出しは確定し、作られた物は見える。それまでの間だけ、同じ業務キーの `pending` の行を見つけ、**その行の `owner_field` が今の実行者と同じときだけ**、`external_key` の外部なら**その行の id で呼び直す**(同じ結果が返る)。別の利用者の行なら結果を渡さず「確認中」で拒む。`reconcile` の外部、またはその締め切りを過ぎたあとは、**呼び直さない**(掃除が確かめている最中の行に、新しい呼び出しを足さないため)。一意に当たって拒まれ、画面は「確認中です」と、あと何分で再操作できるかを出す。その上限は `expires_after_ms` に掃除の周期を足した値で、**外部が応答していて、アダプタが「分からない」を返さない間に限る**。確かめが成功しない行は `pending` のまま枠を保ち、`expires_field` を過ぎても確かめが成功していない行は、掃除の実行がログに出す(失敗を隠さない — PRIN-0009)。

**3. 掃除を宣言する(`cleanup`)。** リクエストが途中で死んだときの取り残しを、必ず閉じる。行は `cleanup: { reconcile_job, expire_job, interval_ms }` を持ち(`interval_ms` は掃除の周期。X9 は `scheduler: host` なら cron 式と食い違わないことを、それ以外は宣言の値を見る)、2 本の job の実装の本体は、生成された配線が `@kaninabe/runtime` の段取りを呼ぶ(製品は書かない)。**順序を、2 つの期限で固定する。**

- **`reconcile_job`**(`fires` = `reservation.recover`、`due_from` = `{entity}.{reconcile_field}`)。対象は **`reconcile_field` を過ぎた `pending` の行**と、**閉じたが外部の物がまだ片づいていない行**(`failed` で `released_field` が空の行。下の取り消しの掃き出し)の 2 つで、**状態で排他的に分ける**。
  - **`pending` の行は回収だけ**: 外部を確かめる(`find`。`external_key` なら行の id で、`reconcile` なら一覧を引いて目印の行 id と突き合わせる)。結果は 3 値で、**`found`** なら `recover` で行に回収して `confirmed` にする(**取り消さない**)。**`absent`** なら `checked_field` に時刻を書く。**`indeterminate`**(外部が確かな不在を言えない・一覧がまだ見えない・応答しない)なら何も書かず、行は `pending` のまま次の周期に回る。
  - **`failed` で `released_field` が空の行は取り消しだけ**: `find` で外部の物が見つかれば `revoke` し、見つからないことが確かめられた、または `revoke` が成功したら `released_field` に時刻を書く(`rejected` で閉じた行は、閉じるとき `released_field` を書く)。`revoke` が失敗した行は `released_field` が空のまま残り、次の周期が拾い直す。**これが取り消しの完了の記録で、行は `released_field` が入るまで保持する**(保持の期限は無期限。data-retention の既定のとおり)。`reconcile` の外部で一覧に見える期間を超えて古い行は、`released_field` が空のまま残ったことを掃除がログに出す。
  - `revoke` は冪等で、すでに取り消された物は何もしない。`find` は **`confirmed` の行の物を取り消す対象にしない**。
  - `checked_field`・`released_field` は、`recover` の遷移とは別に、system だけが書ける `writes` の規則として access_spec に宣言する(X9 が、これらの列を書ける人間のロールが無いことを見る)。
- **`expire_job`**(`fires` = `reservation.expire`、`due_from` = `{entity}.{expires_field}`)。**`checked_field` が、最後の呼び出し以降の確かめで入っている `pending` の行だけ**を `failed` で閉じる。最後の呼び出しは `reconcile_field − S − W` までに終わる(上の締め切り)ので、`reconcile_field` を過ぎたあとの `checked_field` は、最後の呼び出しの結果が見える時点の確かめである。確かめが `indeterminate` で入らなかった行は `pending` のまま枠を保つ。**`expires_field` は `reconcile_field` より少なくとも掃除 1 周期分あとである**(`expires_after_ms` が `reconcile_after_ms` に掃除の周期を足した値を超える。X9 が見る)。
- **`reconcile_field` はリクエストが生きられる最長の時間より後である**: `reconcile_after_ms` は `timeout_ms` に `request_budget_ms`(行に宣言する、実行基盤が 1 回のリクエストに許す最長の時間。ADR-0007)を足した値を超える。X9 はこの算術を見る。`request_budget_ms` が実際の実行基盤の上限と合っていることは検証器の外の宣言(`timeout_ms` と同じ性質)で、ハンドブックの外部連携の章に値を出して、レビューが見られるようにする。

- **外部が守る約束(`contract`)を宣言する。** 「不在の確認」が閉鎖の根拠になるのは、外部がそう約束するときだけである。行に `contract` を宣言する。共通の 2 つがある。`receive_ms` は**呼び出しの開始から外部がそれを受け取るまでの最長の時間**(ネットワーク・外部の待ち行列を含む。呼び出し元のタイムアウトは、外部が受け取る期限を決めない)、`settle_ms` は**外部が受け取った呼び出しを最終的に反映するか取りやめるまでの最長の時間**(これを過ぎた時点で、まだ反映されていない呼び出しは、あとから反映されない)である。以下 `S = receive_ms + settle_ms` とする。さらに、`external_key` なら加えて `key_ttl_ms`(外部が冪等キーを覚えている期間)、`reconcile` なら加えて `list_visibility_ms`(作られた物が一覧に見えるまでの最長の時間)を持つ。**`find` の `absent` は、「いま見つからない」ではなく、「この予約のこれまでの呼び出しがすべて確定し、今後も反映されない」と確かめられた場合に限る**(最後の呼び出しの開始から `S` を過ぎていない間は `indeterminate`。外部が、その呼び出しの処理完了か取り消しを直接確認できる口を持つ場合に限り、`S` を待たずに `absent` を返せる)。X9 は、`key_ttl_ms` が `expires_after_ms` を超えること(閉じたあとの遅れた効果を、同じキーが止める)、`reconcile_after_ms` が `B + S + W`(`B = timeout_ms + request_budget_ms`、`S = receive_ms + settle_ms`、`W = list_visibility_ms`。`external_key` では `W = 0`)を超えること(確かめる時点で呼び出しは確定し、物は一覧に見える)を見る。呼び直しの窓は空になりうる(`reconcile_after_ms` が `2B + S + W` 以下なら、呼び直しは始められず、行は掃除に任せる)。窓を残したいなら `reconcile_after_ms` を大きく宣言する。**`B + S + W` で競合しないという言い切りは、`receive_ms`・`settle_ms`・`list_visibility_ms` が外部の実際の約束であることが前提**である。取り消しの掃き出しは、`released_field` が空のまま `key_ttl_ms`(`reconcile` なら一覧に見える期間)を超えた行を、掃除の実行がログに出す(キーの有効期間が切れたあとの `find` の「不在」を、完了として扱わない)。**約束を宣言できない外部は `user_sync` を使えない。** 値が外部の実際の約束と合っているかは、コードの接地(X6)の外にある宣言であり、アダプタの契約テスト(実装の受け入れ条件)と、ハンドブックに出す値をレビューが見ることで担保する。

`expire` と `recover` の入口は、`scans` の行と job の `fires` の 1 対 1 の対応で J2・A10 が見る(1 本の job の `fires` は 1 つなので、2 本に分ける)。**`confirm` と `fail` の発火元は `external` の段で、A10 の充足に 5 つ目の条件として足す**(受信の `emits` と同じ形。`unscanned` を書かせない)。J2 の「`scans` の行は発火元をちょうど 1 つ」は、この 2 つの event には適用しない(`scans` の行を持たない)。**ただしこの 2 つの event を、ジョブの `fires`・sign_in の `runs`・受信 Webhook(`direction: inbound`)の `emits` のどれかが並んで起こすと、`external` の段と合わせて 2 本以上になりエラー**(J2。`scans` の行の有無によらない)。

**遅れた確定の競合。** 生成された実行が、外部を呼んだあとの `confirm` が拒まれた(先に `recover` / `expire` が走った、または呼び直しが世代を取った)場合は、**行の今の state を読んで分ける**: **`pending` のまま(別の世代が行を持っている)なら何もしない**(その世代の持ち主か掃除が決める。呼び直しが同じ外部の物を確定するところかもしれないので、取り消さない)。`recover` で `confirmed` になっていて同じ外部の物を指す・同じキーの 2 つ目のリクエストと外部の物を共有している、なら**何もしない**。`failed`(`expire` が閉じた)なら、外部の物を `revoke` する(取り消せなければ `reconcile_job` が拾う)。確定した物を取り消さない。

**4. 冪等の根拠(`idempotency_source`)を、外部の性質ごとに 2 通りで認める。** `user_sync` の行が選べるのは次の 2 つだけである(`none` と `local_ledger` は書けない)。

| 外部の性質 | 書き方 | 二重と孤児をどう閉じるか |
|---|---|---|
| 冪等キーを受ける | `external_key`。**予約の行の id を冪等キーとして渡す**(ジョブ id ではない) | `unknown` のあとの再操作は同じ行の id で呼び直すので同じ結果が返る。掃除は、`reconcile_field` を過ぎた行の id で外部に問い合わせて結果を回収する |
| 冪等キーを受けない | `reconcile`(**`idempotency_source` の新しい値**)。**予約の行の id を外部の物の目印(名前・メタデータ・注記)に載せ**、掃除が外部の一覧を引いて突き合わせる | 二重は予約の行の一意が**呼ぶ前に**止め、孤児は掃除が**あとから**見つけて回収か取り消しをする。**目印を載せられない外部は `user_sync` を使えない**(行が書けない) |

**`reconcile` は ARCH-BE-0014 / X6 の「台帳」ではない。** X6 の `local_ledger` は、アダプタが送る前に台帳を引いて重複を防ぐ形である。`reconcile` は事前の防ぎ(予約の行の一意)と事後の修復(突き合わせ)の組で、X6(c) は値ごとの接地先を足す: `reconcile` は、`reservation` が X9 を満たすこと・`reconcile_port` が `find` と `revoke` を持つこと。`none` を書けないのは、利用者の連打と `unknown` が二重反映になるからである。

**5. 同期はこの 1 種類だけに許す(呼び出しの境界)。** 読み取りと LLM の応答のほかに、同期で外部の状態を変えてよいのは `user_sync` の行だけである。口は **2 つの IF(別々の DI の束縛)**に分ける: `port`(書き込みの口 `issue`)は、その操作の生成された実行からだけ、`reconcile_port`(`find` / `revoke`)は、生成された掃除の配線と、上の遅れた確定の取り消しを書く同じ実行からだけ、import できる。ワーカー・受信口・画面・手書きのコードからは、どの IF も import できない(層の境界が、`sdk-homes` と同じ生成表で見る)。**メソッドの呼び分けを import で見ようとはしない**(IF を分けることで、import の単位が口の単位になる)。

**action の宣言と生成。** action_spec に `external: {連携 id}` を書く(新しい key。書き方は action-spec-writing.md に足し、A15・X9 が読む)。この操作は「予約を作る → `issue` → `confirm` か `fail`」を踏む**生成される実行計画の新しい段**(`external`)になり、実行は唯一の実行器(run-plan)が持つ。外部の呼び出しが 2 回の書き込みのあいだに入るので、計画の「1 回の書き込み」の前提を、この段に限って広げる(実装の PR の主な仕事)。`runner: manual` は使わない。A15 の両方向(導出できるのに manual、導出できないのに宣言なし)は残し、**導出できる操作の範囲に、この段を持つ操作を足す**(A15 の導出の規則が広がる)。

### 各検査と生成物への効き

| 検査 | 新しく見ること |
|---|---|
| X0 | `invocation` の値域。`user_sync` ⇒ `reservation`・`cleanup`・`reconcile_port`・`retry: none`・`idempotency_source` が `external_key` か `reconcile`・`timeout_ms`(既存)。`invocation` は `effect: write` の outbound だけが持てる(逆向きも禁止) |
| X9(新) | `reservation` の entity・state・event・列の実在と対応・`confirm` / `fail` / `expire` / `recover` が `by: [system]` だけで `from` が `pending` だけ・予約の entity に**業務キーの `uniqueness` があり `where` が `pending` と `confirmed` に絞られていること**・`cleanup` の 2 つの job が job_spec に実在し `fires` が `recover` / `expire` であり `due_from` が `reconcile_field` / `expires_field` を指すこと(`scans` ↔ `fires` の対応は J2 が持つ。X9 は外部連携の行から job を指す向きだけを足す)・`reconcile_after_ms` が `timeout_ms + request_budget_ms` を超え、`expires_after_ms` がそれに掃除の周期を足した値を超えること・`contract` の値が上の大小(`reconcile_after_ms > timeout_ms + request_budget_ms + receive_ms + settle_ms + list_visibility_ms`)を満たすこと・結果の欄を書ける人間のロールの規則が無いこと。ハンドブックに、再操作できるまでの上限(`expires_after_ms` と掃除の周期)を出す |
| X6(c) の拡張 | `reconcile` の値の接地先(`reconcile_port` の `find` と `revoke`。`external_key` の行も `find` を持つ)。`issue` が予約の行の id(`reservationId`)を仮引数で受ける署名(**本体は読まない**。外部への素通しはアダプタの契約テストが担保する。契約テストはレビューの受け入れ項目で、機械は見ない)。`issue` の戻りが `rejected` / `unknown` の型であること |
| X1 の拡張 | `user_sync` の行のアダプタが `port` と `reconcile_port` の 2 つの IF を実装し、**どちらの方式でも** `find`(`found` / `absent` / `indeterminate` を返す)と `revoke` を持つこと。**実装の単位**は export したクラス / ファクトリだけで、export しないクラスは `implements` を書いても数えない。同じ port を実装する export した単位が 2 つ以上、またはファクトリの `return` がオブジェクトリテラル 1 つに決まらない形(複数・読めない戻りの混在。`return new X()` で別のクラスへ委ねる形は読まない。`export default class`・`export { A as B }`・`ns.Port` は読み、名前のない default のファクトリは単位に数えない)は曖昧でエラー(契約テストが対象にするのは export した実装) |
| action の検査(A15・A10 の拡張) | `external` を宣言した操作は、導出できる(生成される)ものとして扱う。`external` の連携が `user_sync` であること、その `reservation.entity` の作成を宣言した操作であること。A10 は `confirm` / `fail` を `external` の段で充足とみなす |
| 責任の分け方 | A10 の発火元と A15 の導出は宣言の検査の拡張、J2 は宣言の接地でありジョブの実行順の証明ではない。順序は 2 つの期限(`reconcile_field` / `expires_field`)の大小として X9 が見て、実行時は `reconcile_job` が `checked_field` を書くことで守る。X6 はコードの接地であり、外部サービスの保証そのものではない(保証は `contract` の宣言とアダプタの契約テスト)。実装の PR の受け入れ条件に、この分担を揃える |
| 呼び出しの境界(ESLint の層) | 上の 5 の 2 つの IF の import 元を生成表で見る(宣言していない呼び出し元は error) |
| ハンドブック | 外部連携の章に、`user_sync` の行を「利用者が待つ経路・再操作できるまでの上限・取り残しの掃除の宣言」つきで並べる |

### 既存の product への効き

`invocation` を書かない既存の行は何も変わらない。version の上げ方は実装の PR が決める(新しい軸・値・key の追加で、既存の宣言は有効)。

### 範囲外

- 利用者を待たせない向き(行 + ジョブ)は変えない。外部が遅い、または同期で待たせたくない書き込みは、これまでどおり `outbox` で書く。
- 同期の**読み取り**・LLM の応答の決まりは変えない。
- 外部の物の**有効期限**・**複数の物の同時発行**は扱わない(1 回の操作が 1 つの物を作る形だけ)。
- 目印も冪等キーも受けない外部の孤児を見つける手段は作らない(`user_sync` を使えない、という線で閉じる)。
- 実行基盤が関数を強制終了した場合(`timeout_ms` より前に落ちる場合)は、「結果が分からない失敗」と同じ扱いで掃除が閉じる。

### 適用範囲

`external_spec` の outbound の write の行、job_spec の走査の行、state_spec / access_spec の予約の entity、検証器の X 群・A15 と層の境界、生成されるハンドブック。

---

## Consequences

### Positive（メリット）

- 利用者を待たせず、失敗がその場で分かる経路を、二重・孤児・曖昧な失敗に歯止めを置いたまま宣言できる。
- 外部が冪等キーを受けるか受けないかの両方で同じ形(予約の行 + 取り消し可能な掃除)が成り立つ。特定の外部サービスに依存しない。
- 掃除(a)は既存の走査と A10 / J2 にそのまま乗るので、新しい仕組みは増えない。

### Negative（デメリット・トレードオフ）

- 外部が遅い・落ちているとき、利用者のリクエストが `timeout_ms` まで待つ。待たせたくない経路は `outbox` を選ぶ。
- 実行計画に、外部の呼び出しを 2 回の書き込みのあいだに挟む段(`external`)を足す。実装の PR が大きくなる(段取りは `@kaninabe/runtime` に 1 回だけ書く)。
- 孤児は掃除の周期のあいだ外部に残る(予約の行があるので二重発行にはならない)。
- 目印を載せられない外部は使えない。その場合は `outbox`。
- 1 つの書き込みが 複数の宣言(外部連携の行・予約の entity・action の `external`・走査の行 2 本)に分かれる。X9 が結ぶので、片方が欠ければ verify が落ちる。

### Neutral（その他の影響）

- ARCH-BE-0014 の「外部の状態を変える呼び出しは outbox 経由(MUST)」と「同期は読み取りと LLM の応答に限る」は、`user_sync` を明示の例外として書き換える(実装の PR)。
- 予約の entity の state は製品が名づける(体系は state 名を固定しない)。

---

## Alternatives Considered

### Option 1: 同期の呼び出しを一般に許す(宣言の軸を足さない)

却下。二重・孤児・曖昧な失敗に歯止めが無いまま、action が外部を直に呼ぶ口が開く。ARCH-BE-0014 が outbox に限った理由(再実行で二重にならない)を丸ごと失う。

### Option 2: outbox の行 + ジョブのまま、利用者の画面で待つ(今の決まり)

却下しない。この形は `invocation` を書かない行として残る。ただし、結果が同じ応答で返らず「準備中」と見に行きが要る。利用者が再操作する書き込みには、待たせる分だけ利便を損なう。

### Option 3: 予約の行を作らず、外部を先に呼び、行は結果で作る

却下。二重の発行を止める一意の枠が無く、連打で外部に 2 つ作られる。外部を呼んだあとに行の作成が落ちると孤児が出て、行に残る印が無いので掃除が結べない。

---

## Implementation

### Tasks

- [ ] 設計の PR(この ADR と一覧の登録)の review の収束と merge
- [ ] 実装の PR。基準の commit を先に置く: external-spec-writing.md(`invocation` と 5 つの条件・X9・X6(c) と X1 の拡張・action_spec の `external`)、ARCH-BE-0014(MUST と同期の例外の書き換え)、job-spec-writing.md(掃除の走査の行の書き方)、テンプレート、enforcement-matrix.md
  - 題材 library に、冪等キーを受ける形と受けない形(`reconcile`)の宣言を 1 つずつ足す(予約の entity・走査の行 2 本を含む)
- [ ] 同じ PR の実装: ローダー(X0)・X9・X1 の拡張・層の境界・ハンドブックの章・生成される期待ファイル
- [ ] 同じ PR で version を上げ、`## Action for a product` を書く

### Timeline

- 開始: 2026-12-05(設計の PR)
- 完了予定: 未定(設計の PR → 実装の PR の順に、1 度に 1 本)

---

## Related Decisions

- **Supersedes**: None
- **Superseded by**: None
- **Related**: [ADR-0003](./ADR-0003-constrained-spec-dsl.md)(表現力の制限。値域を足すが決定可能性は動かさない)・[ADR-0004](./ADR-0004-generated-transition-table-engine.md)(遷移表・outbox)・[ADR-0007](./ADR-0007-vercel-centralized-compute.md)(Vercel に載せる計算)・[ADR-0024](./ADR-0024-system-create-entries.md)(走査の発火元と A10。掃除(a)が乗る)
- **Blocks**: None
- **Blocked by**: None

---

## References

- [dsl-extension-triage.md](../../process/common/specification/playbooks/dsl-extension-triage.md)
- [ARCH-BE-0014](../../architecture/system/backend/ARCH-BE-0014-external-integration.md)・[ARCH-BE-0015](../../architecture/system/backend/ARCH-BE-0015-async-job-execution.md)
- [external-spec-writing.md](../../process/backend/specification/standards/external-spec-writing.md)(X 群・`idempotency_source`)
- [job-spec-writing.md](../../process/backend/specification/standards/job-spec-writing.md)(`fires`・`due_from`・J2)
- [development-flow.md](../../process/common/development-flow.md)(設計の PR を先に分ける場合・版を上げる PR の本文)

---

## Notes

- 用語: outbox・idempotency key・Server Action・action・reconcile・revoke は英語のまま使う。新しい日本語の造語は足さない。
- 予約の行の id を冪等キーにするのは、1 回の操作が 1 つの予約に結ばれるためである。明確な拒否のあとの再操作は新しい予約(新しい id)、結果が分からない失敗のあとの再操作は同じ予約の呼び直し(同じ id)になる。
