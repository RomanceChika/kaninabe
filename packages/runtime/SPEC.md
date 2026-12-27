# runtime

package `runtime` が外に約束する振る舞いを、1 行に 1 つ書きます。出どころは design book(`arch/v3/interfaces.md`)の §22 と §4.3、この package の test です。

## entry point `./engine`

操作の表と、実行者の role と、値(env)から、遷移を許すかを決める。DB も時計も読まない。迷う時は許さない側に倒す。

entry point と source:

- RT-001: export は `DecisionContext`、`Rejected`、`FireDecision`、`CreateDecision`、`DeleteDecision`、`WriteDecision`、`Permit`、`canFire`、`evaluateGuard`、`refusedRole` の 10 個だけで、宣言は design book のとおり(`readonly` を足す)。
- RT-002: 実装の source が import するのは、`@kaninabe/contract/plan` と自分の file だけ(`node:` の module も使わない)。時計、乱数、process も読まず、答えは引数だけで決まる。
- RT-003: どの関数も引数を変えず、凍結された引数にも同じ答えを返す。

`refusedRole` と `canFire`:

- RT-004: 表のどの行にも無い event は、`unknown_event`(段 `state`、空の `detail`)で拒む。
- RT-005: `refusedRole` は、event のどの行の `by` にも実行者の role が無い時、`role_forbidden`(段 `role`)を返す。`allowedRoles` は、event の全部の行の `by` を表の順に 1 回ずつ並べたもの。
- RT-006: `refusedRole` は、event の行が 1 つでも実行者に開いていれば `null` を返す。`null` は許可ではない。
- RT-007: `canFire` は、`refusedRole` の拒否を、状態を見る前にそのまま返す。event を起こせない人への答えは、行の状態を教えない。
- RT-008: event のどの行の `from` にも無い状態は、`invalid_from`(段 `state`)で拒む。`expectedFrom` は、event の全部の行の `from` を表の順に 1 回ずつ並べたもの。
- RT-009: `invalid_from` は、`otherwiseForbidden` を持つ最初の行の文を運ぶ。どの行にも無ければ、その欄を持たない。
- RT-010: 状態に合う行の `by` に実行者の role が無い時は、その行の `by` を `allowedRoles` にして `role_forbidden` で拒む。
- RT-011: 状態と role が合い、guard が無いか `true` の時だけ許す。答えは、その行(`transition`)と `permit` を持つ。
- RT-012: guard が `false` なら `guard_unsatisfied`(段 `guard`)で拒む。行に `guardSource` があれば運ぶ。
- RT-013: guard が `unknown` なら `guard_unknown`(段 `guard`)で拒む。`guardSource` と、`evaluateGuard` の `unresolvedPaths` を運ぶ。
- RT-014: 理由は、event、(どの行も開いていない)role、状態、(行の)role、guard の順で決まり、最初に落ちたものだけを返す。
- RT-015: 拒否は `permit` も `transition` も持たず、`detail` は、その理由の欄だけを持つ。

`Permit`:

- RT-016: 空の object も、`__permit` に真偽値、文、数を入れた object も、型 `Permit` に代入できない。
- RT-017: 型 `Rejected` は `permit` を持たない。

`evaluateGuard`:

