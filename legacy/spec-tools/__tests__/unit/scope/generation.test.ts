/**
 * 実装の範囲による生成の絞り込み(`scope/generation.ts`)。`generate` が使い、`partitionByScope`(検査の仕分け)と同じ持ち主の型・
 * 同じ持ち主の一覧・同じ `implemented` の読みに従う。
 *
 * 守るのは次の性質(どれも「範囲が本物の誤りを消さない」「付け忘れが黙って通らない」向き)。
 *   ① 宣言が無ければ入力と同じ map が返り、報告も無い(出力は 1 byte も変わらない)
 *   ② 絞るのは、実装の木(`roots.app`)のうち `roots.generated` の外の file だけ。仕様の側・`roots.generated`・migration は全部残る
 *   ③ 持ち主の全部が持ち主の一覧にあって範囲の外のときだけ落とす(一覧に無い id は残す・複数の持ち主は 1 つでも範囲の中なら残す)
 *   ④ `ownerless` は常に残す。支えは、使う側の鍵に合う持ち主が範囲の中にあるときだけ残す
 *   ⑤ 印の契約はキーの有無に関わらず常に見る: 印の無い app 木の section・空の持ち主・1 つの file に混ざった印・
 *      `roots.generated` と migration に付いた印は、生成器の誤り(`GeneratorMarkError`)で止める。この誤りは検査器の判定の不足
 *      (`GeneratorPreconditionError`。「検査 N が先に止めるはず」と言う)とは別の種類で、file を名指す
 *   ⑤' `ownerless` は自己完結: 出す file を import する側が常に出す file・枠組みのパッケージだけに閉じる。持ち主を範囲で決められないが
 *      支えを import する section は、それ自身が支え(`supportFor`)で、持ち主の一覧に無い持ち主の section も同じ閉包の主張の下にある
 *   ⑥ 生成が頼る辺(`requires`)が範囲の外なら、両方の id を名指す error(検査 ID C33)
 *   ⑦ 範囲の外の生成物がすでに木にあれば error(消さない)
 *   ⑧ 要約は種類と件数だけ(id は書かない)
 *   ⑩ 範囲の中かの答え(`ownerScopeTest`)は 1 本: file を落とす判断も、生成物 `implemented-scope.ts` の「範囲の中」も、これを読む
 *   ⑨ 組み立ての入口 `composeGenerationScope` が、`generate`(CLI)と通し実行の**唯一の呼び口**: 印の契約はキーの有無に関わらず見て、
 *      キーが無ければ入力と同じ map を返し、キーがあれば絞って頼る辺を見る(印の誤りと頼る辺の error は throw)
 */

import { describe, expect, it } from 'vitest';
import type { FileSection } from '../../../lib/generate/apply-sections.js';
import { ownedBy, ownerless, requiring, supportFor } from '../../../lib/gen-kit/scope-mark.js';
import { GeneratorPreconditionError } from '../../../lib/kernel/generator-precondition.js';
import { layoutModule, layoutPath } from '../../../lib/model/product/layout.js';
import type { ScopeOwner } from '../../../lib/kernel/scope-owner.js';
import type { ProductImplemented } from '../../../lib/model/product/implemented.js';
import { importClosure } from '../../helpers/import-closure.js';
import { TEST_LAYOUT } from '../../helpers/platform.js';
import {
  composeGenerationScope,
  filterGeneratedByScope,
  GenerationDependencyError,
  GeneratorMarkError,
  generationDependencyFindings,
  outOfScopePresent,
  ownerScopeTest,
  supportNeeded,
} from '../../../lib/scope/generation.js';
import { generationRootsOf } from '../../../lib/scope/generation-marks.js';
import { UNTOUCHED_ROOT_NAMES } from '../../../lib/model/product/types.js';
import type { DeclaredRoots } from '../../../lib/scope/generation.js';
import { formatGenerationScopeSummary } from '../../../lib/scope/summary.js';

const CHECKOUT: ScopeOwner = { kind: 'action', id: 'loan-checkout' };
const RETURN: ScopeOwner = { kind: 'action', id: 'loan-return' };
const ITEM_LIST: ScopeOwner = { kind: 'screen', id: 'item-list' };
const ITEMS: ScopeOwner = { kind: 'table', id: 'table-items' };
const JOBS: ScopeOwner = { kind: 'catalog', id: 'job-catalog' };
const AUTH: ScopeOwner = { kind: 'catalog', id: 'auth-flow' };
const EXTERNAL: ScopeOwner = { kind: 'catalog', id: 'external-catalog' };
const GUARANTEES: ScopeOwner = { kind: 'catalog', id: 'guarantee-catalog' };
const GHOST: ScopeOwner = { kind: 'action', id: 'ghost-action' };

/** 持ち主の一覧(`scopeOwners` の結果の代わり)。GHOST は一覧に無い。 */
const UNIVERSE: readonly ScopeOwner[] = [CHECKOUT, RETURN, ITEM_LIST, ITEMS, JOBS, AUTH, EXTERNAL, GUARANTEES];

/** 製品の宣言の根(`composeGenerationScope` が受ける。絞る側の根は入口が作る)。 */
const DECLARED: DeclaredRoots = { app: 'app', generated: 'app/src/domain/generated', specs: 'docs/specs', book: 'docs/book', migrations: 'supabase/migrations', knowledge: null, previews: null };
/** 絞る側が知る根(`filterGeneratedByScope` を単体で見る test だけが使う。入口と同じ作り口)。 */
const ROOTS = generationRootsOf(DECLARED);

const NOT_DECLARED: ProductImplemented = { declared: false };
const NOTHING: ProductImplemented = { declared: true, ids: [] };
const only = (...ids: readonly string[]): ProductImplemented => ({ declared: true, ids });

const ACTION_ENTRY = 'app/src/_actions/loan/checkout.ts';
const ACTION_TEST = 'app/src/operation/__tests__/generated/loan/checkout.test.ts';
const SCREEN_PART = 'app/src/app/_screens/generated/item-list.form.tsx';
const SUPPORT_FILE = 'app/src/infrastructure/__tests__/generated/adapters/rls-world.ts';
const GATE_FILE = 'app/src/proxy.ts';
const BROWSER_DEFENSE = 'app/src/app/api/__tests__/generated/browser-defense.test.ts';
const GENERATED_FILE = 'app/src/domain/generated/schema.ts';
const MIGRATION = 'supabase/migrations/20260101000000_items.sql';
const SPEC_FILE = 'docs/specs/backend/actions/loan/checkout.md';

