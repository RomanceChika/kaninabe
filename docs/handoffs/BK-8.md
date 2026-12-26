# Brief BK-8: design book に、migration は 1 度だけ作ること、isolation level で断った時の答え、記録の時刻、runtime が compiler を import しない理由を書く

Version 4.

Cast: default

Started: 2026-12-26T13:20Z

Kind: stopper

Needs: BK-9, BK-10

## plan
親: 398  受け持つ所: 骨格 1 の順 12(`emit/sql`)、13(`emit/migrations`)、19(操作の function)、22(executor)が、自分で決めずに書けるようにする design book の直し
触る file: `arch/v3/interfaces.md`、`arch/v3/module-tree.json`、`arch/v3/design-files.sha256`、`architecture.json`(`arch sync` の生成物)、`docs/known-gaps/migration-base-not-compared.md`、`docs/handoffs/BK-8.md`、`records/BK-8.json`

[事実] 旧 code に同じ目的のもの(migration): 適用済みの migration の変更、削除、改名を止める検査が在り、動かすと「適用済み migration は動いていません」で緑になる。向きは同じ  ← `npm --prefix legacy/spec-tools run check:migrations -- --base origin/dev --head HEAD` の結果@0a6d0cf
[事実] 旧 code の object の作り方は逆で、「生成 DDL は冪等である」と決め、`create table if not exists` などで作る。v3 はこれを逆にする  ← docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md:557@0a6d0cf、legacy/spec-tools/lib/sql/ddl-migration.ts:140@0a6d0cf
[事実] 旧 code に同じ目的のもの(isolation level): 旧の生成する trigger の function は、`transaction_isolation` が `read committed` でなければ `invalid_transaction_state`(`25000`)で断る。断る向きは同じで、出す所(trigger)と、番号が PostgreSQL のものである所が違う  ← docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md:704@0a6d0cf、legacy/spec-tools/__tests__/unit/sql/ddl-cross-check-body.test.ts:36@0a6d0cf
[事実] §19.6 は、function と trigger を `create or replace` で作り、締めの migration が所有者の policy を消して作り直す、と書く。§2 の `SchemaObject.reapply` は `replace`、`guarded_create`、`reassert` の 3 値で、`sql` は idempotent だと書く  ← arch/v3/interfaces.md の `## 2.` と `### 19.6`@0a6d0cf
[事実] `reapply` の宣言は `compiler/base/src/artifact/types.ts` にもう在り、design book の検査は code の宣言と比べる。stopper の PR はその型を変えられず、`compiler/base` の contract の PR は、§4、§19、§22 と module の表を変えられない  ← この PR の予定の差分と、型を足した差分を、`gate judge` に kind を変えて通した結果@0a6d0cf
[事実] `ActionError` は 5 つの kind で、system failure は全部 `temporarily_unavailable` になる。この型はまだ木に無い  ← arch/v3/interfaces.md の `## 22.` と §4.3@0a6d0cf
[事実] §19.3 は、isolation level が違う時の断りの SQLSTATE を `invalid_transaction_state` と書く。これは PostgreSQL が持つ番号で、旧 code でも別の場所(trigger)が出すので、出した所を番号で見分けられない  ← arch/v3/interfaces.md の `### 19.3`@0a6d0cf、上の旧 code の [事実]
[事実] §22 の `classifyDbFailure` は、拒否、invariant、`undefined` だけを返し、`undefined` は `temporarily_unavailable` になる。`CommitOutcome` の `unknown_failure` は message を持たず、`refused` は `DbFailure`(message を含む)を持つ  ← arch/v3/interfaces.md の `## 22.`@0a6d0cf
[事実] 操作の function の本文は `begin atomic` で、中で commit できない。function の中で `UC500` を起こすと、その前にした書き込みも含めて何も残らない  ← arch/v3/interfaces.md の `### 19.3`@0a6d0cf、書き込みのあとに `UC500` を raise する function を PostgreSQL 17 で呼んだ結果(行は 0 件)
[事実] 比べる base は `checkMigrations(ports, baseRef)` と `check:migrations --base <ref>` が ref で受け、`BaseRevision` は `HistoryPort.migrationsAt` が作る。呼ぶ側は `BaseRevision` を直に渡せない  ← arch/v3/interfaces.md の `### 21.1` と `### 21.3`@0a6d0cf
[事実] §17 の `BodyPlan.clock` は「`now` を lock のあとに 1 回だけ読む」と書く。`occurred_at` がその値であることは書かれていない  ← arch/v3/interfaces.md の `clock: boolean`@0a6d0cf
[事実] 試作の操作の function は、どれも lock のあとに時計を 1 回だけ読み、guard の判定、spec の `now`、記録の `occurred_at` の全部にその値を使う  ← private(merge しない試作の code)
[事実] `why_independent` の欄は module の表が持ち、`architecture.json` は表からの生成物である  ← arch/v3/module-tree.json@0a6d0cf、`node tools/arch/src/cli.ts sync` の結果

