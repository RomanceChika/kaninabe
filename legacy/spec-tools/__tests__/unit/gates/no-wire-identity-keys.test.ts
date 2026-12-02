import { createRequire } from 'node:module';
import { join } from 'node:path';
import * as tsParser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import type { Rule } from 'eslint';
import { describe, expect, it } from 'vitest';
import { FRAMEWORK_LINT_CONFIG_DIR, detectRepoRoot } from '../../../lib/io/paths.js';
import type { ExternalCatalogSpec, IntegrationDecl } from '../../../lib/model/external/types.js';
import type { GenerateContext } from '../../../lib/gen-kit/generator.js';
import type { SpecModel } from '../../../lib/model/types.js';
import { inboundRouteGenerator } from '../../../lib/generate/render/code-inbound-route.js';
import { createGuardServices } from '../../../lib/guard/services.js';
import { integration as buildIntegration } from '../../helpers/external-builder.js';
import { TEST_LAYOUT, TEST_PLATFORM } from '../../helpers/platform.js';
import { TEST_ROOTS } from '../../helpers/product-roots.js';

/**
 * **`p_actor_*` を書くのは識別の口だけ**(自作規則 `layer/no-wire-identity-keys`)の単体テスト。
 *
 * DB の関数が信用する 2 つの値(`p_actor_id` / `p_actor_roles`)は、識別(`WireIdentity`)を受けた PostgREST の adapter だけが書く。
 * 規則は、`p_actor_` で始まる名前を持つ識別子・文字列リテラル・式の無いテンプレートを全部報告する。確かめるのは次の 5 点である。
 *
 *   1. 書き方の全部(キー・引用符つきのキー・計算キーの字面・メンバー参照・分割代入・文字列の引数・型リテラル・`Omit`)が赤になる。
 *      その中に、ロールに `system` を足す書き方と `p_actor_id: null` を書く書き方の 2 つの対照を含む
 *   2. 似た名前・コメント・別の引数は緑のまま
 *   3. **見ない下限**(連結や変数で組んだ名前・外から受けた引数の展開)は緑のまま通る。ここは実行時の拒否(`identityArgs`)が受け持つので、
 *      「通ること」をここで固定する(規則を広げたつもりで下限が動いたら、実行時の拒否の分担を見直す合図になる)
 *   3b. 規則は製品と仕組みの両方のプラグインに登録され、仕組み側の設定は `src` に当てる。鍵と識別を開く口の import の免除は adapter の 2 ファイルだけで、
 *       テストが識別を封じる口(`@kaninabe/runtime/testing/identity`・`testing/testing-seal`)の import には免除が無い(本番のコードから引けない守りはこの規則が持つ)
 *   4. 生成する受信口の配線(`code-inbound-route`)は、規則の下で 0 件である(生成物に免除の口を作らない)
 */

const toolRoot = detectRepoRoot(import.meta.dirname);
const load = createRequire(join(toolRoot, 'package.json'));
const ruleModule = load(join(toolRoot, FRAMEWORK_LINT_CONFIG_DIR, 'src', 'rules', 'no-wire-identity-keys.mjs')) as {
  readonly noWireIdentityKeys: Rule.RuleModule;
  readonly WIRE_IDENTITY_HOMES: readonly { readonly package: string; readonly file: string }[];
};
const rule = ruleModule.noWireIdentityKeys;

/** 規則を実際の ESLint(フラット config。TypeScript の構文を読む)に載せて本文を検査し、メッセージの数を返す。 */
function reports(source: string, file = 'sample.ts', ignores: readonly string[] = []): number {
  const linter = new Linter({ configType: 'flat' });
  const messages = linter.verify(
    source,
    [
      ...(ignores.length > 0 ? [{ ignores: [...ignores] }] : []),
      {
        files: ['**/*.ts', '**/*.tsx'],
        plugins: { layer: { rules: { 'no-wire-identity-keys': rule } } },
        rules: { 'layer/no-wire-identity-keys': 'error' },
        languageOptions: { parser: tsParser as Linter.Parser, ecmaVersion: 2022, sourceType: 'module' },
      },
    ],
    file,
  );
  const fatal = messages.filter((message) => message.fatal === true);
  if (fatal.length > 0) throw new Error(`構文を読めない: ${fatal[0]?.message ?? ''}`);
  return messages.filter((message) => message.ruleId === 'layer/no-wire-identity-keys').length;
}

