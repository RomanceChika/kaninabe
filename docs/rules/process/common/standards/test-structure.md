---
doc_type: process
scope: common
norms: [PRIN-0003, PRIN-0005, PRIN-0006, PRIN-0008, ARCH-0002, ARCH-0003]
decisions: [ADR-0026]
---

# 仕組み自身の test の書き方

## 目的・スコープ

- **目的**は、約束を破ったときだけ赤になることを、約束と同じ持ち主の test で確かめられるようにすることである。 [出典: DECIDED (v3 design, P12)、PRIN-0006] [未検査: known-gaps]
- **対象**は v3 の module と道具の test、製品に渡すまでの照合である。製品の受け入れは T7 で分け、製品の個々の test の書き方は製品側の決まりに委ねる。 [出典: ARCH-0003、DECIDED (v3 design, T1〜T7)] [未検査: known-gaps]

## ルール

### 置き場と読み込むもの

- module と道具の test は `__tests__/` 以下の `<名>.test.ts` に置く。unit の test はその `src/<unit>/__tests__/` に置いて、変更する unit を path から引けるようにする。 [出典: `vitest.v3.config.mts`、`tools/shared/src/path-class.ts`] [未検査: known-gaps]
- 文書・script・関門のつなぎを調べる test は `tests/<対象>/<名>.test.mjs` に置く。 [出典: ARCH-0002、根の `package.json` の `test:bin`] [未検査: known-gaps]
- module の test が実装から import するのは公開した入口だけにする。入力を作る関数と fixture は自分の test の下に持つ。別の module の fixture は借りない。個々の部品の test に全体を組み立てる `cli/registry` を持ち込まない。 [出典: DECIDED (v3 design, P6)、`interfaces.md` K4、NEW DECISION] [未検査: known-gaps]
- test が 1 件でも skip された回は不合格にする。 [出典: DECIDED (v3 design, stoppers.md の行「skipped tests are red」)] [検査: tools/quiet/src/__tests__/results.test.ts] [未検査: known-gaps]

### 何をどこで確かめるか

- **T1　module の約束。** `SPEC.md` の約束ごとに、持ち主の中でメモリ上に入力を作る。題に約束の id を書き、入口を呼んで得た値を期待値と比べる。対になる `<id> control` では、通る入力の 1 か所を変え、約束の境目で結果が変わることを示す。 [出典: DECIDED (v3 design, P12)、DECIDED (v3 design, T1〜T7)] [未検査: known-gaps]
- **T2　登録した行。** 種類の key・検査・書き出す path の受け持ちを宣言する行ごとに、持ち主の test で、指摘が出る入力と出ない入力を 1 組にする。行の全数を読む test で、片方でも無い行を落とす。 [出典: DECIDED (v3 design, P5)、DECIDED (v3 design, R19)、DECIDED (v3 design, T1〜T7)] [未検査: known-gaps]
- **T3　生成物。** 題材ごとに、計画に落とした結果と書き出した結果を `samples/` に期待値として残す。`conformance/` で同じ仕様から作り直し、`generate --check` で差が無いことを確かめる。 [出典: DECIDED (v3 design, R25)、NEW DECISION、DECIDED (v3 design, T1〜T7)、`interfaces.md` §25] [未検査: known-gaps]
- **T4　実際の DB での振る舞い。** `conformance/` で題材の SQL を DB に入れる。仕様から列挙した場合ごとに参照実装・実行時の判定・SQL の答えを比べる。見える行と列、役と権限の対応、ロックと同時実行、関数の名前の探索先も確かめる。 [出典: DECIDED (v3 design, R32)、DECIDED (v3 design, R71)、`interfaces.md` §25、DECIDED (v3 design, T1〜T7)] [未検査: known-gaps]
- **T5　口の契約。** 口ごとに `packages/testkit` に 1 つの suite を置き、fake と、その口を実装する各 adapter に同じ suite を通す。 [出典: DECIDED (v3 design, P10)、`interfaces.md` §24、DECIDED (v3 design, T1〜T7)] [未検査: known-gaps]
- **T6　通し実行。** `conformance/` で使い始めの題材を 1 つ生成し、host と一緒に build し、起動して呼び出しが通るところまで確かめる。 [出典: NEW DECISION、`interfaces.md` §25、DECIDED (v3 design, T1〜T7)] [未検査: known-gaps]
- **T7　製品の受け入れ。** 製品の repository で、受け入れる版の tag に pin を合わせ、製品自身の仕様から生成し直し、製品の CI を通す。 [出典: DECIDED (v3 design, T1〜T7)、[開発の流れ](../development-flow.md)] [未検査: known-gaps]

