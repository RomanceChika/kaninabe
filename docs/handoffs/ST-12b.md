# Brief ST-12b: 検査 `book` の印を、名前ごとにも言えるようにする

Version 5.

Cast: default

Started: 2026-12-25T06:10Z

Kind: stopper

Needs: ST-12

## 1. Goal

- merge のあと、本(`arch/v3/interfaces.md`)の 1 つの節が何本かの PR に分かれて入れる。`book` の印は、entry point ごとに加えて、名前ごとにも言える: `Landed:`、半角の空白 1 つ、backtick で囲んだ entry point の path、`: `、backtick で囲んだ名前を `, ` で区切った一覧。例: Landed: `compiler/spec/src/syntax/index.ts`: `KindId`, `sniffKind`
- 一覧のある印は、その entry point について、一覧の名前だけが入ったと言う。`book` は、一覧の名前だけを、その印のある節の宣言と比べる。余分な export は、同じ path の印の一覧の全部を合わせたものに対して見る: entry point が、どの一覧にも無い名前を export すると赤にする。
- 同じ entry point の path の印が、2 つ以上の節にあってよい(その path の印が全部、一覧つきのとき)。
- base の本を渡すと、base の本の印が言っていたこと(path と、path ごとの名前)が、いまの本から消えていれば赤になる。印は増えるだけである。
- 一覧の無い印の振る舞いは、ST-12 のままである。
- この unit は次をしない。
  - frame の名前(`// [frame]` の行)の比較、`class` の宣言の比較、module tree の `entries` が言う entry point の、印の無い export を赤にすること(ST-12c が持つ)。
  - 1 つの節の中の `###` ごとの読み分け。同じ節の 2 つの entry point が同じ名前を違う文で宣言する節(§18)では、entry point の export が、節のその名前の宣言のどれか 1 つと同じなら緑にする(取り違えは見ない。SPEC の Limit に書く)。
  - 本が定める、module をまたぐ再 export(BK-2 と、そのあとの unit が持つ)。
  - CI からの起動(command の `when` は `hand` のまま。base の本を渡す配線は、別の unit が持つ)。
  - 本に実例の無い書き方への約束(overload、`export default`、namespace、空の一覧の意味づけなど)。形に合わないものは、判定できないとして止まるだけで、個々の振る舞いは約束しない。

## 4. Scope

- may change: `tools/book/`
- must not change: `compiler/`, `packages/`, `arch/v3/`, `framework/`, `legacy/`, `.github/`, `.githooks/`, `scripts/`, `bin/`, `docs/rules/`, `tools/shared/`, `tools/gate/`, `tools/arch/`, `bindings.yaml`, `AGENTS.md`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/ST-12b.md | add | brief |
| records/ST-12b.json | add | review 記録 |
| tools/README.md | edit | `arch sync` が出す一覧の、`book` の引数の行が変わる |
| docs/known-gaps/book-entry-of-name-unread.md | edit | 「印は entry point の全体だけを言う」という文が、この unit で偽になるので直す |
| docs/known-gaps/book-removed-mark-unwired.md | add | base の本を渡す起動が CI にまだ無い、という known gap |

## 8. Done when

