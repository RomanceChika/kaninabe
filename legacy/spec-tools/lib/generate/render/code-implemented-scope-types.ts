/**
 * 実装の範囲の表(`implemented-scope.ts`)に書く型の宣言の字面。
 *
 * メンバーは固定で、一覧から作らない(空の製品でも空のオブジェクト型にならない)。表の中身は `code-implemented-scope.ts` が導く。
 */

import { docComment } from '../../gen-kit/code-emit.js';

/** 持ち主の種類の型の宣言(`ImplementedScope.owners` が引く)。 */
export const OWNER_KIND_LINES: readonly string[] = [
  docComment(['持ち主の種類(範囲の宣言に書ける id の空間)。']),
  "export type OwnerKind = 'action' | 'query' | 'screen' | 'table' | 'usecase' | 'scan' | 'invariant' | 'catalog';",
  '',
];

/** 表の型の宣言の字面(メンバーは固定で、一覧から作らないので、空の製品でも空のオブジェクト型にならない)。 */
export const TYPE_LINES: readonly string[] = [
  docComment(['関数 1 本の範囲の情報。鍵は `name(引数の型)`(期待スキーマ表の関数の閉世界と同じ鍵)。']),
  'export interface ImplementedFunction {',
  '  readonly name: string;',
  '  /** 引数の型の並び(PostgreSQL の正準名。鍵の括弧の中と同じ)。 */',
  '  readonly args: readonly string[];',
  '  /** 帰属する表(期待スキーマ表のキーと同じ綴り)。 */',
  '  readonly table: string;',
  "  /** 本文の出どころ。generated = 生成器が書く(範囲に関係なく DB にある)/ hand-written = 製品が手で書く(範囲の中だけが木にある)。 */",
  "  readonly body: 'generated' | 'hand-written';",
  '  /** 帰属する表が範囲の中か。 */',
  '  readonly inScope: boolean;',
  '  /** この関数を実行するトリガの名前(昇順。無ければ空)。 */',
  '  readonly triggers: readonly string[];',
  '}',
  '',
  docComment(['関数以外の手書きの per-table オブジェクト 1 つ。鍵は `table:{表}` / `check:{表}.{制約名}` / `view:{表}`。']),
  'export interface HandWrittenObject {',
  "  readonly kind: 'table' | 'check' | 'view';",
  '  /** 帰属する表(物理名)。 */',
  '  readonly table: string;',
  '  readonly name: string;',
  '  /** 帰属する表が範囲の中か(手書きのオブジェクトは範囲の中の分だけが DB にある)。 */',
  '  readonly inScope: boolean;',
  '}',
  '',
  docComment(['生成した文のうち、手書きの表が在るときだけ流れるもの(存在ガードの下で出る外部キー・権限)。鍵は `foreign-key:{表}.{制約名}` / `grant:{表}`。']),
  'export interface ConditionalObject {',
  "  readonly kind: 'foreign-key' | 'grant';",
  '  /** 文を持つ表(外部キーは制約を張る表・権限はその表)。 */',
  '  readonly table: string;',
  '  readonly name: string;',
  '  /** 存在ガードが待つ手書きの表(昇順)。 */',
  '  readonly dependsOn: readonly string[];',
  '  /** この文を持つ生成 migration のファイル名(外部キーは制約を張る表の ddl_migration・権限は grants_migration。宣言が無ければ null)。 */',
  '  readonly carriedBy: string | null;',
  '  /** 待つ表が全部範囲の中か。範囲の情報であって、DB にあることの表明ではない: 文が在るのは、待つ表を作る migration が carriedBy より前に並ぶときだけ(存在ガードは流した 1 回だけ表を見る)。 */',
  '  readonly inScope: boolean;',
  '}',
  '',
  docComment(['実装の範囲の表。']),
  'export interface ImplementedScope {',
  '  /** `product.md` に `implemented` のキーがあるか。無ければ全部が範囲の中。 */',
  '  readonly declared: boolean;',
  '  /** 範囲の中の表(昇順。期待スキーマ表のキーと同じ綴り)。 */',
  '  readonly inScopeTables: readonly string[];',
  "  /** 持ち主の全種類ごとの id → 範囲の中か。種類は必ず全部載り(持ち主の無い種類は空)、id は昇順。持ち主を回す手書きのテストは `walkInScope` を通して読む。`inScopeTables` は `owners.table` の真の持ち主の表名と等しい(互換のために残す導出)。カタログは 1 枚が 1 つの id(カタログの中の 1 件の範囲は持たない)で、通知は持ち主ではない。 */",
  '  readonly owners: Readonly<Record<OwnerKind, Readonly<Record<string, boolean>>>>;',
  '  /** 宣言された全関数(鍵 `name(引数の型)` で引く)。 */',
  '  readonly functions: Readonly<Record<string, ImplementedFunction>>;',
  '  /** 関数名 → 鍵の並び(同じ名前の別の引数の型の関数は複数)。 */',
  '  readonly functionsByName: Readonly<Record<string, readonly string[]>>;',
  '  /** 手書きの CHECK・手書きの DDL の表・手書きのビュー(鍵で引く)。生成物のオブジェクトは載らない(範囲に関係なく在る)。 */',
  '  readonly handWrittenObjects: Readonly<Record<string, HandWrittenObject>>;',
  '  /** 手書きの表が在るときだけ流れる生成物(外部キー・権限)。待つ表が生成物のものは載らない(常に流れる)。 */',
  '  readonly conditionalObjects: Readonly<Record<string, ConditionalObject>>;',
  '}',
];
