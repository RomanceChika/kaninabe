# Brief BK-7: design book を、骨格 1 の module の PR が要る分だけ埋める

Version 2.

Cast: default

Started: 2026-12-25T17:35Z

Kind: stopper

Needs: BK-6

## 1. Goal

- design book(`arch/v3/interfaces.md`)に、骨格 1 の module の PR が自分で補わずに書けるように、6 つの決めを足す。出どころは、合格した試作で動いた事実と、計画の役の裁定である。骨格 1 に要らないものは入れない。宣言(`ts` block)を変えるのは G5 だけである。
- G1. 式の `in` の list は literal だけ。§6 の Normal form の所に 1 文: `in` の list に書けるのは literal(数、`'…'` の text、enum の値、`true` / `false`)だけで、1 個以上。path、`actor`、`now`、`null` は error。§5 の「A value reads one way only」の表の operand の行に、`in` の list は literal だけ、の参照を足す(その行は、いま `in` の list を比較の右辺と同じ value place として書いていて、`entity.field` が書けると読める)。宣言(`values: Literal[]`)は変えない。
- G2. 読む policy の今の事実。§19.6 に 1 文: 読む policy は、その table の構造の migration の file に入る。読む規則は、その規則を使う操作の function のそれぞれの本文にも入る。だから、適用済みの読む規則を変えることは、table の file と、規則を本文に持つ各 function の file の変更になる。table の file の変更は、table の構造の変更と同じく `unsupported` で止まる(function の file は、新しい名前の宣言を求められる)。読む policy を別の migration に分ける決めは入れない。
- G3. `EMITTERS` の持ち主。§19 に 1 文: `emit/sql`、`emit/ts`、`emit/docs` が、それぞれ自分の `EMITTERS` を export し(`emit/migrations` は library unit で、持たない)、import するのは `cli/registry` だけである。`EMITTERS` は `pipeline` の `./plan-rows` と一緒に入り、最初の slice(骨格 1)では入らない。宣言は変えない。
- G4. isolation level。§19.3 に文を足す: 操作の function は、本文の先頭で、transaction の isolation level が `read committed` でなければ断る。理由は、role の根拠の行、guard が hop で読む行、読む規則の中の別の table は lock しない行で、`repeatable read` と `serializable` では古い snapshot で読まれるからである。function ごとの場合分けはしない(全部の操作の function が断る)。断り方は SQLSTATE `invalid_transaction_state` で、message は operation の識別だけを持ち、stage と word は付けない(domain の拒否ではない)。断られた呼び出しは何も書かない。一覧(読むだけの function)は断らない。`read committed` の中で同じ行に同時に 2 回呼んだ時は、後の方が stage の拒否になる(今のまま)。この決めは試作ではまだ動かしていないので、design book に「試作では未確認」と明記し、操作の function を出す unit の完了の条件として書く: 全部の操作の function を `repeatable read` と `serializable` で呼ぶと断られ、何も書かれない。design book には、この失敗への runtime の答えを書かない(§4.3 の system failure の行は変えない。裁定の方向は「commit されていない、やり直しても通らない失敗」で、既にある語に当てはまらなければ runtime の executor の PR が聞く)。断るために、既にある拒否の function を使うか、PL/pgSQL の場所を増やすかも、design book では決めない(操作の function を出す PR が確かめ、増やす必要がある時は聞く)。
- G5. `PlanExtensions`。§22 の `ts` block から、`PlanExtensions` と `ManualPersist` の宣言(とその直後の comment の行)を外す。試作に無く、`runPlan(id)` は extensions を受けないからである。文を置く: 最初の slice の `runPlan` は extensions を受けない。hooks、computes、manual persist が executor に届く形は、それを走らせる最初の module と一緒に入る。空でない `invariantHooks` か `computes` を持つ plan は、executor が断る(黙って無視しない)。manual の操作に渡すのは decision だけ、の決まりは残す。§22 の末尾の `chosen:` の行は、外した型の名前 `ManualPersist` を主語にしているので、型の名前を使わずにこの決まりを言う文に直す(「a manual persist」など)。直した後、design book に `PlanExtensions` と `ManualPersist` の名前が残らない。§22 の `ts` block の comment で、この文と食い違うもの(「invariant hooks between decide and call」を、骨格では走らせないだけ、と読める行)は、文に合わせて直す。contract の `RunPlan` の member(`invariantHooks`、`computes`)は変えない。
- G6. page size。§14 に 1 文: `paging: cursor` は 1 回に 50 行を読む。この数は固定で、spec に key は無く、`lower/query` が `paging.limit` に書く。cursor の中身の決まりは入れない。
- 入れないもの: 読む policy を別の migration に置く決め(適用済みの database を上げる仕組みを作る時に、試作で動かしてから入れる)。isolation level で断られた時の runtime の答え。cursor の中身。`call.kind` が `manual` の plan を executor がどう扱うか。`Result` の持ち主(前の unit で済み)。画面、PostgREST の読む role の検査、適用済みの migration の記録の tool、unique 違反の stage と word、22 kinds の検査の持ち主、`Harness` の `data`。上の決めを実装する code と test。

