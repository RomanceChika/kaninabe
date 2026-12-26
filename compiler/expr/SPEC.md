# expr

module `expr` が外に約束する振る舞いを、1 行に 1 つ書きます。出どころは design book(`arch/v3/interfaces.md`)の §5.3 の表の行「operand of an expression」と §6、この module の test です。

## 文から木へ

- XP-001: `parseExpr` は、比較(`==` `!=` `<` `<=` `>` `>=`)、`in [ … ]`、`contains`、`is null`、`not ( … )`、`and`、`or` を、`Node` の木にする。区切りの空白は、space、tab、CR、LF だけである。値の場所の裸の語は、`.` を含むか `actor` か `now` のとき path、ほかは `symbol` で、演算子の左と `contains` の後ろの語はいつも path である。
- XP-002: 1 つの意味に木は 1 つである。`not in` と `is not null` は `not` の node になり、`and` だけ、`or` だけの並びは左から結び、かっこは node を残さない。
- XP-003: 読めない文は、投げずに、`span` と理由を 1 つ返す。どの token の始まりでもない所が文のどこかに在れば、その最初の所を返す。無ければ、左から読んで最初に読めなくなった所を返す。`and` と `or` をかっこ無しで並べること、`(` の続かない `not`、空の `in`、`in` の中の path と `actor` と `now` と `null`、`== null`、左辺の値、余った文は、どれも読めない。
- XP-004: 値の書き方は 1 つだけで、書いたとおりに持てる値だけを受ける。余分な先頭の 0、`+`、指数、`-0`(小数でも)、JavaScript が丸める整数、整数部 31 桁か小数部 30 桁を超える小数、NUL、半分の文字(対にならない surrogate)は読めない。`wholeNumber` と `decimalText` は、その形の値だけを返し、ほかは `null` を返す。
- XP-005: 比較などの条件の node と path は、元の文のどこに書かれたかを `span`(UTF-16 の単位)で持つ。
- XP-006: 開いたかっこは 64 段まで、文は 10,000 文字(UTF-16 の単位)までで、超えた文は読めない。長すぎる文は、中を読まずに、10,000 文字を超えた所を返す。
- XP-007: `printExpr` は、木ごとに 1 つの文を書き、その文を読み直すと、`span` のほかは同じ木になる。XP-006 の上限を超える文になったとき(`not in` は、かっこを 1 段増やす)は、読み直せず、別の木にはならない。
- XP-008: `mapPaths` は、path だけを置き換えた新しい木を返す。path は、書かれた順に 1 回ずつ渡す。元の木は変えない。

## 型と場所

- XP-009: `typeExpr` は、全部の path を `TypeEnv` に聞き、`TypedPath` にする。無い path は `path`、2 つに読める path は `ambiguous_path` の問題で、文は `TypeEnv` の答えのとおり。`actor` だけの path と、`now` の後ろに続きのある path は、`TypeEnv` に聞かずに `path` の問題にする。`pathsOf` は、出てくる path を、重なりも含めて、書かれた順に返す。
- XP-010: `POSITIONS` は design book の表のとおりで、許されない場所の null test、`actor.id` のほかの actor の属性、`now` は `position` の問題である。`actor.id` はどこでも書ける。
- XP-011: literal は、相手の path の kind の値でなければ `literal` の問題である。整数の literal は integer(4 byte の範囲)と decimal、小数の literal は decimal と integer、`'…'` は text、裸の語は、その enum の値か、boolean の `true` / `false` だけに合う。date と datetime の literal は無い。裸の語が、項目の名前でもあるとき(2 つの record に在る名前も)は、どちらとも読まずに問題にする。
- XP-012: 演算子は、意味のある kind にだけ使える(ほかは `operator` の問題)。`==` と `!=` は ref_set のほかの全部、大小は integer、decimal、datetime、date、text だけ。kind の違う 2 つの path を比べられるのは integer と decimal だけで、2 つの enum は、値の集合が同じときだけ比べられる。`contains` は ref_set と ref だけを取る。
- XP-013: `typeExpr` は、見つかった問題を、最初の 1 つで止まらずに、書かれた順に全部返す。読めない文は `syntax` の問題 1 つである。

