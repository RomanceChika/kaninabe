# Brief ST-02b: `tools/lint` の清潔さの 4 つの規則を v3 の木で動かし、赤になる file を直す

Version 5.

Cast: default

Started: 2026-12-26T18:47Z

Kind: stopper

Needs: ST-02

## plan
親: 398  受け持つ所: 骨格 1 の module の PR が、file の名前、data の file、comment、comment の中の path の検査に頼れるようにする
触る file: `tools/lint-limits.table.ts`、`tools/arch/src/lint/config.ts`、`tools/arch/src/lint/rules.ts`、`tools/arch/src/lint/__tests__/cleanliness-rules.test.ts`、`tools/arch/src/lint/__tests__/limits.test.ts`、`tools/arch/src/lint/__tests__/sql-rules.test.ts`、`tools/arch/src/lint/__tests__/unreadable-tree.test.ts`、`tests/pr-gate/v3-lint-step.test.mjs`、`tools/arch/src/plant-pairs.ts`、`tools/checks.table.ts`、`tools/__tests__/checks-table.test.ts`、`tools/outside.table.ts`、`tools/README.md`、`tools/gate/src/commands.table.ts`、`tools/gate/src/__tests__/security-paths.test.ts`、`tools/gate/src/__tests__/st114-record-rounds.test.ts`、`tools/lint/SPEC.md`、`tools/book/src/removed.ts`、`tools/metrics/src/__tests__/stop.test.ts`、`tools/metrics/src/__tests__/wip.test.ts`、`tools/quiet/src/__tests__/support.ts`、`tools/shared/src/path-class.ts`、`tools/shared/src/__tests__/commands.test.ts`、`tools/shared/src/__tests__/commands.type-control.ts`、`compiler/spec/src/syntax/__tests__/define-kind.test.ts`、`compiler/spec/src/syntax/__tests__/schema.test.ts`、`compiler/spec/src/syntax/__tests__/syntax.type-control.ts`、`compiler/base/src/artifact/__tests__/schema-object.test.ts`、`packages/testkit/src/db/__tests__/disposable-db.db.test.ts`、`docs/known-gaps/lint-wiring.md`(消す)、`docs/known-gaps/carried-files-not-linted-carry-failures.md`、`docs/handoffs/ST-02b.md`、`records/ST-02b.json`

