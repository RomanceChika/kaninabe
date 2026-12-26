# contract

package `contract` が外に約束する振る舞いを、1 行に 1 つ書きます。出どころは design book(`arch/v3/interfaces.md`)の §4 と、この package の test です。[frame] の catalog の中身と `./test-data` は、まだ約束していません。

## entry point `./plan`

- CT-101: 判定の段の表は `SHAPE_ORDER` の 1 つで、操作の形ごとの段の並びは design book のとおり。`transition` の拒否の順は role、premise、state、guard。
- CT-102: `FORMATS` の key は `url`、`email`、`slug` だけで、format ごとに pattern の文を 1 つ持つ。3 つの pattern は DDL CHECK の文にもそのまま使うので、JavaScript と PostgreSQL で同じ意味になる書き方だけを使う(使うのは、空でなく backslash と `[` を含まない bracket、`(…)`、`(?:…)`、貪欲な `*` `+` `?` `{m,n}`(回数は PostgreSQL の上限の 255 まで)、`|` `^` `$`、ふつうの文字。backslash、裸の `.`、名前つき group、先読みと後読み、控えめな量指定子は使わない)。`contract` の分はここまでで、この 1 つの pattern を読む DDL CHECK、入力の schema、実行時の test は、使う側の unit が持つ。
- CT-103: 拒否の code、prefix、engine の理由と framework の detail の語は、`REFUSAL_KINDS`、`REFUSALS`、`FRAMEWORK_DETAIL_WORDS` の 1 組の語彙にあり、値は design book のとおり。package の test でない source には、code、prefix、framework の detail の語がそれぞれ 1 回だけ書かれる。`contract` の分はここまでで、ほかの module に literal を書かせない lint と SQL の走査は、ほかの unit が持つ。
- CT-110: `PLAN_VERSION` は 1。
- CT-111: `STAGE_KIND` は design book のとおりで、design book の §4.3 の表の行はどれも、`REFUSALS`、`SHAPE_ORDER`、`STAGE_KIND`、`FRAMEWORK_DETAIL_WORDS` の値と合う(行から値への向き。表に行の無い語、たとえば `append_full` は、§4.1 の値と比べる)。input invalid と system failure の 2 行は拒否ではなく、段、kind、code、prefix のどれも持たないので、比べる欄が無い。一意性の違反の行の SQLSTATE(23505、23P01)は PostgreSQL の code で `REFUSALS` の値ではないので、比べない。
- CT-112: `refusalKindOfReason` は、engine の理由を `engineReasons` に持つ kind を返し、どの kind の `engineReasons` にも無い理由には throw する。
- CT-113: `refusalKindOfCode` は、`REFUSALS` の code にはその kind を返し、ほかの文には `undefined` を返す。
- CT-114: `DETAIL_WORD_SHAPE` と `OP_ID_SHAPE` の source と flag は design book のとおり。
- CT-115: `CONSTRAINT_VIOLATION`、`PARAMS`、`SESSION_SETTINGS`、`SYSTEM_ROLE`、`RETRY_HINT` の値は design book のとおり。
- CT-116: `triggerRefusalPrefix(trigger, invariantId)` は `${trigger}: ${invariantId}: ` を返す。
- CT-117: `parseEdgeDetail` は `<trigger>: <invariantId>: <件数>` の形の文(trigger は英小文字か `_` で始まる英小文字・数字・`_` の名前、invariantId は `INV-` で始まり英大文字・数字・`-` が続く id、件数は 1〜9 桁の数字)から `trigger`、`invariantId`、`count` を返し、ほかの文には `undefined` を返す。
- CT-118: `parseRetryHint` は書く側の書式 `RETRY_HINT.sqlFormat` の形で、実在する UTC の時刻(月は 01〜12、日はその年のその月にある日、時は 00〜23、分と秒は 00〜59)の文だけを受けてその文を返し、ほかの入力には `null` を返す。
- CT-119: `FORMATS.url` の pattern は、test が固定した 1 つの文(scheme は http と https)。
- CT-120: `FORMATS.slug` の pattern は、test の通す例の表に当たり、拒む例の表に当たらない。
- CT-121: `FORMATS.email` の pattern は、test の通す例の表に当たり、拒む例の表に当たらない。
- CT-122: `DEFENSE_FLOOR` の値は、test が固定した値と同じ。
- CT-123: `DEFENSE_FLOOR.forbiddenStaticHeader` は、flag を付けない regex で、`content-security-policy` という名前と、`access-control-` で始まる名前だけに、大文字と小文字の区別なく当たる。
- CT-124: `FRAMEWORK_TABLE_SURFACE` の値は test が固定した値と同じ。`insertOrder` の意味は 3 つの表で同じで、「INSERT が列を書く順。default に任せる列は含まない」。
- CT-125: export する値は、関数も含めて、どれも深い所まで凍結されている(関数は関数の object を凍結する。prototype は辿らない)。
- CT-126: package の test でない source が持てる import は、`src/test-data/index.ts` が `../plan/index.ts` を指す相対の `import type` だけで、ほかの import の文は 1 つも持たない(型だけの import、package の中への相対 import、`export … from`、動的な `import()`、型の `import()`、triple-slash の reference、`require` と `getBuiltinModule` という名前も数える)。`package.json` を置くときは依存の欄も持たない。
- CT-127: entry point の宣言の形が変わり、`PLAN_VERSION` と `plan-shape.lock` がどちらも同じままなら、test が赤になる。test は lock の `version` と `PLAN_VERSION`、lock の `sha256` と宣言の hash を別々に照らす。lock の値だけを書き換える変更は、test では見ない。形の hash は、compiler API でメモリ上に作った `.d.ts`(entry point から届く全部の file を path の順につなぎ、comment を除いたもの。CT-126 により、いま届く source は entry point の 1 つだけ)の sha256 で、TypeScript の版を上げると変わることがある(その時は、版を上げる PR で lock を計算し直す)。entry point から手書きの `.d.ts` に届くと、中身が hash に入らないので、test が赤になる。
- CT-129: `refusalDetail(stage, word)` は `{"stage":<段>,"word":<語か null>}` を、この順の JSON の 1 つの文で返す。段と語の組は確かめず、throw しない(合わない組の文は `readRefusal` が拒否にしない)。
- CT-130: `readRefusal(sqlstate, detail)` は、code が拒否で、detail が `refusalDetail` の書く文と 1 文字も違わず、段の kind が code の kind と合い、語がその段の語のときだけ、`{ kind, stage, word }` を返し、ほかは `undefined` を返す。段の kind は `STAGE_KIND` で、`resend` の段だけはその語の kind。名前を持つ語(design book の §4.3 の語の表の語、`FRAMEWORK_DETAIL_WORDS` の語、engine の理由の語)は、次の段でだけ通る。`premise` は `target_missing` と `stale`。`state` は `invalid_from` と `unknown_event`。`race` は `stale`。`guard` は `guard_unsatisfied` と、trigger が上げる framework の語。`resend` は trigger が上げない framework の語。`role` と `post` に名指しの語は無い。語なしは `role`、`guard`、`post` だけが受ける。名前を持たない語は、`guard` と `post` でだけ、`DETAIL_WORD_SHAPE` に合えば通る(宣言にある語かは見ない)。

## root の entry point

- CT-128: この package に公開の root の entry point は無い。`packages/contract/src/index.ts` は空の `export {}` だけを持ち(型も含めて何も export しない)、`package.json` を置くときは、`exports` の欄を持ち、その key は design book の §4 が宣言する entry(`./plan`、`./test-data`、`./ui`)だけで(`.` の key は持たない)、`main`、`module`、`types`、`typings`、`browser` の欄を持たない。
