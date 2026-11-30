/**
 * 権限の migration(`{14 桁}_grants.sql`)のうち、**公開面の閉世界の節**の字面。
 *
 * ## なぜ要るのか
 *
 * 隠し列の保護(`fields_hidden`)は公開スキーマのビューにしか無い(ビューは `security_invoker` なので、一般利用者は基表全体を `select` できる)。
 * データ API が公開スキーマ以外を出していたり、表のデータを別の API で出す拡張が入っていたりすると、その口は列のマスクを素通りする。
 * 管理画面の設定は DB の外にあって仕様から見えないので、**DB に設定を持たせて**公開スキーマの 1 つだけに閉じる。
 *
 * ## 出す文(この順)
 *
 *   1. 別の API の拡張を外す(`drop extension if exists`。`cascade` なし: 拡張に依る物があれば、閉世界の違反として止まる)。
 *   2. データ API の接続ロールの設定を公開スキーマ 1 つにする(`alter role … set …`)。DB の設定は管理画面と設定ファイルより優先される。
 *   3. 接続ロールの**この DB だけの設定の行**を消す(`databaseSpecificReset`。ロール全体の設定より優先される行が残っていると、2 が効かない)。
 *   4. API に設定とスキーマのキャッシュを読み直させる(設定だけ読み直すと、新しく出るスキーマの物が答えない)。
 *
 * ## 例外の処理を置かない(`do` ブロックの中も)
 *
 * 接続ロールが無い・流す役が設定を書き換えられないときは migration が止まる(止まらずに緑で通る道を作らない)。存在ガードも持たない:
 * 表の権限が既に同じロール群(一般利用者のロール)の存在を前提にしており、プラットフォームの設定が「このロールが無い DB がある」と
 * 言う事実は無い。拡張は `if exists` なので、入っていなければ何もしない。
 *
 * 純関数であり throw しない。**後段の綴り(ロール名・設定名・拡張・読み直しの文)は 1 語も持たない**(設定から引く)。
 */

import { EXPOSURE_WORDS } from '../messages/messages-exposure.js';
import type { PlatformProfile } from '../model/product/platform-profile.js';
import { sqlLiteral } from './guard-to-sql.js';

/**
 * 接続ロールの**この DB だけの設定の行**を消す文(`do` ブロック 1 本)。
 *
 * API は、接続ロール全体の設定より**ロールとこの DB の組の設定**を優先して読む。後者はロール全体の設定の文では変わらず、ロールの一覧
 * (`pg_roles`)にも出ないので、管理画面や手作業で入っていると、閉じたはずの一覧を静かに上書きする。名前は実行時に DB の名前から引く
 * (`current_database()`。migration は DB の名前を知らない)。行が無ければ何もしない。
 * 例外の処理も存在ガードも置かない: 権限が足りない・ロールが無いときは、migration が止まる。
 */
function databaseSpecificReset(apiRole: string, schemasSetting: string): string {
  const format = sqlLiteral('alter role %I in database %I reset %s');
  return `do $$ begin execute format(${format}, ${sqlLiteral(apiRole)}, current_database(), ${sqlLiteral(schemasSetting)}); end $$;`;
}

/**
 * 公開面の閉世界の節(公開面を API として外へ出す能力が無い構成では何も出さない)。
 *
 * @param profile プラットフォームの設定
 * @returns SQL の行(先頭に空行を含む。無ければ空)
 */
export function exposureSection(profile: PlatformProfile): readonly string[] {
  const exposure = profile.surfaceExposure;
  if (exposure.kind !== 'sql-is-api') return [];
  return [
    '',
    ...EXPOSURE_WORDS.section.map((line) => `-- ${line}`),
    ...exposure.otherApiExtensions.map((extension) => `drop extension if exists ${extension};`),
    `alter role ${exposure.apiRole} set ${exposure.schemasSetting} = ${sqlLiteral(profile.exposedSchema)};`,
    databaseSpecificReset(exposure.apiRole, exposure.schemasSetting),
    ...exposure.reloadStatements.map((statement) => `${statement};`),
  ];
}
