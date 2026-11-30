/**
 * data_table の**関数とトリガの世界**(実 DB に在るべき関数の完全集合の導出)。
 *
 * 期待スキーマ表(`code-data-table-expectations.ts`)と実装の範囲の表(`code-implemented-scope.ts`)は、**同じこの導出**を呼ぶ —— 関数の
 * 集合・鍵(`name(引数の型)`)・「本文が生成物か手書きか」の判断を 1 か所に置き、2 つの生成物が食い違えないようにする。
 *
 * 関数の世界は 5 つの出どころの和である: data_table の `functions[]`(宣言)・設計図が持つ執行点・未ログインの作成の天井・
 * 参照の欄が指す行を読む条件の相手の端(この 3 つは生成器が宣言の形に写す)・保存点と受信の複合 RPC(`extra`。帰属表は生成器が決める)。
 *
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import { createHash } from 'node:crypto';
import type { SpecModel } from '../../model/types.js';
import type { GenerateContext } from '../../gen-kit/generator.js';
import type { DataFunctionDecl, DataTableSpec, DataTableSpecModel, DataTriggerDecl } from '../../model/data/types.js';
import { frameworkFunctionDecls, frameworkTriggerDecls } from '../../world/index.js';
import { frameworkTriggersOf } from '../../sql/framework-guards.js';
import { triggerBodySource } from '../../sql/ddl-guards.js';
import { generatedTriggers } from '../../sql/ddl-triggers.js';
import { sendLimitBody } from '../../sql/send-limit.js';
import { ceilingDeclsOf } from '../../model/data/ceiling-plan.js';
import { refCounterpartDeclsOf } from '../../model/data/ref-check-shape.js';
import { usecaseCompositeFunctions } from '../../usecase/composite.js';
import { inboundRpcFunctions } from '../../inbound/inbound-functions.js';

/** 本文の出どころ。`generated` = 生成器が本文を書く(migration に載る)/ `hand-written` = 製品が手で書く。 */
export type FunctionBody = 'generated' | 'hand-written';

/** 帰属表を持つ複合 RPC 1 本(保存点・受信から生成器が導く)。 */
export interface CompositeFunctionDecl {
  readonly table: string;
  readonly fn: DataFunctionDecl;
}

/** 関数 1 本と、その本文の出どころ。 */
export interface FunctionWithBody {
  readonly decl: DataFunctionDecl;
  readonly body: FunctionBody;
}

/** 1 テーブルの関数とトリガの宣言(期待表の `functions` / `triggers` の元)。 */
export interface TableDecls {
  /** 本文が生成物のトリガ関数と送信の上限の本文の md5(`generatedBodyMd5`)。 */
  readonly bodies: ReadonlyMap<string, string>;
  readonly triggers: readonly DataTriggerDecl[];
  readonly functions: readonly FunctionWithBody[];
}

/** 型名の別名 → `oidvectortypes`(`format_type`)が印字する正準名。DSL の型名は小文字の自由文なので、閉じた一覧ではなく**別名の表 + 素通し**である。 */
const TYPE_ALIASES: Readonly<Record<string, string>> = {
  int: 'integer',
  int4: 'integer',
  integer: 'integer',
  int8: 'bigint',
  bigint: 'bigint',
  int2: 'smallint',
  smallint: 'smallint',
  bool: 'boolean',
  boolean: 'boolean',
  float8: 'double precision',
  'double precision': 'double precision',
  float4: 'real',
  real: 'real',
  decimal: 'numeric',
  numeric: 'numeric',
  timestamptz: 'timestamp with time zone',
  'timestamp with time zone': 'timestamp with time zone',
  timestamp: 'timestamp without time zone',
  'timestamp without time zone': 'timestamp without time zone',
  timetz: 'time with time zone',
  'time with time zone': 'time with time zone',
  time: 'time without time zone',
  'time without time zone': 'time without time zone',
  varchar: 'character varying',
  'character varying': 'character varying',
  char: 'character',
  character: 'character',
  bpchar: 'character',
};