[事実] 4 つの規則(`file-name`、`file-class`、`no-history-comment`、`doc-path-exists`)は `tools/lint` に在るが、v3 の木で動かす設定が無い  ← `tools/arch/src/lint/config.ts` の `sql` が SQL の 4 つだけを名指す@949c225、`docs/known-gaps/lint-wiring.md`@949c225
[事実] 4 つを今の木(584 file)に流すと、31 か所、14 file が赤になる。`file-name` 0、`file-class` 11(3 file)、`no-history-comment` 17(9 file)、`doc-path-exists` 3(2 file)  ← 手元の設定で `eslint --no-inline-config -f json tools compiler packages conformance` を流した結果@949c225
[事実] `file-class` の赤は、`tools/checks.table.ts`(判定の関数 1 つ)、`tools/outside.table.ts`(行を作る関数 2 つと、行が名前で読む定数)、`tools/gate/src/commands.table.ts`(行を作る関数 1 つ)である  ← 同じ結果@949c225
[事実] `no-history-comment` の赤 17 か所のうち 12 は `@ts-expect-error`、4 は履歴の印の形(日付、`#1`、`no longer`)、1 は 21 行の comment である  ← 同じ結果@949c225
[事実] tool の定義の表の決まりは、行を `commands` と `outside` の名前の配列で export することと、行の型を `tools/shared/src/` に置くことを求める。行を関数で作ることは求めない。行を literal で書いても決まりとぶつからない  ← `docs/rules/process/common/tooling/standards/tool-interface.md` の「定義」@949c225
[事実] `arch check` は、tracked な file の一覧を `tools/arch/src/node-io.ts` の `tracked`(`git ls-files`)から取る  ← `tools/arch/src/node-io.ts:8`@949c225
[事実] stopper の PR は、module の test と SPEC.md を変えられるが、module の実装は変えられない。この plan が変える module の file は test だけである  ← `tools/gate/src/judges.ts` の `STOPPER_CLASSES`@949c225
[事実] この plan の版 3 のあとに merge された PR 466(BK-9)は、`compiler/base/src/artifact/__tests__/schema-object.test.ts` に新しい赤を 4 か所持つ(`@ts-expect-error` が 3 つと、その語を言う comment が 1 つ)。開いている PR のうち v3 の木の code を変える 3 本(330 の b8eef51、430 の 1639d00、464 の 52cf039)に、新しい赤は無い  ← 上と同じ command を各 head(466 は e56bea9)で流し、PR が変えた file の赤だけを見た結果
[事実] CI の lint の段を木の写しで流す test(`tests/pr-gate/v3-lint-step.test.mjs`)は、写しが git の木でないので、`git ls-files` を読む lint が設定の読み込みで落ち、8 件のうち 7 件が赤になる。写しを git の木にし、comment が名指す `docs` と `arch` も写すと、8 件とも緑になる  ← 版 4 の実装の木で `node --test tests/pr-gate/v3-lint-step.test.mjs` を流した結果
[決定] 規則の側を code に合わせて弱めない。赤になった file を直す。直しが tools の決まり(定義の表の形)とぶつかる時と、差分が 1,800 行に近づく時は、止めて strategist に戻す  ← strategist、2026-12-24。規則を弱めると、検査が在るのに守られないため
[決定] `doc-path-exists` の `tree` は、`arch check` が使う一覧と同じ出どころから取る  ← strategist、2026-12-24。出どころを 2 つにすると食い違うため
[裁量] 4 つの規則を、限界の表(`tools/lint-limits.table.ts`)の、値 0、effect `fail` の 4 行にする。`rules.ts` が行を規則にする  ← known gap が行を求めている。値 0 は「許す数が 0」で、`boolean-parameter` と `type-assertion` の行と同じ読み
[裁量] 4 つは `tools/`、`compiler/`、`packages/`、`conformance/` の全部に、test も含めて掛ける  ← 限界の表のほかの `fail` の行と同じ範囲。SQL の規則だけが test を除く
[裁量] いまの lint の除外(carry の list が移した file のうち、元の file と中身も実行の bit も同じもの)は、4 つの規則にもそのまま効かせる。中身を 1 文字でも変えた file には、4 つの規則が掛かる  ← ほかの `fail` の規則と同じ扱い(ST-144)。元と同じ file を直すと、同じであることの検査と両立しない。いま除外に当たる `.ts`、`.mts`、`.mjs` の file は 0 件である
[事実] carry の list の全部を写し先に写し、除外を外して lint を流すと、446 件が赤になる。4 つの規則の分は 197 件(`no-history-comment` 189、`doc-path-exists` 7、`file-name` 1)、`value-in-sql` が 9 件、残る 240 件は known gap の file がいま書く数と同じである  ← 手元の写しで流した結果@ac886ea に試作を重ねた木
[裁量] 除外が隠す赤の数を書く known gap(`docs/known-gaps/carried-files-not-linted-carry-failures.md`)の表を、446 件に直す。SQL の規則の 9 件も、いま載っていないので一緒に載せる  ← 数が古いまま残ると、除外が隠すものを少なく見せる
[裁量] lint が読む file の pattern を、拡張子の大文字小文字を問わない形にする。`foo.TS` は `file-name` だけでなく、ほかの `fail` の規則と、注意の規則と、SQL の規則にも読まれる  ← known gap の最後の段。拡張子の綴りだけで検査を抜けられないようにする
[裁量] `outside.table.ts` と `gate` の `commands.table.ts` の、行を作る関数と定数を無くし、行の中に literal で書く。同じ option の行が繰り返されるのは受け入れる  ← 関数を別の file に出すと、定義の一部が「1 つに置く」表の外に出る。書いた文は変えない
[裁量] `checks.table.ts` の `rowsWithoutPlantPair` は `tools/arch/src/plant-pairs.ts` に移す。型と行は残す  ← 限界の表の判定が `tools/arch/src/lint/ground.ts` に在るのと同じ形
[裁量] test の中の `@ts-expect-error` は、`*.type-control.ts` に移し、近い形で通る例(twin)を隣に置く。testkit の 1 か所と `schema-object.test.ts` は、test の中の条件つきの型で同じことを言う  ← 規則が許す置き場が `.type-control` である。testkit の型は test の file の中だけに在り、file を分けると型を 2 か所に持つ。`schema-object.test.ts` は約束 AR-033 の test なので、拒む値を約束の test の中に残す
[裁量] `commands.test.ts` の、型が拒む行を `isWrap` に渡す確かめは、JSON から読んだ行で残す。型の拒否を見るための変数の長さの確かめは消す  ← 型の拒否は type check が見る
[裁量] 履歴の印と、木に無い path を持つ comment は、同じ意味の別の言い方にする。`quiet` の test の 21 行の comment は、型 `Io` が言わないことだけを残して 10 行以下にする  ← 規則の約束(LC-010、LC-014、LC-021)
[裁量] 新しい file の path を comment に書くと、git が追跡するまで手元の lint が赤になる。SPEC に書く  ← 一覧が `git ls-files` のため。CI と push の前の検査は commit した木で動く
[裁量] 手で回した場合の一覧の取得に失敗したら(git が無いなど)、lint は設定の読み込みで落ちる。空の一覧で続けない。test で見る  ← 失敗を合格にしない
[裁量] CI の lint の段の test は、写しを 1 つの git の木にし、`docs` と `arch` も写す。見る場合は変えない。`git` を呼ぶ環境から `GIT_` で始まる変数を除く  ← 一覧が `git ls-files` のため。hook の中で流したとき、元の木の index に触れないため
[決定] この PR が開いている間に dev に入る PR の file が新しく赤になったら、その PR ではなくこの PR が、積み直して直す。merge のあとは、開いている PR が自分の file を直す  ← planner、2026-12-26。466 の 4 か所は、この PR が直す

