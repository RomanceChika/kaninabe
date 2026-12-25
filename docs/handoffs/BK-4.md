# Brief BK-4: design book の宣言を、骨格 1 の試作で動いた形に合わせる(先の 1 本)

Version 6.

Cast: default

Started: 2026-12-25T10:10Z

Kind: stopper

Needs: BK-2

## 1. Goal

- 骨格 1(仕様 1 つを、読み取りから SQL、runtime、適合の test まで通す最初の縦の 1 本)の試作が合格した(版 `80ab378`。この repository の外に在り、module の PR が順に運ぶ)。検査 `book` は、mark の付いた entry の export を、design book(`arch/v3/interfaces.md`)の宣言と全文で比べる。だから、骨格 1 の module の PR が出る前に、design book の宣言が、試作で動いた形と同じでなければならない。この unit は、その分と、試作の確認で決まった決まりの文と表を design book に入れる。骨格 1 の module の PR を待たせないものだけを入れ、残りは次の design book の直しに回す。

- 宣言(`ts` block)について、G1 から G7。
- G1. 骨格 1 が land する entry の宣言を、試作の宣言と同じにする。対象の entry は、`base`(`findings`、`artifact`)、`contract`(`./plan`、`./test-data`)、`expr`、`plan`、`spec`(`syntax`、`product`、`domain`、`access`、`data`、`ops`、`ui`、`model`)、`lower`(`schema`、`access`、`query`、`catalog`、`locks`、`operation`)、`emit`(`sql`、`migrations`)、`runtime`(`./engine`、`./actor`、`./actor/wire`、`./actor/forge`、`./executor`、`./permission`、`./refusal`、`./result`、`./ports`)、`testkit`(`./db`、`./suites`)、`reference`。同じにするとは、試作が export する名前のうち下の G2 と G3 が除くもの以外について、design book に同じ名前の宣言が在り、K1(`readonly` を省く)と comment と空白を除いて、型の text が同じであること。試作が新しい contract の名前で書いている型(`PgType` の中の `SqlScalarType` など)は、G2 の別名ではなく、試作の形にする。
- G2. 試作の書き方だけの違いは、design book を変えない(module の PR が design book の形に合わせる): 使わない引数の名前の先頭の `_`、引数の名前だけの違い、`export const f = (…) => …` の形の function、design book が展開して書いている型に試作が付けた別名。
- G3. 試作が export しているが、その unit の外(ほかの module、ほかの unit、test、sample)に使う所が無く、G1 で design book に在る宣言の text も名指さない名前は、design book に足さない(module の PR が export から外す)。unit の外に使う所が無くても、design book に在る宣言の text が名指す名前(`GrantsPlan` が名指す `FunctionGrant`、`Actor` が名指す `ActorShape` など)は、宣言を design book に足す。試作が export していない型を、export する宣言が名指す時(`NamingStrategy` が名指す `DeclaredName` など)は、design book に export しない宣言として書く。
- G3b. design book にだけ在って、試作が export していない名前(G1 の entry の section に在るもの)は、宣言を変えずに残す(後の unit が、名前ごとの mark で land する)。G4 で外す member だけが名指していた名前も残す。例外は `RoleArrayName`(§4.2)で、呼び出し側が role を言う形(G8 が無くすもの)の型なので、宣言を外す。ほかに G8 から G13 の決まりと食い違う名前に当たったら、止まって戻す。
- G4. design book の宣言に在って、試作の同じ名前の宣言に無い member と値は、design book から外す。読む code が入る時に、contract の変更として戻す。外した member と値の名前と、元の section の一覧を、PR の本文に載せる。例外は `DEFENSE_FLOOR` と、`plan` が `contract` から re-export する名前(§9 の行)で、design book のままにする(試作が、前の design book の直しより古い版から作られたための差である)。
- G5. `Result` は §1(`base/findings`)と §22(`runtime` の `./result`)に、型の違う宣言が 1 つずつ在る。どちらの宣言も試作と同じ text のまま残し、2 つが別の型であることと、どの module がどちらを使うかを、design book が 1 文で言う。`EMITTERS`(§19)は、試作の `emit/sql` と `emit/migrations` が export していないので、G3b のとおり宣言を変えない。
- G6. kind の表(§5.2 と §5.3)は、試作が今の design book の形(層ごとの frame の名前 6 つと、`spec/model` の `KINDS`)のとおりに作られたので、宣言を変えない。
- G7. `ts` block の中の `[frame]` を、1 つの形にそろえる。形は §4.1 の frame の行のもの: `// [frame] ` に、名前を `, ` で区切って 1 行に全部並べ、行の終わりが `:`。説明は、次の行から `//   ` で始まる行に書く。§5.2 の行(名前の後ろに同じ行で説明が続く)と §7 の行(名前の並びが次の行に続く)を、この形に直す。§7 の frame の名前のうち `IndexDecl` は、試作が member を持つ宣言で export しているので、G1 のとおり宣言を design book に書き、frame の行から外す。残りの 13 個は frame の名前のまま残す(member の text は design book に入れない)。§15 の `[frame]` を含む 2 か所は、G4 で消えなければ、次のとおりにする: member の text が design book に無い型には、この形の行を付ける。member を持つ宣言が design book に在る型(`DocFacts`)は frame の行に載せず、その comment はこの語を使わない言い方に直す(K8 の「frame には印が付く」を保つ)。mark の行の形と、この frame の行の形そのものは変えない。
- 決まりの文と表(試作と、その確認で決まったもの。design book に、宣言の近くの文か表で置く)について、G8 から G13。
- G8. 権限の model。role の根拠は `global`、`authenticated_default`、`contextual`、`anonymous`、`system` の閉じた一覧で、根拠のない role の宣言は error。骨格 1 が実装しない組(`anonymous`、`system`、`implies`、`contextual`)は、仕様の段で `unsupported` の finding で止まる。同じ event の複数の transition で `by` が違う組は、仕様の段で finding で止まる。検査の経路(`Harness.engine`)は、出荷する `rolesOf` を通る。呼び出し側が role を言う引数(`p_actor_roles`)と、それを信じる形(`plain`、`callerTrusted`)は無い(G1 の entry の外の §23 の文も、これに合わせて直す)。identity の責任の分担(session を確かめる adapter が actor の id を確定し、executor が seal し、DB に送る adapter が seal を検査し、DB は lock した行で根拠を判定する)。`Actor` は resolver が作ったものだけで、1 つの request の中だけで有効。特権 role に渡すのは function の実行と、aggregate の table の `select` と、schema の `usage` だけで、`insert`、`update`、`delete` は渡さない。
- G9. 拒否。優先の順は、入力の形と operation、role、premise、state、guard、race、post。内部の lock の順は、actor の行が先で、ほかは今の順。DB の答えは、SQLSTATE が kind、構造のある detail が stage と word を運ぶ。stage ごとに持てる word の表(`stale` と `target_missing` を含む)。対象を読めない人と、条件つきの読む規則で対象の行が見えない人には、細かい拒否を返さず `forbidden` を返す。executor が読めない DB の答えは、通常の拒否にしない。旧 code との差は `DIFFERENTIAL_LEDGER` の行として design book に書く。この順と食い違う、design book の前の文(§4.3 の順、§17 の chosen の行)を直す。
- G10. 仕様の読み方。「2 通りに読めるものは error」の決まりと、「値の場所ごとの読み方」の表(YAML の値、文字、operand、名前。引用符のない語は enum の値か `true` と `false` だけ、`not` の直後は `(`、値の後ろの `#` の comment と文字列でない key は error、欄の名前がその entity、状態、enum の値、式の語と同じなら finding、を含む)。
- G11. SQL の決まりの表。SQL の断片は `string` と混ざらない型で、作れる file は 1 つ。完成した文の形は閉じた一覧。値は parameter で渡し、仕様の定数は 1 か所の literal の constructor だけが書く。識別子は全部 schema つき。function と全部の migration の先頭で `search_path` を空にする。`security definer` の function の持ち主は login できない role で、function を作る file の中ですぐ `public` から実行権限を revoke する。生成した SQL は手で直さない。path から `Operand` は、根ごとに分かれた型からの漏れのない場合分け。`PgType`、数、decimal は閉じた集合か検査を通った値の型。`plan` の検査(全部の function に role の条件、全部の table に RLS、いつも真の policy は宣言した時だけ、write の `where` が空でない)。install の後の catalog の照合(権限、policy と function が参照する column、function の signature と属性が、`plan` とちょうど同じ)。操作の function の本文は 1 つの形で、PL/pgSQL が残る function は閉じた一覧。framework の function の一覧に `app.refuse_operation` を足す。migration を流す道具は、全部の file を 1 つの transaction で流すか、file ごとに commit するなら途中の状態でも `public` に実行権限が残らないことを保つ。migration の名前は仕様に宣言し、製品全体の migration と table ごとの migration の宣言の場所を分ける。migration の検査(宣言の一意、依存の解決、順序、過去の file の名前と SHA-256 の保持、新しい migration は末尾より後、最後の権限は最後、後の file が同じ object を作れば finding、table の構造の変更は `unsupported`)。既にある object の扱いは試作の形にする(同じ名前の table が在れば止まる。policy は宣言した名前のものを書き直す。function と trigger は `create or replace`。helper は公開する schema に置く)。これらを「誤って書けない」ことは、compile が通らない例の test と lint の対照で確かめる、と書く。
- G12. 保証の限界を 1 行で書く: 生成器が検査の文までそろえて間違える形は、生成器の外に手で書いた期待値がある sample の適合の test でしか見つからない。
- G13. finding の id。試作の G1 の entry が出す finding の id のうち、design book に無いものを、試作の id のまま、出す section に足す(id ごとに、何を見つけるかの 1 行)。design book に前から在る finding の id と重なる id(`PL1`)は、試作から足す側を、重ならない番号に変え、変えた id を PR の本文に載せる(design book に前から在る id は変えない)。design book の comment と文が原則の番号として書いている `P<n>`(`P2`、`P3`、`P6`、`P7`、`P11` など)は、finding の id ではないので、全部を原則の番号だと分かる書き方(`principle P3` の形)に直し、finding の id の `P0` から `P16` と読み違えないようにする。
- 入れないもの(次の design book の直し。試作が動かしていないか、骨格 1 の module の PR の export に出ないもの): 読む policy を table の DDL と別の migration に置く形、PostgREST の読み取りで role を判定する形、適用済みの migration の記録を持つ道具、schema が先にある時の最初の file、transaction の isolation level(操作の function を入れる PR より前に決める)、一意の違反の拒否の stage と word、一覧の 1 回の件数を書く場所、22 種類の kind がそろったことの検査の持ち主、`EMITTERS` の宣言、known gap の file、`docs/rules` の standard との食い違い、画面の section。`plan` の section は、module をまたぐ re-export の行(§9)を `book` が読めるようになるまで mark を付けられない。それを読めるようにするのは別の unit である。同じく、frame の名前(§5.2 の 6 個、§7 の 13 個)を export する entry は、`book` が frame の行を読めるようになるまで mark を付けられない。それも別の unit である。

