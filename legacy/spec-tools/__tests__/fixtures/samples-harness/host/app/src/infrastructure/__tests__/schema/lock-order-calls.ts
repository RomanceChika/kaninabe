/**
 * 掴む順の走査(`lock-order.ts`)が差し込む呼び出しの**引数を、呼ばれる側の引数の名前に結ぶ**読み(純関数。この読みの持ち主はこのモジュール。
 * 点検 fix26 8 回目 D26h-6・調整役の決め 11-11 06:02Z (a))。
 *
 * 結ぶのは、呼ばれる側の掴みが**まだ無い行**を名指すと言える 2 形の引数だけである:
 * - 引数が `gen_random_uuid()` **そのもの**(新しく作る id。既存の行は 1 行も無い)
 * - 引数が `{変数}.id` で、その変数が**生成された作成の RPC を新しく作る id で呼んだ返り値**(`select * into {変数} from api.{作成の RPC}(p_id =>
 *   gen_random_uuid(), …)`。作成の RPC かは宣言と生成器の事実 = catalog の `createRpcs` で照らす。字面では決めない)で、その後に書き換えていない
 *   (この取引が入れた行はほかの取引から見えず掴めない)。呼び手の本文の `insert … returning * into {変数}` の変数は結ばない(実在の結びが 0 件で、
 *   upsert の returning は既存の行を返しうる。断る側に倒す。点検 fix26 9 回目 D26i-3)
 *
 * それ以外の式(別の関数・別の変数・読めない式・式の組み合わせ)は結ばない(呼ばれる側の掴みは今までどおり数える)。
 */

import 'server-only';
import { splitTopLevel } from './lock-order-sql';
import { calledQualified, readableBody } from './rpc-body-writes';

/** 新しく作る id の式(これ以外の字面は結ばない)。 */
const FRESH_ID = 'gen_random_uuid()';

/** `{変数}.id`。 */
const VARIABLE_ID = /^([a-z_][a-z0-9_]*)\.id$/;

/**
 * 呼ばれる側の定義の頭の引数の名前(並びの順)。
 *
 * @param definition - 呼ばれる側の定義(`create or replace function {スキーマ}.{名前}(…)`)
 * @returns 引数の名前の並び(読めなければ空)
 */
export function parameterNames(definition: string): readonly string[] {
  const head = /\bfunction\s+[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\s*\(/i.exec(definition);
  if (head === null) return [];
  const inner = balanced(definition, head.index + head[0].length);
  if (inner === null) return [];
  return splitTopLevel(inner).map((part) => /^\s*(?:in\s+)?([a-z_][a-z0-9_]*)\s/i.exec(part)?.[1]?.toLowerCase() ?? '');
}

/**
 * 文の中の呼び出しの引数のうち、まだ無い行を名指すと言える引数を、呼ばれる側の引数の名前で返す。
 *
 * @param statement - 呼び出しを含む文(小文字・コメントを落としたもの)
 * @param qualified - 呼ばれる側の `{スキーマ}.{名前}`
 * @param definition - 呼ばれる側の定義
 * @param inserted - 生成された作成の RPC の返り値を受けた変数(その後に書き換えたものは除いてある)
 * @returns 結んだ引数の名前
 */
export function freshParameters(statement: string, qualified: string, definition: string, inserted: ReadonlySet<string>): ReadonlySet<string> {
  const fresh = new Set<string>();
  for (const [name, value] of boundArguments(statement, qualified, definition)) {
    const variable = VARIABLE_ID.exec(value)?.[1];
    if (value === FRESH_ID || (variable !== undefined && inserted.has(variable))) fresh.add(name);
  }
  return fresh;
}

/**
 * 文の中の呼び出しの引数を、呼ばれる側の引数の名前 → 渡した式の字面(前後の空白を落とす)にする(名前つき・位置の両方)。
 *
 * @param statement - 呼び出しを含む文
 * @param qualified - 呼ばれる側の `{スキーマ}.{名前}`
 * @param definition - 呼ばれる側の定義
 * @returns 引数の名前 → 式(読めなければ空)
 */
export function boundArguments(statement: string, qualified: string, definition: string): ReadonlyMap<string, string> {
  const call = new RegExp(String.raw`(?<!\bfunction\s+)\b${qualified.replace('.', String.raw`\.`)}\s*\(`).exec(statement);
  const inner = call === null ? null : balanced(statement, call.index + call[0].length);
  if (inner === null || inner.trim() === '') return new Map();
  const names = parameterNames(definition);
  const bound = new Map<string, string>();
  for (const [index, argument] of splitTopLevel(inner).entries()) {
    const named = /^\s*([a-z_][a-z0-9_]*)\s*=>\s*([\s\S]*)$/.exec(argument);
    const name = named === null ? names[index] : named[1];
    if (name !== undefined && name !== '') bound.set(name, (named === null ? argument : (named[2] ?? '')).trim());
  }
  return bound;
}

/**
 * 文が変数を書き換えるか(`into {変数}` / `{変数} :=`)。
 *
 * @param statement - 文
 * @param variable - 変数
 * @returns 書き換えるなら true
 */
export function reassigns(statement: string, variable: string): boolean {
  return new RegExp(String.raw`\binto\s+${variable}\b|(?:^|[;\s])${variable}\s*:=`).test(statement);
}

/** 開き括弧の直後から、対になる閉じ括弧の手前までの字面(文字列の中は数えない)。対にならなければ null。 */
function balanced(text: string, start: number): string | null {
  let depth = 1;
  let quoted = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (char === "'") quoted = !quoted;
    else if (!quoted && char === '(') depth += 1;
    else if (!quoted && char === ')') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index);
    }
  }
  return null;
}