/** 印の無いセクション 1 つ。 */
const plain = (): FileSection => ({ content: 'x' });
/** map の組み立て(入力の順を保つ)。 */
const filesOf = (...entries: readonly (readonly [string, readonly FileSection[]])[]): Map<string, readonly FileSection[]> => new Map(entries);

/** 生成器の印の誤りを捕まえて返す(throw しなければ test を落とす。ほかの種類の誤りは握りつぶさず投げ直す)。 */
function thrown(run: () => unknown): GeneratorMarkError {
  try {
    run();
  } catch (error) {
    if (error instanceof GeneratorMarkError) return error;
    throw error;
  }
  throw new Error('throw されませんでした');
}

/** 誤りが名指した file の一覧。 */
const namedFiles = (error: GeneratorMarkError): string[] => error.problems.map((problem) => problem.file);

describe('宣言が無い: 何も変わらない', () => {
  it('同じ map が返り、落とした file も報告も無い(印つきでも印の無い仕様側でも)', () => {
    const byFile = filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]], [SPEC_FILE, [plain()]], [BROWSER_DEFENSE, [ownedBy(GUARANTEES, plain())]]);

    const result = filterGeneratedByScope(byFile, NOT_DECLARED, UNIVERSE, ROOTS);

    expect(result.kept).toBe(byFile);
    expect(result.dropped).toEqual([]);
    expect(result.report).toBeNull();
  });

  it('宣言が無くても、印の契約は見る(印の無い app 木の section は止める)', () => {
    const error = thrown(() => filterGeneratedByScope(filesOf([ACTION_ENTRY, [plain()]]), NOT_DECLARED, UNIVERSE, ROOTS));

    expect(namedFiles(error)).toEqual([ACTION_ENTRY]);
    expect(error.message).toContain(ACTION_ENTRY);
  });

  it('印の誤りは「生成器の誤り」の種類で、検査器の判定の不足(GeneratorPreconditionError)ではない。生成器の誤りだと言い、「検査 … が先に止めるはず」とは言わない', () => {
    const error = thrown(() => filterGeneratedByScope(filesOf([ACTION_ENTRY, [plain()]]), NOT_DECLARED, UNIVERSE, ROOTS));

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(GeneratorPreconditionError);
    expect(error.message).toContain('生成器');
    expect(error.message).not.toMatch(/先に止める/u);
  });

  it('宣言が無くても、1 つの file に持ち主の違う section が混ざれば止める', () => {
    const mixed = filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain()), ownedBy(RETURN, plain())]]);

    expect(() => filterGeneratedByScope(mixed, NOT_DECLARED, UNIVERSE, ROOTS)).toThrow(GeneratorMarkError);
  });
});

describe('印の無い section は絶対に落とさない', () => {
  it('implemented: [] でも、仕様の側・roots.generated・migration の印の無い section は全部残る', () => {
    const byFile = filesOf([SPEC_FILE, [plain()]], [GENERATED_FILE, [plain()]], [MIGRATION, [plain()]]);

    const result = filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS);

    expect([...result.kept.keys()]).toEqual([SPEC_FILE, GENERATED_FILE, MIGRATION]);
    expect(result.dropped).toEqual([]);
  });

  it('印の無い app 木の section は、範囲を宣言していても落とさずに止める(落とすのでも残すのでもない)', () => {
    const error = thrown(() => filterGeneratedByScope(filesOf([ACTION_ENTRY, [plain()]]), NOTHING, UNIVERSE, ROOTS));

    expect(namedFiles(error)).toEqual([ACTION_ENTRY]);
  });

  it('印の無い section が混ざった file(印つきと印無し)も止める', () => {
    const mixed = filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain()), plain()]]);

    const error = thrown(() => filterGeneratedByScope(mixed, NOTHING, UNIVERSE, ROOTS));

    expect(namedFiles(error)).toEqual([ACTION_ENTRY]);
  });

  it('実装の木を持たない製品(roots.app が null)では、印の無い section も全部残り、止めない', () => {
    const byFile = filesOf([ACTION_ENTRY, [plain()]], [SPEC_FILE, [plain()]]);

    const result = filterGeneratedByScope(byFile, NOTHING, UNIVERSE, generationRootsOf({ ...DECLARED, app: null, generated: 'gen' }));

    expect([...result.kept.keys()]).toEqual([ACTION_ENTRY, SPEC_FILE]);
  });

  it('roots.generated と同じ接頭辞の別の木(generated-extra)は roots.generated ではない', () => {
    const byFile = filesOf(['app/src/domain/generated-extra/x.ts', [plain()]]);

    expect(() => filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS)).toThrow(GeneratorMarkError);
  });
});

