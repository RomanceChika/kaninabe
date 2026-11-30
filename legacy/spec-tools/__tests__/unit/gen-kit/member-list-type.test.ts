/**
 * gen-kit の「メンバーを一覧から作る型の宣言」(`interfaceLines` / `objectTypeLines`)のユニットテスト。
 *
 * 一覧が空になりうる宣言を `interface X {` … `}` と手で組むと、空の製品で `interface X {\n}` が出て、製品の lint
 * (`@typescript-eslint/no-empty-object-type`)が落ちる。道具は、**一覧が空でなければ従来の字面を 1 byte も変えず**、
 * 空なら lint を通る `Record<never, never>` の別名を出す。ここでは字面・空の形・lint・型検査(`keyof` の使い手)を固定する。
 */

import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { interfaceLines, objectTypeLines } from '../../../lib/gen-kit/member-list-type.js';
import { emptyObjectTypesIn } from '../../helpers/empty-object-types.js';

describe('interfaceLines', () => {
  it('メンバーがあれば従来の interface の字面のまま(export の有無も指定どおり)', () => {
    expect(interfaceLines('SendLimitWords', ["  readonly a: 'x' | 'y';", '  readonly b: never;'])).toEqual([
      'export interface SendLimitWords {',
      "  readonly a: 'x' | 'y';",
      '  readonly b: never;',
      '}',
    ]);
    expect(interfaceLines('Inputs', ['  readonly a: string;'], { exported: false })).toEqual(['interface Inputs {', '  readonly a: string;', '}']);
  });

  it('メンバーが空なら空の interface を出さず、lint を通る Record<never, never> の別名にする', () => {
    expect(interfaceLines('SendLimitWords', [])).toEqual(['export type SendLimitWords = Record<never, never>;']);
    expect(interfaceLines('Inputs', [], { exported: false })).toEqual(['type Inputs = Record<never, never>;']);
  });
});

describe('objectTypeLines', () => {
  it('メンバーがあれば従来の型の別名の字面のまま', () => {
    expect(objectTypeLines('SessionProfile', ['  readonly display_name: string;'])).toEqual([
      'export type SessionProfile = {',
      '  readonly display_name: string;',
      '};',
    ]);
    expect(objectTypeLines('Local', ['  readonly a: number;'], { exported: false })).toEqual(['type Local = {', '  readonly a: number;', '};']);
  });

  it('メンバーが空なら Record<never, never> の別名(interface の空の形と同じ出し方)', () => {
    expect(objectTypeLines('SessionProfile', [])).toEqual(['export type SessionProfile = Record<never, never>;']);
    expect(objectTypeLines('Local', [], { exported: false })).toEqual(['type Local = Record<never, never>;']);
  });
});

describe('空の形は lint と型検査を通り、keyof を使う側の式も通る', () => {
  const empty = [...interfaceLines('Words', []), ...objectTypeLines('Profile', [])].join('\n');
  const users = [
    // 送信の上限の期待の表と、セッションの欄の一覧が使う式(鍵の型を keyof で取る)
    'export const table: Readonly<Record<keyof Words, { readonly event: string }>> = {};',
    'export const fields = [] as const satisfies readonly (keyof Profile)[];',
    // 実行時パッケージが「名前で 1 つ引ける」形で受ける(添字シグネチャ。型の別名にだけ暗黙に与えられる)
    'interface Claims { readonly [key: string]: string | number | boolean | undefined }',
    'declare function accept(claims: Claims): void;',
    'declare const profile: Profile;',
    'accept(profile);',
  ].join('\n');

  /** 1 ファイルだけの型検査(標準ライブラリは TypeScript 同梱のもの。`@types` は読まない)。 */
  function diagnostics(source: string): readonly string[] {
    const options: ts.CompilerOptions = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, types: [] };
    const host = ts.createCompilerHost(options);
    const original = host.getSourceFile.bind(host);
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === 'probe.ts' ? ts.createSourceFile(name, source, languageVersion) : original(name, languageVersion, ...rest);
    const program = ts.createProgram(['probe.ts'], options, host);
    return ts.getPreEmitDiagnostics(program).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
  }

  it('空の形は no-empty-object-type に触れない(従来の空の形は触れる = 走査が効いている対照)', () => {
    expect(emptyObjectTypesIn('probe.ts', empty)).toEqual([]);
    expect(emptyObjectTypesIn('probe.ts', 'export interface Words {\n}\nexport type Profile = {\n};')).toHaveLength(2);
  });

  it('空の形を使う側の式が型検査を通る(Record<keyof X, …> は空の表になり、空の一覧は keyof X の配列として通る)', () => {
    expect(diagnostics(`${empty}\n${users}`)).toEqual([]);
  });
});
