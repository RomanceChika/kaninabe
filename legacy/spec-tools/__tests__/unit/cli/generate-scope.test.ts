/**
 * 本物の `generate`(`cli/generate-docs.ts`)が、実装の範囲(`product.md` の `implemented`)に従うことを別プロセスで見る。
 *
 *   - キーが無ければ、新しい行は何も出ず、木も 1 byte も変わらない(持ち主の id を全部列挙した木と、product.md と範囲の表(宣言の写し。`declared` だけが違う)以外が同じ)
 *   - `implemented: []` なら、`app/` には `roots.generated` の外の file が 1 本も出ない。要約の 1 行は種類と件数だけで、id を含まない。
 *     そのあとの `generate --check` も緑で、同じ行を出す
 *   - 範囲の外の持ち主の生成物がすでに木にあれば、`generate` も `generate --check` も exit 1 で名指し、その file は消さず・書き換えない
 *   - 出す生成物が前提にする持ち主が範囲の外なら、両方のモードで何も書かずに exit 1(生成が頼る辺。検査 ID C33)。印の契約の違反も同じ(木の全部の file の内容が前と同じ)
 *   - 範囲の外の file が木にある error は、出す file を書いた後に報告する(出す file は書かれ、範囲の外の file は 1 byte も変わらず、exit 1)
 *   - 取り残しの検出は、絞る前の全部の出力に対して行う(範囲の外の file を「どの仕様からも出ない」と誤って数えず、本物の取り残しは数える)
 *
 * 題材は中立な `library`(認証の関門・ジョブ・保証台帳・画面 6 枚)と、計算値の例の表を足した `expenses`。使い捨ての写しに対して実行する。
 * **子プロセスを起こす**ので重い組に載せる。
 */

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { PRODUCT_DECL_FILE } from '../../../lib/io/paths.js';
import { cleanupTemps, cliPath, copiedSample, declareToolWatchTest, editFile, filesOf, SLOW, temp } from '../../helpers/book-entry-fixture.js';
import { scopeOf } from '../../helpers/implemented-scope-eval.js';
import { runToolCli, TOOL_TREE } from '../../helpers/run-tool-cli.js';
import { JOBS_FILE, withSweepJob } from '../../helpers/sweep-job.js';

afterAll(cleanupTemps);

/** 実装の範囲の表(宣言の写しなので、宣言すると変わるのはこの file だけ)。 */
const SCOPE_TABLE = 'app/src/domain/generated/implemented-scope.ts';

/** 題材 library の持ち主の id(操作・画面・表・use case・カタログ。名前は要約の行に出てはならない側の例)。 */
const NAMES = ['hold-cancel-action', 'screen-item-list', 'table-items', 'usecase-borrow-self', 'guarantee-catalog', 'job-catalog', 'auth-flow'] as const;

/** 範囲の外の操作の生成物(入口)。`[]` では出ない。 */
const OUT_ENTRY = 'app/src/app/_actions/hold/cancel.ts';
/** ESLint の配線の見張りテスト(範囲に持ち主が 1 つでも入るときだけ出る)。 */
const LINT_WIRING_TEST = 'app/src/infrastructure/__tests__/generated/lint-wiring.unit.test.ts';

/** 範囲の外の持ち主(表 table-loans)の生成テスト。ハンドブックの本が写す木の状態には現れない(植えても `--check` の鮮度は動かない)。 */
const BOOK_BLIND_FILE = 'app/src/infrastructure/__tests__/generated/rls/loans.rls.test.ts';

/** 実装の範囲の宣言(`null` ならキーを書かない)。`uses` の最後の行の後ろに足す。 */
function declare(root: string, ids: readonly string[] | null): void {
  if (ids === null) return;
  const lines = ids.length === 0 ? 'implemented: []' : `implemented:\n${ids.map((id) => `  - ${id}`).join('\n')}`;
  editFile(root, PRODUCT_DECL_FILE, (text) => {
    const edited = text.replace(/(\nuses:\n(?:  - .*\n)+)/u, `$1${lines}\n`);
    if (edited === text) throw new Error('product.md の uses の一覧が見つかりません');
    return edited;
  });
}

/** 題材 library の写し(宣言つき)。 */
function tree(label: string, ids: readonly string[] | null): string {
  const root = declareToolWatchTest(copiedSample(label));
  declare(root, ids);
  return root;
}

/** 本物の generate(`--check` なら鮮度だけ)。 */
function generate(root: string, ...args: readonly string[]): ReturnType<typeof runToolCli> {
  return runToolCli(cliPath('generate-docs.ts'), TOOL_TREE, ['--root', root, ...args]);
}