[決定] 骨格 1 の生成する migration は、object を全部ただの `create` で作る。`if not exists`、`or replace`、`drop` は出さない。`reapply` の値を `create` の 1 つにする §2 と `compiler/base` の型の変更は、この PR の前に、別の contract の PR(BK-9)が入れる  ← strategist 2026-12-26。理由: 同じ名前の object の中身は分からないので、黙って受け入れない
[決定] 骨格 1 の migration は空の database に流すものだけとする。残っている生成済みの file と 1 byte でも違うか、file が増減すれば `unsupported`。動いている database を新しい spec に上げる仕組みは、別の PBI が入れる  ← strategist 2026-12-26。理由: 操作を 1 つ足すだけでも締めの file の policy が変わるので、「足すだけなら通る」という半分の約束は守れない
[決定] isolation level で断られた時の答えは、断りの種類にしない。`ActionError` に `{ kind: 'misconfigured'; commit: 'not_committed' }` を 1 つ足す(`commit` は必須)  ← strategist 2026-12-26。理由: `temporarily_unavailable` は、やり直せば通ると読める
[決定] `misconfigured` に写す SQLSTATE は、function が isolation level で断る時にだけ出るものにする  ← strategist 2026-12-26。理由: やり直せば通る失敗を、直すまで通らない失敗だと言わないため
[決定] `occurred_at` は、guard を判定した時刻と同じ 1 つの値にする。contract の表で、書く側が必ず値を渡す列にするのは、前の BK-10 である  ← strategist 2026-12-26。理由: 2 つの時刻が食い違うと、記録から判定を確かめ直せない
[決定] runtime が compiler を import しない理由を、module の表の `runtime` の `why_independent` に足す  ← strategist 2026-12-26。理由: 製品に入るものと入らないものの境目である
[決定] 写す条件は 1 つにする。SQLSTATE が `UC500` で、message が操作の id と完全に同じ時だけ、`classifyDbFailure` が `{ kind: 'misconfigured' }` を返す。合わない `UC500` は `undefined` のまま、知らない誤り(`temporarily_unavailable`)として扱う  ← strategist と順 22 の担当 2026-12-26。理由: 番号だけで写すと、操作の function の外から来たものも設定の誤りだと言ってしまう
[裁量] `commitOfDbError('UC500')` は、message が合っても合わなくても `not_committed` とする。根拠は操作の id ではなく、上の [事実] の rollback である。操作の function の外から来た `UC500` も、文の実行中に起きた error なので、その文の書き込みは残らない。database からの error でない失敗(接続が切れた、時間切れ)は、番号を持たないので、この行に入らず今のままである  ← 「なぜ断られたか分からない」ことと「書き込みが在ったか」は別の問いで、後の方は PostgreSQL の約束だけで決まる
[裁量] 番号は `UC500` で、名前は contract の `MISCONFIGURED_CODE`(BK-10)を使う  ← PostgreSQL の SQLSTATE の一覧に `U` で始まる番号は無く、旧の trigger の番号とも違う。それでもほかから来た時は、上の message の条件が止める
[裁量] §4.3 の表に 1 行足す。段、kind、語は無し。番号は「`UC500` で、message が操作の id と同じ」、答えは `commit` が `not_committed` の `misconfigured`。message が違う `UC500` は system failure の行に入ると、その行に書く。表が並べる元に `MISCONFIGURED_CODE` を足す  ← 表は全部の場面を 1 行ずつ持つ決まりで、番号だけを書くと、合わない `UC500` まで `misconfigured` と読める
[裁量] adapter は `UC500` を `refused` として、`DbFailure` ごと渡す  ← `unknown_failure` には message が無く、上の条件を確かめられない
[裁量] `callWithIdentityOrThrow` は番号を落とすので、手書きの呼び出しは `misconfigured` を受け取れない。受け取り方は、手書きの操作を最初に動かす unit が決める、と design book に書く  ← 骨格 1 に手書きの操作は無い
[裁量] 記録を書く操作の function は、`BodyPlan.clock` がいつも true である。spec の `now`、guard、`occurred_at` は、その 1 つの値を使う  ← 試作の動きと同じ
[裁量] 骨格 1 で spec を変えた開発者が通る道を §19.6 に書く。生成済みの migration の file を全部消し、generate し直し、database を新しい file から作り直す。中の data は失われること、残しておく database を持つ製品は骨格 1 の間 spec の変更を適用できないことも書く  ← 上の [決定] だけでは、spec を変えた人が行き止まりになる。data が消えることは、持ち主が後で驚く点である
[裁量] `check:migrations` に渡す base は「残しておく database に適用した、最後の版」とする。そういう database がまだ無い製品は、migration が 1 つも無い版の ref を渡す。履歴にそういう版が無ければ、親の無い空の commit を 1 つ作り、その ref を渡す。migration の directory が無い ref は、file が 0 個の `available` になる。残しておく database が 2 つ以上あって版が違えば、いちばん新しい版を渡す。読めない ref は今のまま `unavailable` で error  ← merge 済みの file を消すと `MG4` で止まるので、これが無いと上の道が通れない。口は今の `--base <ref>` で足り、宣言は変えない
[決定] base の版は呼ぶ側がいつも明示で渡す。`--base` を省いた時に「file が 0 個の版」とみなす既定は置かない  ← strategist 2026-12-26。理由: 省いただけで、黙って緩まないようにする
[決定] 渡された base の版が本物の database と合っているかは、だれも見ない。これを known gap に載せ、適用済みの database を上げる PBI が閉じる  ← strategist 2026-12-26。理由: 見るには database の適用の記録が要り、それを持つのはその PBI である
[裁量] finding の id は `MG1` から `MG10` のままにする。変更は `MG3`、減と、残っている生成済みの file が在るのに増えた file は `MG9` が持つ。残っている生成済みの file が 0 個なら、最初の生成として通る。§19.6 の「後の file は最後の file の後」の文は消す  ← 増だけの場面を持つ id が今は無く、消す文は「後から足せる」と約束している
[裁量] 骨格 1 では、手書きの migration と生成した migration を同じ製品に置く形を約束しない、と §19.6 に書く  ← base に手書きの file だけが在ると、作り直した file の名前が `MG2` で止まることがある。骨格 1 の題材に手書きの migration は無い
[裁量] `supersedes` の欄は残す。適用済みの database を上げる PBI が使うまで、決まりを足さない  ← この PR の範囲は、上の 4 つの決めだけである

