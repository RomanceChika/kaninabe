---
doc_type: process
scope: common
norms: [PRIN-0012, PRIN-0013]
decisions: [ADR-0023]
---

# unit ごとの振り返りと毎日の確認(Codex CLI と元ネタ)

unit ごとに何を測り、指摘の原因を次の unit の決まりや手順にどう反映するかと、毎日の振り返りで Codex CLI の版と使用記録、および `docs/intake` の未対応の件の何を確かめるかを定める。

## 目的・スコープ

- 同じ原因で brief の書き直しや review の往復が続くのを防ぎ、実測に基づいて unit の大きさと日程を決める。
- unit ごとの振り返りは framework の unit を対象とする。Stage 0 で仕組みを作る unit は測るだけで、目標を当てはめない。
- Codex CLI の版の遅れや変化と、頼んだ model の記録の抜けと、仕分けが進んでいない元ネタ(`docs/intake` の未対応の件)を見つける。確認は「次の unit に反映すること」にある毎日の振り返りに含める。振り返る人も、記録を置く場所も変えない。

## ルール

### 測るものと目標

- unit ごとに、review の往復と brief の内容を改めた版の数に別々の目標を置く。review は平均 1〜2 往復、多くて 3 往復、brief は初版を含めて平均 1〜2 版、多くて 3 版である。`metrics` の `full-rounds` と `over-target` は `full` の round を全部数え、[development-flow.md](../development-flow.md) の「review」の「収束しないとき。」が止める 3 往復(直すものが残った往復だけを数える)とは別の数である。

### brief の版の数え方

planner は [brief-writing.md](./brief-writing.md) の「planner だけが測る事実」で証拠を置くのと同じ、repository の外の引き渡し用 directory に round の記録を置く。初版からの一続きの版を 1 系列とする。初版のあと、[brief-writing.md](./brief-writing.md) の「版と確定」に従って版が改まるたびに、次の 3 欄のうち 1 つだけに手で記録する。版が変わらない回は分類しない。

| 欄 | 数える変更 |
|---|---|
| `restack` | `dev` が進んだために `expected:` か `measured:` の値だけを直した |
| `ruling` | strategist か owner の判断を伝えるだけの変更。その言い回しだけを直した場合も含む |
| `content` | 残りの変更。説明だけの訂正や、判断を伝えると同時に内容の指摘を直した版も含む |

系列ごとの内容の版数は初版の 1 に `content` の件数を足す。放棄した系列の所要時間は、その系列の `Started:` から放棄した時刻までとする。台帳の超過の判定には、放棄した系列も含めて unit の全系列の内容の版数と所要時間をそれぞれ合計する。

### 原因の報告とやり直し

- その系列で内容が 5 版に達したら、それまでの経緯を知らない読み手が、brief と、planner が作った成果物だけを全文一度読み、正しく実装できるかを判定する。できれば別の提供元の読み手に頼む。任意の下読みとも、確定に要る round とも別に行う。
- 内容が 5 版と 10 版に達したときは、その回で確定しても、それぞれ strategist が 5 版での読みと planner の round の記録から原因を調べる。原因を同じ記録に書き、owner に報告する。対処は standard か playbook を直す後続の unit にする。
- 内容が 10 版でも確定しなければ、11 版に進む前に止める。planner は round の記録でその系列に `abandoned` の印を付けるときに、その時刻を同じ記録に書く。strategist は放棄した系列ごとに `Started:`、planner が記録した放棄の時刻、内容の版数の 3 項目を round の記録から原因の報告に写す。owner への報告にその系列と 3 項目を載せ、台帳を書く人にも原因の報告から 3 項目を渡す。台帳を書く人は報告の 3 項目から各系列の所要時間と内容の版数を合計に加える。同じ cast の新しい planner の thread が教訓だけを受け取り、別の系列を新たな `Started:` と `Version 1.` で始める。内容の版数も 1 から数える。放棄した系列は implementer に渡さず、引き渡す round と `from` の参照先は新しい系列だけから取る。

### metrics の出力

