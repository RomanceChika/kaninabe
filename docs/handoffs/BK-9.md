# Brief BK-9: `SchemaObject.reapply` の値を `create` の 1 つにする

Version 3.

Cast: default

Started: 2026-12-26T13:30Z

Kind: contract

Needs: none

## plan
親: 398  受け持つ所: 骨格 1 の順 12(`emit/sql`)と 13(`emit/migrations`)が使う型を、「object は作るだけ」の決まりに合わせる。決まりの文(§19.6)は、次の BK-8 が入れる
触る file: `compiler/base/src/artifact/types.ts`、`compiler/base/SPEC.md`、`compiler/base/src/artifact/__tests__/schema-object.test.ts`、`arch/v3/interfaces.md`(§2 の `SchemaObject` の 2 行と、`BaseRevision` の comment 1 行)、`arch/v3/design-files.sha256`、`docs/handoffs/BK-9.md`、`records/BK-9.json`

[事実] 旧 code に同じ目的のもの: 適用済みの migration の変更、削除、改名を止める検査が在り、動かすと「適用済み migration は動いていません」で緑になる。向きは同じ  ← `npm --prefix legacy/spec-tools run check:migrations -- --base origin/dev --head HEAD` の結果@0a6d0cf
[事実] 旧 code の object の作り方は逆で、「生成 DDL は冪等である」と決め、`create table if not exists` などで作る。v3 はこれを逆にする  ← docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md:557@0a6d0cf、legacy/spec-tools/lib/sql/ddl-migration.ts:140@0a6d0cf
[事実] `SchemaObject.reapply` は `replace`、`guarded_create`、`reassert` の 3 値で、`sql` の comment は idempotent だと言う。design book の §2 と code の型は同じ形で、検査が両方を比べる  ← arch/v3/interfaces.md の `## 2.`@0a6d0cf、compiler/base/src/artifact/types.ts@0a6d0cf
[事実] 木の中で、この欄を読む code も、`SchemaObject` を作る code も無い  ← `grep -rn "reapply\|SchemaObject" compiler packages tools` の結果@0a6d0cf
[事実] 型は contract の PR で、§19.6 と §22 は stopper の PR でしか変えられない  ← 予定の差分を `gate judge` に kind を変えて通した結果@0a6d0cf
[事実] `SchemaObjectKind` には、名前を取らない種類(`acl`、`acl_sweep`、`exposure`)も在る。その文は `create` ではなく、権限の付け外しなどである  ← arch/v3/interfaces.md の `## 2.`@0a6d0cf
[事実] `BaseRevision` の comment は「merge base の migration の directory」と言い、base の ref は呼ぶ側が `--base` で渡す  ← arch/v3/interfaces.md の `## 2.` と `### 21.3`@0a6d0cf

[決定] 骨格 1 の生成する object は「作るだけ」で、同じ名前が既に在れば止まる。値の名前は `create` にする  ← strategist 2026-12-26。理由: 同じ名前の object の中身は分からないので、黙って受け入れない
[決定] 作り直しは、適用済みの database を上げる仕組みの PBI が入れる  ← strategist 2026-12-26。理由: 骨格 1 の migration は空の database に流すものだけである
[裁量] 欄は消さず、値が 1 つの型にして残す  ← 上の PBI が値を足す時に、読む側が全部の値を場合分けしているかを型検査が見つけられる
[裁量] `create` の意味は「文は 1 度だけ流す。名前を取る object は、ただの `create` で作る」とし、`sql` と `reapply` の comment に書く。`acl` などの名前を取らない種類も、1 度だけ流すので値は `create` である  ← 「同じ名前が無い database」とだけ書くと、名前を取らない種類で意味が無くなる
[裁量] `BaseRevision` の comment を「呼ぶ側が名指した base の」に直す  ← BK-8 が、比べる base を「残しておく database に適用した最後の版」と決める。宣言は変えない
[裁量] 順 12 と 13 は、BK-8 の merge の後に始める  ← BK-9 だけが入った間は、§2 と §19.6 の文が食い違う
[裁量] `supersedes` の欄は変えない  ← この決めの範囲の外で、使う code もまだ無い

## 具体例
図書館の貸出の table を作る object は `reapply: 'create'` を持つ。
順 12 の担当が function の object に `reapply: 'replace'` と書くと、型検査が落ちる。黙って上書きする migration は書けない。

## テストの場合
正常系 | `reapply: 'create'` の object → 型検査が通る(AR-033) | `replace` に変える → 型検査が落ちる
異常系 | `replace`、`guarded_create`、`reassert` のそれぞれ → 型検査が落ちる(AR-033) | `create` に戻す → 通る
境界値 | 不要 | 数を持たない
空と無し | 不要 | 欄は必須のまま変えない
重複と順序 | 不要 | 並びを変えない
文字と大きさ | 不要 | 文字列を読まない
状態 | 不要 | 遷移を持たない
権限 | 不要 | 権限を持たない
同時実行 | 不要 | 型だけの変更である
途中の失敗 | 不要 | 型だけの変更である
日時 | 不要 | 日時を持たない
回帰 | `npm run v3:typecheck` と `npm run v3:test` → 緑 | 前の値を使う code が在れば落ちる
列挙の全数 | 前の 3 値を 1 つずつ test に書く(AR-033) | 型に 1 つ戻す → その行の `@ts-expect-error` が余って落ちる

## 完了条件
[決定] `SchemaObject.reapply` が受け取る値は `create` だけである(AR-033)  ← strategist 2026-12-26   赤: 型を前の 3 値に戻すと、AR-033 の行で型検査が落ちる
[裁量] `npm run v3:arch`、`npm run v3:typecheck`、`npm run v3:test` と、design book の検査(`tools/book`)が緑で、design book の §2 と `types.ts` のどちらにも `idempotent` と `at the merge base` が残っていない  ← 型と comment が、design book と揃っていることを見る   赤: 型だけを前に戻すと、design book の検査が `SchemaObject` を名指して落ちる