- RT-020: 答えは `true`、`false`、`unknown` のどれかで、`unresolvedPaths` は `unknown` だけが持つ。
- RT-021: `and`、`or`、`not` は Kleene の 3 値の表のとおり。
- RT-022: 比べるどちらかの path が env に無いか `null` なら、その比較は `unknown`。
- RT-023: `as` の無い 2 つの文は、同じ文の時だけ等しく、大小は code point の順(PostgreSQL の `collate "C"` と同じ順)。design book の §6 の「code-unit order」は、この順に直す。日付や日時に見える文も、文として比べる。
- RT-024: 2 つの数は、どちらも安全な整数(絶対値が 2^53 - 1 以下)の時だけ、数の順で比べる。小数、`NaN`、無限大、それより大きい整数は、どの演算子でも `unknown`。
- RT-025: 真偽値は、真偽値か、literal の `true` と `false` の 2 語とだけ、`==` と `!=` で比べる(plan は真偽値の literal を文で書く)。env の文とは比べず、大小も無い。
- RT-026: 実行時の型が違う 2 つの値(文と数、文と真偽値、数と真偽値)の比較は、RT-025 の 2 語のほかは `unknown`。
- RT-027: 右辺が path の比較は、2 つの env の値を、node の `as` も含めて同じ決まりで比べる。
- RT-028: `as: 'datetime'` の比較は、2 つの日時を瞬間として比べる。小数の桁は 1 つも落とさない。
- RT-029: `as: 'datetime'` で読む形は、`YYYY-MM-DDTHH:MM:SS`、1 桁から 6 桁までの小数(無くてよい)、`Z` か `±HH:MM`(`±15:59` まで。PostgreSQL が受ける範囲)だけ。暦に無い日、秒の 60、時の 24、年の 0000、ほかの書き方、文でない値は `unknown` で、`unresolvedPaths` には入らない。
- RT-030: `in` は、値と候補の `==` を `or` でつないだもの(`as` も同じ)。候補が 0 個なら `unknown`(普通の空の `or` は `false` だが、`not` が付くと全員を通すため)。
- RT-031: `contains` は、env の key `<path> contains <ref>` の真偽値。無いか、真偽値でなければ `unknown`。
- RT-032: `unresolvedPaths` は、guard が読む env の key のうち値の無いものを、guard の順に 1 回ずつ並べる。
- RT-033: env の値は、env 自身の property だけ(継承したものは無いのと同じ)。
- RT-034: 知らない `kind` の node、知らない演算子、知らない種類の右辺が guard のどこかに在れば、全体が `unknown` で、`canFire` は許さない。その node の key は `unresolvedPaths` に入らない。
- RT-035: `as: 'decimal'` の `compare` と `in` は、値が何でも `unknown`(docs/known-gaps/runtime-guard-decimal-not-compared.md が閉じるまで)。
- RT-036: `decimal` でも `datetime` でもない `as` が guard のどこかに在れば、RT-034 と同じ。
- RT-037: 形の崩れた node(`null`、`kind` か要る欄が欠けたもの)は、それだけの guard でも、それを `not` で包んだ guard でも許さない。`unknown` になるか、throw する(どちらになるかは約束しない)。要る欄が欠けた node を一部に持つ guard は、値の無い比較と同じで、`or` の反対側が真の時など、ほかの部分だけで決まれば許すことがある。

## entry point `./actor`、`./actor/wire`、`./actor/forge`

だれが実行者で、どの role を持ち、だれとして DB に送るか。迷う時は止めるか、role を持たない側に倒す。

entry point と source:

