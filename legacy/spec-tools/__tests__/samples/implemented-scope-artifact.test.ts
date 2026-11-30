/**
 * 実装の範囲の表(`implemented-scope.ts`)と期待スキーマ表(`data-table-expectations.ts`)は、6 題材のどれでも同じ世界を指す。
 *
 * 通し実行(検証・型検査)は回さず、題材の仕様から生成の文脈だけを作って 2 つの生成器を呼ぶ(軽い。範囲を宣言した通し実行の表は
 * `generated-scope.test.ts` が見る)。見るもの:
 *   - 関数の鍵の集合は、期待スキーマ表の関数の閉世界(全表の関数の和)と同じ
 *   - 本文の出どころは、**出力した SQL**(生成器が書く migration)と食い違わない: `generated` はその migration が `create or replace function` する関数
 *     ちょうど、`hand-written` は書かれない(期待スキーマ表の `bodyMd5` と同じ導出を読み返す循環にしない。rpc / helper も SQL で見る)
 *   - 鍵の引数の型は正準名(`oidvectortypes` の綴り)。期待スキーマ表の鍵は `functionKey` を通して比べる
 *   - 表の綴りと関数の帰属は、期待スキーマ表のキーと同じ。トリガの名前は、期待スキーマ表のトリガの名前
 *   - 範囲の宣言(キー無し・空・一部)で動くのは `declared` / `inScopeTables` / `inScope` だけで、関数の集合と本文の出どころは動かない
 */

import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { completeGenerateContext } from '../../lib/generate/generate-context.js';
import { readGenerateInputs } from '../../lib/generate/generate-inputs.js';
import { dataTableExpectationsGenerator } from '../../lib/generate/render/code-data-table-expectations.js';
import { canonicalTypeName, functionKey } from '../../lib/generate/render/code-data-table-functions.js';
import { implementedScopeGenerator } from '../../lib/generate/render/code-implemented-scope.js';
import type { GenerateContext } from '../../lib/gen-kit/generator.js';
import type { ScopeOwner } from '../../lib/kernel/scope-owner.js';
import { loadSpecModel } from '../../lib/model/loader.js';
import type { ProductImplemented } from '../../lib/model/product/implemented.js';
import { loadProductRoots } from '../../lib/model/product/loader.js';
import { specPath } from '../../lib/model/product/paths.js';
import { UNSCOPED } from '../helpers/generate-context.js';
import { testGenerators } from '../helpers/generators.js';
import { TEST_LAYOUT, TEST_PLATFORM } from '../helpers/platform.js';
import { expectationsOf, scopeOf } from '../helpers/implemented-scope-eval.js';

/**
 * migration の本文が作る関数の鍵(`name(正準な引数の型)`)を全部読む。`create or replace function {schema}.{name}({引数})` の引数は
 * 深さ 0 のコンマで割り、`default` 以降を捨て、先頭の仮引数名を落とす。
 */
function createdFunctionKeys(sql: string): string[] {
  const keys: string[] = [];
  for (const found of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:"?[a-z_][a-z0-9_]*"?\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/giu)) {
    let depth = 1;
    let at = (found.index ?? 0) + found[0].length;
    const start = at;
    while (at < sql.length && depth > 0) {
      if (sql[at] === '(') depth += 1;
      if (sql[at] === ')') depth -= 1;
      at += 1;
    }
    const inner = sql.slice(start, at - 1);
    const args: string[] = [];
    let level = 0;
    let current = '';
    for (const ch of inner) {
      if (ch === '(') level += 1;
      if (ch === ')') level -= 1;
      if (ch === ',' && level === 0) {
        args.push(current);
        current = '';
      } else current += ch;
    }
    if (current.trim() !== '') args.push(current);
    const types = args.map((arg) => canonicalTypeName(arg.trim().replace(/\s+default\s[\s\S]*$/iu, '').replace(/^\S+\s+/u, '')));
    keys.push(`${found[1]}(${types.join(', ')})`);
  }
  return keys;
}

/** 通す題材(`fixtures/samples/` の 6 つ)。 */
const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;

/** 題材の生成の文脈(検証も生成の書き出しも通さない)。 */
function contextOf(name: (typeof SAMPLES)[number]) {
  const dir = path.join(import.meta.dirname, '../fixtures/samples', name);
  const roots = loadProductRoots(dir).model.roots;
  if (roots === null) throw new Error(`題材 ${name} の product.md を読めません`);
  const model = loadSpecModel(path.join(dir, specPath(roots, 'domain'))).model;
  if (model === null) throw new Error(`題材 ${name} のドメイン仕様を読めません`);
  const ctx = completeGenerateContext(dir, roots, TEST_PLATFORM, TEST_LAYOUT, model, readGenerateInputs(dir, roots, TEST_LAYOUT), null, null);
  return { model, ctx: { ...ctx, implementedScope: UNSCOPED } };
}


/** 範囲を載せた文脈で、範囲の表と期待スキーマ表を取り出す。 */
function worldOf(name: (typeof SAMPLES)[number], implemented?: ProductImplemented) {
  const { model, ctx } = contextOf(name);
  const owners: readonly ScopeOwner[] = (ctx.dataTables?.tables ?? []).map((table) => ({ kind: 'table', id: table.id }));
  const scoped: GenerateContext = implemented === undefined ? ctx : { ...ctx, implementedScope: { implemented, owners } };
  return {
    scope: scopeOf(implementedScopeGenerator.generate(model, scoped)[0]?.content ?? ''),
    expectations: expectationsOf(dataTableExpectationsGenerator.generate(model, scoped)[0]?.content ?? 'export const dataTableExpectationsByTable = {};'),
    tables: ctx.dataTables?.tables ?? [],
  };
}