### 判定のよりどころ

- 旧い生成物は比較に使う。正しさは決まりから引く。旧版との振る舞いの差のうち、意図した差と旧版の誤りは `DIFFERENTIAL_LEDGER` に根拠とともに載せる。v3 の誤りを許す行は作らない。 [出典: DECIDED (v3 design, R34)、`interfaces.md` §25] [未検査: known-gaps]

## 検証方法

- `npm run v3:test` で `tools/` と module の木の test を回す。coverage は、いま `tools/**/*.ts` から `**/__tests__/**` を除いた全体で、行・分岐・関数・文をそれぞれ 100% とする。設計は全 v3 module に 100% を求めるので、`compiler/`・`packages/`・`conformance/` の分は設定に入っておらず、その差は known-gaps に載せる。 [出典: DECIDED (v3 design, R114)、`vitest.v3.config.mts`、`tools/quiet/src/rows.table.ts`] [検査: tools/quiet/src/__tests__/rows.test.ts] [未検査: known-gaps]
- `npm run v3:db` で、名前が `*.db.test.ts` の test だけを、実際の PostgreSQL に流す。`V3_DB_URL` に superuser でつなぐ server の場所を、`V3_DB_MAJOR` にその major(`17` か `16`)を渡す。どちらかが無い、つながらない、major が違う、当たる test が無いときは、skip にせず赤になる。`npm run v3:test` はこの名前の test を読まない。 [出典: `interfaces.md` §28.8、`vitest.v3.config.mts`、`tools/quiet/src/rows.table.ts`] [検査: tools/quiet/src/__tests__/rows.test.ts] [検査: tools/quiet/src/__tests__/server.db.test.ts]
- `npm run v3:test` と `npm run v3:db` は、vitest が書いた結果の file を読み、そこに載った test が全部、最後まで動いて通ったときだけ緑になる。動かなかった test(`skip`、`todo`、本体の無い test、`only` で外れたもの、実行の途中の skip)、test を 1 つも持たない file、結果が動かなかったと数えた `describe` が 1 つでもあるとき、通った test が 0 件のとき、結果の件数と載った test の一覧が食い違うとき、結果の file が無いか読めないときは、赤になる。test の状態は、`passed` と `failed` のほかを、知らない値も含めて、動かなかったものとして読む。2 つの command は、足した引数を 1 つも受けない(test を絞って回すときは、vitest を直に呼ぶ)。 [出典: `tools/quiet/src/parsers/vitest-json.ts`、`tools/quiet/src/rows.table.ts`] [検査: tools/quiet/src/__tests__/results.test.ts] [検査: tools/quiet/src/__tests__/vitest-json.test.ts] [検査: tools/quiet/src/__tests__/args.test.ts] [未検査: known-gaps]
- `tools/checks.table.ts` の各行は、赤になる例で当該の id と path が出て、対の例ではその id が出ないことを確かめる。 [出典: `tools/checks.table.ts`] [検査: tools/arch/src/__tests__/check.test.ts]
- `npm run test:bin` で文書などの test を回す。review では約束と入力の組を読み、実装を同じように間違えても通る期待値になっていないかを見る。 [出典: ARCH-0002、PRIN-0006、根の `package.json`] [未検査: known-gaps]

## 関連ドキュメント

- 約束を置く file と id の形は [module と unit の書き方](./module-structure.md) で、照合に使う参照実装の境界は [interfaces.md](../../../../../arch/v3/interfaces.md) §25 で引く。 [出典: ARCH-0002、DECIDED (v3 design, R32)] [未検査: known-gaps]
