/**
 * test_cases の 1 件の「実現の場所」(`implementation` か、仕組みの台帳だけが書ける `generated_role`)の読み口。
 *
 * `parse-test-case.ts` から分けた。`implementation` の `{パス}::{テスト名}` の分解(`splitImplementation`)も、ここが正である。
 */

import type { TestImplRef } from '../testcase/types.js';
import type { SpecReporter } from './parse-common.js';
import type { YamlReader } from './yaml-reader.js';

/** 仕組みの台帳の行だけが足して書ける鍵(行が、実装の木に生成されるテストで実現されることの宣言。guarantee-spec-writing.md §generated_role)。 */
export const GENERATED_ROLE_KEY = 'generated_role';

/** `parseTestCases` の読み方(既定は、どの仕様種も同じ閉じた鍵の集合)。 */
export interface ParseTestCasesOptions {
  /** 仕組みの台帳だけが true にする。`generated_role` を書ける(その行は `implementation` を持たず、どちらか 1 つだけを書く)。 */
  readonly allowGeneratedRole?: boolean;
}

const IMPL_SUGGESTION =
  'implementation を "{リポジトリルートからのテストファイルパス}::{テスト名}" 形式で書く' +
  '(例: app/src/operation/__tests__/entry/submit.test.ts::下書きから提出できる)';

/**
 * `implementation` を `{パス}::{テスト名}` に分解する。形式違反なら null。
 *
 * 区切りは最初の `::` とする(テスト名側に `::` を含められるようにするため)。
 *
 * @param raw implementation の生文字列
 * @returns 分解結果。区切りが無い・どちらかが空なら null
 */
export function splitImplementation(raw: string): TestImplRef | null {
  const sep = raw.indexOf('::');
  if (sep < 0) return null;
  const file = raw.slice(0, sep).trim();
  const testName = raw.slice(sep + 2).trim();
  if (file === '' || testName === '') return null;
  // `.spec.mts` は app/e2e/ の Playwright スモーク(2026-09-04 拡張。screen_spec だけが指す想定だが、
  // 形式検査はここ 1 箇所で仕様種をまたいで共有しているため、他の仕様種から書いてもここでは弾かない
  // — 実在確認(A6/S8 の 3 段突合)がその参照を機械的に締める)。
  if (!file.endsWith('.test.ts') && !file.endsWith('.test.tsx') && !file.endsWith('.spec.mts')) return null;
  return { raw, file: file.split('\\').join('/'), testName };
}

const GENERATED_ROLE_SUGGESTION =
  'generated_role に置き場の配置の役割の名前(`lint-wiring-test` など。キーを持たない生成テストの役割)を書く(guarantee-spec-writing.md §generated_role)';

/**
 * 行の実現の場所を読む: `implementation`(`{パス}::{テスト名}`)か、仕組みの台帳だけが書ける `generated_role` のどちらか 1 つ。
 *
 * `generated_role` の行は実装の参照を持たないので、`implementation` は役割の名前を `raw` に載せた空の参照にする(読む側は先に `generatedRole` で分ける)。
 * 役割が実在するか・テストを出す役割かは配置の語彙を持つ検証器(Z3)が見る。ここでは形(空でない文字列・どちらか 1 つ)だけを見る。
 */
export function parseRealization(
  reader: YamlReader,
  index: number,
  id: string | null,
  reporter: SpecReporter,
  options: ParseTestCasesOptions,
): { readonly implementation: TestImplRef | null; readonly generatedRole: string | null } {
  if (options.allowGeneratedRole !== true || !reader.has(GENERATED_ROLE_KEY)) {
    if (options.allowGeneratedRole === true && !reader.has('implementation')) {
      reporter.error(
        `${pointer(index, id)}.implementation`,
        `${id ?? `test_cases[${index}]`} は implementation か generated_role のどちらかを書く必要があります`,
        `${IMPL_SUGGESTION}。実装の木に生成されるテストが実現する行なら、implementation の代わりに generated_role を書く`,
      );
      return { implementation: null, generatedRole: null };
    }
    return { implementation: parseImplementation(reader, index, id, reporter), generatedRole: null };
  }
  if (reader.has('implementation')) {
    reporter.error(
      `${pointer(index, id)}.generated_role`,
      `${id ?? `test_cases[${index}]`} が implementation と generated_role の両方を書いています(実現の場所が 2 つになります)`,
      'どちらか 1 つにする。生成されるテストが実現するなら generated_role だけ・仕組みの根のテストが実現するなら implementation だけ',
    );
    return { implementation: null, generatedRole: null };
  }
  const role = reader.requiredString(GENERATED_ROLE_KEY, GENERATED_ROLE_SUGGESTION);
  if (role === null) return { implementation: null, generatedRole: null };
  if (role.trim() === '') {
    reporter.error(`${pointer(index, id)}.generated_role`, `${id ?? `test_cases[${index}]`} の generated_role が空です`, GENERATED_ROLE_SUGGESTION);
    return { implementation: null, generatedRole: null };
  }
  return { implementation: { raw: `${GENERATED_ROLE_KEY}: ${role}`, file: '', testName: '' }, generatedRole: role };
}

/** implementation を読み、`{パス}::{テスト名}` に分解する。 */
function parseImplementation(
  reader: YamlReader,
  index: number,
  id: string | null,
  reporter: SpecReporter,
): TestImplRef | null {
  const raw = reader.requiredString('implementation', IMPL_SUGGESTION);
  if (raw === null) return null;
  const ref = splitImplementation(raw);
  if (ref !== null) return ref;
  reporter.error(
    `${pointer(index, id)}.implementation`,
    'implementation が "{テストファイルパス}::{テスト名}" の形式ではありません',
    IMPL_SUGGESTION,
    { value: raw },
  );
  return null;
}


/** テストケースの YAML パス。id が読めていれば人間が探しやすい id 形式にする。 */
function pointer(index: number, id: string | null): string {
  return id === null || id === '' ? `test_cases[${index}]` : `test_cases.${id}`;
}
