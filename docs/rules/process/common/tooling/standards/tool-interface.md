---
doc_type: process
scope: common
norms: [PRIN-0003, PRIN-0007, PRIN-0013, ARCH-0002, ARCH-0004-git-boundary]
decisions: [ADR-0026]
---

# tool の interface の決まり

この repository の tool が、自分の interface を typed な定義として持ち、usage と一覧をその定義から導くための規約。

## 目的・スコープ

- **目的:** tool の command・引数・起動される場面を、定義 1 か所から導く。定義が無いと、usage と一覧は手で書かれて実物と食い違い、既にある tool が見つからずに、同じものがもう一度作られる。
- **スコープ:** この repository の tool。tool は、次の 2 種類である。この文書が、tool の範囲を定める([ARCH-0002](../../../../architecture/system/common/ARCH-0002-sources-of-the-framework.md))。
  - **`tools/` の program**: `tools/<名前>/src/cli.ts` を持つ directory。
  - **`tools/` の外の tool**: 次の 4 つの場所にあるもの。`scripts/` の下の `.sh` と `.mjs` の file、`.githooks/` の下の file、`bin/` の下の file、根の `package.json` の `scripts` の key。これに、ほかの場所にある program を加える。加えるのは、この repository が追跡する file のうち、`legacy/` と `framework/` の外にあり、test の file ではなく、hook・workflow・ほかの tool が起動するものである。
- **対象外:** product が自分で持つ tool。`legacy/` と `framework/` の中の program。

## ルール

### 定義

- **すべきこと: `tools/` の program は、定義の file `tools/<名前>/src/commands.table.ts` を持つ。** この file は、行の配列を `commands` の名前で export する。1 行が 1 つの command である。
- **すべきこと: `tools/` の外の tool の定義は、`tools/outside.table.ts` の 1 つに置く。** この file は、行の配列を `outside` の名前で export する。1 行が 1 つの file、または 1 つの script の key である。
- **すべきこと: 行の型は、`tools/shared/src/` に 1 つだけ置く。** 2 つの表は、その型を使う。
- **すべきこと: 行は、次の欄を持つ。**
  - `name`: `tools/` の program では、program の名前のあとに書く command の語(command が 1 つだけの program では、空の文字列)。`tools/` の外の tool では、repository の根からの path、または script の key。
  - `summary`: 何のための command かを言う 1 文。
  - `args`: 位置で渡す引数。順に、`name` と `summary` を書く。省ける引数には `optional: true`、繰り返せる引数には `repeat: true` を付ける。引数が無ければ、空の配列を書く。
  - `options`: 名前で渡す引数(`-` で始まるもの)。`name` と `summary` を書き、値を取るものには `value` に値の名前を書く。無ければ、欄を書かない。
  - `when`: 起動される場面。次の値を 1 つ以上書く。
- **すべきこと: `when` の値は、次の 7 つから選ぶ。**
  - `commit`: commit のときに起動される。commit の hook と、その hook が回す検査。
  - `push`: push のときに起動される。push の hook と、その hook が回す検査。
  - `ci`: workflow が起動する。
  - `hand`: 手順に従って、作業する者が起動する。
  - `install`: `npm ci` と `npm install` が起動する。
  - `product`: product の repository で起動される。
  - `part`: 上のどれでもなく、ほかの tool だけが起動する。
- **すべきこと: 受けた引数をそのまま渡して `tools/` の program を起動するだけの script の行は、`summary` と `args` と `options` の代わりに、`wraps` にその program の名前を書く。** 同じ説明を 2 つの行に書かない。
- **すべきこと: 関門の freeze の list が変更を許さない path にある tool も、`outside` に行を持つ。** その tool 自身は変えない。
- **すべきこと: 2 つの定義の表は、基準である。** 定義の変更は、その tool の code の変更より前の commit に積む。根の `package.json` の script の key は基準の class の path にあるので、その行は、key と同じ commit に積む。その commit は、code を待つ定義の commit と分ける。その行が `wraps` で名指す program の code がまだ無いときは、key とその行の commit は、その program の code の commit の後に積む。`tools/README.md` は `arch sync` が書く file であり、手で編集しない。表を変える commit で書き直して、一緒に積む。

### 定義から導くもの

- **すべきこと: `tools/` の program は、受け付ける command を `commands` から決める。** `commands` に無い command を実行する分岐を持たず、`commands` にある command の実装を欠かない。この対応は型で表す。
- **すべきこと: `tools/` の program は、usage を `commands` から作って表示する。** usage を作る関数は `tools/shared/src/` に 1 つだけ置く。
- **してはいけないこと: `tools/` の program の code に、手で書いた usage の文を置かない。**
- **すべきこと: tool の一覧は、2 種類の定義から `arch sync` が生成する。** 生成した一覧は `tools/README.md` の 1 つで、`AGENTS.md` がそれを名指す。
- **してはいけないこと: tool の一覧を、ほかの文書に手で書かない。** ほかの文書は、一覧を名指す。
- **すべきこと: `tools/` の外の tool と、`outside` の行は、両方向に一致する。** スコープに挙げた 4 つの場所について、行の無い tool が無く、tool の無い行が無い。突き合わせるのは、この repository が追跡する path の全部であり、変更を許さない path も含む。4 つの場所のほかの path を `name` に持つ行は、その path に file がある。`wraps` に書いた program は、実在する。