describe('持ち主の印のある section', () => {
  it('持ち主が範囲の外なら落とし、中なら残す(入力の順を保つ)', () => {
    const byFile = filesOf(
      [ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]],
      [SCREEN_PART, [ownedBy(ITEM_LIST, plain())]],
      [ACTION_TEST, [ownedBy(RETURN, plain())]],
    );

    const result = filterGeneratedByScope(byFile, only('loan-checkout'), UNIVERSE, ROOTS);

    expect([...result.kept.keys()]).toEqual([ACTION_ENTRY]);
    expect(result.dropped).toEqual([SCREEN_PART, ACTION_TEST]);
  });

  it('残す file の section は同じ参照のまま・入力の map は変えない', () => {
    const section = ownedBy(CHECKOUT, plain());
    const byFile = filesOf([ACTION_ENTRY, [section]], [SCREEN_PART, [ownedBy(ITEM_LIST, plain())]]);

    const result = filterGeneratedByScope(byFile, only('loan-checkout'), UNIVERSE, ROOTS);

    expect(result.kept.get(ACTION_ENTRY)?.[0]).toBe(section);
    expect([...byFile.keys()]).toEqual([ACTION_ENTRY, SCREEN_PART]);
  });

  it('同じ持ち主の section が 1 つの file に複数あっても、まとめて残す・まとめて落とす', () => {
    const byFile = filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain()), ownedBy(CHECKOUT, plain())]]);

    expect(filterGeneratedByScope(byFile, only('loan-checkout'), UNIVERSE, ROOTS).kept.get(ACTION_ENTRY)).toHaveLength(2);
    expect(filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS).kept.has(ACTION_ENTRY)).toBe(false);
  });

  it('持ち主が複数なら、1 つでも範囲の中なら残す', () => {
    const byFile = filesOf([ACTION_TEST, [ownedBy([CHECKOUT, RETURN], plain())]]);

    expect(filterGeneratedByScope(byFile, only('loan-return'), UNIVERSE, ROOTS).kept.has(ACTION_TEST)).toBe(true);
    expect(filterGeneratedByScope(byFile, only('loan-checkout'), UNIVERSE, ROOTS).kept.has(ACTION_TEST)).toBe(true);
  });

  it('持ち主が複数で、全部が範囲の外のときだけ落とす', () => {
    const byFile = filesOf([ACTION_TEST, [ownedBy([CHECKOUT, RETURN], plain())]]);

    const result = filterGeneratedByScope(byFile, only('item-list'), UNIVERSE, ROOTS);

    expect(result.kept.has(ACTION_TEST)).toBe(false);
    expect(result.dropped).toEqual([ACTION_TEST]);
  });

  it('持ち主の一覧に無い id は、範囲の外とは扱わず残す', () => {
    const byFile = filesOf([ACTION_ENTRY, [ownedBy(GHOST, plain())]]);

    const result = filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS);

    expect(result.kept.has(ACTION_ENTRY)).toBe(true);
    expect(result.dropped).toEqual([]);
  });

  it('一覧に無い持ち主と範囲の外の持ち主が並ぶときも残す(一覧に無いものが 1 つでもあれば落とさない)', () => {
    const byFile = filesOf([ACTION_TEST, [ownedBy([GHOST, RETURN], plain())]]);

    expect(filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS).kept.has(ACTION_TEST)).toBe(true);
  });

  it('id が同じでも種類が違えば別の持ち主(一覧に無い組は残す)', () => {
    const wrongKind: ScopeOwner = { kind: 'screen', id: 'loan-checkout' };
    const byFile = filesOf([SCREEN_PART, [ownedBy(wrongKind, plain())]]);

    expect(filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS).kept.has(SCREEN_PART)).toBe(true);
  });

  it('範囲の中かどうかは宣言した id と持ち主の id の一致で決まる(種類は一覧との照合にだけ使う)', () => {
    const byFile = filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]]);

    expect(filterGeneratedByScope(byFile, only('loan-checkout', 'item-list'), UNIVERSE, ROOTS).kept.has(ACTION_ENTRY)).toBe(true);
    expect(filterGeneratedByScope(byFile, only('item-list'), UNIVERSE, ROOTS).kept.has(ACTION_ENTRY)).toBe(false);
  });

  it('前提(requiring)を持つ section も、持ち主で残す・落とす', () => {
    const byFile = filesOf([BROWSER_DEFENSE, [requiring([JOBS], ownedBy(GUARANTEES, plain()))]]);

    expect(filterGeneratedByScope(byFile, only('guarantee-catalog'), UNIVERSE, ROOTS).kept.has(BROWSER_DEFENSE)).toBe(true);
    expect(filterGeneratedByScope(byFile, only('job-catalog'), UNIVERSE, ROOTS).kept.has(BROWSER_DEFENSE)).toBe(false);
  });
});

describe('持ち主を持たない生成物(ownerless)', () => {
  it('範囲に関係なく常に残す', () => {
    const byFile = filesOf([ACTION_ENTRY, [ownerless(plain())]]);

    const result = filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS);

    expect(result.kept.has(ACTION_ENTRY)).toBe(true);
    expect(result.dropped).toEqual([]);
  });
});

describe('支え(supportFor)', () => {
  const byFile = (...keys: Parameters<typeof supportFor>[0]) => filesOf([SUPPORT_FILE, [supportFor(keys, plain())]]);

  it('使う側の種類に合う持ち主が範囲の中にあるときだけ残す', () => {
    const files = byFile({ kind: 'table' }, { kind: 'usecase' });

    expect(filterGeneratedByScope(files, only('table-items'), UNIVERSE, ROOTS).kept.has(SUPPORT_FILE)).toBe(true);
    expect(filterGeneratedByScope(files, only('loan-checkout'), UNIVERSE, ROOTS).kept.has(SUPPORT_FILE)).toBe(false);
  });

  it('使う側が 1 つも範囲の中に無ければ落とし、落とした file に名指す', () => {
    const result = filterGeneratedByScope(byFile({ kind: 'table' }), NOTHING, UNIVERSE, ROOTS);

    expect(result.kept.has(SUPPORT_FILE)).toBe(false);
    expect(result.dropped).toEqual([SUPPORT_FILE]);
  });

  it('特定のカタログを名指す鍵は、そのカタログが範囲の中にあるときだけ合う(別のカタログでは合わない)', () => {
    const files = filesOf([GATE_FILE, [supportFor([{ kind: 'catalog', id: 'auth-flow' }], plain())]]);

    expect(filterGeneratedByScope(files, only('auth-flow'), UNIVERSE, ROOTS).kept.has(GATE_FILE)).toBe(true);
    expect(filterGeneratedByScope(files, only('job-catalog'), UNIVERSE, ROOTS).kept.has(GATE_FILE)).toBe(false);
  });

  it('id の無い鍵は、その種類の持ち主ならどれでも合う(カタログの種類)', () => {
    const files = filesOf([GATE_FILE, [supportFor([{ kind: 'catalog' }], plain())]]);

    expect(filterGeneratedByScope(files, only('job-catalog'), UNIVERSE, ROOTS).kept.has(GATE_FILE)).toBe(true);
    expect(filterGeneratedByScope(files, only('loan-checkout'), UNIVERSE, ROOTS).kept.has(GATE_FILE)).toBe(false);
  });

  it('範囲に書いた id が持ち主の一覧に無ければ、それでは使う側に数えない', () => {
    const files = byFile({ kind: 'action' });

    expect(filterGeneratedByScope(files, only('ghost-action'), UNIVERSE, ROOTS).kept.has(SUPPORT_FILE)).toBe(false);
  });

  it('支えが宣言なしでは残る(同じ map)', () => {
    const files = byFile({ kind: 'table' });

    expect(filterGeneratedByScope(files, NOT_DECLARED, UNIVERSE, ROOTS).kept).toBe(files);
  });
});