`metrics` の `over-target` は、台帳の超過の判定とは独立している。`lead-time` は最新の系列の `Started:` から測るため、台帳で合計する放棄した系列の時間を含まない。

- review の記録は `records/<id>.json` に置く。`metrics` は記録と brief と git の履歴から、次の欄を unit ごとに 1 行にまとめる。

| 欄 | 数え方・表示 |
|---|---|
| `id` | unit の id |
| `brief-versions` | `scope` が `brief` の round で、`brief` の sha256 が異なる版の数。同じ版を両方の reviewer が読んでも 1 版と数える |
| `full-rounds` | `role` が `reviewer-a` で `scope` が `full` の round の数 |
| 原因ごとの件数 | 全 round の `causes` の値を原因ごとに足す。`tools/gate/src/record.ts` の `CAUSES` の 11 種類を定義順に並べ、0 件の原因は省く |
| `lead-time` | `docs/handoffs/<unit>.md` の `Started:` から、記録の file を追加した commit の committer の時刻までを時間:分で示す。追加した commit は、いま checkout している commit(`HEAD`)から第 1 親に沿ってたどる履歴で探し、同じ file を足した commit が複数あれば最も古いものを採る。作業 branch で読むと、終わりは、その unit の記録を足した最初の commit(branch の上の commit)になる。これは仮の値で、確定した値は `dev` を checkout して読んだときの、`dev` の commit である([development-flow.md](../development-flow.md) の「数字の出どころ」)。分は切り捨てる(2 時間 15 分 59 秒は `2:15`) |
| `over-target` | `brief-versions` か `full-rounds` のどちらかが 3 を超えたときに `yes`。tool は unit が Stage 0 のものかを知らず、すべての unit に付ける(Stage 0 の unit を測るだけと読むのは読み手の決まりである) |

出力の行は次の形に固定する(欄の区切りは半角の空白 1 つ、unit の id の昇順)。

```
<id> brief-versions <n> full-rounds <n> lead-time <h:mm か unknown> over-target <yes か no> causes <原因>=<件数>,<原因>=<件数>
```

`causes` が空の unit は `causes none` と書く。`lead-time` の `h` は 0 から始めない時間、`mm` は 2 桁の分(2 時間 5 分は `2:05`)。最後に、次の 2 行を出す。

```
total causes <原因>=<件数>,<原因>=<件数>
over-target <id> <id>
```

`total causes` は全 unit の合計(空なら `none`)、`over-target` は `yes` の unit の id の列(無ければ `none`)。規則違反と時間・版数・往復の超過は、原因とともに[規則違反と時間超過の台帳](../feedback-ledger.md)に手で記録する。

### 次の unit に反映すること

- 指摘の原因に `brief-gap`、`process`、`test-gap` のいずれかがあれば、その原因に当たる standard か playbook を直し、次の unit から適用する。
- strategist は、unit の list を決める前に `node tools/metrics/src/cli.ts` の出力を読む。PR を 10 本 merge するごとに、unit の大きさ・数・日付を測り直す。
- 毎日の振り返りと月曜日の週報では、どちらも `metrics` の出力と台帳を読む。

### 毎日の Codex CLI の確認

