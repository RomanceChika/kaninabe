/**
 * 生成物の import の閉包を調べる道具(`helpers/import-closure.ts`)。
 *
 * 閉包の test が頼る目なので、見落とし(コメントの指定を数える・別名を解けない・未知のパッケージを通す)と
 * 誤検出(型だけの import や動的 import を見逃す)の両方をここで固定する。
 */

import { describe, expect, it } from 'vitest';
import { layoutModule, layoutPath } from '../../../lib/model/product/layout.js';
import { TEST_LAYOUT } from '../../helpers/platform.js';
import { FRAMEWORK_PACKAGES, importClosure, importSpecifiers, lintWiringTestAllowance, matchEmitted, THIRD_PARTY_ALLOWLIST } from '../../helpers/import-closure.js';

/** 別名の綴りと土台の置き場は配置から引く(綴りを書かない)。 */
const ALIAS = layoutModule(TEST_LAYOUT, 'source-root') ?? '';
const ALIAS_ROOT = layoutPath(TEST_LAYOUT, 'app', 'source-root') ?? '';
const OPTIONS = { aliasModule: ALIAS, aliasRoot: ALIAS_ROOT } as const;

/** 出した file 1 つ(`from`)と、その他の出した file(中身は空)で閉包を見る。 */
function closureOf(source: string, others: readonly string[] = []): ReturnType<typeof importClosure> {
  const emitted = new Map<string, string>([[`${ALIAS_ROOT}/composition/loan/checkout.ts`, source]]);
  for (const other of others) emitted.set(other, '');
  return importClosure(emitted, OPTIONS);
}

describe('importSpecifiers', () => {
  it('静的 import・副作用 import・export from・型だけの import・リテラルの動的 import を拾う', () => {
    const source = [
      "import a from './a';",
      "import { b } from '../b';",
      "import './side';",
      "import type { C } from './c-types';",
      "export { d } from './d';",
      "export * from './e';",
      "const f = await import('./f');",
    ].join('\n');

    expect(importSpecifiers(source)).toEqual(['./a', '../b', './side', './c-types', './d', './e', './f']);
  });

  it('コメントの中の指定は数えない(行コメント・ブロック・JSDoc)', () => {
    const source = [
      '/**',
      " * 前置きの説明: import { x } from './in-jsdoc' はここでは読まない。",
      ' */',
      "// import y from './in-line-comment';",
      "/* import('./in-block') */",
      "import real from './real';",
    ].join('\n');

    expect(importSpecifiers(source)).toEqual(['./real']);
  });

  it('文字列の中の import 風の文は数えない', () => {
    expect(importSpecifiers("const note = \"import z from './in-string'\";\nconst t = `import('./in-template')`;")).toEqual([]);
  });

  it('リテラルでない動的 import は拾わない(指定が決まらない)', () => {
    expect(importSpecifiers('const m = await import(name);')).toEqual([]);
  });
});