describe.each(SAMPLES)('題材 %s — 範囲の表は期待スキーマ表と同じ世界を指す', (name) => {
  it('関数の鍵の集合は、期待スキーマ表の関数の閉世界と同じ。帰属と綴りも同じ', () => {
    const { scope, expectations } = worldOf(name);
    const expected = new Map(Object.entries(expectations).flatMap(([table, entry]) => entry.functions.map((fn) => [functionKey(fn), table] as const)));

    expect([...expected.keys()].sort()).toEqual(Object.keys(scope.functions));
    expect(Object.entries(scope.functions).filter(([key, fn]) => expected.get(key) !== fn.table).map(([key]) => key)).toEqual([]);
    // 鍵の括弧の中は、各関数の正準な引数の並びと同じ(2 本目の正規化を作らず、`args` の欄が鍵の元)
    expect(Object.entries(scope.functions).filter(([key, fn]) => key !== `${fn.name}(${fn.args.join(', ')})`).map(([key]) => key)).toEqual([]);
    // 関数名の表は、鍵の表の写し
    const byName = Object.entries(scope.functionsByName).flatMap(([fnName, keys]) => keys.map((key) => [key, fnName] as const));
    expect(byName.map(([key]) => key).sort()).toEqual(Object.keys(scope.functions));
    expect(byName.filter(([key, fnName]) => scope.functions[key]?.name !== fnName)).toEqual([]);
  });

  it('本文の出どころは出力した SQL と一致する: generated = 生成された migration が create or replace function する関数ちょうど(rpc / helper も含む)', () => {
    const { model, ctx } = contextOf(name);
    const { scope } = worldOf(name);
    const created = new Set<string>();
    for (const generator of testGenerators()) {
      for (const section of generator.generate(model, ctx)) {
        if (section.file.endsWith('.sql')) for (const key of createdFunctionKeys(section.content)) created.add(key);
      }
    }
    const mismatches = Object.entries(scope.functions)
      .filter(([key, fn]) => (fn.body === 'generated') !== created.has(key))
      .map(([key, fn]) => `${key}: body=${fn.body} SQL=${created.has(key) ? '作る' : '作らない'}`);

    expect(mismatches).toEqual([]);
    expect(Object.keys(scope.functions).length === 0 || created.size > 0).toBe(true);
    // 表に無い関数を作る migration は、データ表が持つ関数の外(公開スキーマの土台・ビューの関数など)の分だけ — ここでは「作るのに表に無い」の名前を固定しない
  });

  it('トリガの名前は期待スキーマ表のトリガの名前', () => {
    const { scope, expectations } = worldOf(name);
    const wrong = Object.values(scope.functions)
      .filter((fn) => {
        const names = new Set((expectations[fn.table]?.triggers ?? []).filter((trigger) => trigger.functionName === fn.name).map((trigger) => trigger.name));
        return [...fn.triggers].sort().join() !== [...names].sort().join();
      })
      .map((fn) => fn.name);

    expect(wrong).toEqual([]);
  });

  it('手書きの per-table オブジェクトは、期待スキーマ表の表と CHECK の部分集合(関数以外の閉世界の写し)', () => {
    const { scope, expectations } = worldOf(name);
    const unknown = Object.entries(scope.handWrittenObjects)
      .filter(([, object]) => expectations[object.table] === undefined || (object.kind === 'check' && !(expectations[object.table]?.checks ?? []).includes(object.name)))
      .map(([key]) => key);

    expect(unknown).toEqual([]);
    expect(Object.entries(scope.handWrittenObjects).filter(([key, object]) => key.startsWith(`${object.kind}:`) === false).map(([key]) => key)).toEqual([]);
  });

  it('キー無し: declared は false で全部が範囲の中。表の綴りは期待スキーマ表のキーと同じ', () => {
    const { scope, expectations } = worldOf(name);

    expect(scope.declared).toBe(false);
    expect(scope.inScopeTables).toEqual(Object.keys(expectations).sort());
    expect(Object.values(scope.functions).every((fn) => fn.inScope)).toBe(true);
  });

  it('範囲の宣言(空・先頭の表だけ)で動くのは declared / inScopeTables / inScope だけ', () => {
    const keyless = worldOf(name);
    const empty = worldOf(name, { declared: true, ids: [] });
    const first = keyless.tables[0];
    const partial = worldOf(name, { declared: true, ids: first === undefined ? [] : [first.id] });
    const shape = (table: ReturnType<typeof scopeOf>) => Object.entries(table.functions).map(([key, fn]) => [key, fn.name, fn.table, fn.body, fn.triggers]);

    expect(empty.scope.declared).toBe(true);
    expect(empty.scope.inScopeTables).toEqual([]);
    expect(Object.values(empty.scope.functions).every((fn) => !fn.inScope)).toBe(true);
    expect(shape(empty.scope)).toEqual(shape(keyless.scope));
    expect(shape(partial.scope)).toEqual(shape(keyless.scope));
    expect(partial.scope.inScopeTables).toEqual(first === undefined ? [] : [first.table]);
    expect(Object.values(partial.scope.functions).filter((fn) => fn.inScope).every((fn) => fn.table === first?.table)).toBe(true);
    expect(Object.values(partial.scope.functions).filter((fn) => fn.table === first?.table).every((fn) => fn.inScope)).toBe(true);
  });
});