describe('supportNeeded(支えが要るか。ビルドの関所も同じ関数を読む)', () => {
  it('宣言が無ければ要る', () => {
    expect(supportNeeded([{ kind: 'screen' }], NOT_DECLARED, UNIVERSE)).toBe(true);
  });

  it('使う側が空なら、宣言があれば要らない', () => {
    expect(supportNeeded([], NOTHING, UNIVERSE)).toBe(false);
  });

  it('種類・特定のカタログの鍵で、範囲の中の持ち主に合うときだけ要る', () => {
    expect(supportNeeded([{ kind: 'screen' }], only('item-list'), UNIVERSE)).toBe(true);
    expect(supportNeeded([{ kind: 'screen' }], only('loan-checkout'), UNIVERSE)).toBe(false);
    expect(supportNeeded([{ kind: 'catalog', id: 'auth-flow' }], only('auth-flow'), UNIVERSE)).toBe(true);
    expect(supportNeeded([{ kind: 'catalog', id: 'auth-flow' }], only('job-catalog'), UNIVERSE)).toBe(false);
  });

  it('鍵のどれか 1 つに合えば要る', () => {
    expect(supportNeeded([{ kind: 'screen' }, { kind: 'action' }], only('loan-return'), UNIVERSE)).toBe(true);
  });
});

describe('印の契約の違反は生成器の誤りとして止める', () => {
  it('持ち主が空の owned は止める(宣言なしでも)', () => {
    const byFile = filesOf([ACTION_ENTRY, [ownedBy([], plain())]]);

    const error = thrown(() => filterGeneratedByScope(byFile, NOT_DECLARED, UNIVERSE, ROOTS));

    expect(namedFiles(error)).toEqual([ACTION_ENTRY]);
  });

  it.each([
    ['持ち主の違う owned', (): FileSection[] => [ownedBy(CHECKOUT, plain()), ownedBy(RETURN, plain())]],
    ['owned と supports', (): FileSection[] => [ownedBy(CHECKOUT, plain()), supportFor([{ kind: 'action' }], plain())]],
    ['owned と ownerless', (): FileSection[] => [ownedBy(CHECKOUT, plain()), ownerless(plain())]],
    ['supports と ownerless', (): FileSection[] => [supportFor([{ kind: 'action' }], plain()), ownerless(plain())]],
    ['supports と印無し', (): FileSection[] => [supportFor([{ kind: 'action' }], plain()), plain()]],
  ])('1 つの file に混ざる印(%s)は止め、file を名指す', (_name, sections) => {
    const error = thrown(() => filterGeneratedByScope(filesOf([ACTION_ENTRY, sections()]), NOTHING, UNIVERSE, ROOTS));

    expect(namedFiles(error)).toEqual([ACTION_ENTRY]);
  });

  it('持ち主が同じ集合なら並びが違っても混ざりとは数えない', () => {
    const sections = [ownedBy([CHECKOUT, RETURN], plain()), ownedBy([RETURN, CHECKOUT], plain())];

    expect(() => filterGeneratedByScope(filesOf([ACTION_TEST, sections]), NOTHING, UNIVERSE, ROOTS)).not.toThrow();
  });

  it('止めるときは違反のある file を全部名指す(最初の 1 つで止めない)', () => {
    const byFile = filesOf([ACTION_ENTRY, [plain()]], [SCREEN_PART, [ownedBy([], plain())]]);

    const error = thrown(() => filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS));

    expect(namedFiles(error).sort()).toEqual([ACTION_ENTRY, SCREEN_PART].sort());
    expect(error.message).toContain(ACTION_ENTRY);
    expect(error.message).toContain(SCREEN_PART);
  });
});

describe('実装の木の外(仕様・migration・roots.generated)に付いた印は生成器の誤り', () => {
  it.each([
    ['migration', MIGRATION, ITEMS],
    ['roots.generated', GENERATED_FILE, CHECKOUT],
    ['仕様', SPEC_FILE, CHECKOUT],
  ] as const)('%s の file に持ち主の印を付ければ止め、file を名指す(落とさない)。宣言が無くても', (_name, file, owner) => {
    const byFile = filesOf([file, [ownedBy(owner, plain())]]);

    for (const scope of [NOT_DECLARED, NOTHING]) {
      const error = thrown(() => filterGeneratedByScope(byFile, scope, UNIVERSE, ROOTS));
      expect(namedFiles(error)).toEqual([file]);
    }
  });

  it.each([
    ['supports', (): FileSection => supportFor([{ kind: 'table' }], plain())],
    ['ownerless', (): FileSection => ownerless(plain())],
  ] as const)('%s の印も同じ(絞らない木に、絞る印を付けない)', (_name, section) => {
    const error = thrown(() => filterGeneratedByScope(filesOf([GENERATED_FILE, [section()]], [MIGRATION, [section()]]), NOTHING, UNIVERSE, ROOTS));

    expect(namedFiles(error).sort()).toEqual([GENERATED_FILE, MIGRATION].sort());
  });

  it('印の無い section は、この木に置いてよい(印を付けるのが誤りで、付けないのは普通)', () => {
    const result = filterGeneratedByScope(filesOf([MIGRATION, [plain()]], [GENERATED_FILE, [plain()]]), NOTHING, UNIVERSE, ROOTS);

    expect([...result.kept.keys()]).toEqual([MIGRATION, GENERATED_FILE]);
  });

  it('実装の木を持たない製品(roots.app が null)では、印がどこに付いていても止めない', () => {
    const byFile = filesOf([MIGRATION, [ownedBy(ITEMS, plain())]]);

    expect(() => filterGeneratedByScope(byFile, NOTHING, UNIVERSE, generationRootsOf({ ...DECLARED, app: null, generated: 'gen' }))).not.toThrow();
  });
});