/**
 * 引数の型名 1 つを、PostgreSQL の正準名(`oidvectortypes` が印字する綴り)に直す。
 *
 * 全域である(DSL の型名の文法 `typeNameProblem` に合う綴りは全部通る): 空白は 1 つに畳み、小文字にし、`(n)` / `(p,s)` の修飾は
 * 落とし(関数の識別には効かない)、`[]` は保つ。別名の表に無い綴り(`text` / `uuid` / `jsonb` / `date` / `interval` など、別名を持たない型)は
 * そのまま素通しにする。**DSL は型名の閉じた一覧を持たないので、別名の表に無い別名を書いた製品は鍵が合わない** —— 表に足すのが直し方である。
 *
 * @param raw 仕様に書かれた型名
 */
export function canonicalTypeName(raw: string): string {
  const flat = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  const array = flat.endsWith('[]') ? '[]' : '';
  const base = (array === '' ? flat : flat.slice(0, -2)).replace(/\s*\([^)]*\)/g, '').trim();
  return `${TYPE_ALIASES[base] ?? base}${array}`;
}

/** 引数の型の並びの正準形(`canonicalTypeName` を 1 つずつ)。 */
export function canonicalArgs(args: readonly string[]): readonly string[] {
  return args.map(canonicalTypeName);
}

/**
 * 関数の鍵(`name(引数の型の並び)`。引数の型は**正準名**(`oidvectortypes` と同じ綴り)で、`, ` でつなぐ)。
 * 期待表の関数の閉世界を実 DB と照らす鍵と、実装の範囲の表の鍵は、どちらもこの 1 本である。
 * 期待表の `args` は仕様の綴りのままなので、期待表の側から鍵を作るときも**この関数を通す**(消費側に 2 本目の正規化を持たせない)。
 *
 * @param fn 関数の宣言(名前と引数の型だけを読む)
 */
export function functionKey(fn: Pick<DataFunctionDecl, 'name' | 'args'>): string {
  return `${fn.name}(${canonicalArgs(fn.args).join(', ')})`;
}

/**
 * **本文が生成物になるトリガ関数と送信の上限**の名前 → その本文の md5。
 *
 * 生成した本文が実 DB に当たっていない(古い migration のまま・手で書き換えた)ことは、関数の
 * 名前の実在だけでは保証できない —— 定型 RPC の本文を `rpc-parity` が見ているのと同じ粒度を、
 * トリガにも与える。手書きと宣言された関数(`functions[].handwritten`)はここに載らない
 * (載せる本文が無いので、突合は実在までである)。**本文が生成物かの判断(`bodyOf`)もこの表を読む。**
 *
 * @param spec テーブル仕様
 * @param domain ドメイン仕様
 * @param tables 全 data_table(写し元の物理テーブル名を引く)
 * @returns 関数名 → 本文の md5
 */
export function generatedBodyMd5(spec: DataTableSpec, domain: SpecModel, tables: readonly DataTableSpec[]): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  // 設計図が持つ執行点(`framework-guards.ts`)の本文も生成物である(製品の隔離の門の見張りが「生成物でない」を md5 の有無で読む。点検 D25s3-2)。
  for (const trigger of [...generatedTriggers(spec, domain, tables), ...frameworkTriggersOf(spec)]) {
    found.set(trigger.function.name, createHash('md5').update(triggerBodySource(trigger.function)).digest('hex'));
  }
  // 送信の上限の本文も生成物である(`sql/send-limit.ts`。migration の `$$` の内側 = `prosrc` と同じ字面)。
  for (const fn of spec.functions) {
    if (fn.kind !== 'send_limit' || fn.sendLimit === undefined) continue;
    found.set(fn.name, createHash('md5').update(sendLimitBody(fn.name, fn.sendLimit)).digest('hex'));
  }
  return found;
}