## 具体例
担当が `compiler/spec/src/access/schema.schema.ts` に関数を書く。`npm run v3:lint` は `arch/file-class` を言って赤になる。
担当が comment に `docs/old-name.md` と書き、その file が木に無い。`arch/doc-path-exists` が path を名指して赤になる。
担当が `foo.TS` を足す。`arch/file-name` が赤になる。
だめな場面: 担当が `/* eslint-disable */` を書いて逃げる。規則は止まらず、その comment も `arch/no-history-comment` の赤になる。
いまの木に流すと緑である。

## テストの場合
正常系 | 4 つの規則のそれぞれの通る例を、4 つの木と test の folder に置く → 指摘なし | 規則ごとに 1 か所だけ違う例 → その規則だけが赤
異常系 | 赤の例を 4 つの木と test の folder に置く → 規則の名前で赤 | 通る例 → 緑
境界値 | `foo.TS`、`foo.Ts`、`foo.MTS`、`foo.mJs` → `file-name` が赤 | `foo.ts`、`foo.mts`、`foo.mjs` → 緑
空と無し | 不要 | 空の file と option の無い設定は、規則の test(ST-02)が見る
重複と順序 | 不要 | 規則の中の数え方は ST-02 の test が見る。配線は順序を持たない
文字と大きさ | `foo.TS` の中の `any` と、`.TS` の file の SQL の規則の赤の例 → ほかの `fail` の規則と SQL の規則も赤 | `foo.ts` → 同じく赤(いまの test)
状態 | 不要 | 状態を持たない
権限 | `eslint-disable` を書いて止めようとする → 規則は止まらず赤 | 書かない通る例 → 緑
同時実行 | 不要 | 読むだけである
途中の失敗 | git が木を読めない(`GIT_DIR` が無い所を指す)まま lint を流す → 設定の読み込みで落ち、緑にならない | git が読める → 設定が読める
日時 | 不要 | 時刻を読まない
回帰 | 限界の表のいまの行と、SQL の 4 つの規則の test が、同じ答えになる。`eslint-disable` を持つ例だけは、元の規則の赤が残ったまま、その comment の赤が加わる。CI の lint の段の test の 8 件が緑 | いまの test の、赤と緑の対
列挙の全数 | 限界の表の `fail` の行 7 つが、名前と値で並ぶ。`tree` は tracked な file の全部と同じ | 行を 1 つ消すか、一覧を 1 つ減らす → 赤

## 完了条件
[決定] `npm run v3:lint` が、4 つの規則を v3 の 4 つの木の、いまの carry の除外に当たらない file の全部に掛け、いまの木で緑である  ← strategist、2026-12-24   赤: `tools/shared/src/` に `foo.TS` と、木に無い path を comment に持つ file を置くと、`arch/file-name` と `arch/doc-path-exists` で赤になった。直す前の木では 31 か所が赤になった
[決定] 規則の code(`tools/lint/src/`)を変えていない  ← strategist、2026-12-24   赤: `git diff --stat <base> -- tools/lint/src` が 1 行でも出たら通らない
[決定] 定義の表の書き換えで、tool の一覧と usage の中身が変わらない  ← planner、2026-12-26   赤: `arch sync` のあとの `tools/README.md` の差分が、`v3:lint` の説明の 1 行だけでなければ通らない(文を 1 つ変えると、その行が差分に出る)
[決定] 移した型の拒否が、type check で見られている  ← planner、2026-12-26   赤: 通る行に `@ts-expect-error` を付けると TS2578、testkit の値に `as` を足すと TS2322、`reapply` の型に `replace` を足すと TS2322 で `tsc -b` が落ちた
[決定] known gap `docs/known-gaps/lint-wiring.md` を消す  ← strategist、2026-12-24   赤: file が残っていれば通らない
[決定] 除外が隠す赤の数を書く known gap が、4 つの規則の分を持つ  ← planner、2026-12-26   赤: 直す前の表は 240 件で、測った 446 件と合わない