describe('宣言した根の役割が先: 実装の木の中に置いた、絞らない木の file', () => {
  // 絞らない木(仕様の側・本・migration・知識・プレビュー)は**役割**で決まり、置き場では決まらない。実装の木の中に置いても、その役割の file が先に決まり、
  // 実装の木の規則(全 section に印)はその残りにだけ当てる(`roots.generated` が実装の木の中にあっても絞らないのと同じ順序)。
  // **一覧は唯一の定義 `UNTOUCHED_ROOT_NAMES`**: 表はこの一覧を回すので、根を足せばその根も試され、組み立てが 1 つ落とせば落ちる。
  const inAppDir = (name: string): string => `app/in-${name}`;
  /** `name` の根だけを実装の木の中に置いた宣言(ほかの絞らない木は実装の木の外か、持たない)。1 つずつ試すので、組み立てから 1 つ落とせばその根の行が落ちる。 */
  const onlyInApp = (name: (typeof UNTOUCHED_ROOT_NAMES)[number]): DeclaredRoots => ({ ...DECLARED, [name]: inAppDir(name) });
  /** 絞らない木の根の全部を実装の木の中に置いた宣言。 */
  const IN_APP: DeclaredRoots = { ...DECLARED, ...Object.fromEntries(UNTOUCHED_ROOT_NAMES.map((name) => [name, inAppDir(name)])) };
  const APP_MIGRATION = `${inAppDir('migrations')}/20260101000000_items.sql`;
  const UNTOUCHED_SCOPES = [NOT_DECLARED, NOTHING, only('item-list'), only('loan-checkout', 'table-items')];

  describe.each(UNTOUCHED_ROOT_NAMES)('根 %s を実装の木の中に宣言する', (name) => {
    const file = `${inAppDir(name)}/x/file.md`;

    it.each(UNTOUCHED_SCOPES)('印の無い file は、どの範囲でも残り、落ちず、止まらない(範囲 %j)', (scope) => {
      const byFile = filesOf([file, [plain()]], [ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]]);

      const result = composeGenerationScope(byFile, scope, UNIVERSE, onlyInApp(name));

      expect(result.kept.has(file)).toBe(true);
      expect(result.dropped).not.toContain(file);
    });

    it('その木の file に印を付ければ、生成器の誤りで、file を名指す(絞らない木の誤り)', () => {
      const error = thrown(() => composeGenerationScope(filesOf([file, [ownedBy(CHECKOUT, plain())]]), NOT_DECLARED, UNIVERSE, onlyInApp(name)));

      expect(namedFiles(error)).toEqual([file]);
      expect(error.problems[0]?.reason).toContain('絞らない木');
    });

    it('その木の file は、範囲の外の生成物の報告に載らない', () => {
      const full = filesOf([file, [plain()]], [ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]]);
      const kept = composeGenerationScope(full, NOTHING, UNIVERSE, onlyInApp(name)).kept;

      expect(outOfScopePresent(full, kept, () => true).map((finding) => finding.location.file)).toEqual([ACTION_ENTRY]);
    });

    it('生成物の根を包む位置(生成物の根の親)に宣言しても、役割は一致する: 生成物の根の下も、親の下も印を持たず残り、印を付ければどちらも誤りで名指す', () => {
      const parent = 'app/src/domain';
      const declared: DeclaredRoots = { ...DECLARED, [name]: parent };
      const underGenerated = `${DECLARED.generated}/rules.ts`;
      const underParent = `${parent}/note.ts`;

      const kept = composeGenerationScope(filesOf([underGenerated, [plain()]], [underParent, [plain()]], [ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]]), NOTHING, UNIVERSE, declared).kept;
      expect(kept.has(underGenerated) && kept.has(underParent)).toBe(true);

      for (const file of [underGenerated, underParent]) {
        const error = thrown(() => composeGenerationScope(filesOf([file, [ownedBy(CHECKOUT, plain())]]), NOT_DECLARED, UNIVERSE, declared));

        expect(namedFiles(error)).toEqual([file]);
        expect(error.problems[0]?.reason).toContain('絞らない木');
      }
    });

    it('名前が前方一致するだけの別の木は、その役割ではなく、実装の木の規則の下にある', () => {
      const other = `${inAppDir(name)}-extra/x.ts`;
      const error = thrown(() => composeGenerationScope(filesOf([other, [plain()]]), NOT_DECLARED, UNIVERSE, onlyInApp(name)));

      expect(namedFiles(error)).toEqual([other]);
    });
  });

  it('根の全部を実装の木の中に宣言しても、印の無い絞らない木の file は全部残る', () => {
    const files = UNTOUCHED_ROOT_NAMES.map((name) => `${inAppDir(name)}/x.md`);
    const byFile = filesOf(...files.map((file): [string, readonly ReturnType<typeof plain>[]] => [file, [plain()]]), [ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]]);

    const result = composeGenerationScope(byFile, NOTHING, UNIVERSE, IN_APP);

    expect(files.every((file) => result.kept.has(file))).toBe(true);
  });

  it('印の無い section の誤りは、本当に印の無い生成器の section で固定する(実装の木の中・宣言した根の外・生成物の根の外)', () => {
    for (const scope of [NOT_DECLARED, NOTHING]) {
      const error = thrown(() => composeGenerationScope(filesOf([ACTION_ENTRY, [plain()]], [APP_MIGRATION, [plain()]]), scope, UNIVERSE, IN_APP));

      expect(namedFiles(error)).toEqual([ACTION_ENTRY]);
      expect(error.problems[0]?.reason).toContain('印の無い section があります');
    }
  });
});

describe('ownerless は自己完結 — 出す file の import は、常に出す file と枠組みのパッケージに閉じる', () => {
  const ADAPTER = 'app/src/infrastructure/__tests__/eq-world.ts';
  const EQ_TEST = 'app/src/infrastructure/__tests__/generated/equivalence/ledger.eq.test.ts';
  const ALIAS = layoutModule(TEST_LAYOUT, 'source-root') ?? '';
  const ALIAS_ROOT = layoutPath(TEST_LAYOUT, 'app', 'source-root') ?? '';
  const adapter = (): FileSection => ({ content: 'export const WORLD = {};\n' });
  const eqTest = (): FileSection => ({ content: `import { it } from 'vitest';\nimport { WORLD } from '${ALIAS}/infrastructure/__tests__/eq-world';\n` });

  /** 絞った後の出す file の import の閉包(本文は section の本文をつないだもの)。 */
  const closureOf = (kept: ReadonlyMap<string, readonly FileSection[]>): ReturnType<typeof importClosure> =>
    importClosure(new Map([...kept].map(([file, sections]) => [file, sections.map((section) => section.content).join('')])), { aliasModule: ALIAS, aliasRoot: ALIAS_ROOT });
  const TABLE_CONSUMERS = [{ kind: 'table' }] as const;

  it('支えを import する section は、それ自身が支え(支えと同じ使う側の鍵): 範囲に使う側が無ければ両方出ず、あれば両方出て閉じる', () => {
    const byFile = filesOf([ADAPTER, [supportFor(TABLE_CONSUMERS, adapter())]], [EQ_TEST, [supportFor(TABLE_CONSUMERS, eqTest())]]);

    const none = filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS);
    const withTable = filterGeneratedByScope(byFile, only('table-items'), UNIVERSE, ROOTS);

    expect([...none.kept.keys()]).toEqual([]);
    expect(closureOf(none.kept).handWritten).toEqual([]);
    expect([...withTable.kept.keys()]).toEqual([ADAPTER, EQ_TEST]);
    expect(closureOf(withTable.kept).handWritten).toEqual([]);
  });

  it('負例: 支えを import するのに ownerless の印を付ければ、範囲が空でも残って閉じない(閉包の検査が見つける形)', () => {
    const byFile = filesOf([ADAPTER, [supportFor(TABLE_CONSUMERS, adapter())]], [EQ_TEST, [ownerless(eqTest())]]);

    const kept = filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS).kept;

    expect([...kept.keys()]).toEqual([EQ_TEST]);
    expect(closureOf(kept).handWritten.map((edge) => `${edge.from} → ${edge.specifier}`)).toEqual([`${EQ_TEST} → ${ALIAS}/infrastructure/__tests__/eq-world`]);
  });

  it('負例: 持ち主の一覧に無い持ち主の section は残る(範囲の外とは扱わない)ので、同じ閉包の主張の下にある', () => {
    const byFile = filesOf([ADAPTER, [supportFor(TABLE_CONSUMERS, adapter())]], [EQ_TEST, [ownedBy(GHOST, eqTest())]]);

    const kept = filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS).kept;

    expect([...kept.keys()]).toEqual([EQ_TEST]);
    expect(closureOf(kept).handWritten).toHaveLength(1);
  });
});