### 止める時点

- **すべきこと: 次の 4 つは、静的な検査にする。** `tools/` の program の source が、自分の `commands.table.ts` を import していること。`tools/README.md` が、いまの定義から生成したものと同じであること。`tools/` の外の tool と `outside` の行の一致。`cli.ts` を持つ `tools/` の directory が `commands.table.ts` を持つこと。
- **すべきこと: その検査は、commit の hook が回す検査の表に載せる。** tool、またはその定義を持つ path(`tools/`・`scripts/`・`.githooks/`・`bin/` の下、根の `package.json`、`outside` の行が `name` に持つ path)が stage されたときに、選ばれる。
- **すべきこと: 定義の表を stage して、`basis-paths.tsv` で実装の class の path を stage していない commit は、test を先に書く commit と同じに扱う。** その commit では、上の 4 つの検査と type check を回さない。4 つは 1 つの command で回るので、分けない。実装の class の path を stage した commit、push の前の検査、CI が回す。基準の class の path と実装の class の path の両方を変える commit は、関門が断るので、定義と tool の code は 1 つの commit に混ざらない。この扱いは、code を待つ定義の commit だけのものである。定義の表と一緒に根の `package.json` も stage した commit は、script の key とその行がそろう commit なので、この扱いをせず、4 つの検査と type check を回す。4 つの場所のほかにある program で基準の class の path にあるものは、hook は見分けない。その行は、push の前の検査と CI が head で確かめる。
- **すべきこと: 4 つの場所のほかにある program を、hook・workflow・ほかの tool から起動するようにする変更は、同じ変更で `outside` に行を足す。** 検査は、この変更を見つけない。hook・workflow・tool が program を起動する行を変える変更の review が、起動される program を `outside` の行と照らす。

### 例

```ts
// tools/gate/src/commands.table.ts: 1 行が 1 つの command。
export const commands = [
  {
    name: "local-pass run",
    summary: "push の前に、v3 の検査の list を 1 回走らせて、結果を記録する。",
    args: [{ name: "base", summary: "base の branch の、いまの commit の完全な id" }],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];

// 崩れた形: 定義とは別に、usage の文を手で書く。command を足しても、この文は変わらない。
const USAGE = "usage: gate local-pass <run <base>|check <head> <git dir> <work tree>>";
```

## 検証方法

| 確かめること | 確かめるもの |
|---|---|
| `commands` の行と、program が実行する command の対応 | 行と handler の過不足は type check(`npm run v3:typecheck`)。program の source が自分の `commands.table.ts` を import していることは `arch check`(`npm run v3:arch`)。実行する command を表から決めていることは、program の test(`npm run v3:test`)と review |
| `tools/README.md` の鮮度 | `arch check`(`npm run v3:arch`)。`arch sync` が書く file の検査 |
| `tools/` の外の tool と `outside` の行の一致、`wraps` の program の実在、`commands.table.ts` があること | `arch check`(`npm run v3:arch`)。検査の一覧は `tools/checks.table.ts` |
| 表示される usage が、定義から作ったものであること | program の test(`npm run v3:test`)。commit の hook は回さない。push の前の検査と CI が回す |
| 手で書いた usage の文が無いこと | review |
| 定義の表が、tool の code より前の commit に積まれていること | 関門の `basis` の検査が、基準の commit と実装の commit が混ざらないことと、その順を見る。path の class は `basis-paths.tsv` が持つ。ある定義が、その tool の code より前の commit にあるかは、review |
| `summary` が、その command のすることと合っているか | review |
| `args` と `options` が、program が実際に読む引数と合っているか | review。`tools/` の外の tool は、自分の中に usage の文を持つものがあり、定義と突き合わせるのは review である |
| `when` が、実際に起動される場面と合っているか | review |
| 4 つの場所のほかにある tool が、`outside` に行を持つこと | review。hook・workflow・tool が program を起動する行を変える変更で照らす |

- この決まりをまだ満たしていない tool と、まだ無い検査は、[known-gaps.md](../../../../../known-gaps.md) に載っている。

## 関連ドキュメント

- [PRIN-0013](../../../../principles/common/PRIN-0013-made-from-a-source.md) — 仕組みの全部を、出典に基づいて作る
- [ARCH-0002](../../../../architecture/system/common/ARCH-0002-sources-of-the-framework.md) — 仕組み自身の出典の体系。tool の interface は、その 5 種類の 1 つである
- [ADR-0026](../../../../decisions/common/ADR-0026-framework-made-from-sources.md) — 決定の経緯
