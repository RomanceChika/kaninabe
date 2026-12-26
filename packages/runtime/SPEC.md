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

## 呼ぶ側が守ること

値の種類は、値の出どころで検査する。engine は検査済みの値を受ける。guard は `datetime` と `decimal` のほかの種類を運ばないので、種類の違いが実行時の型に出ない値(真偽値の列に来た文 `yes`、日付でない文など)を、engine は見分けられない。受け入れる範囲の外の値は、手前で拒む。

- DB の行: 行を読む所(executor)が、列の型ごとに検査する。uuid は小文字の決まった書き方だけを渡す(engine は文として比べるので、大文字の uuid は別の人になる)。
- 実行者の id: 実行者を作る所(actor)が、同じ書き方の uuid だけを通す。
- 実行者の role: 文の list で渡す。1 つの文をそのまま渡すと、文の一部だけが同じ role も持つことになる(型が止める)。
- 今の時刻: RT-029 の形の文を渡す。
- 画面が持つ値: 表示の判定(permission)が、DB の行と同じ検査をする。まだ無い(docs/known-gaps/runtime-affordance-facts-not-checked.md)。
- 利用者の入力は、env に入れない。

## 約束しないこと

- 1 つの event に、同じ状態から出る行が 2 つ在る表への答え。この表を止める `assertValidTable` はまだ無いので、それまでは表を作る側が作らない。
- `permit` の中身と、型を偽った `permit` を実行時に見つけること。
