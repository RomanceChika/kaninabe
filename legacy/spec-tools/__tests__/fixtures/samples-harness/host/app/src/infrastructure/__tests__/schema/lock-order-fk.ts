/**
 * 掴む順の走査(`lock-order.ts`)が数える**更新の外部キーの確かめの掴み**(純関数。この読みの持ち主はこのモジュール。点検 fix26 7 回目の後の決め・
 * 8 回目 D26h-3 / D26h-4 で「先に書いた」の数え方を直した —— 何を書いたと数えるかは呼び手の `Sink.written` が持つ)。
 */

import 'server-only';
import type { LockCatalog } from './lock-order-catalog';
import type { Touch } from './lock-order-types';

/**
 * 更新の**外部キーの確かめ**が掴む親の行(`for key share`。点検 fix26 7 回目の後の決め: 並べ替えの RPC が同じ行を 2 回書き、2 回目の確かめが
 * 枠の行を key share で待って 40P01 になった)。PostgreSQL は更新の確かめを、参照の列を書き換えたとき、または**同じ取引が先に書いた行**を
 * 書き直すときに実行する(参照の列が変わらなくても)。前者は代入の列から(代入を読めなければ = null は、どの列も書くと読んで全部の外部キーを
 * 数える)、後者は同じ取引がその表を前に入れた・書き換えたか(`Sink.written`。本文・トリガ・連鎖・呼び出しの枠をまたぐ。消しただけの表は数えない)
 * で読む(行の単位は言えないので、表を前に書いていれば全部の外部キーを数える —— 安全側)。upsert の衝突した行の更新も同じに数える(点検 fix26 8 回目 D26h-3 / D26h-4)。掴みは本文の直の共有として数え(key share は排他とだけ衝突する。順の判定は同じ)、
 * 先掴みの段で親の表を共有以上で掴んでいれば掴み済み(本文の直の掴みと同じ表の単位。既知の O20-1)。作成(insert)の確かめは数えない
 * (親は作成の先掴みが読む側の共有で掴んでいる。lock-order-parity の「何を触ると数えるか」)。
 */
export function foreignKeyChecks(
  table: string,
  assigned: readonly string[] | null,
  again: boolean,
  context: { readonly catalog: LockCatalog; readonly touches: Touch[]; readonly text: string; readonly origin: number; readonly needs: readonly string[]; readonly inserted: ReadonlyMap<string, ReadonlySet<string>>; readonly scope: string },
): void {
  for (const key of context.catalog.foreignKeys ?? []) {
    if (key.child !== table) continue;
    // 書き直す行の参照の列が、この取引が入れた親の行の id と等しいと言えるなら、その親はほかの取引から見えず掴めないので待ちにならない(数えない)。
    // 値は同じ名前の空間(呼び出しの道)で入れたものだけを等しいと読み、参照の列を書き換える更新(set 親 = 別)は確かめが別の親を掴むので飛ばさない(D26i-3)。
    const [column] = key.columns;
    const parent = key.columns.length === 1 ? context.needs.find((need) => need.startsWith(`${column ?? ''}=`))?.slice((column ?? '').length + 1) : undefined;
    const rewrites = assigned === null || (column !== undefined && assigned.includes(column));
    if (parent !== undefined && !rewrites && context.inserted.get(key.parent)?.has(`${context.scope}\u0000${parent}`) === true) continue;
    if (!again && !(assigned === null || key.columns.some((column) => assigned.includes(column)))) continue;
    context.touches.push({
      kind: 'row',
      table: key.parent,
      strength: 'share',
      preAcquired: false,
      via: '',
      cover: null,
      ordered: false,
      single: true,
      waits: true,
      needs: [],
      statement: `外部キーの確かめ ${table}.${key.columns.join(',')} → ${key.parent}(${context.text})`,
      origin: context.origin,
    });
  }
}
