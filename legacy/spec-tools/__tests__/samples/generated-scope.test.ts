/**
 * 実装の範囲(`implemented`)に従う生成を、6 つの題材に通す通し実行(重い組)。
 *
 * 生成は「範囲の外の持ち主の生成物を出さない」ことで、実装の木が空の製品でも範囲を宣言できるようにする。ここでは、絞った出力が
 * 閉じていること(出した file が、出していない手書きの module を import しない)と、キーが無いときに何も変わらないことを、題材の上で見る。
 *
 *   - `implemented: []`: 出した file の import は、出した file・仕組みの実行時パッケージ・組み込み・閉じた許可表だけに閉じる。
 *     出した file は仕様・本・`roots.generated`・migration のどれかの下にある。手書きの代用を 1 本も置かない木で、出した `app/src` の全部が型を通る
 *   - 持ち主の id を全部列挙すれば、キー無しと同じ byte になる。違うのは、使う側が題材に 1 つも無い支えだけ
 *   - 持ち主の種類ごとの最初の 1 つだけを範囲に入れた出力でも、閉じている: 手書きの import は、持ち主のもの・範囲の中の前提(`requires`)・土台(支えだけ)のどれかで、
 *     出していない生成物を指す import は無い(生成が頼る辺の error で止まる場合を除く)。キー無しの出力に同じ import があるかでは許さない
 *   - 生成テストの持ち主の印は、検査がその file の `@tc` に引く持ち主(`tcOwnerOf`)と同じである
 *   - 実装の木のうち `roots.generated` の外へ書く file は、全部が印を持つ
 *   - 持ち主を範囲で決められないが支えを import する生成物(保証台帳の無い製品の前段のテスト)は、それ自身が支え: 範囲が空なら出ず、閉じる
 *   - 生成が頼る辺(`requires`): 題材に時刻起点のジョブを足した `rewrite` で、保証台帳だけを範囲に入れると C33、両方入れると閉じる
 *   - `rooms` と `library`: 範囲 S で生成した木に S を宣言して verify を回すと、出していない file のパスを名指す不在の error は 1 件も残らない
 *
 * **重い組**(題材 1 つにつき生成を十数回通す)なので `vitest.heavy.config.ts` に載せる。
 */

import { rmSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runAllVerifications } from '../../lib/compose/verify-pipeline.js';
import type { ScopeOwner, ScopeOwnerKind } from '../../lib/kernel/scope-owner.js';
import type { GeneratedScope } from '../../lib/gen-kit/scope-mark.js';
import { classifyHandWritten, foundationFilesOf, type HandWrittenKeys } from '../../lib/generate/body-modules.js';
import { handWrittenKeysOf } from '../../lib/generate/render/hand-written-keys.js';
import { layoutModule, layoutPath } from '../../lib/model/product/layout.js';
import { tcOwnerOf } from '../../lib/testcase/owner.js';
import { z3Stats } from '../../lib/guard/z3.js';
import { importRefusal } from '../helpers/closed-world.js';
import { scopeOf } from '../helpers/implemented-scope-eval.js';
import { importClosure, lintWiringTestAllowance, matchEmitted, type ImportClosure } from '../helpers/import-closure.js';
import { TEST_LAYOUT, TEST_VERIFY_INPUTS } from '../helpers/platform.js';
import { JOBS_FILE, withSweepJob } from '../helpers/sweep-job.js';
import { declareImplemented, runSampleSystem, type SampleRun } from './harness.js';

/** 通す題材(`fixtures/samples/` の 6 つ)。 */
const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;

/** 持ち主の種類(`ScopeOwnerKind` の全部)。種類ごとに最初の 1 つだけを範囲に入れた出力を見る。 */
const KINDS: readonly ScopeOwnerKind[] = ['action', 'query', 'screen', 'table', 'usecase', 'scan', 'invariant', 'catalog'];

