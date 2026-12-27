# lower

module `lower` が外に約束する振る舞いを、unit ごとの節に、1 行に 1 つ書きます。lower は、検証を通った仕様(`CompleteSpec`)から、SQL と TypeScript を書く側が読む plan を作ります。出どころは design book(`arch/v3/interfaces.md`)の §11 から §18 と、この module の test です。

## access

entry point `./access`。だれがどの role を持つか、だれにどの行が見えるか、だれが何をしてよいかの plan を作る。出どころは design book の §13。仕様の範囲は骨格 1 で、role は、実行者の行の列で決まるもの(`global`)と、実行者の行が在る全員が持つもの(`authenticated_default`)の 2 つ、規則は、状態の遷移と、行の全部か無しを読む規則だけである。

### path から値へ

- PA-001: `operandOf` は、`now` を今の時刻に、`actor.id` を実行者の id に、`actor` のほかの列を `actor` の行の列に、行の列を `target` の行の列にする。`id` という名前の列を指す path は、`actor.id` ではなく、その行の列である。
- PA-002: `operandOf` は、参照をたどる path と、知らない種類の path では throw する。どの場合にも当たらない path が、列になることは無い。

### role

- PA-003: plan の `roles` は、使われていない role も含めて、仕様の role の全部を、仕様の順に持つ。`global` の根拠は、実行者の行の、claim が名指す列(値の list が在れば、そのどれかと同じこと。無ければ、真偽値の列が true であること)である。`authenticated_default` の根拠は、実行者の行が在ることである。
- PA-004: 根拠を作れない role が 1 つでも在れば、使われていなくても throw する。`anonymous`、`system`、`contextual`、知らない種類、ほかの role を含む role、binding を持つ role、claim の無い `global`、claim の在る `authenticated_default`、実行者の行に状態の列が在る時の `authenticated_default`(状態の条件が無いので、辞めた人や休んでいる人にも立つ)、実行者でない集約の列の claim、実行者の集約が無い仕様の role が、これに当たる。
- PA-005: 実行者の集約が 2 つ在る仕様、`authenticated_default` の role が 2 つ在る仕様、同じ名前の role が 2 つ在る仕様では throw する。
- PA-006: `roleTables` は、全部の role を `implications` と `gates` に載せる。`implications` は自分だけ、`gates` は空の list である。`claims` は claim の role だけを、`authenticated` は `authenticated_default` の role だけを持つ。`closure` は `implications` と同じである。

### 規則と条件

- PA-007: 遷移は、仕様の event ごとに 1 つで、event の `by`、`from`、`to`、`effects` を、足しも減らしもせず、仕様の順に持つ。
- PA-008: 条件の SQL の形(`when`)と実行時の形(`guard`)は、同じ 1 つの式から作る。条件の無い規則は、`when` が `always`、`guard` が `null` である。
- PA-009: 別の場所のために検査された式(event の guard に在る `reads_when` の式など)が条件に在れば throw する。
- PA-010: 読む規則は、名指した role ごとに 1 つの読み方になり、`scope: none` の規則は、ほかの規則と同じに確かめたうえで、何も作らない。読み方の 1 つごとに、同じ順で、同じ規則と role を名指す policy が 1 つ在る。
- PA-011: policy は、ログインした人(`authenticated`)への、`select` だけの、許す policy である。
- PA-012: この版が plan にしない規則が仕様に在れば、落とさずに throw する。行の作成、書き込み、削除の規則、集約の binding、filter や隠す列を持つ読む規則、`own`、`context`、知らない scope、集約にも framework にも属さないか両方に属する table が、これに当たる。
- PA-013: 仕様が宣言していない role を名指す規則、同じ role を 2 回名指す規則、1 つの集約の中で規則の id と role の組が重なる読む規則(`scope: none` の規則も数える)、1 つの集約の中で(状態機械が違っても)id が重なる event では throw する。後の plan は規則を id で引くので、重なると、片方の条件がもう片方に使われる。
- PA-022: 名指されたものは、名前ではなく、その場所に在る同じ node であることで確かめ、違えば throw する。claim の列は実行者の集約の項目、規則の role は仕様の role、条件の path の列は、その行の集約(`actor` なら実行者の集約)の項目、状態機械の列はその集約の項目で、その状態機械の状態を持つもの、event の状態はその状態機械の状態、table の集約は仕様の集約である。