/** 範囲の行(要約)。 */
const summaryLines = (text: string): string[] => text.split('\n').filter((line) => line.startsWith('生成の範囲:'));

/** 木の全部の file の内容(相対パス → sha256)。「何も書かない」を、file の一覧だけでなく中身まで見るために使う。 */
function snapshot(root: string): Map<string, string> {
  return new Map(filesOf(root).map((file) => [file, createHash('sha256').update(readFileSync(path.join(root, file))).digest('hex')]));
}

/** 実装の木のうち、生成物の根(`app/src/domain/generated`)の外の file。 */
const outsideGenerated = (root: string): string[] => filesOf(root).filter((file) => file.startsWith('app/') && !file.startsWith('app/src/domain/generated/'));

describe('implemented: [] の generate', () => {
  it(
    '実装の木に生成物の根の外の file を 1 本も出さず、要約の 1 行を種類と件数だけで出す。続く --check は緑で同じ行を出す',
    () => {
      const root = tree('scope-empty', []);

      const run = generate(root);

      expect(run.status, run.stderr).toBe(0);
      expect(outsideGenerated(root)).toEqual([]);
      expect(filesOf(root)).not.toContain(LINT_WIRING_TEST);
      expect(filesOf(root).some((file) => file.startsWith('app/src/domain/generated/'))).toBe(true);
      expect(filesOf(root).some((file) => file.startsWith('supabase/migrations/'))).toBe(true);
      const lines = summaryLines(run.stdout);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/^生成の範囲: 宣言 0 件。範囲の外: .*action \d+.*screen \d+.* \(出さなかった生成物 [1-9]\d* ファイル\)$/u);
      for (const name of NAMES) expect(`${run.stdout}${run.stderr}`).not.toContain(name);

      // 本は木の状態も写すので、最初の generate の後にもう 1 回通して落ち着かせてから(キー無しの題材でも同じ)、鮮度を見る
      expect(generate(root).status).toBe(0);
      const check = generate(root, '--check');

      expect(check.status, check.stderr).toBe(0);
      expect(summaryLines(check.stdout)).toEqual(lines);
    },
    SLOW,
  );

  it(
    '範囲に入れた持ち主の生成物だけが、実装の木に出る(その持ち主の入口・組み立ての根・生成テスト)',
    () => {
      const root = tree('scope-one', ['hold-cancel-action']);

      const run = generate(root);

      expect(run.status, run.stderr).toBe(0);
      const outside = outsideGenerated(root);
      expect(outside).toContain(OUT_ENTRY);
      expect(outside).toContain('app/src/composition/hold/cancel.ts');
      expect(filesOf(root)).toContain(LINT_WIRING_TEST);
      expect(outside.filter((file) => /\/(?:create|collect|prepare)\.ts$/u.test(file) && file.includes('/hold/'))).toEqual([]);
      expect(outside.some((file) => file.includes('/item/') || file.includes('/loan/'))).toBe(false);
      expect(summaryLines(run.stdout)).toHaveLength(1);
    },
    SLOW,
  );
});

