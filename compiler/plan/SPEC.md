# plan

module `plan` が外に約束する振る舞いを、1 行に 1 つ書きます。plan は、仕様を読む側と、SQL や TypeScript を書く側のあいだの data です。出どころは design book(`arch/v3/interfaces.md`)の §9、§10、§12 から §17 と、この module の test です。

## 名前

- PK-001: `ident` は、小文字の英字か `_` で始まり、小文字の英字、数字、`_` だけが続く、63 byte までの文だけを、database の名前にする。PostgreSQL の system column の名前(`tableoid`、`xmin`、`cmin`、`xmax`、`cmax`、`ctid`)は、引用符で囲んでも列にできないので受けない。`_` だけの 63 文字も、PostgreSQL がその名前の table と view を拒むので受けない。
- PK-002: `ident` が受けない文は、投げずに、書かれた場所、その文、直し方を持つ問題 `PK1` になる。
- PK-003: `fixedIdent` は、framework の code に書かれた名前のためのもので、`ident` が受けない文では throw する。
- PK-004: `namer` は、受けない名前の代わりに `_` を返し、同じ場所の同じ文を 1 回だけ、呼ばれた順に報告する。
- PK-005: `primaryKeyOf` と `expectedKeyOf` は文を返す。長くなりすぎた名前は、ほかの名前と同じく `ident` が拒む。

## 値

- PK-006: `typedValue` は、型の値だけを、型と組にして、変えずに返す。ほかは `null` である。integer は 4 byte の範囲、bigint は JavaScript が丸めない整数、numeric は `expr` の `decimalText` の文、uuid、text、date、日時は `expr` がその kind の値と読む文、日時は UTC で年 1 から 9999 に入るもの(offset で外に出るものは受けない)、jsonb は JavaScript が書くとおりの文(空白と重なった key が無く、数の形の key が前に並ぶもの)で、丸めた整数、NUL、半分の文字が無く、入れ子が 64 段までのものだけを受ける。数の文は数にならず、数は文にならない。
- PK-007: `fixedNumber` は、JavaScript が丸めない整数だけを返し、ほかでは throw する。`-0` も throw する。

## function

- PK-008: `functionKey` は、schema、名前、引数の型の並びのどれかが違う 2 つの function に、同じ key を付けない。
- PK-009: `madeFunction` が返すものは、引数の型の中まで写して凍結してあり、渡したものが後で変わっても変わらない。
- PK-010: `CLOCK` と `REFUSE_OPERATION` を実行できるのは所有者だけで、`REFUSE_READER` はログインした人(`authenticated`)も実行できる。
- PK-011: `idOf` は、何も確かめずに、渡された文を、種類の名前(`role`、`event` など。`SpecIds` の key)が決める id の型にする。呼ぶ側は型を選べないので、名前や値の型にはならない(PK-015)。

## 名前の表と条件

- PK-012: `recordOf` の表は、`constructor` や `__proto__` をただの名前として扱い、書かれていない名前には何も返さない。同じ名前が 2 回あれば throw する。
- PK-013: `condOf` は、1 つの式の中で 1 つの path が 2 つの意味(operand か kind)を持てば throw する。
- PK-014: `condOf` が返す条件は、式の全部の path の operand と kind を持ち、演算子、literal、元の文を変えず、仕様の node を 1 つも残さない。

## 型

- PK-015: 型は、`ident` を通っていない名前(引数の名前と、番号の付いた行の名前も)、`expr` を通っていない数と小数、閉じた集合の外の PostgreSQL の型、array の array、plan が与えられない権限、`base` の外の schema から読む一覧(`QueryPlan.source`)と、plan への書き込みを、compile の時に拒む。この module の test は、`plan.type-control.ts` が名指す見本と、`string`、`number`、`any`、`unknown` と書かれた欄の一覧(`plan-types.test.ts`)を見る。ほかの全部の欄の型の形は、`tools/book` が design book と比べる。
- PK-016: entry point が export する値は、design book の §9 と §13 のうち、いま在るものだけである。`finalGrants`、`ROW_NAMES`、`defenseFloorProblems` と、`contract` から再び export する 3 行はまだ無い。
- PK-017: `FormatId` は、contract の `FORMATS` の key と同じである。

## function の中の名前

- PK-018: `paramName` は、`p_` で始まる名前だけを引数の名前にし(`namer` が代わりに返す `_` は通す)、`numberedRow` は、0 以上の整数だけを `guard0` のような行の名前にする。ほかは throw する。

## 約束しないこと

型が `string` の欄の中身は、この module の型がどれも確かめない。SQL まで届くと分かっているものは、次のとおりである。SQL を書く側は、文の値をいつも引用し、comment に書く文の改行を除く。`SqlFragment.sql` と `reloadStatements` は、それ自体が SQL なので、引用しない。

- `TypedValue` の文の値(uuid、text、date、日時、jsonb)は、`typedValue` を通さず手で object を書けば、確かめていない文も入る。
- `Cond.ast` の literal の文(`text` と `symbol`)は、`typeExpr` を通さず手で木を書けば、確かめていない文も入る。
- 数の範囲は、`typedValue` だけが見る。`fixedNumber` と `WholeNumber` は、4 byte に入らない integer、負の `limit`、範囲の外の `start` を止めない。
- 仕様の文のままのものは、`initial_state` の値、enum の値の list、`ClaimGround.values`、遷移の `from` と `to`、`refuseErased` と `PostCheck` の `word`、`ColumnPlan.comment`、`Cond.source`、`QueryPlan` の `path`、`field`、`name`、`machine`、`boundedBy` である。
- `PlatformProfile` の文(`schemas`、`roles`、`objectOwner`、`functionCreators`、`actorId`、`exposure`、`SqlFragment` など)は、platform の module が書く。仕様の文は入らない。
- `ident` は、`p_` で始まる名前も受ける。引数の名前と列の名前の重なりは、この module では止めない。`language sql` の function の中では、重なると、引数が列に結ばれることがある。止める所は design book の §7(`P4`)と §13(`PG2`、`PG3`)、引数の書き方は §19.3 に在る。
- `idOf` は何も確かめない。仕様を読む側が確かめた後に使う。
- `maxBodyBytes` と規則の `index` は、SQL に書かないので、ただの数である。
