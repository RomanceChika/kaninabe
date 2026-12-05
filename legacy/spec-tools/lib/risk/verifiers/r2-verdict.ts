/**
 * R2 の**内部実行の書き込みの判定**(入口ごと。ADR-0024 D4)と、その指摘の文。
 *
 * 経路ごとに、内部実行の操作を起こす宣言(`OperationEntry`)を全部引き、判定は 3 つに分ける。
 *
 *   - `traced`   : 入口が 1 つ以上あり、どれも追える
 *   - `untraced` : 追えない入口が 1 つでもある(追える入口が別にあっても、追えない入口から役を立てられる)
 *   - `none`     : 入口の宣言が 1 つも無い
 *
 * 編集の経路(`writes` / `edit_computes`)にはそれ自身の入口が無い。同じ欄を同じ書き手が書く遷移のうち、追える入口を
 * 1 つでも持つものがあれば借りて `traced`、無ければ `none`(借りる先の追えない入口は、その遷移自身が名指される)。
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import { makeFinding, type Finding } from '../../kernel/finding.js';
import type { Ground } from './r2-grounds.js';
import { VERIFIER_ID } from './r2-id.js';
import type { WriteSite } from './r2-sites.js';
import { createEntries, eventEntries, type OperationEntry, type TraceCatalogs } from './r2-trace.js';


/** 遷移の経路(内部実行の追跡がイベントの入口を見るもの)。 */
export const EVENT_PATHS: ReadonlySet<WriteSite['path']> = new Set(['transition', 'transition_input', 'records_actor']);

/** 作成の経路(追える入口は受信の記録の表だけ)。 */
export const CREATE_PATHS: ReadonlySet<WriteSite['path']> = new Set(['create_input', 'create_initial', 'create_system', 'create_owner']);

/** 内部実行の書き込みの判定。 */
export type SystemVerdict =
  | { readonly kind: 'traced'; readonly borrowed: boolean }
  | { readonly kind: 'untraced'; readonly entries: readonly OperationEntry[] }
  | { readonly kind: 'none' };

/** 根拠の欄の名前(メッセージ用)。 */
export function groundText(ground: Ground): string {
  const place = `${ground.entity}.${ground.field}`;
  if (ground.kind === 'claim') return `役 ${ground.role ?? ''} の根拠の欄 ${place}(claim)`;
  if (ground.kind === 'binding') return `役 ${ground.role ?? ''} の根拠の欄 ${place}(binding)`;
  return `実行者の属性 ${place}(actor.${ground.field} の欄)`;
}

/** 規則の場所の名前(メッセージ用)。 */
export function placeText(site: WriteSite): string {
  return site.holder.kind === 'event' ? `${site.holder.label}(by: ${site.writer})` : site.holder.label;
}

/** 入口の一覧から判定を作る。 */
function verdictOf(entries: readonly OperationEntry[]): SystemVerdict {
  if (entries.length === 0) return { kind: 'none' };
  const untraced = entries.filter((entry) => !entry.traced);
  return untraced.length > 0 ? { kind: 'untraced', entries: untraced } : { kind: 'traced', borrowed: false };
}

/**
 * 内部実行の書き込みの判定。
 *
 * @param catalogs 追跡の材料
 * @param site 書き込みの経路
 * @param all 同じ根拠の欄の経路の全部
 */
export function systemVerdict(catalogs: TraceCatalogs, site: WriteSite, all: readonly WriteSite[]): SystemVerdict {
  if (EVENT_PATHS.has(site.path)) return verdictOf(eventEntries(catalogs, site.event ?? ''));
  if (site.path === 'writes' || site.path === 'edit_computes') {
    const lends = all.some((other) => other !== site && EVENT_PATHS.has(other.path) && other.ground === site.ground && other.writer === site.writer && eventEntries(catalogs, other.event ?? '').some((entry) => entry.traced));
    return lends ? { kind: 'traced', borrowed: true } : { kind: 'none' };
  }
  return verdictOf(createEntries(catalogs, site.creator ?? site.ground.entity));
}

/** 入口の宣言が 1 つも無い内部実行の書き込みの指摘。 */
export function systemFinding(site: WriteSite): Finding {
  return makeFinding(VERIFIER_ID, {
    message:
      `${placeText(site)} は、内部実行が${groundText(site.ground)}を書く形ですが、誰の指示で書くのかが仕様から追えません` +
      '(内部実行のロールは呼び手を問わないので、入口の宣言が無ければ仕組みのどこからでもこの欄を書けます)',
    location: site.holder.location,
    suggestion:
      (CREATE_PATHS.has(site.path)
        ? '入口を宣言する —— サインインの決定表の runs(作る行の集約が主語の集約なら、主語の軸が absent の行に主語以外の軸の条件を足して書く)・' +
          '受信 Webhook の event_id_table(その表がこの行を作る記録の表であること)のどちらか。'
        : '入口を宣言する —— サインインの決定表の runs(主語以外の軸の条件つき)・受信 Webhook の emits・' +
          '発火時刻の供給元(due_from)つきの走査のどれか。') +
      '入口が無いなら by から内部実行のロールを外す(内部実行の書き込みに受け入れの口は無い)' +
      (site.path === 'writes'
        ? '。遷移だけが書く列の印として by: system の行を置いているなら、access_spec の transition_writes へ移す(編集の経路を作らない宣言)'
        : ''),
    counterexample: { field: `${site.ground.entity}.${site.ground.field}`, kind: site.ground.kind, path: site.path },
  });
}

/** 追えない入口がある内部実行の書き込みの指摘(経路ごとに 1 件で、追えない入口を全部並べる)。 */
export function untracedEntryFinding(site: WriteSite, entries: readonly OperationEntry[]): Finding {
  return makeFinding(VERIFIER_ID, {
    message:
      `${placeText(site)} は、内部実行が${groundText(site.ground)}を書く形ですが、入口のうち ${entries.map((entry) => entry.label).join('・')} が追えません` +
      '(入口は 1 つずつ判定します。追える入口が別にあっても、追えない入口から役を立てられます)',
    location: site.holder.location,
    suggestion: `${entries.map((entry) => entry.fix).join('。')}。入口が無いなら by から内部実行のロールを外す(内部実行の書き込みに受け入れの口は無い)`,
    counterexample: {
      field: `${site.ground.entity}.${site.ground.field}`,
      kind: site.ground.kind,
      path: site.path,
      untraced: entries.map((entry) => `${entry.kind}:${entry.id}`).join(', '),
    },
  });
}