## 4. Scope

- may change: `arch/v3/interfaces.md`, `arch/v3/design-files.sha256`
- must not change: `arch/v3/module-tree.json`, `arch/v3/work-units.json`, `compiler/`, `packages/`, `conformance/`, `labs/`, `framework/`, `legacy/`, `tools/`, `tests/`, `docs/rules/`, `docs/known-gaps/`, `.github/`, `.githooks/`, `scripts/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/BK-7.md | add | この brief |
| records/BK-7.json | add | review の記録 |
| arch/v3/interfaces.md | edit | Goal の文。section の番号と heading は変えない。新しい `## N.` の section は足さない。`Landed:` の mark は足さない。`ts` block の中で変えるのは、§22 の 2 つの宣言を外すことと、G5 の comment の直しだけ |
| arch/v3/design-files.sha256 | edit | design book の行の値だけ |

## 8. Done when

| 見るもの | 期待 |
|---|---|
| G1 から G6 の項目のそれぞれ | design book の中の場所(section と行)と、その文を読む骨格 1 の PR(順の番号。G1 は順 4、G2 は順 7、G3 は順 12、G4 は順 18 と 19、G5 は順 23、G6 は順 16 と 27)を、PR の本文の表が名指す。その文が、項目の言うことを言っている。同じことを言う文が 2 か所で食い違わない |
| G4 の文 | 「試作では未確認」と、完了の条件(全部の操作の function、`repeatable read` と `serializable`、断られて何も書かれない)が、design book の文に在る |
| 試作の export と design book の宣言の比較(前の unit の比べ方) | 「違い」と「無い」の数が、base より増えていない |
| `ts` block | base と head で、§22 の `PlanExtensions` と `ManualPersist` の宣言と comment のほかは、comment を除いた中身が同じ |
| heading | base と head で、`## ` の行が同じ |
| `arch/v3` で `sha256sum -c design-files.sha256` | 全部の行が OK。base との差は design book の行だけ |
| design book に `Landed:` の mark | 足していない |
| PR の本文 | technical term は訳さず原語で書く。個人名と、repository の外の資料の名前を書かない。page size を書いたので、画面の unit は同じ文を書かない、と 1 行で書く |

## 12. Stops

- G5 のほかに、宣言(`ts` block の member か signature)を変えないと G1 から G6 の文が書けない、または前から在る宣言と食い違う(その名前を挙げて戻す)。
- 試作で動いておらず、Goal にも無い細部(G4 の message の形、runtime の答え、G5 の断り方の形など)を、新しく決めて書くことになる。
- 触る section に `Landed:` の mark が付いている(contract の変更になるので戻す)。
- 変更が 200 行を越える見込みになる。
