# Brief ST-12c: 検査 `book` が、frame の名前、`class`、module tree の `entries` を見る

Version 4.

Cast: default

Started: 2026-12-25T13:20Z

Kind: stopper

Needs: ST-12b, ST-141

## 1. Goal

- merge のあと、`book` は、本(`arch/v3/interfaces.md`)が名前だけを決めている宣言(frame)を、名前だけで比べる。frame の行は、`ts` block の中の 1 行で、`// [frame] `、名前を `, ` で区切った列、行末の `:` である(本の §4 の `// [frame] JobCatalog, …, TokenTables:` の形)。
- 印のある節の `ts` block に、`// [frame]` で始まるのにこの形に合わない行があれば、黙って読み飛ばさずに赤にする。行の先頭に空白(字下げ)があって、そのあとが `// [frame]` で始まる行も、形に合わない行として赤にする(形に合う行は、行の先頭が `// [frame] ` である)。印の無い節の frame の行は読まない。
- `book` は、本の `class` の宣言(§22 の 2 つ)を比べる: 名前、`extends`、property の名前と型。constructor と method の body は比べない。
- `book` は、module tree(`arch/v3/module-tree.json`)の `entries` が言う entry point も、印の無い export を赤にする対象に入れる(いまは module と unit の entry point だけを見ている)。
- merge の時点の木に対して `book` は緑のままである。
- この unit は次をしない。
  - 本の frame の行の書き換え(§5 と §7 の、形に合わない 2 行は、本を直す unit が持つ)。
  - 本と module tree の `entries` の突き合わせ(本が言う entry point が表に無い、dir が違う、など)。
  - 1 つの節の中の `###` ごとの読み分け、module をまたぐ再 export。
  - frame の名前の出どころの判定のうち、`book` の名前の解決(ST-12b のまま)が「別の module から来た」か「2 つ以上の `export *` で曖昧」と報告する形より先。module の中の file を経由して改名した形、`import` で束縛した名前の export、default export、同じ名前を 2 つの文で export する形は判定しない(緑になりうる。SPEC の Limit と known gap に書く)。
  - CI からの起動(command の `when` は `hand` のまま)。
  - 本に実例の無い書き方への約束(`class` の static、private、`#`、abstract、implements、generic、method。字下げした frame の行、複数行に続く frame の行)。本の側に出たら、比べられる形でないものとして赤にするだけで、個々の振る舞いは約束しない。

## 4. Scope

- may change: `tools/book/`
- must not change: `compiler/`, `packages/`, `arch/v3/`, `framework/`, `legacy/`, `.github/`, `.githooks/`, `scripts/`, `bin/`, `docs/rules/`, `tools/shared/`, `tools/gate/`, `tools/arch/`, `bindings.yaml`, `AGENTS.md`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/ST-12c.md | add | brief |
| records/ST-12c.json | add | review 記録 |
| docs/known-gaps/book-frame-name-origin-unjudged.md | add | frame の名前の出どころを判定しない形を known gap に載せる |
| tools/README.md | edit | `arch sync` が出す一覧の、`book` の説明の行が変わるときだけ |

## 8. Done when

| 状態か入力 | 期待 |
|---|---|
| frame も `class` も `entries` も関わらない本と木 | 指摘、出力、終了コードは ST-12b と同じ。ST-12b までの test のうち変えてよいのは、`class` を比べられる形でないとして赤にする test だけである |
| 印のある節の `ts` block の、形に合う frame の行 | 行の名前は、その節が宣言する名前になる(型の文は無い) |
| 一覧の無い印の entry point が、節の frame の名前を export する | 緑(本に無い名前の赤にしない)。export しなくても緑(求めない。SPEC の Limit に書く) |
| 一覧つきの印が frame の名前を一覧に持ち、entry point がその名前を export する(type でも値でも、どんな文でも) | 緑。export しなければ赤。`book` の名前の解決(ST-12b のまま。frame のために変えない)が、その名前を「別の module から来た」か「2 つ以上の `export *` で曖昧」と報告するときは、一覧の有無によらず赤(普通の名前と同じ文)。それ以外の出どころは判定しない(緑になりうる) |
| frame の名前を、宣言する節を持たない module が export する(owner の指摘) | ST-12b の owner の規則を、frame の名前にもそのまま当てる |
| 印のある節の `ts` block に、`// [frame]` で始まるのに形に合わない行(行末が `:` でない、`:` のあとに文が続く、名前が識別子でない、名前が 1 つも無い)。行の先頭の空白のあとが `// [frame]` で始まる行(例: 空白 2 つのあとの `// [frame] A:`)も、ここに入る | 赤。節と行の中身を名指す。その行の名前は宣言として扱わない |
| 印の無い節の frame の行(形に合っても合わなくても) | 読まない(緑) |
| `ts` block の中の、行の先頭(空白を除く)が `// [frame]` でない `[frame]`(文のあとの行末の comment、`/** [frame] … */`) | frame の行ではない(いままでどおり) |
| 節が、同じ名前を frame の行と export の宣言の両方に持つ | 約束しない(本に実例が無い) |
| 本の `class` と、code の `class` で、名前、`extends`、property の名前と型(`readonly` と `?` を含む)が同じ | 緑。constructor の body と、修飾子の無い parameter は比べない。constructor の parameter property(`readonly`、`public`、`override` の付いた parameter と、その組み合わせ)は、property として比べる |
| `extends` が違う。property が code にだけある、本にだけある、型が違う | 赤。節と名前を名指す |
| 本の `class` に、constructor、method、static、private、`#`、abstract、implements、generic がある | 比べられる形でないものとして赤 |
| code の `class` に、本に無い public の method、static、accessor がある。code の `class` が `abstract`、generic、`implements` を持つ | 赤(比べられる形でないものとして、名前を名指す) |
| code の `class` の private、protected、`#` の member | 約束しない(本に実例が無い) |
| module tree の `entries` が言う entry point(module の dir の下の `src/<entry>/index.ts`。`arch sync` の解決と同じ)が、印の無いまま何かを export する | 赤。ST-12 の「印の無い entry point」の規則と同じ文 |
| `entries` が言う、印の無い entry point の file が無い | export が無いものとして扱う(緑。終了コード 2 にしない)。file があるのに読めないときは、判定できないとして止まる。印のある path の file が無いときは、ST-12 のまま終了コード 2 |
| `entries` が言う entry point に印がある | 印の規則で比べる(ST-12、ST-12b のまま) |
| module tree の `entries` の形が読めない | 判定できないとして止まる(終了コード 2) |
| 指摘の並び、終了コード、最後の行 | ST-12b のまま。形に合わない frame の行の指摘は、その節の指摘として、節の番号の順に、その節の名前の指摘より前に並ぶ |
| merge の時点の木に対して回す | 緑 |
| `tools/book` の code | `tools/` のほかの program と同じ検査(定義の表、一覧、型、lint、coverage)を通る |

## 12. Stops

- SPEC と Done when の表だけでは、振る舞いが決まらない(実装が自分で決めない。planner に戻す)。
- Scope の外の file を変える必要が出た、または新しい依存が要る。
- ST-12 と ST-12b の振る舞いを、上の表が言う以外に変える必要が出た。
- 数える行数(記録と brief を除く)が 1,200 行を超える見込みになった。
- 基準の test が、本か SPEC と矛盾して見える。