/**
 * 掴み・書き込みの行が、まだ無い行を名指す引数の id で名指されるか(`id={引数}` の等式)。
 *
 * @param fresh - 結んだ引数の名前(呼び出しの中でなければ undefined)
 * @param needs - 掴みの行の等式
 * @returns 名指されるなら true
 */
export function namesFreshRow(fresh: ReadonlySet<string> | undefined, needs: readonly string[]): boolean {
  return fresh !== undefined && [...fresh].some((name) => needs.includes(`id=${name}`));
}

/**
 * 文が呼ぶ、差し込みの表の関数(呼び出しの見つけ方は rpc-body-writes.ts の calledQualified)と、結んだ引数。
 *
 * @param statement - 文(小文字・コメントを落としたもの)
 * @param callees - 差し込みの表(`{スキーマ}.{名前}` → 定義)
 * @param inserted - 生成された作成の RPC の返り値を受けた変数
 * @returns 呼ばれる側の名前・定義・結んだ引数(差し込みの表の順)
 */
export function calledBodies(statement: string, callees: ReadonlyMap<string, string> | undefined, inserted: ReadonlySet<string>): readonly { readonly name: string; readonly body: string; readonly fresh: ReadonlySet<string> }[] {
  if (callees === undefined || callees.size === 0) return [];
  const called = new Set(calledQualified(readableBody(statement)));
  return [...callees].filter(([qualified]) => called.has(qualified)).map(([qualified, body]) => ({ name: qualified.slice(qualified.indexOf('.') + 1), body, fresh: freshParameters(statement, qualified, body, inserted) }));
}

/**
 * 文が、生成された作成の RPC を呼んだ返り値を受ける変数(`select * into {変数} from {RPC}(…)`)で、返り値がその作成の行だと言えるもの。言えるのは
 * 新しく作る id(`p_id => gen_random_uuid()`)で呼んだときと、呼び手が**冪等キーの再送を手順の呼び出しより前に打ち切る複合の RPC** で、その冪等キー
 * (`p_id => p_id`)で呼んだとき(再送なら呼び手が打ち切りで返り、後の手順を呼ばない。打ち切るかは生成器の事実 = 保存点の計画の idFrom で照らす。
 * 決め 07:25Z (x))。手書きの RPC・作成以外の RPC・id を新しく作らない呼び出し・返り値を加工する形(`select {式} into …`)は null。
 *
 * @param statement - 文
 * @param callees - 差し込みの表
 * @param creates - 生成された作成の RPC(宣言と生成器の事実)
 * @param inserted - 入れた行の変数(引数の結びに使う)
 * @param idempotentCaller - 呼び手が冪等キーの再送を手順の呼び出しより前に打ち切る複合の RPC の本文の直か
 * @returns 変数名か null
 */
export function createdRowVariable(statement: string, callees: ReadonlyMap<string, string> | undefined, creates: ReadonlySet<string> | undefined, inserted: ReadonlySet<string>, idempotentCaller = false): string | null {
  const found = /^\s*select\s+\*\s+into\s+([a-z_][a-z0-9_]*)\s+from\s+([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\s*\(/.exec(statement.replace(/^[\s\S]*?\b(?=select\s+\*\s+into\b)/, ''));
  const [, variable, qualified] = found ?? [];
  if (variable === undefined || qualified === undefined || creates?.has(qualified) !== true) return null;
  const definition = callees?.get(qualified);
  if (definition === undefined) return null;
  const key = boundArguments(statement, qualified, definition).get('p_id');
  return freshParameters(statement, qualified, definition, inserted).has('p_id') || (idempotentCaller && key === 'p_id') ? variable : null;
}

