# emit

module `emit` が外に約束する振る舞いを、1 行に 1 つ書きます。出どころは design book(`arch/v3/interfaces.md`)の §19.6 と、この module の test です。`./sql`、`./docs`、`./ts` は、まだ約束していません。

## entry point `./migrations`

「作業の木」は、呼ぶ側が `WorkingMigrations` で渡す file のことです。

- MI-001: `toMigrations` は、名前の宣言が無い object と、`14 桁の数字_語.sql`(語は `a-z`、`0-9`、`_`)の形でない名前を `MG1` にする。場所は、宣言した所か、object の出どころである。ほかの finding の場所も、名前を宣言した file なら宣言の所である。
- MI-002: 1 つの key に名前が 2 つ宣言されていれば `MG6` にする。同じ名前でも、違う名前でも同じ。
- MI-003: spec が宣言した名前なのに、その object を何も作らなければ `MG8` にする。既定で付く名前(`explicit` が偽)は数えない。
- MI-004: object が、だれも作らない object に頼っていれば `MG7` にする。
- MI-005: object が、後の file の object に頼っていれば `MG2` にする。まだ生成していない時に、2 つの file が互いに頼るなら、1 つの名前にまとめるよう言う。
- MI-006: 締めの object(`acl_sweep`)の file より、名前の順か番号の順で後に、生成した file か手書きの file が在れば `MG2` にする。
- MI-007: 生成した file と番号(名前の先頭に並ぶ数字。数として比べる)が同じ file が、ほかに在れば `MG2` にする。相手は、生成した file でも手書きの file でも同じ。手書きの file どうしは見ない。
- MI-008: finding が 1 つでも在れば、file を 1 つも返さない。無ければ、全部の file を名前の順に返す。
- MI-009: spec では直せない誤りは throw する。1 つの file に同じ id の object が 2 つ、互いを待つ object、締めの object を待つ object、改行を含む id、object が在るのに締めの object が 1 つでない時。object も名前も 0 個なら throw せず、file は 0 個である。finding も、作業の木に生成済みの file が無ければ 0 件である(在れば MI-015)。
- MI-010: file の文は、印の行、持つ object の id の行、3 つの設定(`check_function_bodies = on`、`standard_conforming_strings = on`、空の `search_path`)、object の SQL だけでできている。時刻と環境は入らない。
- MI-011: 同じ file の中では、頼る先が先に、締めの object がいちばん後に立つ。頼り合わない object は、渡された順のままである。
- MI-012: `objectsOf` は、file の先頭に並ぶ id だけを読む。本文や literal の中の行は数えず、印の行で始まらない文からは何も読まない。生成した file からは、必ず 1 つ以上読む。`WorkingMigrations` の `generated` は、これで決められる。
- MI-013: 生成済みの file が作業の木に在り、生成の結果と同じ byte なら、finding は 0 件である。生成済みの file が 1 つも無ければ、最初の生成として通す。
- MI-014: 作業の木の file と文が違えば `MG3` にし、`reason` を `unsupported` にする。読む規則を変えると、table の file と、その規則を本文に持つ function の file の両方で出る。
- MI-015: 生成済みの file が作業の木に在る時、増えた file と、もう作らない file と、file の中の object が別の file に移ったか無くなったことを `MG9` にし、`reason` を `unsupported` にする。
- MI-016: いま作る file が前から持つ object を、作業の木の、後の生成済みの file も持っていれば、`MG9` に加えて `MG10` を出す。生成する 2 つの file が同じ id の object を持つ時も、後の file を `MG10` にする。2 つの file が同じ id を持つ間は、並びと番号の finding を出さない。
- MI-017: `checkHistory` は、base の版に在る migration が、変わった、消えた、改名された時に `MG4` にする。
- MI-018: `checkHistory` は、base の版のどれかの migration より、名前の順か番号の順で後でない、新しい migration を `MG2` にする。migration の無い base には、何も言わない。
- MI-019: `checkHistory` は、base の版が読めなければ `MG5` の error にする。作業の木が空でも同じ。
- MI-020: 作業の木に生成済みの file が在る時の `toMigrations` の全部の finding と、`checkHistory` の `MG2` と `MG4` は、同じ 1 つの直し方の文を持つ。文は 2 つの道だけを言う。その組から作った database を残すなら、spec と、migration の directory と、compiler の版を、database を作った版に戻す。残さないなら、生成済みの file を全部消して生成し直し、database を作り直し(data は失われる)、base の版を migration の無い版にする。まだ生成していない時は、宣言の直し方を言う。

## 約束しないこと

- 動いている database を、変わった spec に上げること。生成済みの file を全部消して生成し直し、database を作り直す。中の data は失われる。
- 手書きの migration と生成した migration を、同じ製品に置くこと。名前の衝突と、締めの後に在ることだけを見る。
- 渡された base の版が、本物の database と合っていること(known gap `migration-base-not-compared`)。
- `SchemaObject` の `sql` の中身と、`sha256` と、`supersedes`。`sql` は `./sql` が作り、渡されたまま file に入れる。`supersedes` は読まない。function の execute を `public` から取り上げる文が、function を作る file に在ることも見ない(`./sql` が、function の object の `sql` に入れる)。
- `standard_conforming_strings` の行が、同じ file の literal に効くこと。file 全体を 1 つの query で送る道具では効かない。`./sql` は、この設定によらず意味が同じ literal を書く。
- finding の場所の directory。宣言の無い file の場所は、file の名前だけである。