/** 赤になる書き方(名前 → 本文)。 */
const RED: Readonly<Record<string, string>> = {
  'キー(対照: ロールに system を書く)': "const args = { p_loan_id: 'L1', p_actor_roles: ['system'] };",
  'キー(対照: p_actor_id に null を書く)': "const args = { p_loan_id: 'L1', p_actor_id: null };",
  '引用符つきのキー': "const args = { 'p_actor_id': 'u1' };",
  '計算キーの字面': "const args = { ['p_actor_roles']: [] };",
  'メンバー参照(ドット)': 'const id = args.p_actor_id;',
  'メンバー参照(括弧)': "const roles = args['p_actor_roles'];",
  '分割代入': 'const { p_actor_id } = args;',
  '分割代入(別名)': 'const { p_actor_roles: roles } = args;',
  'Object.fromEntries の文字列': "const args = Object.fromEntries([['p_actor_id', 'u1']]);",
  'Reflect.set の文字列': "Reflect.set(args, 'p_actor_roles', []);",
  '型リテラル': 'type Args = { p_actor_id: string };',
  'interface': 'interface Args { p_actor_roles: string[] }',
  'Omit の文字列': "type Args = Omit<Full, 'p_actor_id'>;",
  '式の無いテンプレート': 'const key = `p_actor_roles`;',
  '識別子': 'const p_actor_id = 1;',
  'ほかの p_actor_ で始まる名前': "const args = { p_actor_org_id: 'o1' };",
  // 式の無いテンプレートリテラルの型は、「`TemplateLiteral` を持つリテラル型」の節である(式を持つ形は別の節で、下の見ない下限)
  'テンプレートリテラルの型(式なし)': 'type K = `p_actor_id`;',
};

/** JSX の属性名は JSXIdentifier という別の節(`Identifier` だけを見る規則は取りこぼす)。`.tsx` で読む。 */
const RED_TSX: Readonly<Record<string, string>> = {
  'JSX の属性名': 'const row = <Row p_actor_id="u1" />;',
  'JSX の属性名(ロール)': "const row = <Row p_actor_roles={['system']} />;",
};

/** 識別を開く口(`@kaninabe/runtime/actor/wire`)の import は、書いてよい場所の外では全部赤になる(書き方ごと)。 */
const WIRE_IMPORT_RED: Readonly<Record<string, string>> = {
  '静的な import': "import { openIdentity } from '@kaninabe/runtime/actor/wire';",
  '型の import': "import type { OpenedIdentity } from '@kaninabe/runtime/actor/wire';",
  '副作用だけの import': "import '@kaninabe/runtime/actor/wire';",
  '動的な import(字面)': "const wire = await import('@kaninabe/runtime/actor/wire');",
  '名前つきの再輸出': "export { openIdentity } from '@kaninabe/runtime/actor/wire';",
  'すべての再輸出': "export * from '@kaninabe/runtime/actor/wire';",
  '型の位置の import 型': "type Opened = import('@kaninabe/runtime/actor/wire').OpenedIdentity;",
  '式の無いテンプレートの動的 import': 'const wire = await import(`@kaninabe/runtime/actor/wire`);',
  'require(字面)': "const wire = require('@kaninabe/runtime/actor/wire');",
  'require(式の無いテンプレート)': 'const wire = require(`@kaninabe/runtime/actor/wire`);',
  'import = require': "import wire = require('@kaninabe/runtime/actor/wire');",
};