- RT-040: `./actor`、`./actor/wire`、`./actor/forge`、`./executor`、`./permission`、`./ports`、`./refusal`、`./result` の export は、design book の §22 の block のうち `Landed:` の行に名前のあるものだけで、宣言は design book のとおり(`readonly` を足す)。
- RT-041: この 8 つの source が import するのは、`@kaninabe/contract/plan` と runtime の file だけ。
- RT-053: 手で書いた object は、型 `Actor`、`ResolvedRoles`、`WireIdentity` に代入できない。`Actor` は `RpcCaller` の identity に渡せない。
- RT-054: `packages/` と `compiler/` の test でない source のうち、`./actor/forge` を名指すのは `packages/testkit/` だけ、`./actor/wire` を名指すのは `packages/runtime/src/actor/` と `packages/adapters/postgrest/` だけ、`actor/` の中のほかの file を名指すのは `packages/runtime/src/actor/` と、下の 2 つだけ: `identity.ts` は `packages/runtime/src/permission/` と `packages/runtime/src/executor/`、`seal.ts` は `packages/runtime/src/executor/`。この 2 つが取るのは、中身を読む `shapeOf` と `rolesIn`、本物の実行者から識別を封じる `identityOf` だけで、好きな値から実行者や role や識別を作る関数は取らない。拡張子の書き方も、区切りが `/` か `\` かも問わない。test の file を名指す source も無い(test が持つ `./actor/forge` を渡せるため)。使う所を足す PR が、この一覧に行を足す。

`createActorResolver`(session から実行者を作る):

- RT-042: 人の実行者は、session の id と認証の強さと、`policy.sessionFields` の欄だけを持つ。session の profile も、行のほかの欄も入らない。session も行も、`resolve()` のたびに 1 回読み、前の答えを使い回さない。
- RT-043: session に人がいなければ anonymous で、行は読まない。人の行が無ければ、`claims` が `null` の人になる(anonymous にはしない)。
- RT-044: session か DB の error はそのまま投げる。id が小文字の uuid でない時は、行を読む前に止まる。行を読む口が、行でも `null` でもないもの(`undefined`、`false`、文、list など)を返した時は、policy に欄が無くても止まる。policy の欄が行自身に無い時、欄の値が文、有限の数、真偽値、`null` のどれでもない時、人のいる session で、認証の強さが 2 つの語のどちらでもない時も止まる。文面に値は出ない。

実行者:

- RT-045: 実行者は中の object まで凍っていて、元の object をあとで変えても変わらない。欄は 1 回だけ読み、検査した値だけを持つ。人の id と、system entry が代わりに動く人の id は、小文字の uuid だけ。
- RT-046: runtime が作った object そのものだけが実行者。spread、複製、JSON の往復、継承、`Proxy`、手で書いた object は、`rolesOf` と識別を作る所で止まる。
- RT-103: system entry と anonymous は、いつも `actorId: null` として DB に送る。`onBehalfOf` が実行者の id になることは無い。

`rolesOf`:

- RT-102: 行の無い人(`claims` が `null`)、anonymous、system entry は、role を 1 つも持たない。role は、その gate が全部成り立つ時だけ持つ(行のある全員に付く role も、ほかの role が含む role も同じ)。gate の表に行の無い role を引くと止まる。gate の無い role は、空の list を持つ。
- RT-047: `values` の無い条件は、欄が `true` の時だけ成り立つ。`values` の在る条件は、欄の文がその 1 つと同じ時だけ成り立つ(文でない値は、文に直して比べない)。行自身の欄だけを見る。持つ role が含む role も持つ。答えに同じ role は 2 度出ない。
- RT-048: 対象の行で決まる role(`roleFacts`、`claimFacts`)の在る操作を `subject` に渡すと、だれが聞いても止まる(まだ作っていない)。無い操作では、`subject` は答えを変えない。
- RT-049: 答えの object は凍っている。`rolesOf` が作った object そのものだけを、runtime は role の一覧として読む。

封じた識別(`WireIdentity`):

- RT-104: 封じた object そのものだけが開く。構造の同じ object、`{}`、複製、JSON の往復、`Proxy`、継承した object、`Reflect.construct`、subclass では開かない。`JSON.stringify` は `{}` で、key は見えず、object も prototype も constructor も凍っている。
- RT-105: 封じる時に、各欄を 1 回だけ読んで検査する。人は小文字の uuid と認証の強さの両方を持ち、人でなければ両方 `null`。検査した値だけが開く。

`wireArguments`:

- RT-050: 答えは、宣言された引数と、封じた識別の id(`p_actor_id`)だけを持つ、凍った写し。識別を取らない function には、識別を足さない。
- RT-051: 次のどれでも、送る前に止まる。宣言に無い function。引数の過不足、名前の違い、signature に 2 度載った名前、`undefined`、継承だけの引数、symbol の key。引数としての `p_actor_*` と `p_on_behalf_of`(signature に載っていても)。識別の過不足。封じていない識別。`onBehalfOf` を取る function(まだ作っていない)。文面に引数の値は出ない。
- RT-052: 引数は 1 回だけ読む。封じる所から答えまで、array の method と反復子、`Object.entries`、`fromEntries`、`keys`、`assign` を使わない(書き換えられても、送る値は変わらない)。

## entry point `./refusal`

DB の失敗を、操作の拒否、不変条件の違反、設定の誤り、知らない失敗に分ける。

- RT-061: 拒否の code で、message が、その種類の prefix と操作の id だけでできていて、detail が contract の `readRefusal` の読む文の時、種類、段、語を返す。
- RT-062: 拒否の code でも、message か detail がそのとおりでなければ `undefined`(知らない失敗)。
- RT-063: `23514` で detail が trigger の拒否の形なら、その不変条件と、trigger の名前と、数を返す。不変条件が `invariantMessages` に無い時と、ほかの code の時は、この detail を読まない。
- RT-064: class 23(列の名前を言う `23502` を除く)で、message の中に `invariantMessages` の名前が 1 つの名前として在れば、その不変条件を返す。より長い名前の一部、2 つの不変条件に当たる message、名前の無い message は `undefined`。detail と hint には利用者の値が入るので、名前を探さない。
- RT-065: `UC500` で message が操作の id と同じ時だけ、`misconfigured`(DB の設定の誤り)を返す。違えば `undefined`。
- RT-066: 操作の function の呼び出しに server が答えた失敗について、`commitOfDbError` は、class 22、23、42 と、`P0001`、`40001`、`40P01`、`55P03`、`UC403`、`UC409`、`UC412`、`UC500` に `not_committed` を返す。1 回の呼び出しが 1 つの transaction で、途中で commit しない時、どれも transaction が戻ったと言い切れる。`classifyDbFailure` の分類には依らない。
- RT-067: ほかの code と、SQLSTATE の形でない文には `unknown` を返す(接続、停止、取り消し、内部の error は、書けたかもしれない)。

## entry point `./permission`

操作の 1 つの段を許すかを決める。executor も画面も同じ判定を使う。

`decideStep`(段の判定):

- RT-071: role、premise、state、guard の順に見て、最初の拒否だけを返す。
- RT-072: 対象を見せる条件(`visibleTo`)は、role が合うもののうち 1 つでも成り立てばよい。見せない対象への答えは、対象が無い時と同じ `role_forbidden`。条件の無い規則(`when` が `null`)で見える人にだけ、無い対象を `target_missing` と答える。条件の在る規則は、対象が無ければ成り立たない。
- RT-073: `forbidden` は、event のどれかの行の `by` に在る role を全部、表の順に 1 回ずつ名指す。今の状態から行える role だけを名指すことはしない(状態を教えないため)。ほかの種類の拒否は role を名指さない。
- RT-074: 見た状態と今の状態が違う時と、どちらかの欄が無い時は `stale`(両方が `null` なら同じ)。`expected` が `null` なら比べない。今の状態からは行えない role の人にも、違う状態を見ていたなら `stale` と答える(event をどの状態からも起こせない人は、その前に `role_forbidden`)。
- RT-075: 無い事実の上では許さない。状態が無い時は `invalid_from`。
- RT-076: 許す時は、当たった行の次の状態と effects と、engine の `permit` を返す。拒否は `permit` を持たない。
- RT-077: 状態遷移でない段と、`rolesOf` が作ったのでない role の一覧では止まる。

`decideAffordance`(画面に操作を出すか):

- RT-078: 同じ事実なら、executor の `decide` と同じ答えになる。見た状態との比較だけは無く、決まらない条件の言葉は、画面には `guard_unknown`、executor の答えでは `guard_unsatisfied` である(RT-090)。event を起こせる role を 1 つも持たない人には、値の形を見る前に `forbidden` と答えるのも同じである。
- RT-079: `settled` は、行か状態の列が無いために拒んだ時と、事実(列、時刻)が無いために条件が決まらない時に `false`。行が無くても、role だけで決まる拒否は `true`。その事実が在っても答えが変わらない場合や、ほかの拒否に変わるだけの場合も `false` にする。それ以外は `true` で、欠けた事実が拒否を変えることは無い。
- RT-080: 画面が渡した値を、executor と同じ検査で、列の型ごとに見る。違う形の値と、UTC でない時刻は `FactError` で止まり、答えにしない(RT-078 の、role を持たない人への `forbidden` が先)。文面に値は出ない。`null` は、どの型の列でも空の値として通す(RT-088 も同じ)。無い列は事実が無いものとする。plan が名指さない列は見ない。
- RT-081: 答えの `Affordance` は凍っていて、操作の id を持ち、`permit` を持たない。手で書いた object は代入できず、`Permit` にも代入できない。

## entry point `./executor`

操作を走らせるただ 1 つの道。許す判定が出た時だけ DB を呼ぶ。

どの plan を走らせるか:

- RT-082: 走らせるのは、人が、見た状態を渡して、対象の 1 行の状態を 1 回変える plan だけ。ほかの形は、`runPlan(id)`、`decide(id)`、`decideAffordance` のどれでも、command を受け取る前、何も読まない前に、同じ 1 か所で止まる。呼び出しは、対象の id、見た状態、次の状態、event を、違う名前で 1 回ずつ送る。条件が使う値は全部 plan が、1 つの名前につき 1 回だけ、出どころと同じ名前で名指し(`now` は時計、`actor.id` は実行者だけの名前)、その列は全部読む。条件は、engine が DB と同じ答えを出す比べ方だけである: 両側の列の型が同じ組(uuid、文、真偽値、整数、日付、日時)で、日時には `as: "datetime"` が在り、ほかには無く、uuid と真偽値は `==` と `!=` だけ、固定の値はその型の形をしている(日時は UTC でなくてもよい。`guardSource` だけが在って `guard` の無い行、`numeric` と `jsonb` の列、`contains`、`decimal`、候補の無い `in` は止まる)。状態の列は `text` で、読む列は全部、形を検査できる型を持つ(`jsonb` は止まる)。event の行は 1 つ以上在り、effects を持たず、1 つの状態から出る行は 1 つで、次の状態は前の状態と違う。event の行と `visibleTo` の規則は、role を 1 つ以上名指し、名指す role は全部 `roles.gates` に在り、行の状態は機械の `states` に在る。引数の名前に、実行者を運ぶ名前(`p_actor_` で始まるもの、`p_on_behalf_of`)は使えない。function は、plan set の signature が送る引数と同じものを受ける。読む行、段、答えは同じ対象のものである。止まる形は test の閉じた一覧のとおりで、`manual` と `composite` の呼び出し、second factor、invariant の hook、computes を含む。plan と段と、その中の object の欄は、止める、使う、見せるだけ、のどれかに全部分けてある。まだ作っていない形を持つ plan が set の中に在るだけでは止まらない。
- RT-083: set に無い操作の id と、key と plan の id が違う操作では止まる。継承した名前は無いのと同じ。
- RT-084: 版の違う plan set では、`createExecutor` も `decideAffordance` も `PlanVersionError` で止まる。
- RT-093: contract の `call.kind` か段の `kind` に種類が増えると、作ったかどうかをここに書くまで compile が通らない。

`runPlan` と `decide`:

- RT-085: 入力の形、対象によらない role、事実、判定、呼び出しの順に進む。拒否が出たら、そこから先は何も聞かない。
- RT-086: 入力は、宣言された key をちょうど持つ object だけ。足りない key、宣言に無い key(symbol も)、継承だけの key、`idempotencyKey`、小文字の uuid でない id、機械の状態に無い状態は、`invalid_input` で拒む。値は 1 回だけ読む。
- RT-087: 実行者は command から 1 回だけ読む。判定した実行者が、DB に送る実行者になる。runtime が作っていない実行者では、何も読まずに止まる。
- RT-088: DB の行は、plan が名指す列を、その型の形で全部持つ時だけ使う。欠けた列、違う形の値、行でないもの、正しくない時刻は `FactError` で止まり、DB の function を呼ばない。その人に見せない行でも同じである(見せるかを、その値で決めるため)。
- RT-089: `decide` は、`runPlan` と同じ判定を返し、DB の function を呼ばない。許す時は、封じた識別と、段ごとの判定と、対象の id を返す。
- RT-090: 同じ出来事には、runtime が見つけても DB が見つけても、同じ `ActionError` を返す。guard の `unknown` は、成り立たないのと同じ文で答える。
- RT-111: DB に送る引数は、検査した id、検査した状態、plan が持つ状態と event の文だけ。実行者の id は引数に入れず、封じた識別で渡す。
- RT-091: DB の成功の答えが、頼んだ対象の id と、頼んだ次の状態を持つ時だけ成功とする。違えば `temporarily_unavailable` で、`commit` は `unknown`。
- RT-128: 失敗の答えは、書けたかどうかについて分かっていること(`commit`)と、`classifyDbFailure` の分けた種類を落とさない。DB が断った知らない失敗の `commit` は `commitOfDbError` の答えで、port が `transport_failed` か `unknown_failure` と言う時は、port の言う `commit`。状態の変更に無い段(`resend`)の拒否は、知らない失敗とする。port が `commit` を知らない語で答えたか、答えない時は `unknown`。
- RT-092: port が投げた error はそのまま上へ渡す。やり直さない。

## entry point `./ports` と `./result`

- RT-070: 型だけを export する。

## 呼ぶ側が守ること

値の種類は、値の出どころで検査する。engine は検査済みの値を受ける。guard は `datetime` と `decimal` のほかの種類を運ばないので、種類の違いが実行時の型に出ない値(真偽値の列に来た文 `yes`、日付でない文など)を、engine は見分けられない。受け入れる範囲の外の値は、手前で拒む。

- DB の行: 行を読む所(executor)が、列の型ごとに検査する。uuid は小文字の決まった書き方だけを渡す(engine は文として比べるので、大文字の uuid は別の人になる)。
- 実行者の id: 実行者を作る所(actor)が、同じ書き方の uuid だけを通す。
- 実行者の role: 文の list で渡す。1 つの文をそのまま渡すと、文の一部だけが同じ role も持つことになる(型が止める)。
- 今の時刻: RT-029 の形の文を渡す。
- 画面が持つ値: 表示の判定(`decideAffordance`)が、DB の行と同じ検査をする。`decideStep` は検査済みの値を受けるので、直に呼ぶ側が検査する。
- `decideAffordance` の答えで操作を許したことにしない。操作は、走る時にもう一度判定される。
- 利用者の入力は、env に入れない。
- `commitOfDbError` に渡すのは、その操作の function の呼び出しに、PostgreSQL の server が失敗として答えた SQLSTATE だけ。接続が切れた、待つ時間が切れた、答えた相手が DB か分からない、別の呼び出しの答えである時は、渡さずに、adapter が `transport_failed` か `unknown_failure` とし、書けていないと言い切れなければ `commit` を `unknown` にする。
- 1 回の呼び出しは、1 つの transaction にする。中で commit する function を呼ぶと、RT-066 の答えは正しくない。
- `roles.gates`: 全部の role を載せる。gate の無い role には空の list を書く。
- `call.params` の名前: function の引数のうち、その値を受けるものの名前を書く。名前を入れ替えた plan(見た状態と次の状態など)を、runtime は型からは見分けられない。
- `roles` の表: 全部の role に、持つ道(`claims`、`authenticated`、`implications` のどれか)を書く。道の無い role だけが行える操作は、だれにでも `forbidden` になる。
- plan set: `createExecutor` に渡した後で書き換えない。欄を足す時は、`PLAN_VERSION` を上げる(知らない欄を、runtime は見つけない)。
- 条件: event の行の `guard` と、`visibleTo` の規則の `when` は、spec の条件を落とさずに書く。`guard` も `guardSource` も無い行と、`when` が `null` の規則は、条件が無いという意味で、落ちたのか無いのかを、runtime は見分けない。
- `FactReader`: 頼んだ id の行だけを返す。別の行を返しても、runtime は見分けない。
- `reads` の `table`: `entity` の table の名前を書く。別の table の名前は、runtime には見分けられない。
- `invariantMessages`: 不変条件を守る制約と trigger の全部を載せる。載せないと、その違反は知らない失敗として答える。`match` は制約か trigger の名前で、table の名前と同じにしない。

## 約束しないこと

- 1 つの event に、同じ状態から出る行が 2 つ在る表への答え。この表を止める `assertValidTable` はまだ無いので、それまでは表を作る側が作らない(executor と `decideAffordance` が使う event については、RT-082 が止める)。
- `permit` の中身と、型を偽った `permit` を実行時に見つけること。
- `rolesOf` の `roles` の順。
- `wireArguments` による、引数の値の中身の検査(`NaN`、class の instance、深い入れ子)。executor が送るのは RT-111 の文だけなので、executor の道では起きない。
- 見た状態に戻った行を、変わっていない行と見分けること。貸し出し、返却、貸し出しと進んだ後に届いた、最初の貸し出しの時の返却は、受け付ける。
- 混んでいる DB の拒否に、いつやり直せるか(`retryAt`)を付けること。
- 1 つの request で作った実行者を、別の request で使った時の答え。実行者は 1 つの request の中だけで使う。
