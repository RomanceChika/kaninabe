/**
 * 生成物 `implemented-scope.ts` / `data-table-expectations.ts` の本文を JavaScript に直して評価し、export を取り出すテスト用の道具。
 * 型の宣言は変換で落ち、値(凍結済みの定数)だけが残る。
 */

import ts from 'typescript';

/** 実装の範囲の表の 1 関数(生成物の `ImplementedFunction` と同じ形)。 */
export interface ScopeFunction {
  readonly name: string;
  readonly args: readonly string[];
  readonly table: string;
  readonly body: 'generated' | 'hand-written';
  readonly inScope: boolean;
  readonly triggers: readonly string[];
}

/** 実装の範囲の表(生成物の `implementedScope` と同じ形)。 */
export interface ScopeTable {
  readonly declared: boolean;
  readonly inScopeTables: readonly string[];
  /** 持ち主の全種類ごとの id → 範囲の中か。 */
  readonly owners: Readonly<Record<'action' | 'query' | 'screen' | 'table' | 'usecase' | 'scan' | 'invariant' | 'catalog', Readonly<Record<string, boolean>>>>;
  readonly functions: Readonly<Record<string, ScopeFunction>>;
  readonly functionsByName: Readonly<Record<string, readonly string[]>>;
  readonly conditionalObjects: Readonly<Record<string, { readonly kind: 'foreign-key' | 'grant'; readonly table: string; readonly name: string; readonly dependsOn: readonly string[]; readonly carriedBy: string | null; readonly inScope: boolean }>>;
  readonly handWrittenObjects: Readonly<Record<string, { readonly kind: 'table' | 'check' | 'view'; readonly table: string; readonly name: string; readonly inScope: boolean }>>;
}

/** 期待スキーマ表のうち、テストが読む部分。 */
export interface ExpectationTable {
  readonly functions: readonly { readonly name: string; readonly args: readonly string[]; readonly key: string; readonly kind: string; readonly bodyMd5: string | null }[];
  readonly triggers: readonly { readonly name: string; readonly functionName: string }[];
  readonly checks: readonly string[];
}

/**
 * 生成物の本文を評価して、export した定数を返す。
 *
 * @param content 生成物の本文
 */
export function evaluateGenerated(content: string): Record<string, unknown> {
  const js = ts.transpileModule(content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: Record<string, unknown> = {};
  new Function('exports', `'use strict';\n${js}`)(exports);
  return exports;
}

/** 実装の範囲の表の本文から表を取り出す。 */
export function scopeOf(content: string): ScopeTable {
  return evaluateGenerated(content)['implementedScope'] as ScopeTable;
}

/** 期待スキーマ表の本文から、表ごとの期待を取り出す。 */
export function expectationsOf(content: string): Readonly<Record<string, ExpectationTable>> {
  return evaluateGenerated(content)['dataTableExpectationsByTable'] as Readonly<Record<string, ExpectationTable>>;
}