describe('報告(report)', () => {
  const byFile = (): Map<string, readonly FileSection[]> =>
    filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]], [SCREEN_PART, [ownedBy(ITEM_LIST, plain())]], [SPEC_FILE, [plain()]]);

  it('宣言した件数・範囲の外の持ち主の種類ごとの件数(一覧から数える)・落とした file の数', () => {
    const { report } = filterGeneratedByScope(byFile(), only('loan-checkout'), UNIVERSE, ROOTS);

    expect(report).toEqual({
      declared: 1,
      kinds: { action: 1, screen: 1, table: 1, catalog: 4 },
      dropped: 1,
    });
  });

  it('implemented: [] は全部の持ち主が範囲の外', () => {
    const { report } = filterGeneratedByScope(byFile(), NOTHING, UNIVERSE, ROOTS);

    expect(report).toEqual({ declared: 0, kinds: { action: 2, screen: 1, table: 1, catalog: 4 }, dropped: 2 });
  });

  it('範囲の外の持ち主の数は、落とす file が無くても数える(出す file の有無に依らない)', () => {
    const { report } = filterGeneratedByScope(filesOf([SPEC_FILE, [plain()]]), NOTHING, UNIVERSE, ROOTS);

    expect(report?.dropped).toBe(0);
    expect(report?.kinds.action).toBe(2);
  });

  it('要約の 1 行は種類と件数だけで、id を書かない', () => {
    const { report } = filterGeneratedByScope(byFile(), only('loan-checkout'), UNIVERSE, ROOTS);

    const line = formatGenerationScopeSummary(report!);

    expect(line).toBe('生成の範囲: 宣言 1 件。範囲の外: action 1 / screen 1 / table 1 / catalog 4 (出さなかった生成物 1 ファイル)');
    expect(line).not.toMatch(/loan-|item-|table-|job-catalog|auth-flow|guarantee-catalog/);
  });

  it('範囲の外が無いときは「なし」', () => {
    const { report } = filterGeneratedByScope(byFile(), only(...UNIVERSE.map((owner) => owner.id)), UNIVERSE, ROOTS);

    expect(formatGenerationScopeSummary(report!)).toBe('生成の範囲: 宣言 8 件。範囲の外: なし (出さなかった生成物 0 ファイル)');
  });
});

describe('生成が頼る辺(generationDependencyFindings)', () => {
  /** 範囲の中の持ち主(ガード)の生成物が、別のカタログを前提にする file。 */
  const defense = (...required: readonly ScopeOwner[]): Map<string, readonly FileSection[]> =>
    filesOf([BROWSER_DEFENSE, [requiring(required, ownedBy(GUARANTEES, plain()))]]);

  it('宣言が無ければ見ない', () => {
    expect(generationDependencyFindings(defense(JOBS), NOT_DECLARED, UNIVERSE)).toEqual([]);
  });

  it('前提の持ち主が範囲の外なら error。検査 ID は C33 で、出す持ち主と前提の id の両方・file を名指す', () => {
    const findings = generationDependencyFindings(defense(JOBS), only('guarantee-catalog'), UNIVERSE);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ verifier: 'C33', severity: 'error', location: { file: BROWSER_DEFENSE } });
    expect(findings[0]?.message).toContain('guarantee-catalog');
    expect(findings[0]?.message).toContain('job-catalog');
    expect(findings[0]?.suggestion).not.toBe('');
  });

  it('前提の持ち主が範囲の中なら出ない', () => {
    expect(generationDependencyFindings(defense(JOBS, AUTH), only('guarantee-catalog', 'job-catalog', 'auth-flow'), UNIVERSE)).toEqual([]);
  });

  it('前提の持ち主が 3 つで 2 つが範囲の外なら、範囲の外の前提ごとに 1 件', () => {
    const findings = generationDependencyFindings(defense(JOBS, AUTH, EXTERNAL), only('guarantee-catalog', 'auth-flow'), UNIVERSE);

    expect(findings).toHaveLength(2);
    const text = findings.map((finding) => finding.message).join('\n');
    expect(text).toContain('job-catalog');
    expect(text).toContain('external-catalog');
    expect(text).not.toContain('auth-flow');
  });

  it('前提の持ち主が一覧に無ければ、範囲の外とは扱わず error にしない', () => {
    expect(generationDependencyFindings(defense(GHOST), only('guarantee-catalog'), UNIVERSE)).toEqual([]);
  });

  it('前提の無い section・支え・ownerless は見ない', () => {
    const byFile = filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]], [SUPPORT_FILE, [supportFor([{ kind: 'table' }], plain())]], [SCREEN_PART, [ownerless(plain())]]);

    expect(generationDependencyFindings(byFile, NOTHING, UNIVERSE)).toEqual([]);
  });

  it('絞った後の map(出す file)だけを見る: 持ち主が範囲の外で落ちた file の前提は数えない', () => {
    const filtered = filterGeneratedByScope(defense(JOBS), only('auth-flow'), UNIVERSE, ROOTS).kept;

    expect(filtered.has(BROWSER_DEFENSE)).toBe(false);
    expect(generationDependencyFindings(filtered, only('auth-flow'), UNIVERSE)).toEqual([]);
  });

  it('持ち主が複数の file は、持ち主の全部を名指す', () => {
    const byFile = filesOf([ACTION_TEST, [requiring([JOBS], ownedBy([CHECKOUT, RETURN], plain()))]]);

    const text = generationDependencyFindings(byFile, only('loan-checkout'), UNIVERSE)
      .map((finding) => finding.message)
      .join('\n');

    expect(text).toContain('loan-checkout');
    expect(text).toContain('loan-return');
    expect(text).toContain('job-catalog');
  });
});