### function と権限

- PA-014: `helpers` は、policy が聞く role ごとに、table の数によらず 1 つで、`base` の schema の、引数の無い、実行者が自分の行だけを見る function である。実行できるのは `authenticated` だけである。だれも聞かない role の function は作らない。
- PA-015: `grants.tables` は、集約の table の全部と、仕様に在る framework の table を持つ。`anonymous` と `api_connector` は、どの table にも権限を持たない。`authenticated` は、policy が 1 つ以上在る table の `select` だけを持つ。`privileged` は、集約の table では profile の決めた `select` だけを、framework の table では何も持たない。
- PA-016: `grants` の table のほかの部分は、仕様によらず同じである。`base` と `exposed` の、宣言の無い function からは実行権限を取り上げ、sequence、schema への作成、一時 table の権限は、外から来る role に与えない。

### 問題と全体

- PA-017: database の名前にできない名前(table、列、policy、function)は、投げずに、書かれた場所を持つ `PK1` になる。plan は続けて作り、問題を全部並べる。
- PA-018: login の session を終わらせられる platform の profile では、`PA1`(`unsupported`)を、plan とほかの問題と一緒に返す。
- PA-019: 渡された仕様を変えない。plan は仕様の node を持たず、同じ仕様からはいつも同じ plan になる。
- PA-020: `restrict` は、どの範囲でも plan をそのまま返す(権限を一部だけ入れることは無い)。`empty` は、role も table も無い仕様の plan と同じである。
- PA-021: entry point が export する値は `operandOf`、`planAccess`、`empty`、`restrict` だけである。design book の §13 の `splitActorTerms` はまだ無い。

### 約束しないこと

- `operandOf` は、渡された path の列が、その行の集約の項目であることを確かめない(集約を渡されない)。`planAccess` は PA-022 で確かめる。
- 値の list の無い claim の列が真偽値であることと、値の list の値がその列の値であることは、仕様を読む側が決める。違っていれば、その role はだれにも立たないか、SQL の error になる。
- claim の列と、条件の `actor` の列が、session に載る項目(`session: true`)であることは、仕様を読む側が決める。
- 読む規則の id が読んで分かる名前であることは、仕様を読む側(`spec/model`)が決める。
- event が記録する列、消す列、境界の表、仕様の invariants や操作の入力など、この plan に行き先の無い項目は見ない。それを plan にする unit が見る。
- throw は、仕様を読む側が止めるはずの仕様が届いたことを言う。利用者に見せる finding ではない。
- 問題が 1 つでも在る時の plan は、使えない(名前の代わりに `_` が入る)。渡す側が `problems` を見て止める。
- 集約の名前が重ならないことは、仕様を読む側が決める。plan の table は、集約の名前と table の名前の両方を持つ。
- `global` の role は、実行者の状態を見ない。実行者の集約が状態機械を持っていても、claim の列だけで決まる(仕様がそう書いている)。
- table、列、function の名前が互いに重なることは、`lower/schema` の `PS1` と、`finalGrants` の `PG1` と `PG3` が見る。
- PostgreSQL で実際に許可と拒否がこの plan のとおりになることは、`emit/sql` と `conformance` の test が見る。

## locks

entry point `./locks`。操作の function が、判定と書き込みの前に、どの行をどの強さでどの順に lock するかの plan を作る。仕様は読まず、schema の plan、権限の plan、書き込みの形を読む。出どころは design book の §16。受けるのは、骨格 1 の操作の、引数が名指す 1 つの行の更新だけである。