## 4. Scope

- may change: `arch/v3/interfaces.md`, `arch/v3/design-files.sha256`
- must not change: `arch/v3/module-tree.json`, `arch/v3/work-units.json`, `compiler/`, `packages/`, `conformance/`, `labs/`, `framework/`, `legacy/`, `tools/`, `tests/`, `docs/rules/`, `docs/known-gaps/`, `.github/`, `.githooks/`, `scripts/`
- named:

| path | change | why named |
|---|---|---|
| docs/handoffs/BK-4.md | add | この brief |
| records/BK-4.json | add | review の記録 |
| arch/v3/interfaces.md | edit | Goal の宣言、文、表。section の番号と heading は変えない。新しい `## N.` の section は足さない。`Landed:` の mark は足さない |
| arch/v3/design-files.sha256 | edit | design book の行の値だけ |

## 8. Done when

| 見るもの | 期待 |
|---|---|
| 試作(版 `80ab378`)の G1 の entry の export と、head の design book の宣言を、`book` と同じ正規化(`tools/book/SPEC.md`。K1 の `readonly`、comment、空白、文字列の引用符の種類を無視し、文字列の値は変えない)で比べる | 試作の export を起点に、1 つずつ design book の同じ名前の宣言と比べる(design book にだけ在る宣言は、この行では見ない。G3b の行と G5 が見る)。違いは、PR の本文に並べた G2 の名前、G3 の名前、G4 の例外(`DEFENSE_FLOOR` と §9 の re-export の名前)、G7 の frame の名前(§5.2 の 6 個と §7 の 13 個)だけ。比べた結果(同じ、G2、G3、G4 の例外、frame の数と名前)を PR の本文に載せる |
| base の design book に在って head に無い member と値 | 全部が PR の本文の一覧(名前と元の section)に在り、どれも試作の宣言に無い。`DEFENSE_FLOOR` と §9 の re-export の行は base と同じ |
| G5 の `Result` | §1 と §22 のどちらの宣言も残り、2 つが別の型であることと、使う module を言う文が在る |
| design book にだけ在る名前(G3b) | base の G1 の section に在って試作が export しない名前の宣言は、`RoleArrayName` を除いて、head でも同じ text で在る(`RoleArrayName` は下の「前の決まりと食い違う文」の行で、無いことを見る)。数と名前を PR の本文に載せる |
| G7 | `ts` block の中の `[frame]` を含む行は、全部 `// [frame] <名前の並び>:` の形。ほかの形の行が無い |
| G8 から G13 の項目のそれぞれ | design book の中の場所(section と行)を PR の本文の表が名指し、その文か表が、項目の言うことを言っている。同じことを言う文が 2 か所で食い違わない。stage ごとの word の表は、文か表で書いてあり、export の宣言を新しく足していない |
| G13 | 試作の G1 の entry が出す id ごとに、試作と同じ意味の 1 行が design book に在る(id が在るだけでは足りない)。番号を変えた id(`PL1`)は、PR の本文の新旧の対応表で照らし、新しい id の行が試作の意味を持つ。同じ id が 2 つの finding の意味で出てこない。原則の番号への言及は `principle P<n>` の形 |
| 前の決まりと食い違う文 | `p_actor_roles`、`PARAMS` の `actorRoles`、`RoleArrayName`、role の根拠の `plain`、`callerTrusted`、拒否の順が state か premise を role より先に置く文、が design book に残っていない(残す時は、旧 code との差を言う文の中だけ) |
| heading の判定 | BK-2 の PR の本文の表の組が、head でも全部 true |
| `arch/v3` で `sha256sum -c design-files.sha256` | 全部の行が OK。base との差は design book の行だけ |
| design book に `Landed:` の mark | 無い |
| PR の本文 | 足した名前と形を変えた宣言ごとに、最初に使う骨格 1 の PR(順の番号)を言う。technical term は訳さず原語で書く |

## 12. Stops

- module の間の辺が変わる。
- 試作が動かしていない細部を、design book に新しく決めて書くことになる。
- G1 の宣言が、module の表(`arch/v3/module-tree.json`)に無い import を要る。
- 試作の宣言と、決まりの文(G8 から G13)が食い違う(どちらが正しいかを決めずに、その 1 か所を挙げて戻す)。
- 試作が動かしていない細部を決めないと、G8 から G13 の文が書けない。
- 変更が 1,800 行を越える見込みになる(骨格 1 の順で 2 本に分ける案を付けて戻す)。
- design book のほかの section(G1 の entry の外)の宣言を変えないと、G1 の宣言が型として成り立たない(その名前を挙げて戻す)。