describe('importClosure: 相対と別名', () => {
  it('出した file に解ける相対の指定は閉じている(拡張子の補い・ts / tsx / index)', () => {
    const base = `${ALIAS_ROOT}/composition/loan`;
    const closure = closureOf(
      ["import a from './a';", "import b from './b';", "import c from '../shared';"].join('\n'),
      [`${base}/a.ts`, `${base}/b.tsx`, `${ALIAS_ROOT}/composition/shared/index.ts`],
    );

    expect(closure).toEqual({ handWritten: [], unknownPackages: [] });
  });

  it('別名(配置の綴り)は土台の置き場の下に解く', () => {
    const closure = closureOf(`import x from '${ALIAS}/domain/generated/x';`, [`${ALIAS_ROOT}/domain/generated/x.ts`]);

    expect(closure.handWritten).toEqual([]);
  });

  it('出した file に無い相対・別名の指定は手書きとして、どの file の・どの指定かを添えて返す', () => {
    const closure = closureOf(`import h from './hooks';\nimport s from '${ALIAS}/infrastructure/supabase/db-ports';`);

    expect(closure.handWritten).toEqual([
      { from: `${ALIAS_ROOT}/composition/loan/checkout.ts`, specifier: './hooks', resolved: `${ALIAS_ROOT}/composition/loan/hooks` },
      {
        from: `${ALIAS_ROOT}/composition/loan/checkout.ts`,
        specifier: `${ALIAS}/infrastructure/supabase/db-ports`,
        resolved: `${ALIAS_ROOT}/infrastructure/supabase/db-ports`,
      },
    ]);
  });

  it('動的 import・export from・型だけの import も手書きなら拾う', () => {
    const closure = closureOf(
      ["const m = await import('./dyn');", "export { v } from './re';", "import type { T } from './ty';"].join('\n'),
    );

    expect(closure.handWritten.map((edge) => edge.specifier)).toEqual(['./dyn', './re', './ty']);
  });

  it('コメントの中だけにある指定は手書きに数えない', () => {
    const closure = closureOf(["// import hooks from './hooks'", '/** 手書きの `./preflight` を読む */', 'export const x = 1;'].join('\n'));

    expect(closure).toEqual({ handWritten: [], unknownPackages: [] });
  });

  it('ESM の綴り(`./x.js`・`./y.jsx`・`./z.mjs`)は、出した file の `.ts` / `.tsx` / `.mts` に解ける', () => {
    const base = `${ALIAS_ROOT}/composition/loan`;
    const closure = closureOf(
      ["import a from './a.js';", "import b from './b.jsx';", "import c from './c.mjs';", `import d from '${ALIAS}/domain/generated/d.js';`].join('\n'),
      [`${base}/a.ts`, `${base}/b.tsx`, `${base}/c.mts`, `${ALIAS_ROOT}/domain/generated/d.ts`],
    );

    expect(closure).toEqual({ handWritten: [], unknownPackages: [] });
  });

  it('`.js` の綴りでも、出した file に当たらなければ手書きとして数える', () => {
    const closure = closureOf("import h from './hooks.js';");

    expect(closure.handWritten.map((edge) => edge.specifier)).toEqual(['./hooks.js']);
  });

  it('別名の綴りか土台の置き場が空なら、読み替えずに止める', () => {
    const emitted = new Map([[`${ALIAS_ROOT}/x.ts`, "import a from '/etc/passwd';"]]);

    expect(() => importClosure(emitted, { aliasModule: '', aliasRoot: ALIAS_ROOT })).toThrow();
    expect(() => importClosure(emitted, { aliasModule: ALIAS, aliasRoot: '' })).toThrow();
  });

  it('css など import を持たない file は読まない(出した file の集合には入る)', () => {
    const emitted = new Map([
      [`${ALIAS_ROOT}/app/_screens/generated/a.tsx`, "import s from './a.module.css';"],
      [`${ALIAS_ROOT}/app/_screens/generated/a.module.css`, "@import './nowhere.css';"],
    ]);

    expect(importClosure(emitted, OPTIONS)).toEqual({ handWritten: [], unknownPackages: [] });
  });
});