describe('キーが無い generate', () => {
  it(
    '新しい行は出ず、持ち主の id を全部列挙した木と product.md 以外が同じ(キーが無ければ出力は変わらない)',
    () => {
      const plain = tree('scope-none', null);
      const plainRun = generate(plain);
      expect(plainRun.status, plainRun.stderr).toBe(0);
      expect(summaryLines(plainRun.stdout)).toEqual([]);
      expect(`${plainRun.stdout}${plainRun.stderr}`).not.toContain('範囲');

      const owners = ['hold-cancel-action', 'hold-collect-action', 'hold-create-action', 'hold-prepare-action', 'item-create-action', 'item-lend-action', 'item-report_lost-action', 'item-shelve-action', 'loan-check_out-action', 'loan-create-action', 'loan-report_overdue-action', 'loan-return_item-action', 'locker_tag-create-action', 'room_pass-create-action', 'screen-item-list', 'screen-item-detail', 'screen-mfa', 'screen-desk', 'screen-desk-holds', 'screen-my-library', 'usecase-borrow-self', 'usecase-hold-and-collect', 'table-branches', 'table-cards', 'table-holds', 'table-items', 'table-loans', 'table-locker_tags', 'table-patrons', 'table-room_passes', 'guarantee-catalog', 'job-catalog', 'config-catalog', 'external-catalog', 'auth-flow'];
      const probe = tree('scope-all', owners);
      const listedRun = generate(probe);
      expect(listedRun.status, listedRun.stderr).toBe(0);

      const withoutDecl = (root: string): Map<string, string> =>
        new Map(filesOf(root).filter((file) => file !== PRODUCT_DECL_FILE && file !== SCOPE_TABLE).map((file) => [file, readFileSync(path.join(root, file), 'utf-8')]));
      expect(withoutDecl(probe)).toEqual(withoutDecl(plain));
      // 範囲の表は宣言の写し: キーが無ければ全部が範囲の中。列挙した木では declared が true になり、範囲の中の表は列挙した表だけ
      // (上の一覧は仕組みの表 domain_events / jobs / resend_digests を含まないので、その 3 表は範囲の外。関数の集合は変わらない)
      const table = (root: string) => scopeOf(readFileSync(path.join(root, SCOPE_TABLE), 'utf-8'));
      expect(table(plain).declared).toBe(false);
      expect(table(plain).inScopeTables).toContain('domain_events');
      expect(table(probe).declared).toBe(true);
      expect(table(probe).inScopeTables).toEqual(['branches', 'cards', 'holds', 'items', 'loans', 'locker_tags', 'patrons', 'room_passes']);
      expect(Object.keys(table(probe).functions)).toEqual(Object.keys(table(plain).functions));
      // 行の差は要約の 1 行だけ
      const strip = (text: string): string => text.split('\n').filter((line) => !line.startsWith('生成の範囲:')).join('\n');
      expect(strip(listedRun.stdout)).toBe(plainRun.stdout);
    },
    SLOW,
  );
});

describe('範囲の外の生成物がすでに木にある', () => {
  /** `[]` を宣言した木に、範囲の外の持ち主(操作 hold-cancel-action)の入口を植える。 */
  function planted(label: string): { readonly root: string; readonly text: string } {
    const root = tree(label, []);
    const text = '// 手で置いた file(範囲の外の持ち主の生成物の場所)\n';
    mkdirSync(path.dirname(path.join(root, OUT_ENTRY)), { recursive: true });
    writeFileSync(path.join(root, OUT_ENTRY), text);
    return { root, text };
  }

  it.each([[[]], [['--check']]] as const)(
    '%j: exit 1 で、持ち主の種類と id・file・直し方を名指し、その file は消さず書き換えない',
    (args) => {
      const { root, text } = planted(`scope-present-${args.length}`);

      const run = generate(root, ...args);

      expect(run.status).toBe(1);
      expect(run.stderr).toContain(`範囲の外の action hold-cancel-action の生成物 ${OUT_ENTRY} が木にあります`);
      expect(run.stderr).toContain('範囲に入れるか、削除する');
      expect(existsSync(path.join(root, OUT_ENTRY))).toBe(true);
      expect(readFileSync(path.join(root, OUT_ENTRY), 'utf-8')).toBe(text);
      // 報告は出す file を書いた後: `generate` は範囲の中の生成物(生成物の根)を書き、`--check` は何も書かない
      expect(filesOf(root).some((file) => file.startsWith('app/src/domain/generated/'))).toBe(args.length === 0);
    },
    SLOW,
  );

  it(
    '--check だけが見る場合: 落ち着いた木に、本が読まない範囲の外の file を植えると exit 1(持ち主を名指す)。消せば exit 0(鮮度の赤が理由を隠さない)',
    () => {
      const root = tree('scope-present-isolated', []);
      // 本は木の状態も写すので、生成を 2 回通して落ち着かせる。そのうえで --check が緑なら、以降の赤は植えた file だけが理由
      for (let round = 0; round < 2; round++) expect(generate(root).status).toBe(0);
      expect(generate(root, '--check').status).toBe(0);
      const planted = path.join(root, BOOK_BLIND_FILE);
      mkdirSync(path.dirname(planted), { recursive: true });
      writeFileSync(planted, '// 手で置いた file\n');

      const red = generate(root, '--check');

      expect(red.status).toBe(1);
      expect(red.stderr).toContain(`範囲の外の table table-loans の生成物 ${BOOK_BLIND_FILE} が木にあります`);
      expect(red.stderr).not.toContain('鮮度エラー');
      rmSync(planted);
      expect(generate(root, '--check').status).toBe(0);
    },
    SLOW,
  );

  it(
    '同じ持ち主を範囲に入れれば緑(生成が file を書く)。キーが無ければ、同じ file は取り残しではなく普通に上書きされる',
    () => {
      const inScope = tree('scope-present-in', ['hold-cancel-action']);
      mkdirSync(path.dirname(path.join(inScope, OUT_ENTRY)), { recursive: true });
      writeFileSync(path.join(inScope, OUT_ENTRY), '// 古い\n');
      const first = generate(inScope);
      expect(first.status, first.stderr).toBe(0);
      expect(readFileSync(path.join(inScope, OUT_ENTRY), 'utf-8')).not.toContain('古い');

      const none = tree('scope-present-none', null);
      mkdirSync(path.dirname(path.join(none, OUT_ENTRY)), { recursive: true });
      writeFileSync(path.join(none, OUT_ENTRY), '// 古い\n');
      const second = generate(none);
      expect(second.status, second.stderr).toBe(0);
    },
    SLOW,
  );
});

