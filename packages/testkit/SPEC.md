# testkit

package `testkit` が外に約束する振る舞いを、1 行に 1 つ書きます。出どころは design book(`arch/v3/interfaces.md`)の §24 と、この package の test です。`./stack`、`./fakes`、`./suites` は、まだ約束していません。

## entry point `./db`

test は、`npm run v3:db` が PostgreSQL 17 と 16 のそれぞれに流します。

- TK-001: `createDisposableDb` は、migration を、渡された並びによらず、名前の順(JavaScript の `sort()` の順)に流す。
- TK-002: bootstrap を、最初の migration より前に流す。
- TK-003: 同じ名前の migration が 2 つあれば throw し、database を作らない。
- TK-004: bootstrap と migration のそれぞれを、1 つの transaction で流す。自分で transaction を終える file は、名前を挙げて throw する。savepoint は使える。
- TK-005: file が session に設定したこと(role、`search_path` など)は、次の file にも `exec` にも残らない。
- TK-006: bootstrap、migration、database の作成のどれかが失敗したら、server の error をそのまま throw し、作った database も session も残さない。database を消すことにも失敗したら、2 つの error の文を両方持つ error を throw する。そのとき残るのは database だけで、session は残さない。
- TK-007: 同じ `adminUrl` で同時に呼ばれても、bootstrap は 1 つずつ流す。bootstrap が作る role は server の全体で共有されるため。
- TK-008: いつも空の database から始める。server の template に足された物は入らない。
- TK-009: `exec` は、`params` を SQL の文に混ぜず、値として送る。
- TK-010: `url` は、作った database の address である。
- TK-011: `as(role, claims)` は、その role と、`request.jwt.claims` に JSON の文で入れた claims を持つ、別の session を返す。`exec` の session は変えない。
- TK-012: 無い role か `none` を渡された `as` は throw し、session を残さない。
- TK-013: `drop` は、開いている session が在っても database を消す。その session の次の `exec` は reject し、process は落ちない。
- TK-014: `drop` を 2 回呼んでも、2 回めは何もしない。消せなかった `drop` は throw し、もう 1 度呼べる。
- TK-015: 文を 2 つ以上まとめて送った `exec` は、最後の文の行を返す。最後が `commit` や `reset role` のような行を持たない文なら、行は 0 である。
- TK-016: `DisposableDb` は、design book の §22 の `DbConnection` として渡せる。

## 約束しないこと

- role は database ごとに分かれない。server の全体で共有され、`drop` のあとも残る。前の bootstrap が作った role が残っていると、その role を作り忘れた bootstrap でも migration が通ってしまう。role が足りないことを見る test は、その test だけの名前の role を使う。
- 同じ server に、違う database 名の `adminUrl` で同時に呼ぶことは約束しない。bootstrap を 1 つずつ流す lock は、`adminUrl` の database で取るので、同じ role を同時に作ると落ちることがある。
- `exec` で送った `set` は、同じ `DisposableDb` の次の `exec` にも残る。逆に、migration の `alter database … set` は、先に開いている `exec` の session には効かず、`as` の session にだけ効く。
- claims を入れる設定の名前は `request.jwt.claims` に固定で、platform の profile からは受け取らない。
- `as` の session は、権限を閉じ込めない。`adminUrl` の利用者でつないで role を切り替えただけなので、その session に `reset role` を送ると元に戻る。確かめたい SQL を送るための物で、信用できない SQL を動かすための物ではない。
- 待つ時間に上限は無い。server が接続に答えないとき、流した文が終わらないとき、同じ `adminUrl` のほかの呼び手が bootstrap を終えないときは、待ち続ける。test の runner の時間切れは、その test を落とすだけで、この待ちと後の片づけを終わらせない。この module は上限を持たないので、最後は process ごと打ち切る(CI では job の時間切れ)。打ち切ったとき何が残るかは、次の行のとおり。
- process が途中で強制終了したとき、database(名前は `testkit_` で始まる)が残る。流している文があれば、その session も、文が終わるまで server に残る。片づけは、server を使い捨てにする側が持つ。
- 列の値の型は、`pg` の既定のままである(`timestamptz` は `Date`、`bigint` と `numeric` は文)。