/**
 * テストが識別を封じる口(`@kaninabe/runtime/testing/identity`。実体は `src/testing/testing-seal`)の import は、規則の対象のファイル
 * (本番のコード)では書き方を問わず赤になる。免除の 2 ファイルにも免除は無い(規則の単体では、どのファイルも同じ扱い)。
 */
const TEST_DOOR_RED: Readonly<Record<string, string>> = {
  '静的な import': "import { testIdentity } from '@kaninabe/runtime/testing/identity';",
  '型の import': "import type { OpenedTestIdentity } from '@kaninabe/runtime/testing/identity';",
  '副作用だけの import': "import '@kaninabe/runtime/testing/identity';",
  '動的な import(字面)': "const door = await import('@kaninabe/runtime/testing/identity');",
  '名前つきの再輸出': "export { testIdentity } from '@kaninabe/runtime/testing/identity';",
  'すべての再輸出': "export * from '@kaninabe/runtime/testing/identity';",
  '型の位置の import 型': "type T = typeof import('@kaninabe/runtime/testing/identity');",
  '実行時パッケージの内側からの相対 import(拡張子なし)': "import { testIdentity } from '../testing/testing-seal';",
  '相対 import(.js)': "import { testIdentity } from '../../testing/testing-seal.js';",
  '相対 import(.ts)': "import { testIdentity } from '../testing/testing-seal.ts';",
  '相対の動的 import': "const door = await import('../testing/testing-seal');",
  '相対の再輸出': "export { testIdentity } from '../testing/testing-seal';",
  '式の無いテンプレートの動的 import': 'const door = await import(`@kaninabe/runtime/testing/identity`);',
  '式の無いテンプレートの相対の動的 import': 'const door = await import(`../testing/testing-seal`);',
  'require(字面)': "const door = require('@kaninabe/runtime/testing/identity');",
  'require(式の無いテンプレート)': 'const door = require(`@kaninabe/runtime/testing/identity`);',
  'require(相対)': "const door = require('../testing/testing-seal');",
  'import = require': "import door = require('@kaninabe/runtime/testing/identity');",
  'import = require(相対)': "import door = require('../testing/testing-seal.js');",
};

/** テストの口に見えて、この規則の関わらないもの(別のテスト基盤の口・綴りが似た別の指定)。 */
const TEST_DOOR_GREEN: Readonly<Record<string, string>> = {
  '別のテスト基盤の口(testing/pg)': "import { insertOrder } from '@kaninabe/runtime/testing/pg/insert-order';",
  '別のテスト基盤の口(testing/harness)': "import type { HarnessPorts } from '@kaninabe/runtime/testing/harness/ports';",
  '綴りが似た別の口': "import { x } from '@kaninabe/runtime/testing/identity-notes';",
  '綴りが似た別の相対の指定': "import { x } from '../testing/testing-seals';",
  '綴りが似た別の相対の指定(接頭辞)': "import { x } from '../testing/my-testing-seal';",
  '同じ名前の別のフォルダ': "import { x } from '../other/testing-seal';",
  '区切りの途中までが同じフォルダ名': "import { x } from '../my-testing/testing-seal';",
  'import でない文字列': "const where = '@kaninabe/runtime/testing/identity';",
};

/** 識別を開く口の import に見えて、緑のまま通るもの。 */
const WIRE_IMPORT_GREEN: Readonly<Record<string, string>> = {
  '封じた識別の誤りの口(@kaninabe/runtime/actor)': "import { WireIdentityError } from '@kaninabe/runtime/actor';",
  '型の再輸出の口(@kaninabe/runtime/ports)': "import type { WireIdentity } from '@kaninabe/runtime/ports';",
  '綴りが似た別の口': "import { x } from '@kaninabe/runtime/actor/wirex';",
  'import でない文字列': "const where = '@kaninabe/runtime/actor/wire';",
};