/**
 * キー無しでも、出した生成物が自分で閉じていない題材(実測を記録する題材。`dual_actors.test.ts`)。
 * 仕様が止まっているので、`runtime-bindings`(生成物の根の中)が出ていない `./constraint-invariants` を import する(記録されたこの 1 本の辺)。
 * 閉包の判定から外すのは**この 1 本の辺だけ**で、ほかの import は同じように閉じていること。型検査は外さず回し、その診断が
 * キー無しの診断の部分集合であること(範囲が新しい型エラーを足さないこと)を見る。
 */
const RECORDED_BROKEN: ReadonlySet<string> = new Set(['dual_actors']);

/** 記録された 1 本の辺(出す側の file の名前・指定)。 */
const RECORDED_EDGE = { fromName: 'runtime-bindings', specifier: './constraint-invariants' } as const;

/**
 * 記録された欠け(`RECORDED_BROKEN`)のもう 1 つの面: 生成物の根の中の module(`@/domain/generated/…`)で、この題材が出さないもの。
 * 原因: **キー無しでは何も絞らない**(バイトの同一を守る)ので、使う側(表・ユースケース)がこの題材に無い支えの file(テストの部品)も出る。
 * その支えは、この題材が出さない生成物を import する。**宣言した範囲の下では、その支えは落ちる**(使う側が範囲に居ないため)。
 * なので、この辺を閉世界の規則の外にするのは**キー無しの回だけ**で、宣言した範囲の回は免除しない(`closedWorldViolations` の `keyless`)。
 * 土台の一覧には足さない(土台は手書きの module だけ)。ここに挙げた module 以外を指す辺は、同じように規則で見る。
 */
const RECORDED_UNEMITTED: ReadonlySet<string> = new Set(['rls-worlds', 'eq-worlds', 'operation-plans', 'usecase-plans', 'constraint-invariants']);

/**
 * 実装の範囲の表(`implemented-scope.ts`。生成物の根の中の 1 本)。範囲の宣言の写しなので、**宣言すると変わるのはこの file だけ**で、
 * 絞った出力が「キー無しの出力と byte まで同じ」を見る比べからは外し、中身は別に見る。
 */
const scopeFileOf = (run: SampleRun): string => `${run.roots.generated}/implemented-scope.ts`;

/** 通し実行が書いた範囲の表を読む(無ければ空の本文を評価して落ちる = 出ていないことを赤にする)。 */
const scopeTableOf = (run: SampleRun) => scopeOf(run.generatedFiles.get(scopeFileOf(run)) ?? '');

/** キー無しの通し実行(題材ごとに 1 回だけ通して使い回す)。 */
const baseRuns = new Map<string, Promise<SampleRun>>();
function baseOf(name: string): Promise<SampleRun> {
  const known = baseRuns.get(name);
  if (known !== undefined) return known;
  const run = runSampleSystem(name, { skipTypecheck: true });
  baseRuns.set(name, run);
  return run;
}

/** 実装の範囲 `ids` を宣言して通す(型検査は要る回だけ)。 */
function scoped(
  name: string,
  ids: readonly string[],
  options: { readonly typecheck?: boolean; readonly keepRoot?: boolean; readonly rewrite?: Readonly<Record<string, (text: string) => string>> } = {},
): Promise<SampleRun> {
  return runSampleSystem(name, {
    rewrite: { ...declareImplemented(ids), ...(options.rewrite ?? {}) },
    skipTypecheck: options.typecheck !== true,
    ...(options.typecheck === true ? { withoutStubs: true } : {}),
    ...(options.keepRoot === true ? { keepRoot: true } : {}),
  });
}

