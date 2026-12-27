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

- RT-040: `./actor`、`./actor/wire`、`./actor/forge`、`./ports`、`./refusal`、`./result` の export は、design book の §22 の block のうち `Landed:` の行に名前のあるものだけで、宣言は design book のとおり(`readonly` を足す)。
- RT-041: この 6 つの source が import するのは、`@kaninabe/contract/plan` と runtime の file だけ。
- RT-053: 手で書いた object は、型 `Actor`、`ResolvedRoles`、`WireIdentity` に代入できない。`Actor` は `RpcCaller` の identity に渡せない。
- RT-054: `packages/` と `compiler/` の test でない source のうち、`./actor/forge` を名指すのは `packages/testkit/` だけ、`./actor/wire` を名指すのは `packages/runtime/src/actor/` と `packages/adapters/postgrest/` だけ、`actor/` の中のほかの file(`seal.ts`、`identity.ts` など)を名指すのは `packages/runtime/src/actor/` だけ。拡張子の書き方は問わない。test の file を名指す source も無い(test が持つ `./actor/forge` を渡せるため)。使う所を足す PR が、この一覧に行を足す。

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

## entry point `./ports` と `./result`

- RT-070: 型だけを export する。

## 呼ぶ側が守ること

値の種類は、値の出どころで検査する。engine は検査済みの値を受ける。guard は `datetime` と `decimal` のほかの種類を運ばないので、種類の違いが実行時の型に出ない値(真偽値の列に来た文 `yes`、日付でない文など)を、engine は見分けられない。受け入れる範囲の外の値は、手前で拒む。

- DB の行: 行を読む所(executor)が、列の型ごとに検査する。uuid は小文字の決まった書き方だけを渡す(engine は文として比べるので、大文字の uuid は別の人になる)。
- 実行者の id: 実行者を作る所(actor)が、同じ書き方の uuid だけを通す。
- 実行者の role: 文の list で渡す。1 つの文をそのまま渡すと、文の一部だけが同じ role も持つことになる(型が止める)。
- 今の時刻: RT-029 の形の文を渡す。
- 画面が持つ値: 表示の判定(permission)が、DB の行と同じ検査をする。まだ無い(docs/known-gaps/runtime-affordance-facts-not-checked.md)。
- 利用者の入力は、env に入れない。
- `commitOfDbError` に渡すのは、その操作の function の呼び出しに、PostgreSQL の server が失敗として答えた SQLSTATE だけ。接続が切れた、待つ時間が切れた、答えた相手が DB か分からない、別の呼び出しの答えである時は、渡さずに、adapter が `transport_failed` か `unknown_failure` とし、書けていないと言い切れなければ `commit` を `unknown` にする。
- 1 回の呼び出しは、1 つの transaction にする。中で commit する function を呼ぶと、RT-066 の答えは正しくない。
- `roles.gates`: 全部の role を載せる。gate の無い role には空の list を書く。
- `invariantMessages`: 不変条件を守る制約と trigger の全部を載せる。載せないと、その違反は知らない失敗として答える。`match` は制約か trigger の名前で、table の名前と同じにしない。

## 約束しないこと

- 1 つの event に、同じ状態から出る行が 2 つ在る表への答え。この表を止める `assertValidTable` はまだ無いので、それまでは表を作る側が作らない。
- `permit` の中身と、型を偽った `permit` を実行時に見つけること。
- `rolesOf` の `roles` の順。
- 引数の値の中身の検査(`NaN`、class の instance、深い入れ子)。executor が呼ぶ前に行う(まだ無い)。
- 1 つの request で作った実行者を、別の request で使った時の答え。実行者は 1 つの request の中だけで使う。