describe('importClosure: 裸のパッケージ', () => {
  it('node: と組み込み・仕組みの実行時パッケージ・許可表・@supabase/* は通る(部分パスも名前で見る)', () => {
    const closure = closureOf(
      [
        "import fs from 'node:fs';",
        "import path from 'path';",
        "import { x } from '@kaninabe/runtime/ports';",
        "import { redirect } from 'next/navigation';",
        "import { createServerClient } from '@supabase/ssr';",
        "import { z } from 'zod';",
        "import { it } from 'vitest';",
        "import 'server-only';",
        "import pg from 'pg';",
        "import React from 'react';",
      ].join('\n'),
    );

    expect(closure).toEqual({ handWritten: [], unknownPackages: [] });
  });

  it('仕組みの実行時パッケージは名前で許す。`@kaninabe/*` の知らない名前は通さない', () => {
    const closure = closureOf(
      [...FRAMEWORK_PACKAGES.map((name) => `import a from '${name}/sub';`), "import u from '@kaninabe/unknown-pkg';", "import f from '@kaninabe-fake/x';"].join('\n'),
    );

    expect(closure.unknownPackages.map((edge) => edge.specifier)).toEqual(['@kaninabe/unknown-pkg', '@kaninabe-fake/x']);
  });

  it('仕組みの実行時パッケージの表は閉じた定数', () => {
    expect([...FRAMEWORK_PACKAGES].sort()).toEqual(['@kaninabe/adapter-postgrest', '@kaninabe/adapter-supabase-session', '@kaninabe/runtime']);
  });

  it('配線の見張りテスト 1 枚だけが eslint と @kaninabe/lint-config を import でき、ほかの生成物が import すれば未知として返る', () => {
    const wiring = [...lintWiringTestAllowance(TEST_LAYOUT, 'app').keys()];
    const source = "import { ESLint } from 'eslint';\nimport { x } from '@kaninabe/lint-config/wiring';";
    const emitted = new Map<string, string>([
      [wiring[0] ?? '', source],
      [`${ALIAS_ROOT}/composition/loan/checkout.ts`, source],
    ]);

    const closure = importClosure(emitted, { ...OPTIONS, perFilePackages: lintWiringTestAllowance(TEST_LAYOUT, 'app') });

    expect(wiring).toHaveLength(1);
    expect(closure.unknownPackages.map((edge) => [edge.from, edge.specifier])).toEqual([
      [`${ALIAS_ROOT}/composition/loan/checkout.ts`, 'eslint'],
      [`${ALIAS_ROOT}/composition/loan/checkout.ts`, '@kaninabe/lint-config/wiring'],
    ]);
    expect(importClosure(emitted, OPTIONS).unknownPackages.filter((edge) => edge.from === wiring[0])).toHaveLength(2);
  });

  it('許可表に無い裸のパッケージは未知として返す(名前空間つきも)', () => {
    const closure = closureOf("import l from 'left-pad';\nimport e from '@evil/pkg/x';");

    expect(closure.unknownPackages.map((edge) => edge.specifier)).toEqual(['left-pad', '@evil/pkg/x']);
    expect(closure.unknownPackages[0]).toMatchObject({ from: `${ALIAS_ROOT}/composition/loan/checkout.ts`, resolved: null });
    expect(closure.handWritten).toEqual([]);
  });

  it('許可表の名前に似ただけのパッケージは通さない(名前の完全一致)', () => {
    const closure = closureOf("import a from 'zod-fake';\nimport b from 'nextjs';\nimport c from 'react-dom';\nimport d from '@supabase-fake/x';");

    expect(closure.unknownPackages.map((edge) => edge.specifier)).toEqual(['zod-fake', 'nextjs', 'react-dom', '@supabase-fake/x']);
  });

  it('許可表は閉じた定数で、レビューした名前だけを持つ', () => {
    expect([...THIRD_PARTY_ALLOWLIST].sort()).toEqual(['next', 'pg', 'react', 'server-only', 'vitest', 'zod']);
  });

  it('コメントの中の未知のパッケージは数えない', () => {
    expect(closureOf("// import l from 'left-pad'\nexport const x = 1;").unknownPackages).toEqual([]);
  });
});

describe('matchEmitted', () => {
  it('拡張子を補って出した file に当たり、当たらなければ null', () => {
    const files = new Set(['a/x.ts', 'a/y.tsx', 'a/z/index.ts', 'a/w.css']);

    expect(matchEmitted('a/x', files)).toBe('a/x.ts');
    expect(matchEmitted('a/y', files)).toBe('a/y.tsx');
    expect(matchEmitted('a/z', files)).toBe('a/z/index.ts');
    expect(matchEmitted('a/w.css', files)).toBe('a/w.css');
    expect(matchEmitted('a/none', files)).toBeNull();
  });
});
