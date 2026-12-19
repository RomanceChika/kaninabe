---
doc_type: architecture
scope: common
id: ARCH-0004-git-boundary
norms: [PRIN-0003, PRIN-0005, PRIN-0006, PRIN-0013]
---

# ARCH-0004 — tools の判定と git の境界

---

## 目的

判定の分岐を増やしても、一時 repository の作成や git の起動が増えないようにする。
同時に、判定の test が仮定する入力と実際の git から得る値のずれを検出する。

---

## 概要

判定は入力だけで結果が決まる純粋関数とする。git の読み書きは薄い adapter に集める。
呼び出し側が読み取り結果を判定に渡し、判定の結果に応じて書き込みを依頼する。

---

## スコープ

- **対象**: `tools/` の判定、git との接点、その test。直接のプロセス起動を検出する範囲には git 以外のコマンドも含む。
- **対象外**: `legacy/spec-tools/`、製品の実行時コード、各検査が合否を決める個別の条件。

---

## 構成

- 各 tool の `src/` の判定: commit の一覧、指定した commit の file の中身、差分などを値で受け取り、指摘や必要な操作を返す。
- 各 tool の adapter: git の起動、出力の解釈、終了状態と失敗の変換を引き受ける。
- `tools/git-boundaries.table.ts`: プロセスを起動する file を repository の根からの正確な path ごとに一度だけ宣言する。`boundary` は入出力を担う file、`migrating` は判定と入出力が同居する既存の移行待ちを表す。新規の混在に後者を使わない。
- `tools/arch/` の検査: 表にない file を判定側として扱う。directory や同名の別 file に許可を広げない。

---

## 制約・不変条件

- **MUST** 判定の全分岐を値だけで test できるようにする。呼び出し側を含めて判定を試すときは adapter の境界の関数を mock に差し替える。
- **MUST NOT** 判定の test で実 git を起動したり、git のコマンド列や内部のプロセス起動関数を mock の対象にしたりしない。
- **MUST** 実 git との統合 test は読み取りの種類ごとに 1 本とする。種類は読み取る対象、参照する状態（作業木、commit 用の index、環境）、結果の形で数える。結果型が同じ追跡 file 一覧でも、通常の作業木で読む場合と環境変数で指定した commit 用の別 index から読む場合は別の種類とする。commit 一覧、指定 commit の file 内容、差分は別の種類であり、同じ読み取りを使う判定、対象 path、引数の値が増えても本数を増やさない。
- **MUST** その 1 本で同じ種類を実装する各 adapter と判定用 mock に同じ入力を渡し、結果を照合する。既知の履歴から期待できる値、順序、型、空の結果、失敗の区別を契約に応じて同じ test 内で確かめる。この照合が mock と実物の形のずれを検出する保証になる。
- **MUST** 統合 test は初期化済みの fixture repo を使い回す。履歴の読み取りは固定した commit を参照し、変更が必要な場合も他の test が見る参照や作業状態に影響を残さない。

---

## 境界・レイヤーに関する追加情報

### 置いてよいもの / 置いてはいけないもの

adapter は git の出力を値に変換する。失敗を検査の合否にどう反映するかは判定が決める。
判定から作業木、環境変数、時計などの外部状態を直接読まない。

### 依存方向

呼び出し側は判定と adapter に依存する。判定は具体的な adapter に依存せず、adapter は判定を呼ばない。

`arch check` は実行のたびに表を検査し、次の違反を該当する path に対して指摘する。

- 同じ path を複数行に宣言している。区分が同じ場合も、`boundary` と `migrating` にまたがる場合も違反とする。
- 宣言した path が git の追跡一覧にない。本文が snapshot にあっても違反とする。
- 追跡一覧にある宣言済みの path の本文が作業木から欠け、snapshot にその key がない。直接参照を検査できないため違反とする。空の本文は欠落に含めない。

既存の `readImports` が読む `tools/` の source のうち、`__tests__/` 配下を除いて、
`child_process` と `node:child_process` の直接参照を表と照合する。静的 import、`import type`、再 export、
文字列リテラルの動的 import が対象である。表のどちらの区分でも既存の `require` 禁止は解除しない。

型の位置の `import("x")`（例 `type C = import("node:child_process").ChildProcess`）は
`readImports` が読めないため検査対象外とし、この限界を known-gaps に記録する。
この検査では起動するコマンドを識別できない。実行時に組み立てた指定、別の関数を介した起動、
宣言した file 内の責務の混在、判定の純粋性は review で確認する。統合 test の本数、照合内容、
fixture の独立性も import からは分からない。未移行の範囲と未検査の点は [known-gaps](../../../../known-gaps.md) で追う。

### 入出力(境界面)

読み取り関数は対象の commit や path を受け取り、成功時の値と失敗を区別して返す。
たとえば空の差分と差分の取得失敗を同じ値に潰さない。書き込み関数は決定済みの操作を受け取り、
実行結果を返す。mock も同じ引数と結果の型を使う。
