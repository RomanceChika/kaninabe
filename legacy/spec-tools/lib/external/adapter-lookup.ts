/** 宣言した port から実装の単位を 1 つに決める(読み取りは adapter-methods.ts。X1 / X6 が共有する)。 */

import type { AdapterShape, UnitLookup } from './adapter-methods.js';

/**
 * 宣言した port を実装する単位。**メソッドはこの単位の本体だけから読む**。
 *
 * @param shape アダプタの読み取り結果
 * @param port port の名前(`port` / `reconcile_port`)
 * @returns 単位が 1 つに決まれば `unit`。export した単位が 2 つ以上・ファクトリの戻りが 1 つに決まらない形は `ambiguity` に理由。実装が無ければ両方 null
 */
export function unitFor(shape: AdapterShape, port: string): UnitLookup {
  const matches = shape.units.filter((unit) => unit.ports.has(port));
  const [only] = matches;
  if (only === undefined) return { unit: null, ambiguity: null };
  if (matches.length > 1) return { unit: null, ambiguity: `export した実装が ${matches.length} つあります(${port} を実装する単位が 1 つに決まらない)` };
  if (only.ambiguousReturn) return { unit: null, ambiguity: `${port} を実装するファクトリの戻りがオブジェクトリテラル 1 つに決まりません(分岐が複数・変数や条件式の戻りが混ざる。第 1 部は返すオブジェクトリテラル 1 つだけ。クラスで実装するなら export したクラスを単位にする)` };
  return { unit: only, ambiguity: null };
}