describe('生成が頼る辺: 支えの section の前提(requires は印の形に依らない)', () => {
  /** 範囲の外のカタログを前提にする支え(保証台帳の無い製品の browser-defense のテストの形)。 */
  const supportRequiring = (...required: readonly ScopeOwner[]): Map<string, readonly FileSection[]> =>
    filesOf([BROWSER_DEFENSE, [requiring(required, supportFor([{ kind: 'screen' }], plain()))]]);

  it('出す支えの前提が範囲の外なら error(C33)。使う側の鍵と前提の id・file を名指す', () => {
    const byFile = supportRequiring(AUTH);

    const findings = generationDependencyFindings(byFile, only('item-list'), UNIVERSE);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ verifier: 'C33', severity: 'error', location: { file: BROWSER_DEFENSE } });
    expect(findings[0]?.message).toContain('auth-flow');
    expect(findings[0]?.message).toContain('screen');
    expect(findings[0]?.message).toContain(BROWSER_DEFENSE);
    expect(findings[0]?.suggestion).toContain('auth-flow');
  });

  it('前提の持ち主が範囲の中なら出ない', () => {
    expect(generationDependencyFindings(supportRequiring(AUTH, EXTERNAL), only('item-list', 'auth-flow', 'external-catalog'), UNIVERSE)).toEqual([]);
  });

  it('前提が複数で範囲の外が 2 つなら、範囲の外の前提ごとに 1 件', () => {
    const findings = generationDependencyFindings(supportRequiring(AUTH, EXTERNAL, JOBS), only('item-list', 'job-catalog'), UNIVERSE);

    expect(findings.map((finding) => finding.message).join('\n')).toMatch(/auth-flow[\s\S]*external-catalog|external-catalog[\s\S]*auth-flow/u);
    expect(findings).toHaveLength(2);
  });

  it('落とした支え(使う側が範囲に無い)の前提は数えない', () => {
    const filtered = filterGeneratedByScope(supportRequiring(AUTH), only('table-items'), UNIVERSE, ROOTS).kept;

    expect(filtered.has(BROWSER_DEFENSE)).toBe(false);
    expect(generationDependencyFindings(filtered, only('table-items'), UNIVERSE)).toEqual([]);
  });

  it('前提の持ち主が一覧に無ければ、支えでも error にしない', () => {
    expect(generationDependencyFindings(supportRequiring(GHOST), only('item-list'), UNIVERSE)).toEqual([]);
  });

  it('宣言が無ければ見ない', () => {
    expect(generationDependencyFindings(supportRequiring(AUTH), NOT_DECLARED, UNIVERSE)).toEqual([]);
  });

  it('composeGenerationScope の入口も、出す支えの前提が範囲の外なら GenerationDependencyError で止める(C33)', () => {
    expect(() => composeGenerationScope(supportRequiring(AUTH), only('item-list'), UNIVERSE, DECLARED)).toThrow(GenerationDependencyError);
    expect(() => composeGenerationScope(supportRequiring(AUTH), only('item-list', 'auth-flow'), UNIVERSE, DECLARED)).not.toThrow();
  });

  it('前提の違う支えが 1 つの file に混ざるのは印の契約の誤り(印の形の署名に前提を含める)', () => {
    const mixed = filesOf([BROWSER_DEFENSE, [requiring([AUTH], supportFor([{ kind: 'screen' }], plain())), requiring([JOBS], supportFor([{ kind: 'screen' }], plain()))]]);

    expect(() => filterGeneratedByScope(mixed, NOT_DECLARED, UNIVERSE, ROOTS)).toThrow(GeneratorMarkError);
  });
});

describe('木にある範囲の外の生成物(outOfScopePresent)', () => {
  const full = (): Map<string, readonly FileSection[]> =>
    filesOf(
      [ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]],
      [SCREEN_PART, [ownedBy(ITEM_LIST, plain())]],
      [ACTION_TEST, [ownedBy([CHECKOUT, RETURN], plain())]],
      [SUPPORT_FILE, [supportFor([{ kind: 'table' }], plain())]],
      [SPEC_FILE, [plain()]],
    );
  const kept = (byFile: Map<string, readonly FileSection[]>): Map<string, readonly FileSection[]> =>
    filterGeneratedByScope(byFile, NOTHING, UNIVERSE, ROOTS).kept as Map<string, readonly FileSection[]>;

  it('落ちた file が木に無ければ何も出ない', () => {
    const byFile = full();

    expect(outOfScopePresent(byFile, kept(byFile), () => false)).toEqual([]);
  });

  it('落ちた file が木にあれば error。持ち主の種類と id・file を名指す', () => {
    const byFile = full();

    const findings = outOfScopePresent(byFile, kept(byFile), (file) => file === ACTION_ENTRY);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ verifier: 'C33', severity: 'error', location: { file: ACTION_ENTRY } });
    expect(findings[0]?.message).toContain(`範囲の外の action loan-checkout の生成物 ${ACTION_ENTRY} が木にあります`);
    expect(findings[0]?.suggestion).toContain('範囲に入れる');
    expect(findings[0]?.suggestion).toContain('削除');
  });

  it('持ち主が複数の file は、持ち主の全部を名指す', () => {
    const byFile = full();

    const message = outOfScopePresent(byFile, kept(byFile), (file) => file === ACTION_TEST)[0]?.message ?? '';

    expect(message).toContain('action loan-checkout');
    expect(message).toContain('action loan-return');
    expect(message).toContain(ACTION_TEST);
  });

  it('支えの file も、落ちて木にあれば error(file を名指す)', () => {
    const byFile = full();

    const findings = outOfScopePresent(byFile, kept(byFile), (file) => file === SUPPORT_FILE);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain(SUPPORT_FILE);
  });

  it('出す file(絞った後にも残るもの)は木にあっても error にしない', () => {
    const byFile = full();

    expect(outOfScopePresent(byFile, kept(byFile), (file) => file === SPEC_FILE)).toEqual([]);
  });

  it('木を調べるのは落ちた file だけ(出す file の有無は聞かない)', () => {
    const byFile = full();
    const asked: string[] = [];

    outOfScopePresent(byFile, kept(byFile), (file) => {
      asked.push(file);
      return false;
    });

    expect(asked.sort()).toEqual([ACTION_ENTRY, ACTION_TEST, SCREEN_PART, SUPPORT_FILE].sort());
  });

  it('範囲の外の file が複数、木にあれば、1 file につき 1 件', () => {
    const byFile = full();

    expect(outOfScopePresent(byFile, kept(byFile), () => true)).toHaveLength(4);
  });

  it('宣言が無ければ何も落ちず、何も出ない', () => {
    const byFile = full();
    const result = filterGeneratedByScope(byFile, NOT_DECLARED, UNIVERSE, ROOTS);

    expect(outOfScopePresent(byFile, result.kept, () => true)).toEqual([]);
  });
});