- PL-001: `planLocks` は、1 つの行を変える操作に、2 つの lock をこの順で返す。初めが実行者自身の行で `share`、次が変わる行で `update` である。table の名前は順を変えない。
- PL-002: 渡された plan を変えない。同じ入力には同じ答えを返す。答えを決めるのは、入力の次の欄だけで、ほかの欄は読まない。
  - `schema`: `tables` と `frameworkTables` の table の、`name`、`origin`、`appendOnly`、`foreignKeys` の `refuseErased` の `freezesPersonal` の値と、`triggers` が在るか。
  - `access.tables`: `table`(名前)と、作成、書き込み、削除、遷移、読む規則の `when`、読む規則の `filters`。条件の中では `bind` の値の `k`、`row`、`onAbsent` だけを読む。`bind` の中の名前と数は、答えを決めない。
  - `access.roles`: 根拠(`ground`)の `g`、`actorTable`、`claim` の `actorTable` と、`gates` の `actorTable`。
  - `write`: `table`、`actorTable`、`kind`、`target` の `k`、`captures` の値と、`occParents`、`guardReads`、`writtenRefs`、`createKey` が在るか。
  - 写すだけの欄: `write` の `fn` は throw の文に、`at` は finding の場所に、`target` は lock の行に、そのまま写す。値は答えを決めない。
- PL-003: 変わる行の table と実行者の table が同じなら、finding `PL2`(`unsupported`)を 1 つ返す。場所は `WriteShape` の `at` である。返す plan は、その table の 2 つの行を 1 つの `update` の lock に持つ。PL-004 から PL-007 が throw する形では、throw が先で、`PL2` は出ない。
- PL-004: 骨格 1 の操作に無い形は、見つけた分の名前を、PL-005 から PL-007 の分も含めて全部挙げて throw する。作成と削除、引数が名指さない行、行か実行者の table の無い操作、親の状態、親を読む guard、書かれる参照、作成の key、書き換える前の値の控え(`captures`)である。
- PL-005: 変わる行の table が、仕様から作った table として schema の plan に無い時、trigger を持つ時、`appendOnly` の時、参照の先の持ち主が消えると個人の列が凍る時(`freezesPersonal`)は throw する。同じ名前の table が、仕組みの table の中も含めて 2 つ在れば、全部を見る。
- PL-006: 実行者の table が、仕様から作った table として schema の plan に無い時(同じ名前の片方が違う時も)、その table で判定する role が 1 つも無い時、ほかの table の行か、実行者の行でないもので判定する role が在る時は throw する。
- PL-007: 変わる行の table の権限の規則(読む規則とその filter を含む)が権限の plan に無い時と、規則のどれかの条件が、変わる行と実行者の行のほかの行(親の行、番号の付いた行、`new`、`old`)を読む時は throw する。`guardReads` が空でも同じ。
- PL-008: 設計書の `LockReason` の 12 個は、どれも、lock になるか(`actor` と `target`)、それが要る入力を名前を挙げて throw するかの、どちらかである。

### 約束しないこと

- lock を取る SQL は書かない。SQL を書くのは `emit/sql` である。
- `PL2` と一緒に返す plan は、SQL にしてよい plan ではない。problem が在る plan を SQL にしないのは、呼ぶ側と `pipeline` である。
- 渡された `WriteShape` が、操作の仕様と合っているかは、PL-005 から PL-007 が言うことのほかは見ない。対象の引数がどの引数か(`p_id` か)も見ない。

## query

entry point `./query`。一覧ごとに、どの table のどの行と列を、どの順で読み、だれが聞けるかの plan を作る。出どころは design book の §14。plan にする query の形は、§14 の「What is planned」が並べる。

### 一覧

- PQ-001: plan の `queries` は、仕様の query の順に、query ごとに 1 つである(PQ-013 の query を除く)。`fn` は `exposed` の `list_<query の id>` で、引数は `text[]` 1 つ、実行できるのは `authenticated` だけである。`source` は集約の table、`forRoles` は `for` の role を書かれた順に、`paging` は 50 行ずつである。
- PQ-002: `columns` は、query が名指す field を、書かれた順に 1 つずつ持つ。database の名前と、null がありうるかは、`SchemaPlan` の column から取る。状態の列は、その field を持つ状態機械を名指す。
- PQ-003: `orderBy` は、`sort` を書かれた順に持つ。名前と型は `SchemaPlan` の column から取る。
- PQ-004: `where` は、書かれた条件の全部を、書かれた順に、1 つずつ持つ。path は、`SchemaPlan` の、その field の column になる。