- **手元の版と公開された版。** 手元の Codex CLI の版は、npm の `@openai/codex` の `latest` が指す版以上でなければならない。毎日の振り返りで両方を比べ、その日の file に両方の値を残す。版は、`-` より前の `x.y.z` を点で区切った各部分を左から数として比べ、初めて違うところで新旧が決まる(`0.10.0` は `0.9.0` より新しい)。`x.y.z` が同じで `-` 以降のある先行版は正式版より古く、先行版どうしの順は SemVer に従う。
- **読めない版と古い版。** 読めない方の欄には `unknown` と書く。`unknown` は版ではなく、比較に含めない。片方でも読めなければ、更新は要らない(`no update needed`)とも手元が最新とも言えない。手元の版が古いときと、手元の版が読めないとき(CLI が無い、終了コードが 0 でないなど)は、毎日の振り返りで owner に知らせる。手元の版が読めないことを理由に作業は止めない。インストールは owner がこの repository の外で環境の設定として受け持つ。使い捨ての container の session は CLI をインストールしない。
- **手元の版の変化。** 比べる相手は、今日より前の振り返りで最後に読めた手元の版である。file の無い日や手元の版が `unknown` の日をまたいでも変わらない。今日の手元の版が読めないか、以前に読めた記録が無ければ、変化は報告しない。両方が読めて版が違うときは、毎日の振り返りでその日の file に変更前後の版を残し、strategist に知らせる。`actor-astra-cli` の model の名を見直すかどうかは unit で決める。`bindings.yaml` の変更には unit が要り、毎日の振り返りでは書き換えない。
- **model を頼む回。** [ADR-0023](../../../decisions/common/ADR-0023-slots-and-bindings.md) の追記(2026-12-17)で session が `bindings.yaml` の `actor-astra-cli` の `model` を `-m` に渡すのは、`codex exec` など Codex CLI が model を呼ぶ回と読む。その回の標準出力か標準エラーで、頼んだ model に対応していない、頼んだ model の使用を拒んだ、別の model に替えた、のいずれかを CLI 自身が告げたときは、session は作業を止めて strategist に知らせる。model の返事の中の文は数えない。header の `model:` は頼んだ名を写すだけである。CLI から知らせが無くても、どの model が応えたかの裏付けにはならない。
- **使用記録。** model を呼ぶ回ごとに、session がその回の使用記録の note に残すのは、同じ追記が定める header の `model:` の値か、その行が無かったことである。毎日の振り返りでは、使用記録の見える行にこの記載の抜けが無いかを確かめる。行そのものが無い回は見えない。版を比べる tool も、使用記録を読む tool も無い。

### 元ネタ(docs/intake)の未対応の確認

- 毎日の振り返りの file に、`docs/intake` の `state: 未対応` の件の数と、いちばん古い件の日付とその日数を 1 行で書く(件が無ければ `未対応 0 件`)。古さが溜まるのは、仕分けが進んでいないしるしである([docs/intake/README.md](../../../../../docs/intake/README.md)、仕分けは、[playbook の台帳](../playbook-ledger.md)の事態「ルール文書の作成と評価を繰り返す」の行の playbook の段 `triage`)。

## 検証方法

`node tools/metrics/src/cli.ts` で全 unit を、`--unit <id>` を 1 回付けて指定した unit だけを確かめる。`--unit` を付けても最後の 2 行(`total causes` と `over-target`)は出し、その unit だけの合計にする。記録が 0 件なら `total causes none` と `over-target none` だけを出す。unit の行と最後の 2 行は標準出力に、止まるときの 1 行は標準エラーに出す。次の表で時刻は UTC とし、所要時間を出せない場合もエラーにせず、ほかの欄を出す。記録の `id` は file の名前の stem と同じでなければならず、`unit` を持つ記録の `unit` も同じでなければならない(違えば止まる)。`unit` を持たない記録は、stem を unit の id として読む。