/** 緑になる書き方。 */
const GREEN: Readonly<Record<string, string>> = {
  'p_actor_ にならない綴り(p_actorx)': 'const args = { p_actorx: 1 };',
  '語尾だけ(p_actor)': 'const args = { p_actor: 1 };',
  '実行者 ID の欄(actorId)': "const args = { actorId: 'u1', actorRoles: [] };",
  '識別でない引数': "const args = { p_event_id: 'e1', p_payload: {} };",
  'コメントの中の名前': '// p_actor_id はここに書かない\n/* p_actor_roles */\nconst args = 1;',
  '文の途中に載る文字列': "const message = 'キー p_actor_id は識別の口が書く';",
};

/** 見ない下限(通ること自体を固定する。実行時の拒否が受け持つ)。 */
const FLOOR: Readonly<Record<string, string>> = {
  '連結した名前': "const args = { ['p_actor' + '_id']: 'u1' };",
  '変数で組んだ名前': "const prefix = 'p_actor'; const args = { [`${prefix}_id`]: 'u1' };",
  '式のあるテンプレート': 'const args = { [`p_actor_${suffix}`]: 1 };',
  '外から受けた引数の展開': 'const args = { ...received, p_loan_id: loan };',
  '文字列の中の JSON': `const body = '{"p_actor_id":1}';`,
  // 式を持つテンプレートリテラルの型は TSTemplateLiteralType という別の節。式を持つテンプレート(上)と同じく見ない
  '式を持つテンプレートリテラルの型': 'type K = `p_actor_${string}`;',
  // import の指定を組み立てる形は見ない(パスや文字列の解決はしない)
  '連結した指定の動的 import': "const wire = await import('@kaninabe/runtime/' + 'actor/wire');",
  '式を持つテンプレートの指定の動的 import': 'const door = await import(`@kaninabe/runtime/testing/${name}`);',
  'createRequire の別名で呼ぶ': "const load = createRequire(import.meta.url); const wire = load('@kaninabe/runtime/actor/wire');",
  'createRequire の戻りを直に呼ぶ': "const door = createRequire(import.meta.url)('@kaninabe/runtime/testing/identity');",
  '正規化していない相対の指定(./ を挟む)': "import { x } from '../testing/./testing-seal';",
  '正規化していない相対の指定(// を挟む)': "import { x } from '../testing//testing-seal';",
};

describe('layer/no-wire-identity-keys(ESLint に載せた実測)', () => {
  it.each(Object.entries(RED))('赤: %s', (_name, source) => {
    expect(reports(source)).toBeGreaterThan(0);
  });

  it.each(Object.entries(RED_TSX))('赤(.tsx): %s', (_name, source) => {
    expect(reports(source, 'sample.tsx')).toBeGreaterThan(0);
  });

  it.each(Object.entries(WIRE_IMPORT_RED))('赤(識別を開く口の import): %s', (_name, source) => {
    expect(reports(source)).toBeGreaterThan(0);
  });

  it.each(Object.entries(TEST_DOOR_RED))('赤(テストの口の import): %s', (_name, source) => {
    expect(reports(source)).toBeGreaterThan(0);
  });

  it.each(Object.entries(TEST_DOOR_GREEN))('緑(テストの口に見えるもの): %s', (_name, source) => {
    expect(reports(source)).toBe(0);
  });

  it.each(Object.entries(WIRE_IMPORT_GREEN))('緑(識別を開く口に見えるもの): %s', (_name, source) => {
    expect(reports(source)).toBe(0);
  });

  it.each(Object.entries(GREEN))('緑: %s', (_name, source) => {
    expect(reports(source)).toBe(0);
  });

  it.each(Object.entries(FLOOR))('見ない下限(緑のまま通る。実行時の拒否が受け持つ): %s', (_name, source) => {
    expect(reports(source)).toBe(0);
  });

  it('1 つの本文に 2 つ書けば 2 件以上鳴る(最初の 1 件で止めない)', () => {
    expect(reports("const a = { p_actor_id: null, p_actor_roles: ['system'] };")).toBeGreaterThanOrEqual(2);
  });
});