## 意味

- XP-014: `evaluate` は、`SEMANTIC_CASES` の全部に、表に手で書いた答えを返す。null、渡されない値、型の違う値は、比較を unknown にし、`and`、`or`、`not` は Kleene の 3 値で決まる。`holds` は、答えが true のときだけ true である。手で作った、候補の無い `in` は、値を読まずに、`not` の中でも unknown である。値を渡す関数が投げたら、答えを返さず、その error をそのまま出す。候補の在る `in` は、候補の数によらず、値を 1 度だけ読む。
- XP-015: path の kind の値でない値は、どちらの側でも、比べる相手の kind によらず、比較を unknown にする。integer は JavaScript が丸めない整数、decimal は `decimalText` の文か整数、date は暦にある `YYYY-MM-DD`(0001 年から)、datetime は design book の §6 の形の文(読む file `instant.ts` は、実行時の engine の写しと 1 byte も違わない)、text は NUL と半分の文字の無い文、enum はその値、ref は小文字の uuid、ref_set は ref だけの list である。null test は、値が在るかだけを見るので、型の違う値、空の文、空の set、0 でも、null ではない。
- XP-016: `compareDecimal` は、2 つの decimal の文を丸めずに比べる。末尾の 0 は違いにならない。decimal の文でなければ、値を書かない文で throw する。
- XP-017: `toGuardData` は、実行時に評価される場所の式だけを `GuardData` にする(ほかは throw)。decimal の path か小数の literal がある node は `as: 'decimal'` で literal は全部文になり、datetime の path がある node は `as: 'datetime'` になる。boolean の literal は文 `"true"` か `"false"` になる。
- XP-018: `GuardData` を contract の言葉だけで読んだ答えは、`SEMANTIC_CASES` のうち実行時に評価される場所のもの全部で、`evaluate` と同じである。`contains` の答えは、鍵 `<path> contains <ref>` の真偽値か null で渡される。ref_set か ref が null なら、空の ref_set でも、null を渡す。

## back end が通す場面の表

- XP-019: `SEMANTIC_CASES` は、node の種類、演算子、値の kind、値(下、同じ、上、null、渡されない、型違い。2 つの path では、両側とも無いときも)の全部の組と、名前のついた間違えやすい場面を持つ。text の順は code point の順(PostgreSQL の `collate "C"`)で、JavaScript の文の順ではない。`wellTyped` が `false` の場面は、型のある保存先が持てない値を持ち、答えは unknown である(null test の場面には無い)。型のある値しか持てない back end は、この場面だけを外してよい。表は深い所まで凍結されている。
- XP-020: `runCaseKit` は、渡した場面の全部を、1 つずつ順に back end に聞き、聞いた数と、違った答えを場面の順に返す。back end が投げたら、その error で止まる(合格にはしない)。
- XP-021: entry point が export する値は、design book の §6 のとおりで、`seededCases` はまだ無い。

## 約束しないこと

- `and` と `or` の左だけで答えが決まるときに、右の値も読むか(右を読む関数が投げるなら、その error が出るか)は、約束していない。
- 同じ項目どうしの比較(`a == a`)は、ここでは見つけない。2 つの path が同じ項目かどうかは、`spec/model` だけが知っている。
- date や datetime の文が仕様に直接書けるようになることは、約束していない。
- 手で作った木(`typeExpr` を通っていないもの)を `toGuardData` に渡したときの結果は、約束していない。
- `GuardData` は、kind を decimal と datetime しか運ばない。date の形でない文、整数でない数、小数と比べる integer の path の文 `"2.5"`、enum に無い文、boolean の path の文 `"true"` などを渡したとき、実行時の答えは `evaluate` と違うことがある。値を渡す側が、先に kind を確かめる。