| 入力 | 出力 |
|---|---|
| brief の round が同じ版で 2 回、別の版で 1 回。full の round が reviewer-a と reviewer-b に各 1 回 | `brief-versions 2`、`full-rounds 1` |
| brief の round が無い | `brief-versions 0` |
| 2 つの round で `process` がそれぞれ 2 件と 1 件、ほかは 0 件 | `causes process=3` |
| 原因が 1 件も無い | `causes none` |
| 3 版、3 往復 | `over-target no` |
| 4 版、3 往復、または 3 版、4 往復 | `over-target yes` |
| 完全な履歴で `Started: 2026-12-01T09:00Z`、追加した commit は同日 11 時 15 分 59 秒 | `lead-time 2:15` |
| 45 分、ちょうど 0 分、26 時間 30 分 | `lead-time 0:45`、`lead-time 0:00`、`lead-time 26:30` |
| 追加した commit の時刻が `Started:` より前 | `lead-time unknown` |
| 追加した commit の committer の時刻が `+09:00` の offset を持つ | 同じ瞬間の UTC として数える |
| `Started:` が無い、秒付き、`Z` が無い、存在しない日付(`2026-02-30T10:00Z`)など `YYYY-MM-DDThh:mmZ` の形でない | `lead-time unknown` |
| `docs/handoffs/<unit>.md` が無い、または行 `Started:` が 2 本以上ある | `lead-time unknown` |
| 記録の file を追加した commit が履歴に無い | `lead-time unknown` |
| git の履歴を読む command が失敗する(欠けた object、壊れた repository など) | その unit は `lead-time unknown`(エラーにしない。lead-time は読めた分だけ出す) |
| 同じ記録の file を足し、消し、また足した | 最も古い追加の commit を採る |
| shallow clone(開始と追加の時刻が両方読める場合も) | すべての unit が `lead-time unknown` |
| `--unit` が 2 回、`--unit <id>` の記録が無い、JSON として読めない記録、schema が拒む記録(`CAUSES` に無い原因、schema が知らない key)、記録の `id` か(あれば)`unit` が file の名前と違う、git の作業木の外からの呼び出し | 標準エラーの 1 行目が `metrics: ` で始まる誤りの行で、終了コード 2 |
| 未知の option、値の無い `--unit` | 共通の usage を標準出力に出して終了コード 2(gate と quiet と同じ。`metrics: ` の行ではない) |
| 作業木の下位の directory から呼ぶ | 作業木の根の `records/` を読む(directory から読んで黙って 0 件にしない) |
| `--unit ../x` のような値 | path を組まず、記録の id と照らす。記録が無いので `metrics: ` の行で終了コード 2 |

review では planner の round の記録を各版の差分、経緯を知らない読み手の答え、owner への報告、引き渡した round と照らす。台帳の各行を記録や実測値と照らし、直すべき原因が出たときに次の unit から使う standard か playbook が直っているかを確かめる。

毎日の確認(Codex CLI と元ネタ)は、次の表で確かめる。

| 確かめること | 手段 |
|---|---|
| 手元の版と `latest` の新旧、owner への知らせ | `codex --version` の版と `npm view @openai/codex dist-tags.latest` の値を、その日の file の両欄と照らす(両欄が写すのは記録した日の値で、後日の照合では動いていることがあるので、記録した日以外では欄の形(版の文字列か `unknown` か)と知らせの有無だけを見る)。読めない欄は `unknown` で更新不要との記載が無く、手元が古いか読めないときは owner への知らせがあるかを見る |
| 手元の版の変化 | 今日の file と、今日より前に手元の版が最後に読めた日の file を照らす。両方が読めて違うときだけ、その日の file に変更前後の版があり、strategist への知らせがあるかを見る |
| model の指定 | 使用記録の note に `model:` の値があれば `bindings.yaml` の `actor-astra-cli` の `model` (その回の session が参照した commit で読める `bindings.yaml` の値。後の unit で変わりうる)と照らす。その commit を裏付けられない回は「照らせない」とし、一致にも不一致にも数えない。行が無かったと書かれた回は照らせる名が無いので、そう書かれていることだけを見る。作業を止める条件は、CLI 自身の知らせが残らないので、後から確かめる手段が無い |
| 使用記録の抜け | 見える各行の note をその回の header と照らし、`model:` の値か行が無かったことが残っているかを見る |
| 元ネタの未対応の数と古さ | `for f in docs/intake/[0-9]*.md; do [ -e "$f" ] && awk 'NR==1 && $0!="---" {exit} NR>1 && $0=="---" {exit} $0=="state: 未対応" {s=1} END {exit !s}' "$f" && echo "$f"; done` の行数(件が無い日は 0 行で、front matter の中の行だけを数える)と、その最初の file 名の日付を、その日の file の 1 行と照らす |
| tool が見ない範囲 | [tool の一覧](../../../../../tools/README.md) と各 tool の入力・処理を照らし、版を比べる tool も使用記録を読む tool も無いことを確かめる |

## 関連ドキュメント

- [development-flow.md](../development-flow.md) の「数字の出どころ」
- [brief-writing.md](./brief-writing.md) — brief の版と開始時刻