describe('組み立ての入口(composeGenerationScope)— generate と通し実行が同じ 1 本を呼ぶ', () => {
  const defense = (): Map<string, readonly FileSection[]> =>
    filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]], [BROWSER_DEFENSE, [requiring([JOBS], ownedBy(GUARANTEES, plain()))]], [SPEC_FILE, [plain()]]);

  it('キーが無くても印の契約を見る: 印の無い app 木の section は止める', () => {
    expect(() => composeGenerationScope(filesOf([ACTION_ENTRY, [plain()]]), NOT_DECLARED, UNIVERSE, DECLARED)).toThrow(GeneratorMarkError);
  });

  it('キーが無くて印が揃っていれば、入力と同じ map・落とした file 無し・報告無し(頼る辺も見ない)', () => {
    const byFile = defense();

    const result = composeGenerationScope(byFile, NOT_DECLARED, UNIVERSE, DECLARED);

    expect(result.kept).toBe(byFile);
    expect(result.dropped).toEqual([]);
    expect(result.report).toBeNull();
  });

  it('キーがあれば、絞った出力と報告を返す(絞る関数と同じ結果)', () => {
    const byFile = filesOf([ACTION_ENTRY, [ownedBy(CHECKOUT, plain())]], [SCREEN_PART, [ownedBy(ITEM_LIST, plain())]], [SPEC_FILE, [plain()]]);

    const result = composeGenerationScope(byFile, only('loan-checkout'), UNIVERSE, DECLARED);
    const direct = filterGeneratedByScope(byFile, only('loan-checkout'), UNIVERSE, ROOTS);

    expect([...result.kept.keys()]).toEqual([...direct.kept.keys()]);
    expect(result.dropped).toEqual([SCREEN_PART]);
    expect(result.report).toEqual(direct.report);
  });

  it('キーがあって、出す section の前提が範囲の外なら、頼る辺の error(findings つき)で止める', () => {
    const error = (() => {
      try {
        composeGenerationScope(defense(), only('guarantee-catalog'), UNIVERSE, DECLARED);
      } catch (thrownError) {
        return thrownError;
      }
      return null;
    })();

    expect(error).toBeInstanceOf(GenerationDependencyError);
    const findings = (error as GenerationDependencyError).findings;
    expect(findings.map((finding) => finding.verifier)).toEqual(['C33']);
    expect(findings[0]?.message).toContain('guarantee-catalog');
    expect(findings[0]?.message).toContain('job-catalog');
  });

  it('頼る辺は絞った後の出力に見る: 持ち主が範囲の外で落ちた section の前提では止めない', () => {
    expect(() => composeGenerationScope(defense(), only('loan-checkout'), UNIVERSE, DECLARED)).not.toThrow();
  });

  it('印の誤りと頼る辺の error が両方あるときは、印の誤りが先(頼る辺は壊れた印の上では判定しない)', () => {
    const byFile = filesOf([ACTION_ENTRY, [plain()]], [BROWSER_DEFENSE, [requiring([JOBS], ownedBy(GUARANTEES, plain()))]]);

    expect(() => composeGenerationScope(byFile, only('guarantee-catalog'), UNIVERSE, DECLARED)).toThrow(GeneratorMarkError);
  });

  it('頼る辺の error は GeneratorMarkError ではない(別の種類)', () => {
    expect(() => composeGenerationScope(defense(), only('guarantee-catalog'), UNIVERSE, DECLARED)).not.toThrow(GeneratorMarkError);
  });
});

describe('ownerScopeTest — 持ち主が範囲の中か(範囲を決める唯一の場所)', () => {
  it('宣言が無ければ、どの持ち主も範囲の中(一覧に無い持ち主も)', () => {
    const inScope = ownerScopeTest({ declared: false }, UNIVERSE);

    expect([CHECKOUT, ITEMS, GHOST].map(inScope)).toEqual([true, true, true]);
  });

  it('implemented: [] なら、一覧にある持ち主は全部が範囲の外。一覧に無い持ち主だけは範囲の中として扱う(file を落とす規則と同じ)', () => {
    const inScope = ownerScopeTest({ declared: true, ids: [] }, UNIVERSE);

    expect([CHECKOUT, RETURN, ITEM_LIST, ITEMS].map(inScope)).toEqual([false, false, false, false]);
    expect(inScope(GHOST)).toBe(true);
  });

  it('一部の宣言: 宣言した id の持ち主だけが範囲の中。判断は id の一致で、種類は一覧との照合にだけ使う', () => {
    const inScope = ownerScopeTest({ declared: true, ids: [CHECKOUT.id, ITEMS.id] }, UNIVERSE);

    expect([CHECKOUT, RETURN, ITEMS, ITEM_LIST].map(inScope)).toEqual([true, false, true, false]);
  });

  it('file を落とす判断と同じ答え: 持ち主が範囲の外のものだけが落ちる', () => {
    const scope: ProductImplemented = { declared: true, ids: [CHECKOUT.id] };
    const inScope = ownerScopeTest(scope, UNIVERSE);
    const files = new Map<string, readonly FileSection[]>(
      [CHECKOUT, RETURN].map((owner) => [`app/src/${owner.id}.ts`, [ownedBy(owner, { file: `app/src/${owner.id}.ts`, content: 'x' })]] as const),
    );

    const filtered = filterGeneratedByScope(files, scope, UNIVERSE, generationRootsOf(DECLARED));

    expect([CHECKOUT, RETURN].filter((owner) => !inScope(owner)).map((owner) => `app/src/${owner.id}.ts`)).toEqual(filtered.dropped);
  });
});