describe('生成が頼る辺', () => {
  /**
   * 題材 library に、時刻起点のジョブ(Cron の起動口を持つ)を 1 行足した写し。Cron の起動口の見張りテストは保証台帳の持ち主のもので、
   * 読む起動口はジョブ台帳のものなので、ジョブ台帳が先に範囲に入っている必要がある(どの題材も時刻起点のジョブと保証台帳を両方は持たない)。
   */
  function sweepTree(label: string, ids: readonly string[]): string {
    const root = tree(label, ids);
    editFile(root, JOBS_FILE, withSweepJob);
    return root;
  }

  it.each([[[]], [['--check']]] as const)(
    '%j: 保証台帳だけを範囲に入れると、前提のジョブ台帳が範囲の外なので exit 1。両方の id を名指し、何も書かない',
    (args) => {
      const root = sweepTree(`scope-dependency-${args.length}`, ['guarantee-catalog']);
      const before = snapshot(root);

      const run = generate(root, ...args);

      expect(run.status, run.stdout).toBe(1);
      expect(run.stderr).toContain('C33');
      expect(run.stderr).toContain('guarantee-catalog');
      expect(run.stderr).toContain('job-catalog');
      expect(snapshot(root)).toEqual(before);
    },
    SLOW,
  );

  it(
    '前提のジョブ台帳も範囲に入れれば緑(Cron の起動口の見張りテストが出る)',
    () => {
      const root = sweepTree('scope-dependency-ok', ['guarantee-catalog', 'job-catalog']);

      const run = generate(root);

      expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);
      expect(filesOf(root).some((file) => file.endsWith('cron-routes.test.ts'))).toBe(true);
    },
    SLOW,
  );
});

describe('migrations を実装の木の中に宣言した製品(絞らない木は置き場ではなく役割で決まる)', () => {
  /** 生成 SQL の置き場(`migrations`)を実装の木の中に宣言した写し。 */
  function inAppTree(label: string, ids: readonly string[] | null): string {
    const root = tree(label, ids);
    editFile(root, PRODUCT_DECL_FILE, (text) => text.replace('migrations: supabase/migrations', 'migrations: app/migrations'));
    return root;
  }

  /** ある根の下の migration(相対パス → sha256。根からの相対で並べる)。 */
  const migrationsOf = (root: string, dir: string): Map<string, string> =>
    new Map([...snapshot(root)].filter(([file]) => file.startsWith(`${dir}/`)).map(([file, hash]) => [file.slice(dir.length + 1), hash]));

  it.each([{ ids: null }, { ids: [] }, { ids: ['table-items'] }] as const)(
    '範囲 $ids: generate は成功し、migration は全部が既定の置き場の migration と同じ中身(名前ではなく byte)で出て、実装の木の規則(印)の対象にならない',
    ({ ids }) => {
      const label = `scope-inapp-${ids === null ? 'none' : ids.length === 0 ? 'empty' : 'some'}`;
      const reference = tree(`${label}-ref`, ids);
      expect(generate(reference).status).toBe(0);
      const inApp = inAppTree(label, ids);

      const run = generate(inApp);

      expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);
      const expected = migrationsOf(reference, 'supabase/migrations');
      expect(expected.size).toBeGreaterThan(0);
      expect(migrationsOf(inApp, 'app/migrations')).toEqual(expected);
      expect(run.stderr).not.toContain('生成器の印の誤りです');
      // 範囲の外の生成物と数えられず、2 回目と --check も緑
      expect(generate(inApp).status).toBe(0);
      const check = generate(inApp, '--check');
      expect(check.status, `${check.stdout}${check.stderr}`).toBe(0);
    },
    SLOW,
  );
});