### plan にしない形

どれも、その一覧を画面が使うかどうかによらず throw する。

- PQ-005: `via: 'rls'`、`returns: 'many'`、`paging: 'cursor'` でないもの(`paging: 'none'` は PQ-013)、`params`、`scopeCondition`、`includes`、`boundedBy` を持つもの。
- PQ-006: 同じ id の query が 2 つ在る仕様、仕様の集約でない集約を読む query、`SchemaPlan` に、その集約の table がちょうど 1 つ無いもの、`AccessPlan` に、その名前の table がちょうど 1 つ無いか、在っても別の集約のものであるもの(別の集約も同じ table を持てば、2 つ在る)、どちらかの plan で table が `base` の外に在るもの、名指す field の column がちょうど 1 つ無いもの(PQ-013 の query の並び順を除く)。
- PQ-007: `for` が空か、同じ role を 2 回名指すか、仕様の role でないものを名指す query。
- PQ-008: table の読む規則のどれか 1 つでも見せない field を持つか、`SchemaPlan` の column のどれか 1 つでも規則が見せないと言う時。条件つきの規則でも、`for` に無い role の規則でも、一覧が見せない field でも同じである。
- PQ-009: 列が、集約の field でないか、2 回名指されるか、状態の列なのに、その field を持ち、その型が名指す名前の状態機械が、集約にちょうど 1 つ無いもの。
- PQ-010: 並び順(PQ-013 の query のものを除く)が、一覧の見せない field か、同じ field を 2 回名指すか、`id` で終わらないか、null がありうる column か、`SqlScalarType` でない column を名指すもの。
- PQ-011: 条件が、`query_filter` のために検査された式でないか、その行の field でない path(参照の先、実行者の列、`actor.id`、`now`、別の集約の field)を持つもの。

### 問題

- PQ-012: `for` の role のうち、`AccessPlan` の、その table の `reads` のどれも名指さないものごとに、`PQ1` を 1 件返す。仕様の `scope: none` の規則だけが名指す role もそうである。一覧は `queries` に残る。
- PQ-013: 理由の無い `paging: 'none'` は、`PQ2` を返し、ほかの問題が在っても `queries` に入れない。並び順は見ない。ほかの所が plan にしない形なら、throw する。
- PQ-014: 一覧の function が、別の table の文書に宣言されていれば、文書ごとの table の名前で見て、宣言の場所を持つ `PQ3` を返す。
- PQ-015: 一覧の function が、`list` でない `shape` で宣言されていれば、宣言の場所を持つ `PQ4` を返す。
- PQ-016: function の名前にできない id は `PK1` になる。問題は、全部の query と宣言を見て、全部並べる。

### 全体

- PQ-017: 渡された仕様と plan を変えず、同じものからはいつも同じ plan になる。
- PQ-018: `restrict` は、範囲が名指す query だけを、元の順で残す。範囲が全部なら、全部を残す。`empty` は、query の無い仕様の plan と同じである。
- PQ-019: entry point が export する値は `planQueries`、`restrict`、`empty` だけである。
- PQ-020: query を選んでいない仕様では、plan は空で、問題も無い。table の文書を選んでいない仕様では、`PQ3` と `PQ4` を返さない。

### 約束しないこと

- `AccessPlan` の `policies` が読む規則に合うこと、`SchemaPlan` の `id` が主キーであること、違う field が違う column を持つことは、ここでは見ない。その plan を作る unit が決める。
- 一覧の function が、どの文書にも宣言されていないことは、ここでは問題にしない。
- 並び順に index が在ることは見ない。
- `SchemaPlan` の column の型が、仕様の field の型に合うことは、`lower/schema` が決める。
- 式の path の書かれた名前と、解決された先が合うことは、仕様を読む側が決める。
- 問題が 1 つでも在る時の plan は、使えない(名前の代わりに `_` が入る)。渡す側が `problems` を見て止める。
- PostgreSQL で実際に、見えてよい行と列だけが返ることは、`emit/sql` と `conformance` の test が見る。