## 具体例
図書館の spec から migration を生成し、空の database に流す。貸出の操作を 1 つ足して、もう 1 度 generate する。
生成の結果が、残っている file と違うので `unsupported` で止まる。
開発者は生成済みの file を全部消し、generate し、database を作り直す。新しい操作が使える。
だめな場面: file を消さずに database にだけ流すと、最初の `create` が、もう在る名前で落ちる。黙って上書きされる object は無い。

## テストの場合
正常系 | 不要 | 動く code を変えない。文が約束する動きの test は、順 12、13、19、22 の PR が持つ
異常系 | module の表と `architecture.json` が揃っている → `v3:arch` が緑 | `architecture.json` だけを前に戻す → `v3:arch` が落ちる
境界値 | 不要 | 数を持たない
空と無し | 不要 | 入力を持たない
重複と順序 | 不要 | 並びを持たない
文字と大きさ | 不要 | 入力を持たない
状態 | 不要 | 遷移を持たない
権限 | 不要 | 権限の決まりを変えない
同時実行 | 不要 | 動く code を変えない
途中の失敗 | 不要 | 動く code を変えない
日時 | 不要 | 時刻の決まりの test は、順 19 の PR が持つ
回帰 | もう木に在る宣言と design book を、`tools/book` で比べる → 緑 | §2 の `reapply` を前の 3 値に戻す → 落ちる
列挙の全数 | design book の全文から `guarded_create`、`reassert`、`or replace`、`invalid_transaction_state`、`drops the policies`、`new declared name`、`needs a new name`、`a new one comes after`、`On an existing database` を探す → `or replace` は「出さない」と言う文の 1 件だけ、ほかは 0 件 | base の design book → どれも見つかる

## 完了条件
[決定] design book に、次の完了条件が文として在る。順 12: 生成した migration は、`if not exists`、`or replace`、`drop` の形の文を 1 つも出さず、同じ database に 2 度目を流すと落ちる。順 13: 残っている file に対して、変更、増、減のそれぞれが `unsupported` になる。順 19: isolation level が違うと `UC500` で断って何も書かず、`occurred_at` は判定の時刻と等しい。順 22: `UC500` が `misconfigured` になり、message が違えば `misconfigured` にならず、どちらも `commit` は `not_committed`  ← strategist 2026-12-26   赤: base の design book には、この 4 つのどれも、この形では無い
[決定] §19.6 に、開発者が通る道、base の決め方(省略の既定が無いこと)、data が失われることが在り、known gap の file が、渡した base と database が合わない時に何を通すかと、どの PBI が閉じるかを言う  ← strategist 2026-12-26   赤: reviewer が、操作を 1 つ足す場面を文だけで最後まで進め、止まる所が 1 つでもあれば落とす
[裁量] `npm run v3:arch` と、design book の検査(`tools/book`)が緑  ← design book、module の表、hash の list、生成物が揃っていることを見る   赤: `architecture.json` か hash の行を前に戻すと `v3:arch` が落ちる
