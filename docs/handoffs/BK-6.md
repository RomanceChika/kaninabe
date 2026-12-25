# Brief BK-6: design book に、framework の前提と、省いた key の決まりを足す

Version 3.

Cast: default

Started: 2026-12-25T14:40Z

Kind: stopper

Needs: BK-4

## 1. Goal

- design book(`arch/v3/interfaces.md`)に、計画の役が決めた決まりを、文と表で足す。骨格 1 の順 3 の PR(`spec/syntax`)が出る前に要る。宣言(`ts` block の member と signature)は変えない。
- G1. framework の前提。§0 の「Conventions」の前に、前提の 4 行を置く: (1) 出発点は、機械で検証できる仕様である。正しいか分からない文章の上には何も積まない。だから仕様は、矛盾と抜けを機械で確かめられる形(YAML)で持つ。(2) code も SQL も test も、検証を通った仕様から導出する。(3) 同じ仕様を、人が読める形でも出す。人はそれで意図を確かめる。形は後から変えてよい。(4) 書かれていないことは全部禁止である。書かれているのは、意図的に緩めたことである。key を省いた時は、厳しい側に倒れる。
- G2. 省いた key の倒れ方の表を、§5 の「値の場所ごとの読み方」の表の近くに置く。分け方の物差しを 1 文で書く: 省いた時に「だれが、どの行に、どれだけ」が広がる key は、省略を error にし、緩める時は緩めると書かせる。それ以外の key は既定を持ってよく、既定は固定の決まりである。「だれが」は操作や行に届く role と actor、「どの行に」は見える行と書ける行、「どれだけ」は 1 回で取れる行の数と 1 つの値の大きさを指す。値が在るか無いか(`required`)と、値の範囲(`min`、`max`)は、この 3 つのどれも広げないので、G4 の側に入る(例外ではなく、この区分の結果である)。表の説明にも、この区分を書く。
- G3. 省略が error の key(表の前半): event の `guard`(条件が無い時は `guard: true` と書く)、読む規則の `when`(全行を見せる時は `when: true` と書く)、文字列の欄の `max_length`(`max_length` か `unbounded: <理由>` のどちらかが必須)、画面の `gate.requires_auth`(省略の既定を持たない。この版では `requires_auth: false` は未対応の finding)。`true` は新しい文法を足さない(引用符なしで書ける語は enum の値と `true` / `false` だけ、の決まりのまま)。`guard` と `when` の `true` は式ではなく、値の全体が `true` の時だけ受ける。その時の `spec/model` の値は `null`(`Event.guard` と `ReadRule.when` の宣言のまま)で、`null` は「条件なしと書かれた」を意味する。省略は finding になり、`spec/model` に届かない。値の全体が `false` の時と、引用符つきの `"true"` は finding である。`guard: true` と `when: true` の plan は、条件の無い時の plan と同じである。理由の文を求めるのは `unbounded` だけで、理由は空を受けず、SQL にも SQL の comment にも出さない。`unbounded` の理由を運ぶ宣言の member は、この brief では決めず、`spec/model` の PR が決める(いまの `Field.limits` は変えない)。表の下に、書く側の 1 文を置く(表の行にはしない): `creates[].when`、`writes[].when`、`deletes[].when` は、この key を受け付けるようにする時から、読む側の `when` と同じ扱いにする(省略は finding。条件が無い時は `when: true`)。骨格 1 の schema はこの 3 つの key を持たず、書けば error で止まる。
- G4. 既定を持つ key(表の後半。既定は固定): 欄の `required`(省略は null を許す)、欄の `min` と `max`(型の範囲)、query の `filters`(宣言では `Query.where`。読む規則の `ReadRule.filters` ではない。省略は絞り込みなし。権限は role と `when` と DB が持つ)、index の `unique`(一意は invariant の宣言から来る)。欄の `personal` は、書くと error(未対応)のままで、個人情報を扱う unit が必須にする。
- G5. 今後足す key の決まりを、§5 の schema の言語の所に文で置く: 省ける key を宣言する時は、省いた時の意味を `strict`(禁止、空、上限あり)か `neutral`(安全、権限、量に関わらない)のどちらかで書く。`loose` という値は無い。安全、権限、量に関わる key の閉じた一覧にある key が `neutral` と宣言されていたら赤になる。一覧の中身は、G3 の 4 つの key と、既に厳しい側に倒れている event の `by`、読む規則の role の行、query の `paging`、画面の `gate.roles`、欄の `session` と、まだ受け付けていない `creates[].when`、`writes[].when`、`deletes[].when`(名前だけ先に入れる。後で key を足す PR が `neutral` と宣言できないようにするため)から始める(いまの倒れ方を `neutral` に変えられないようにするため)。一覧の置き場と、この決まりを運ぶ宣言の形(schema の言語のどの member が持つか)は、この brief では決めず、骨格 1 の順 3 の PR が決める。
- G6. 公開する schema の function。§19.3 の catalog の照合の所に 1 文: 公開する schema にある function は、仕様が宣言した操作と一覧の function だけ(閉じた一覧)で、それ以外の function が在れば catalog の照合が赤になる。§19.6 の helper の文に 1 文: helper の `execute` は、その helper を使う policy の宛先の role にだけ渡す。
- G7. finding の文言。§1 の finding の宣言の近くに 1 文: 検証の error の文言は、読んだ AI が 1 回で直せる形(場所、受け付ける形、直し方)を標準にする。
- 入れないもの: 上の決まりを実装する code と test(骨格 1 の順 3、順 9、順 10、順 21、骨格 2 の PR が持つ)。まだ読まれていない種類(auth、external、job など)の key の倒れ方。BK-4 の brief の「入れないもの」(後の 1 本)。宣言の変更。