/**
 * 関数の本文が生成物か手書きかの判断(**1 本**。期待表の `bodyMd5` の有無と、実装の範囲の表の `body` が同じ判断を読む)。
 *
 * | 種別 | 生成物である条件 |
 * |---|---|
 * | `trigger` / `send_limit` | 本文の md5 を持つ(`generatedBodyMd5` に載る = 生成器が本文を書く) |
 * | `rpc` / `helper` | `migration` を宣言している(本文を書き出す migration の名前が「生成物である」宣言そのもの) |
 * | 保存点・受信の複合 RPC(`derived`) | 常に生成物(生成器が宣言ごと作る) |
 *
 * @param fn 関数の宣言
 * @param generated 本文が生成物のトリガ関数と送信の上限(`generatedBodyMd5`)
 * @param derived 保存点・受信から生成器が導いた複合 RPC か
 */
export function bodyOf(fn: DataFunctionDecl, generated: ReadonlyMap<string, string>, derived: boolean): FunctionBody {
  if (derived) return 'generated';
  if (fn.kind === 'trigger' || fn.kind === 'send_limit') return generated.has(fn.name) ? 'generated' : 'hand-written';
  return fn.migration === undefined ? 'hand-written' : 'generated';
}

/**
 * 全 data_table の外から導かれる複合 RPC(保存点・受信の行から生成する関数)。帰属表つき。
 *
 * @param domain ドメイン仕様
 * @param ctx 生成の文脈
 * @param dataTables 読めた data_table
 */
export function compositeFunctionsOf(domain: SpecModel, ctx: GenerateContext, dataTables: DataTableSpecModel): readonly CompositeFunctionDecl[] {
  return [
    ...usecaseCompositeFunctions({ domain, actions: ctx.actions ?? null, dataTables, usecases: ctx.usecases }),
    // 受信の RPC(external_spec の受信の行から生成する関数)も同じ閉世界に載せる。
    ...inboundRpcFunctions({ domain, dataTables, external: ctx.external, roots: ctx.roots }),
  ];
}

/**
 * 1 テーブルの関数とトリガ(実 DB に在るべき実体)。関数には本文の出どころを付ける。
 *
 * @param spec テーブル仕様
 * @param composites **この表に帰属する**複合 RPC
 * @param domain ドメイン仕様
 * @param tables 全 data_table
 */
export function tableDecls(spec: DataTableSpec, composites: readonly DataFunctionDecl[], domain: SpecModel, tables: readonly DataTableSpec[]): TableDecls {
  // **未ログインの作成の天井**(access_spec の `creates[].abuse` から生成されるトリガと関数)も、宣言されたものと同じ閉世界に載る。
  const ceiling = ceilingDeclsOf(spec, domain);
  // **参照の欄が指す行を読む条件の相手の端**(自表の執行点と不変条件の formal から生成されるトリガと関数。fix25s)も同じ。
  const counterparts = refCounterpartDeclsOf(spec, domain, tables);
  const generated = generatedBodyMd5(spec, domain, tables);
  const withBody = (fns: readonly DataFunctionDecl[], derived: boolean): FunctionWithBody[] => fns.map((decl) => ({ decl, body: bodyOf(decl, generated, derived) }));
  return {
    bodies: generated,
    // **設計図が持つ執行点も同じ閉世界に載る**(束 ③-2 の前提)。仕組みが自分で持つ表の
    // 追記専用トリガは宣言の正が `world/framework-triggers.ts` にあるだけで、実 DB に在るべき実体としては
    // 宣言されたトリガと区別が無い —— 載せないと「DB にあって宣言に無い」で落ちる。
    triggers: [...spec.triggers, ...frameworkTriggerDecls(spec), ...ceiling.triggers, ...counterparts.triggers],
    functions: [
      ...withBody([...spec.functions, ...frameworkFunctionDecls(spec), ...ceiling.functions, ...counterparts.functions], false),
      ...withBody(composites, true),
    ],
  };
}