/** 出した file の import の閉包(別名の綴りと土台の置き場は配置から引く)。 */
function closureOf(run: SampleRun): ImportClosure {
  const app = run.roots.app ?? '';
  return importClosure(run.generatedFiles, {
    aliasModule: layoutModule(TEST_LAYOUT, 'source-root') ?? '',
    aliasRoot: layoutPath(TEST_LAYOUT, app, 'source-root') ?? '',
    perFilePackages: lintWiringTestAllowance(TEST_LAYOUT, run.roots.app),
  });
}

/** 記録された欠け(`RECORDED_BROKEN`)の 1 本の辺だけを外した閉包。 */
function withoutRecordedGap(name: string, run: SampleRun, closure: ImportClosure): ImportClosure {
  if (!RECORDED_BROKEN.has(name)) return closure;
  const recorded = (edge: ImportClosure['handWritten'][number]): boolean =>
    edge.from.startsWith(`${run.roots.generated}/`) && path.posix.basename(edge.from).startsWith(RECORDED_EDGE.fromName) && edge.specifier === RECORDED_EDGE.specifier;
  return { ...closure, handWritten: closure.handWritten.filter((edge) => !recorded(edge)) };
}

/** 手書きの代用なしで型検査まで通した、キー無しの診断(記録された題材だけ。診断の部分集合を見る相手)。 */
const baseDiagnostics = new Map<string, Promise<readonly string[]>>();
function baseDiagnosticsOf(name: string): Promise<readonly string[]> {
  const known = baseDiagnostics.get(name);
  if (known !== undefined) return known;
  const diagnostics = runSampleSystem(name, { withoutStubs: true }).then((run) => run.typecheck.diagnostics);
  baseDiagnostics.set(name, diagnostics);
  return diagnostics;
}

/** 範囲 `inScope`(持ち主)に、この印の file が属するか(持ち主のもの、または使う側が範囲の中にある支え)。 */
function belongs(mark: GeneratedScope | undefined, inScope: readonly ScopeOwner[]): boolean {
  if (mark === undefined || 'ownerless' in mark) return false;
  if ('owned' in mark) return mark.owned.some((owner) => inScope.some((candidate) => candidate.id === owner.id));
  return mark.supports.some((key) => inScope.some((owner) => owner.kind === key.kind && (key.id === undefined || key.id === owner.id)));
}

/**
 * 閉世界の規則の違反。出した file の手書きの import は、次のどれかでなければならない(キー無しの出力に同じ import があるかどうかでは許さない)。
 *   (a) 土台の module(持ち主を持たない手書きの接続点。**持ち主の印の section も支えの section も**import してよい)
 *   (b) 持ち主のある手書きの module — import する section の**持ち主(複数ありうる)か前提(`requires`)のうち、その module の持ち主の指し方に当たるもの**が範囲の中に居る
 * 手書きの module の分類は `classifyHandWritten`(置き場の配置から引く。テストは綴りを持たない)。どちらにも当たらない module は違反として名指す(一覧に足して通さない)。
 * 印の無い section・`ownerless` は手書きを import できない(自己完結)。持ち主の印の section は、持ち主のどれかが範囲の中に居なければならない。
 *
 * @param name 題材
 * @param run 通し実行
 * @param inScopeIds 宣言した範囲(キー無しなら全部の持ち主の id)
 * @param keyless キー無しの回か(記録された欠けの免除はキー無しの回だけ)
 */
function closedWorldViolations(name: string, run: SampleRun, inScopeIds: readonly string[], keyless: boolean): string[] {
  const ctx = { layout: TEST_LAYOUT, roots: run.roots };
  const keys = keysOf(run);
  const inScope = (owner: ScopeOwner): boolean => inScopeIds.includes(owner.id);
  const violations: string[] = [];
  for (const edge of withoutRecordedGap(name, run, closureOf(run)).handWritten) {
    if (keyless && RECORDED_BROKEN.has(name) && edge.specifier.startsWith('@/domain/generated/') && RECORDED_UNEMITTED.has(path.posix.basename(edge.specifier))) continue;
    const label = `${edge.from} → ${edge.specifier}`;
    const mark = run.scopeMarks.get(edge.from);
    if (mark === undefined || 'ownerless' in mark) {
      violations.push(`${label}: 印が無いか ownerless(自己完結でなければならない)`);
      continue;
    }
    if ('owned' in mark && !mark.owned.some(inScope)) {
      violations.push(`${label}: 持ち主が範囲の外`);
      continue;
    }
    const refusal = importRefusal(classifyHandWritten(ctx, keys, edge.resolved ?? ''), mark, inScopeIds);
    if (refusal !== null) violations.push(`${label}: ${refusal}`);
  }
  return violations;
}