## 4. Scope

- may change: `arch/v3/interfaces.md`, `arch/v3/design-files.sha256`
- must not change: `arch/v3/module-tree.json`, `arch/v3/work-units.json`, `compiler/`, `packages/`, `conformance/`, `labs/`, `framework/`, `legacy/`, `tools/`, `tests/`, `docs/rules/`, `docs/known-gaps/`, `.github/`, `.githooks/`, `scripts/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/BK-6.md | add | この brief |
| records/BK-6.json | add | review の記録 |
| arch/v3/interfaces.md | edit | Goal の文と表。section の番号と heading は変えない。新しい `## N.` の section は足さない。`Landed:` の mark は足さない。`ts` block の中は変えない |
| arch/v3/design-files.sha256 | edit | design book の行の値だけ |

## 8. Done when

| 見るもの | 期待 |
|---|---|
| G1 から G7 の項目のそれぞれ | design book の中の場所(section と行)を PR の本文の表が名指し、その文か表が、項目の言うことを言っている。同じことを言う文が 2 か所で食い違わない |
| G3 と G4 の表 | G3 の 4 つの key(`guard`、`when`、`max_length`、`requires_auth`)と、G4 の key(`required`、`min` と `max` は 1 行、`filters`、`unique`、`personal`)が、全部 1 行ずつ在る。ほかの key の行が無い |
| design book の前から在る文 | G1 から G7 と食い違う文(省いた `guard` や `when` を「条件なし」と読むと言う文など)が残っていない。在れば直し、直した行を PR の本文に載せる |
| `ts` block | base と head で、comment を除いた中身が同じ |
| heading | base と head で、`## ` の行が同じ |
| `arch/v3` で `sha256sum -c design-files.sha256` | 全部の行が OK。base との差は design book の行だけ |
| design book に `Landed:` の mark | 足していない |
| PR の本文 | technical term は訳さず原語で書く。個人名と、repository の外の資料の名前を書かない |

## 12. Stops

- 宣言(`ts` block の member か signature)を変えないと、G1 から G7 の文が書けない、または前から在る宣言と食い違う(その名前を挙げて戻す)。
- G3 か G4 の key が、design book のどの宣言にも対応しない(その key を挙げて戻す。`unbounded` は除く)。
- 決まりの細部(表に無い key の倒れ方、`strict` と `neutral` の宣言の形、`unbounded` の理由を運ぶ member)を、新しく決めて書くことになる。
- 変更が 200 行を越える見込みになる。