| 状態か入力 | 期待 |
|---|---|
| 一覧の無い印だけの本(base の本を渡さない) | 指摘、出力、終了コードは ST-12 と同じ。ST-12 の test のうち変えてよいのは、名前の一覧つきの形を終了コード 2 とする test と、usage の文を固定する test だけである(base の本を渡すための、test の補助の追加は、ここで言う変更に当たらない) |
| 一覧のある印で、一覧の名前の全部を entry point が export し、節の宣言と同じ | 緑。節の、一覧に無い宣言は比べず、entry point にも求めない |
| 一覧のある entry point が、その path の印の一覧の全部を合わせたものに無い名前を export する(節がその名前を宣言していても) | 赤。名前ごとに 1 件だけで、節を持たない指摘として、path と名前を名指す(節との比較の指摘を重ねて出さない) |
| 一覧の名前を、節が export する宣言として持たない | 赤 |
| 一覧の名前を、entry point が export しない。export するが文が違う | 赤 |
| 節が同じ名前の宣言を 2 つ以上持ち(§18 の形)、その名前を一覧に持つ entry point の export が、そのどれか 1 つと同じ | 緑。どれとも違えば赤。一覧の無い印では ST-12 のまま(赤) |
| 1 つの節に、一覧の無い印と一覧つきの印の両方がある | 節が export する宣言の全部を、その節の印が覆う export の和集合に求める。一覧の無い印が覆うのは、その entry point の export の全部で、一覧つきの印が覆うのは、その節の一覧の名前だけである(同じ path の、別の節の一覧の名前は、この節の照合に入れない)。その節の一覧つきの entry point が、どの一覧にも無い名前として export している名前(余分な export の指摘が出る名前)には、「本だけにある」の指摘を重ねない |
| 同じ path の印が 2 つ以上の節にあり、全部が一覧つきで、同じ名前が 2 つの一覧に無い | 宣言の照合は、それぞれの一覧を自分の節と比べる。余分な export は、その path の一覧の全部を合わせたものに対して 1 回だけ見る。entry point が、合わせた一覧の名前だけを export すれば緑、どの一覧にも無い名前を足せば赤 |
| 同じ path の印が 2 つ以上の節にあり、どれかが一覧なし。同じ path の 2 つの一覧に同じ名前がある。1 つの節の中に同じ path の印が 2 行。1 つの一覧の中に同じ名前が 2 つ。形の合わない一覧 | 判定できないとして止まる(終了コード 2) |
| path の違う 2 つの印の一覧に、同じ名前がある(`EMITTERS`、`restrict` の形) | それぞれを自分の節と比べる(止まらない) |
| 本の名前を、宣言する節を持たない module が export する(owner の指摘) | その名前を宣言する節の全部が、その名前を覆う(一覧の無い印か、その名前を含む一覧を持つ)ときだけ出す。それまでは出さず、その entry point は、節との比較か、印の無い entry point の規則で赤になる |
| 引数 | `<book> <modules> <tree>` に、省いてよい 4 つ目の `[<base book>]`(base の本の file の path)を足す。3 つの引数の呼び方は、そのまま使える。usage の文は定義の表から出る |
| base の本を渡し、base の印の path が、いまの本のどの印にも無い | 赤。path を名指す 1 件だけを出す(名前ごとには出さない) |
| base の本を渡し、base の一覧にあった (path, 名前) を、いまの本のその path の印が覆わない(一覧の無い印は全部を覆う) | 赤。path と名前を名指す |
| base の本を渡し、名前が増える。一覧つきの印が一覧の無い印になる。名前が同じ path の別の節の一覧に移る | 緑 |
| base の本で、一覧の無い印だった path が、一覧つきになる | 赤(言っていたことが減る)。path を名指す 1 件 |
| base の本を渡さない | 消えた印は見ない(出力は足さない。CI から base を渡す起動がまだ無いことは known gap に書く) |
| base の本が、無い、読めない、壊れている、節(`## N.`)を 1 つも持たない(空の file を含む) | 判定できないとして止まる(終了コード 2)。節があって印が 1 つも無い base は、正常な本である |
| 指摘の並び、終了コード、最後の行 | ST-12 のまま。消えた印の指摘は、節を持たない指摘として、path、名前の順に並ぶ |
| merge の時点の木に対して回す | 緑 |
| `tools/book` の code | `tools/` のほかの program と同じ検査(定義の表、一覧、型、lint、coverage)を通る |

## 12. Stops

- SPEC と Done when の表だけでは、振る舞いが決まらない(実装が自分で決めない。planner に戻す)。
- Scope の外の file を変える必要が出た、または新しい依存が要る。
- ST-12 の振る舞い(一覧の無い印の読み方、比べ方)を変える必要が出た。
- 数える行数(記録と brief を除く)が 1,200 行を超える見込みになった。
- 基準の test が、本か SPEC と矛盾して見える。