describe('規則の登録と、仕組み側の設定', () => {
  it('製品のプラグインにも仕組みのプラグインにも登録される', () => {
    const registry = load('@kaninabe/lint-config/rules') as {
      readonly createLayerPlugin: (structure: unknown) => { readonly rules: Readonly<Record<string, unknown>> };
      readonly createFrameworkLayerPlugin: () => { readonly rules: Readonly<Record<string, unknown>> };
    };

    expect(Object.keys(registry.createLayerPlugin({ auxFiles: [], baseDirs: [] }).rules)).toContain('no-wire-identity-keys');
    expect(Object.keys(registry.createFrameworkLayerPlugin().rules)).toContain('no-wire-identity-keys');
  });

  it('免除の表は、鍵を書く 2 つのファイル(パッケージ全体ではない)だけを載せる', () => {
    expect(ruleModule.WIRE_IDENTITY_HOMES).toStrictEqual([
      { package: 'framework/adapters/postgrest', file: 'src/rpc/identity-args.ts' },
      { package: 'framework/adapters/postgrest', file: 'src/usecase/usecase.repository.ts' },
    ]);
  });

  const { frameworkSourceConfig, wireIdentityExemptions } = load('@kaninabe/lint-config/framework-source') as {
    readonly frameworkSourceConfig: (configUrl?: string | URL) => readonly {
      readonly files?: readonly string[];
      readonly ignores?: readonly string[];
      readonly rules?: Readonly<Record<string, unknown>>;
    }[];
    readonly wireIdentityExemptions: (configUrl: string | URL | undefined) => readonly string[];
  };

  const HOME_FILES = ['src/rpc/identity-args.ts', 'src/usecase/usecase.repository.ts'];

  it('免除の関数は、PostgREST の adapter のパッケージの設定にだけ、表の `file` のとおりの 2 ファイルを返す(ほかのパッケージ・置き場の無い呼び手には空)', () => {
    expect(wireIdentityExemptions(new URL('file:///work/framework/adapters/postgrest/eslint.config.mjs'))).toEqual(HOME_FILES);
    expect(wireIdentityExemptions(new URL('file:///work/framework/runtime/eslint.config.mjs'))).toEqual([]);
    expect(wireIdentityExemptions(new URL('file:///work/framework/adapters/postgrest-other/eslint.config.mjs'))).toEqual([]);
    expect(wireIdentityExemptions(new URL('file:///work/framework/adapters/supabase-session/eslint.config.mjs'))).toEqual([]);
    expect(wireIdentityExemptions(undefined)).toEqual([]);
  });

  /** 仕組み側の実際の設定(規則を載せたブロックだけ)で 1 ファイルを検査し、規則の報告を返す。 */
  function underConfig(packageDir: string, source: string, file: string): readonly { readonly severity: number }[] {
    const blocks = frameworkSourceConfig(new URL(`file:///work/${packageDir}/eslint.config.mjs`)).filter(
      (block) => block.rules !== undefined && 'layer/no-wire-identity-keys' in block.rules,
    ) as unknown as Linter.Config[];
    const linter = new Linter({ configType: 'flat' });
    const messages = linter.verify(
      source,
      [{ files: ['**/*.ts'], languageOptions: { parser: tsParser as Linter.Parser, ecmaVersion: 2022, sourceType: 'module' } }, ...blocks],
      file,
    );
    return messages.filter((message) => message.ruleId === 'layer/no-wire-identity-keys');
  }

  const RUNTIME = 'framework/runtime';
  const ADAPTER = 'framework/adapters/postgrest';
  const DOOR = "import { testIdentity } from '@kaninabe/runtime/testing/identity';";
  const KEYS = "const args = { p_actor_id: 'u1' };";
  const WIRE = "import { openIdentity } from '@kaninabe/runtime/actor/wire';";

  it('仕組み側の設定は src に error で掛け、テストと規則自身の置き場を外す(実測)', () => {
    const hits = underConfig(RUNTIME, KEYS, 'src/operation/x.ts');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((hit) => hit.severity === 2)).toBe(true);
    for (const file of ['src/operation/__tests__/x.ts', 'src/operation/x.test.ts', 'src/rules/x.ts', 'src/x.mjs']) {
      expect(underConfig(RUNTIME, KEYS, file), file).toEqual([]);
    }
  });

  it('免除は adapter の 2 ファイルの、鍵と識別を開く口の import だけ(同じ本文が adapter のほかのファイル・ほかのパッケージでは赤)', () => {
    for (const home of HOME_FILES) {
      expect(underConfig(ADAPTER, `${KEYS}\n${WIRE}`, home), home).toEqual([]);
    }
    expect(underConfig(ADAPTER, `${KEYS}\n${WIRE}`, 'src/rpc/handwritten-rpc.ts').length).toBeGreaterThanOrEqual(2);
    for (const home of HOME_FILES) {
      expect(underConfig(RUNTIME, `${KEYS}\n${WIRE}`, home).length, home).toBeGreaterThanOrEqual(2);
    }
  });

  it('テストの口(`@kaninabe/runtime/testing/identity`)の import は免除が無い: 免除の 2 ファイルでも、runtime の本番のコードでも赤で、テストのファイルでは規則が掛からない', () => {
    for (const home of HOME_FILES) {
      expect(underConfig(ADAPTER, DOOR, home).length, home).toBeGreaterThan(0);
    }
    expect(underConfig(ADAPTER, DOOR, 'src/rpc/handwritten-rpc.ts').length).toBeGreaterThan(0);
    expect(underConfig(RUNTIME, DOOR, 'src/operation/_template/transition.ts').length).toBeGreaterThan(0);
    expect(underConfig(ADAPTER, DOOR, 'src/rpc/__tests__/x.test.ts')).toEqual([]);
    expect(underConfig(RUNTIME, "import { testIdentity } from '../testing/testing-seal';", 'src/inbound/__tests__/x.test.ts')).toEqual([]);
  });
});

