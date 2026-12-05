/**
 * X9 が、使えない入力のために**見ていないこと**の記録(X1・X5 と同じ形。実行ログが 1 行ずつ報告する)。
 */

import { unusableOf, type InputGapNote } from '../../kernel/input-state.js';
import { isUserSync } from '../../model/external/types.js';
import type { UserSyncInput } from './x9-ctx.js';

/**
 * action_spec・job_spec・テーブル仕様が使えないために判定を出さなかった対象(user_sync の行の id)を名指す。
 * 入力がすべて使える・user_sync の行が無ければ空。未選択の job_spec は「job は無い」という事実なので載せない。
 *
 * @param input X9 の入力
 */
export function userSyncGaps(input: UserSyncInput): readonly InputGapNote[] {
  const subjects = input.catalog.integrations.filter(isUserSync).map((row) => row.id);
  if (subjects.length === 0) return [];
  const notes: InputGapNote[] = [];
  if (input.actions === null) {
    notes.push({
      gap: input.actionsUnusable ?? { input: 'action_spec', state: 'blocked', reason: 'not-loaded' },
      consequence: '予約を作る action_spec の owner / input(owner_field・結果の欄・期限の列を渡せないこと)と、行を指す作成の action_spec の有無は見ていません',
      subjects,
    });
  }
  const jobs = unusableOf(input.jobs, 'job_spec');
  if (jobs !== null && jobs.state === 'blocked') {
    notes.push({ gap: jobs, consequence: '掃除の 2 本の job(実在・fires・due_from・cron)は見ていません', subjects });
  }
  // 未選択も名指す: テーブル仕様を採っていないと (i)(予約の表が ddl_migration を持つか)は黙って空振りする
  const tables = unusableOf(input.dataTables, 'data_tables');
  if (tables !== null) {
    notes.push({ gap: tables, consequence: '予約の表が ddl_migration を持つか(pending の期限の check 制約を生成できるか)は見ていません', subjects });
  }
  return notes;
}
