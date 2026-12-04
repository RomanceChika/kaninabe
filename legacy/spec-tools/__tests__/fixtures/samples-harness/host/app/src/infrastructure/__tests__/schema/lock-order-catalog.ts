/**
 * 掴む順の走査(`lock-order.ts`)が読む**カタログの事実**の形(型だけ)。ライブ DB から引くのは `lock-order-parity.test.ts`、
 * 単体テストは合成する。読み方の本体は `lock-order.ts` が持つ。
 */

import 'server-only';
import type { WriteEvent } from './lock-order-sql';

/** カタログの利用者のトリガ 1 本(`pg_trigger` の `not tgisinternal`)。 */
export interface CatalogTrigger {
  /** トリガを持つ表(スキーマ修飾なし)。 */
  readonly table: string;
  readonly name: string;
  /** トリガ関数の言語(`pg_language.lanname`)。 */
  readonly language: string;
  /** トリガ関数の本文(`prosrc`)。 */
  readonly body: string;
  /** 発火する書き込み(`tgtype` を割ったもの)。 */
  readonly events: readonly WriteEvent[];
  /** `update of {列…}` の列(`tgattr`。空 = どの列の更新でも発火する)。 */
  readonly updateOf: readonly string[];
  /** コミット時に発火するか(`deferrable initially deferred`)。掴むのは本文の全部の文の後になる。 */
  readonly deferred: boolean;
}

/** 外部キーの削除の動作 1 本(親の行を消すと子の行を掴む)。 */
export interface CatalogCascade {
  readonly parent: string;
  readonly child: string;
  /** 子の行に起きること(`cascade` = 削除、`set null` / `set default` = 更新)。 */
  readonly childEvent: 'delete' | 'update';
  /** 子の参照の列(`set null` / `set default` で書き換わる列。`update of` のトリガの引き当てに使う)。 */
  readonly columns: readonly string[];
  /** `set null`(書き換えた後の列が空。連鎖が発火させたトリガがその列で親を掴んでも、掴む行が無い。fix25s)。 */
  readonly nulls?: boolean;
}

/** 表の形の事実(行を 1 つに決める鍵・必ず実在を指す参照)。ライブ DB では `pg_index` / `pg_constraint` から引く。 */
export interface SchemaFacts {
  /** 表 → 一意の索引の列の組(部分索引でないもの。主キーを含む)。全部の列を 1 つの値で名指す掴みは 1 行(点検 20 回目 A20-3)。 */
  readonly uniqueKeys?: ReadonlyMap<string, readonly (readonly string[])[]>;
  /** NOT NULL の 1 列の外部キー `{表}.{列}` → 参照先の表(参照先の id を指す)。この列で参照先へ結ぶだけの結合は行を狭めない(A20-2)。 */
  readonly requiredReferences?: ReadonlyMap<string, string>;
  /**
   * 表 → **作成の後に書き換わらない参照の列**(宣言から決めた前提。生成物 `lock-expectations.ts` の `fixedReferenceColumns` の写し)。
   * 書き込みの `where exists` が確かめた等式を、先掴みの時点の行にも当てはまる手がかりにしてよいのは、id とこの列だけである(`guardFacts`)。
   * 無ければ id だけ(前提を持たない)。ライブ DB の関数がこの列を書き換えないことは lock-order-parity が見る。
   */
  readonly fixedColumns?: ReadonlyMap<string, ReadonlySet<string>>;
}

/** 外部キー 1 本(子の表の列 → 親の表)。書き込みの確かめが親の行を `for key share` で掴む相手(点検 fix26 7 回目の後の決め)。 */
export interface CatalogForeignKey {
  readonly child: string;
  readonly columns: readonly string[];
  readonly parent: string;
}

/** 走査が読むカタログの事実。 */
export interface LockCatalog extends SchemaFacts {
  readonly triggers: readonly CatalogTrigger[];
  readonly cascades: readonly CatalogCascade[];
  /** 外部キーの全部(public の表どうし)。無ければ確かめの掴みを数えない(合成のカタログ)。 */
  readonly foreignKeys?: readonly CatalogForeignKey[];
  /**
   * 呼び出し(`{スキーマ}.{名前}(`)の位置に本文を差し込む関数(スキーマで修飾した関数名 → 定義(`pg_get_functiondef`。引数の宣言を読む))。
   * 送信の上限の全部(`public.`)と、data_table の `rpc` の `calls` に載る呼ばれる側の全部(`api.`。点検 fix26 7 回目の後の決め: 掲載が呼ぶ鍵の書き込み)。
   */
  readonly callees?: ReadonlyMap<string, string>;
  /**
   * 呼び手の本文の中でだけ読む api の関数(宣言の `calls` に載り、利用者のロール(anon / authenticated)に実行の権限が無いもの)。
   * 先掴みは呼び手が持つ(掲載が呼ぶ鍵の書き込み。点検 fix26 7 回目の後の決め)ので、単独の本文としては順を判定しない。
   */
  readonly callerOnly?: ReadonlySet<string>;
  /**
   * 生成された作成の RPC(`{スキーマ}.{名前}`。data_table の宣言の形が create で、本文が生成物 = rpc-expectations の shape と migration)。
   * 新しく作る id で呼べば返り値はその insert … returning の行なので、その変数の id で呼んだ先の掴みは既存の行を掴まない(`lock-order-calls.ts`。D26h-6 (i))。
   */
  readonly createRpcs?: ReadonlySet<string>;
  /** 冪等キーの再送を手順の呼び出しより前に打ち切る複合の RPC(`{スキーマ}.{名前}`。保存点の計画の result.idFrom が idempotency。生成器の事実)。 */
  readonly idempotentComposites?: ReadonlySet<string>;
  /** 宣言された advisory lock の鍵の接頭辞(生成物の写し。無ければどの鍵も宣言の外)。 */
  readonly advisory?: ReadonlySet<string>;
  /** 個人列を写すトリガの写し元(生成物の写し `lock-expectations.ts` の `personal` のもの)。 */
  readonly copies?: readonly CatalogCopy[];
  /**
   * 写しのトリガが**作成の入れない列に入れる値**(生成物の写し `lock-expectations.ts` の `triggerCopySources` の全部。点検 24 回目 B24-1)。
   * insert が発火させる後のトリガの `new.{列}` を、写し元の行の列として揃える手がかり(宣言から決めた前提。食い違えば一致の不変条件が拒む)。
   */
  readonly copiedColumns?: readonly CatalogCopiedColumn[];
}

/** 写しのトリガが入れる列 1 つ。 */
export interface CatalogCopiedColumn {
  readonly table: string;
  readonly trigger: string;
  readonly column: string;
  readonly fromTable: string;
  readonly fromColumn: string;
  /** 写し元の列 → 自表の列。 */
  readonly match: Readonly<Record<string, string>>;
}

/** 個人列を写すトリガの写し元 1 つ。 */
export interface CatalogCopy {
  readonly table: string;
  readonly trigger: string;
  readonly fromTable: string;
  /** 写し元の列 → 自表の列。 */
  readonly match: Readonly<Record<string, string>>;
}