describe('生成する受信口の配線は規則の下で 0 件', () => {
  /** 受信の行 1 本(図書館の貸出を扱う請求の通知の題材)。 */
  function integration(): IntegrationDecl {
    return buildIntegration('billing_hook', {
      service: 'billing',
      direction: 'inbound',
      effect: 'write',
      port: 'BillingReceiver',
      adapter: 'app/src/infrastructure/billing/receive.ts',
      config: ['BILLING_WEBHOOK_SECRET'],
      degrade: 'refuse',
      retry: 'none',
      idempotency: '外部イベント ID の一意制約',
      signature: 'hmac_sha256',
      signatureKey: 'BILLING_WEBHOOK_SECRET',
      eventIdTable: 'table-billing_events',
      emits: 'invoice.settle',
      migration: '20260912000001_inbound_billing_hook.sql',
      onConflict: 'retry',
      sends: { fields: [], text: '受け取るだけ' },
      summary: '請求サービスの通知を受け取る',
    });
  }

  /** 生成器へ渡す文脈(外部連携カタログだけを見る生成器なので他は空でよい)。 */
  function wiring(): string {
    const catalog: ExternalCatalogSpec = {
      id: 'external-catalog',
      vocabulary: { service: [] },
      integrations: [integration()],
      testCases: [],
      location: { file: 'docs/specs/backend/external.md' },
    };
    const context = {
      guards: createGuardServices(),
      roots: TEST_ROOTS,
      platform: TEST_PLATFORM,
      layout: TEST_LAYOUT,
      external: { available: true, catalog },
    } as unknown as GenerateContext;
    return inboundRouteGenerator.generate({} as SpecModel, context).find((section) => section.file.includes('composition'))?.content ?? '';
  }

  it('配線は識別の口を通して RPC を呼び、p_actor_* の綴りを持たない(空振りの緑にしない)', () => {
    const source = wiring();

    expect(source).toContain('identityArgs(');
    expect(reports(source, 'app/src/composition/inbound/billing_hook.ts')).toBe(0);
  });
});