describe('印の契約の違反は、何も書かずに止める(絞らない木に印を持つ生成器が書く)', () => {
  /** 操作の入口を書く生成器(印を持つ)の書き先を、絞らない木の根(知識の根)に宣言する。印を持つ file が絞らない木に載るので契約に反する。 */
  function brokenTree(label: string, ids: readonly string[] | null): string {
    const root = tree(label, ids);
    editFile(root, PRODUCT_DECL_FILE, (text) => text.replace('\nuses:', '\n  knowledge: app/src/app/_actions\nuses:'));
    return root;
  }

  it.each([
    [[], null],
    [['--check'], null],
    [[], ['table-items']],
    [['--check'], ['table-items']],
  ] as const)('%j(範囲 %j): exit 1 で file を名指し、木の全部の file の内容が前と同じ', (args, ids) => {
    const root = brokenTree(`scope-mark-${args.length}-${ids === null ? 'none' : 'some'}`, ids);
    const before = snapshot(root);

    const run = generate(root, ...args);

    expect(run.status, `${run.stdout}${run.stderr}`).toBe(1);
    expect(run.stderr).toContain('生成器の印の誤りです');
    expect(run.stderr).toContain('app/src/app/_actions/');
    expect(run.stderr).toContain('絞らない木');
    expect(run.stderr).toContain('範囲の印が付いています');
    expect(snapshot(root)).toEqual(before);
  }, SLOW);
});

describe('生成物の根を絞らない木の下に宣言した製品(どちらも印を持たず、役割が一致する)', () => {
  it.each([{ ids: null }, { ids: [] }] as const)(
    '範囲 $ids: book: docs/book の下に generated: docs/book/data を置いても、generate は成功し、生成物がそこへ出て、続く --check も緑',
    ({ ids }) => {
      const root = tree(`scope-gen-under-book-${ids === null ? 'none' : 'empty'}`, ids);
      // 実装の木を持たない製品(`app` を宣言しない)では、生成物の根の置き場に配置の制約が無く、book の下に置ける。
      editFile(root, PRODUCT_DECL_FILE, (text) => text.replace('generated: app/src/domain/generated', 'generated: docs/book/data').replace(/\n  app: app\n/u, '\n'));

      const run = generate(root);

      expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);
      expect(run.stderr).not.toContain('生成器の印の誤りです');
      expect(filesOf(root).filter((file) => file.startsWith('docs/book/data/')).length).toBeGreaterThan(0);
      const check = generate(root, '--check');
      expect(check.status, `${check.stdout}${check.stderr}`).toBe(0);
    },
    SLOW,
  );
});

describe('取り残しの検出は絞る前の全部の出力に対して行う', () => {
  /** 計算値の例の表を持つ題材(expenses)の写し。例の表のテストは生成テストの置き場 `computes` の下に出る。 */
  function expensesTree(label: string, ids: readonly string[]): string {
    const root = temp(label);
    cpSync(fileURLToPath(new URL('../../fixtures/samples/expenses', import.meta.url)), root, { recursive: true });
    editFile(root, 'docs/specs/backend/actions/claim/submit.md', (text) =>
      text
        .replace('    reads: [line.amount]\n', '    reads: [line.amount]\n    examples:\n      - note: 明細なし\n        given:\n          facts:\n            line.amount: 0\n        expect: 0\n')
        .replace('test_cases:\n', 'test_cases:\n  # AUTO-GENERATED:action-compute-examples\n  # /AUTO-GENERATED:action-compute-examples\n'),
    );
    declare(root, ids);
    return root;
  }

  const EXAMPLES_TEST = 'app/src/operation/__tests__/generated/computes/claimTotalAmount.examples.test.ts';
  const GHOST = 'app/src/operation/__tests__/generated/computes/ghostFunction.examples.test.ts';

  it(
    '範囲の外の例の表のテストは「木にある範囲の外の生成物」と言い、取り残しとは言わない。どの仕様からも出ない file は取り残しと言う',
    () => {
      const root = expensesTree('scope-leftover', []);
      mkdirSync(path.dirname(path.join(root, EXAMPLES_TEST)), { recursive: true });
      writeFileSync(path.join(root, EXAMPLES_TEST), '// 範囲の外の持ち主の生成物の場所\n');
      writeFileSync(path.join(root, GHOST), '// どの仕様からも出ない\n');

      const run = generate(root);

      expect(run.status).toBe(1);
      expect(run.stderr).toContain(`範囲の外の action claim-submit-action の生成物 ${EXAMPLES_TEST} が木にあります`);
      expect(run.stderr).not.toMatch(new RegExp(`余分エラー: ${EXAMPLES_TEST.replaceAll('.', '\\.')}`, 'u'));
      expect(run.stderr).toContain(`余分エラー: ${GHOST} は生成物ですがどの仕様からも出ません`);
    },
    SLOW,
  );
});