/** 手書きの module の持ち主を引くキー(仕様から。仕様が読めなければ空)。 */
function keysOf(run: SampleRun): HandWrittenKeys {
  if (run.generation !== null) return handWrittenKeysOf(run.generation.model, run.generation.ctx);
  return { opOwners: new Map(), adapters: [], entries: [], computeOwners: new Map(), bindingPorts: [] };
}

/** 持ち主の一覧のうち、宣言した id に当たるもの。 */
const inScopeOwners = (owners: readonly ScopeOwner[], ids: readonly string[]): ScopeOwner[] => owners.filter((owner) => ids.includes(owner.id));

describe.each(SAMPLES)('題材 %s', (name) => {
  it('implemented: [] — 出した file は仕様・本・生成物の根・migration の下だけで、import は閉じ、手書きの代用なしで型が通る', async () => {
    const run = await scoped(name, [], { typecheck: true });
    const roots = run.roots;
    const closure = closureOf(run);

    expect(run.dependencyFindings).toEqual([]);
    const broken = RECORDED_BROKEN.has(name);
    const allowedRoots = [roots.specs, roots.book, roots.generated, roots.migrations];
    const outside = [...run.generatedFiles.keys()].filter((file) => !allowedRoots.some((root) => file.startsWith(`${root}/`)));
    expect(outside, `仕様・本・生成物の根・migration の外へ出た file: ${outside.join(', ')}`).toEqual([]);
    const handWritten = withoutRecordedGap(name, run, closure).handWritten;
    expect(handWritten, `手書きの module を指す import: ${handWritten.map((edge) => `${edge.from} → ${edge.specifier}`).join(' / ')}`).toEqual([]);
    // 何も入れない範囲では、出す section は 1 つも土台も持ち主のある手書きの module も import しない(どちらも、使う section が出るときだけ要る)
    const ctx = { layout: TEST_LAYOUT, roots };
    const keys = keysOf(run);
    expect(closure.handWritten.filter((edge) => classifyHandWritten(ctx, keys, edge.resolved ?? '') !== null)).toEqual([]);
    expect(foundationFilesOf(ctx).length).toBeGreaterThan(0);
    expect(closure.unknownPackages, `許可表に無いパッケージ: ${closure.unknownPackages.map((edge) => `${edge.from} → ${edge.specifier}`).join(' / ')}`).toEqual([]);
    if (broken) {
      // 記録された題材: 型検査は外さずに回す。診断は、キー無しでも出る診断の部分集合(範囲が新しい型エラーを足さない)
      const base = new Set(await baseDiagnosticsOf(name));
      const added = run.typecheck.diagnostics.filter((line) => !base.has(line));
      expect(added.slice(0, 20).join('\n')).toBe('');
      return;
    }
    expect(run.typecheck.diagnostics.slice(0, 20).join('\n')).toBe('');
    expect(run.typecheck.ok).toBe(true);
  });

  it('implemented: [] — 出さなかった file は、キー無しの出力のうち出なかったものと一致し、1 つ以上ある(持ち主の無い題材でも `app/` の file は絞られる)', async () => {
    const base = await baseOf(name);
    const run = await scoped(name, []);

    const missing = [...base.generatedFiles.keys()].filter((file) => !run.generatedFiles.has(file)).sort();
    expect([...run.dropped].sort()).toEqual(missing);
    const appFiles = [...base.generatedFiles.keys()].filter((file) => file.startsWith(`${base.roots.app ?? ''}/`) && !file.startsWith(`${base.roots.generated}/`));
    expect(missing.length > 0 || appFiles.length === 0).toBe(true);
    // 絞った出力の残りは、キー無しの出力と byte まで同じ(絞るだけで書き換えない)。違ってよいのは範囲の表だけ(宣言の写し)
    const changed = [...run.generatedFiles].filter(([file, text]) => file !== scopeFileOf(run) && base.generatedFiles.get(file) !== text).map(([file]) => file);
    expect(changed).toEqual([]);
    // 範囲の表: 何も範囲に入れない宣言を写し、関数の集合と本文の出どころは変わらない
    const baseScope = scopeTableOf(base);
    const scope = scopeTableOf(run);
    expect(baseScope.declared).toBe(false);
    expect(scope.declared).toBe(true);
    expect(scope.inScopeTables).toEqual([]);
    expect(Object.keys(scope.functions)).toEqual(Object.keys(baseScope.functions));
    expect(Object.values(scope.functions).every((fn) => !fn.inScope)).toBe(true);
    expect(Object.values(scope.functions).map((fn) => fn.body)).toEqual(Object.values(baseScope.functions).map((fn) => fn.body));
  });

  it('キー無し — 実装の木の `roots.generated` の外の file は全部が範囲の印を持ち、報告も絞りも無い', async () => {
    const base = await baseOf(name);
    const app = base.roots.app;
    const unmarked = [...base.scopeMarks]
      .filter(([file, mark]) => app !== null && file.startsWith(`${app}/`) && !file.startsWith(`${base.roots.generated}/`) && mark === undefined)
      .map(([file]) => file);

    expect(unmarked).toEqual([]);
    // 閉世界: 手書きの import は、土台か、持ち主が自分の持ち主・宣言した前提のどれかのもの
    expect(closedWorldViolations(name, base, base.scopeOwners.map((owner) => owner.id), true)).toEqual([]);
    expect(base.dropped).toEqual([]);
    expect(base.dependencyFindings).toEqual([]);
  });

  it('持ち主の id を全部列挙する — キー無しと同じ byte。違うのは、使う側が題材に 1 つも無い支えだけ', async () => {
    const base = await baseOf(name);
    const every = base.scopeOwners.map((owner) => owner.id);
    const run = await scoped(name, every);

    expect(run.dependencyFindings).toEqual([]);
    // 違うのは、落とした file と、宣言の写しである範囲の表だけ。範囲の表は、`declared` が true になるほかは同じ(全部の表・全部の関数が範囲の中)
    const differing = [...base.generatedFiles].filter(([file, text]) => file !== scopeFileOf(run) && run.generatedFiles.get(file) !== text).map(([file]) => file);
    expect(differing.sort()).toEqual([...run.dropped].sort());
    expect(scopeTableOf(run)).toEqual({ ...scopeTableOf(base), declared: true });
    for (const file of run.dropped) {
      const mark = base.scopeMarks.get(file);
      const supports = mark !== undefined && 'supports' in mark ? mark.supports : null;
      expect(supports, `${file} は出さなかったが、持ち主のものか、印が無い`).not.toBeNull();
      const consumed = (supports ?? []).filter((key) => base.scopeOwners.some((owner) => owner.kind === key.kind && (key.id === undefined || key.id === owner.id)));
      expect(consumed, `${file} は使う側が題材にあるのに出ていない`).toEqual([]);
    }
  });

  it('生成テストの持ち主の印は、検査がその file の @tc に引く持ち主と同じ', async () => {
    const base = await baseOf(name);
    const byTc = new Map<string, ScopeOwner[]>();
    for (const entry of base.tcEntries) {
      const owner = tcOwnerOf(entry);
      if (owner !== null) byTc.set(entry.tcId, [...(byTc.get(entry.tcId) ?? []), owner]);
    }
    const mismatches: string[] = [];
    for (const [file, text] of base.generatedFiles) {
      const tcIds = [...text.matchAll(/@tc\s+(TC-[A-Za-z0-9_-]+)/gu)].map((match) => match[1] ?? '');
      if (tcIds.length === 0) continue;
      const expected = new Set(tcIds.flatMap((tcId) => (byTc.get(tcId) ?? []).map((owner) => `${owner.kind}:${owner.id}`)));
      const mark = base.scopeMarks.get(file);
      const actual = new Set(mark !== undefined && 'owned' in mark ? mark.owned.map((owner) => `${owner.kind}:${owner.id}`) : []);
      // 台帳に当たる行が無い file: 印の側も持ち主を持たない。唯一の例外はカタログ 1 枚の持ち主(保証台帳の見張りテストは、題材の台帳が
      // 書いていない `@tc` を名指す。カタログの `test_cases` は手で宣言するもので、生成ブロックが書く行ではない)
      if (expected.size === 0) {
        if ([...actual].some((owner) => !owner.startsWith('catalog:'))) mismatches.push(`${file}: 台帳に当たる行が無いのに、印はカタログ以外の持ち主 ${[...actual].join(',')}`);
        continue;
      }
      if ([...expected].sort().join(',') !== [...actual].sort().join(',')) {
        mismatches.push(`${file}: 検査 ${[...expected].sort().join(',') || '(なし)'} / 印 ${[...actual].sort().join(',') || '(なし)'}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it.each(KINDS)('種類 %s の最初の持ち主だけを範囲に入れる — 出力は閉じ、手書きの import は土台か、持ち主が自分の持ち主・範囲の中の前提のもの', async (kind) => {
    const base = await baseOf(name);
    const first = base.scopeOwners.find((owner) => owner.kind === kind);
    if (first === undefined) {
      expect(base.scopeOwners.filter((owner) => owner.kind === kind)).toEqual([]);
      return;
    }
    const run = await scoped(name, [first.id]);

    if (run.dependencyFindings.length > 0) {
      // 生成が頼る辺の error(出す生成物が前提にする持ち主が範囲の外)。何も書かずに止まり、両方の id を名指す。
      expect(run.generatedFiles.size).toBe(0);
      for (const finding of run.dependencyFindings) {
        expect(finding.verifier).toBe('C33');
        expect(finding.message).toContain(first.id);
      }
      return;
    }
    if (kind === 'table') {
      // 範囲の表: その表だけが範囲の中。その表に帰属する関数だけが範囲の中で、関数の集合は変わらない
      const table = run.generation?.ctx.dataTables?.tables.find((candidate) => candidate.id === first.id);
      const baseScope = scopeTableOf(base);
      const scope = scopeTableOf(run);
      expect(table, `表 ${first.id} が読めている`).toBeDefined();
      expect(scope.declared).toBe(true);
      expect(scope.inScopeTables).toEqual([table?.table]);
      expect(Object.keys(scope.functions)).toEqual(Object.keys(baseScope.functions));
      expect(Object.values(scope.functions).map((fn) => [fn.table, fn.inScope])).toEqual(Object.values(baseScope.functions).map((fn) => [fn.table, fn.table === table?.table]));
    }
    const closure = withoutRecordedGap(name, run, closureOf(run));
    const fullFiles = new Set(base.generatedFiles.keys());
    const owners = inScopeOwners(base.scopeOwners, [first.id]);

    // 出していない生成物を指す import は無い
    const dangling = closure.handWritten.filter((edge) => edge.resolved !== null && matchEmitted(edge.resolved, fullFiles) !== null);
    expect(dangling.map((edge) => `${edge.from} → ${edge.specifier}`)).toEqual([]);
    // 宣言した範囲の下では、記録された欠け(キー無しで出る支えが、出さない生成物を指す辺)は要らない: そういう辺は 1 本も残らない
    const unemitted = closure.handWritten.filter((edge) => edge.specifier.startsWith('@/domain/generated/') && RECORDED_UNEMITTED.has(path.posix.basename(edge.specifier)));
    expect(unemitted.map((edge) => `${edge.from} → ${edge.specifier}`)).toEqual([]);
    expect(closure.unknownPackages).toEqual([]);
    // 閉世界: 手書きの import は、土台か、持ち主が自分の持ち主・範囲の中の前提(requires)のもの。キー無しの出力に同じ import があるかでは許さない
    expect(closedWorldViolations(name, run, [first.id], false)).toEqual([]);
    // 手書きを import している file は、その持ち主の file か、その持ち主が使う支え
    const orphaned = closure.handWritten.filter((edge) => !belongs(base.scopeMarks.get(edge.from), owners));
    expect(orphaned.map((edge) => `${edge.from} → ${edge.specifier}`)).toEqual([]);
  });
});

describe.each(['rooms', 'library'] as const)('題材 %s — 範囲 S で生成した木に S を宣言して verify を回す', (name) => {
  it.each(['action', 'screen'] as const)('種類 %s の最初の持ち主: 出していない file のパスを名指す不在の error は残らない', async (kind) => {
    const base = await baseOf(name);
    const first = base.scopeOwners.find((owner) => owner.kind === kind);
    if (first === undefined) {
      expect(base.scopeOwners.filter((owner) => owner.kind === kind)).toEqual([]);
      return;
    }
    const run = await scoped(name, [first.id], { keepRoot: true });
    try {
      if (run.dependencyFindings.length > 0) {
        expect(run.dependencyFindings.every((finding) => finding.verifier === 'C33')).toBe(true);
        return;
      }
      const { findings } = await runAllVerifications({ ...TEST_VERIFY_INPUTS, domainRoot: path.join(run.root ?? '', run.roots.specs, 'domain') });
      const errors = findings.filter((finding) => finding.severity === 'error');
      const naming = errors.filter((finding) => run.dropped.some((file) => `${finding.message}\n${finding.suggestion}`.includes(file)));
      expect(naming.map((finding) => `[${finding.verifier}] ${finding.message}`)).toEqual([]);
      expect(run.dropped.length).toBeGreaterThan(0);
    } finally {
      if (run.root !== undefined) rmSync(run.root, { recursive: true, force: true });
    }
  });
});

describe.each(SAMPLES)('題材 %s — 持ち主を範囲で決められない生成物は、支えを import するなら、それ自身が支え(ownerless は自己完結)', (name) => {
  const defenseOf = (run: SampleRun): string | undefined => [...run.generatedFiles.keys()].find((file) => file.endsWith('browser-defense.test.ts'));

  it('保証台帳の無い題材: 前段のテストはキー無しでは出るが、implemented: [] では出ない(落とした file に載る)。画面を 1 枚入れれば、リクエスト前段と一緒に出て閉じる', async () => {
    const base = await baseOf(name);
    const file = defenseOf(base);
    if (base.scopeOwners.some((owner) => owner.id === 'guarantee-catalog')) {
      // 保証台帳のある題材では、前段のテストは保証台帳の持ち主のもの(支えではない)
      const mark = base.scopeMarks.get(file ?? '');
      expect(mark !== undefined && 'owned' in mark ? mark.owned.map((owner) => owner.id) : []).toEqual(['guarantee-catalog']);
      return;
    }
    expect(file, '保証台帳の無い題材でも、キー無しでは前段のテストが出る').toBeDefined();
    const empty = await scoped(name, []);

    expect(defenseOf(empty)).toBeUndefined();
    expect(empty.dropped).toContain(file);
    expect(closureOf(empty).handWritten.filter((edge) => edge.from === file)).toEqual([]);

    const screen = base.scopeOwners.find((owner) => owner.kind === 'screen');
    if (screen === undefined) return;
    const withScreen = await scoped(name, [screen.id]);
    expect(withScreen.dependencyFindings).toEqual([]);
    expect(defenseOf(withScreen)).toBe(file);
    expect([...withScreen.generatedFiles.keys()].some((candidate) => candidate.endsWith('/proxy.ts'))).toBe(true);
    expect(closureOf(withScreen).handWritten.filter((edge) => edge.from === file).map((edge) => edge.specifier)).toEqual([]);
  });
});

describe('生成が頼る辺(requires)を、題材の書き換えで通し実行に通す', () => {
  const sweep = { [JOBS_FILE]: withSweepJob } as const;
  const cronTest = (run: SampleRun): string | undefined => [...run.generatedFiles.keys()].find((file) => file.endsWith('cron-routes.test.ts'));

  it('保証台帳だけを範囲に入れると、前提のジョブ台帳が範囲の外: C33 が両方の id を名指し、何も書かない', async () => {
    const run = await scoped('library', ['guarantee-catalog'], { rewrite: sweep });

    // 題材のジョブ(掃除のジョブの route を含む)を見張る生成物は 2 本あり、それぞれが前提のジョブ台帳を名指す
    expect(run.dependencyFindings.map((finding) => finding.verifier)).toEqual(['C33', 'C33']);
    const messages = run.dependencyFindings.map((finding) => finding.message);
    expect(messages.every((message) => message.includes('guarantee-catalog') && message.includes('job-catalog'))).toBe(true);
    expect(messages.some((message) => message.includes('cron-routes.test.ts'))).toBe(true);
    expect(messages.some((message) => message.includes('browser-defense.test.ts'))).toBe(true);
    expect(run.generatedFiles.size).toBe(0);
  });

  it('両方を範囲に入れれば、Cron の起動口の見張りテストが出て、辺の error は無い。手書きの import は、見張る起動口(宣言したジョブの route.ts)だけ', async () => {
    const run = await scoped('library', ['guarantee-catalog', 'job-catalog'], { rewrite: sweep });

    expect(run.dependencyFindings).toEqual([]);
    const file = cronTest(run);
    expect(file).toBeDefined();
    expect(closureOf(run).handWritten.filter((edge) => edge.from === file).map((edge) => edge.specifier).sort()).toEqual(['@/app/api/jobs/expire-locker-tag/route', '@/app/api/jobs/expire-room-pass/route', '@/app/api/jobs/reconcile-locker-tag/route', '@/app/api/jobs/reconcile-room-pass/route', '@/app/api/overdue/sweep/route']);
  });

  it('保証台帳が範囲の外なら、前提のジョブ台帳だけを入れても見張りテストは出ない(辺の error も無い)', async () => {
    const run = await scoped('library', ['job-catalog'], { rewrite: sweep });

    expect(run.dependencyFindings).toEqual([]);
    expect(cronTest(run)).toBeUndefined();
  });
});

// 同じ問いを何十回も流すこの file は、答えの記憶が無いと worker の割当を使い切って入れ替えを繰り返し、入れ替えの後にネイティブの落ち方が出た
// (known-gaps)。記憶が効いていれば、この file の間に worker の入れ替えは 1 度も起きない。これが file の最後のテスト。
// 絞り込み(`-t`)で走らせても真である(走った分では入れ替えが起きない)ので、条件は付けない。記憶が既定で効いていること自体は `z3-memo-default.test.ts` が見る
// (記憶が無ければ、この file の通し実行は worker を入れ替えて、このテストが赤になる)。
describe('Z3 の worker(この通し実行の全体で 1 つの host)', () => {
  it('worker の入れ替えは 0 回', () => {
    expect(z3Stats().replaced).toBe(0);
  });
});
