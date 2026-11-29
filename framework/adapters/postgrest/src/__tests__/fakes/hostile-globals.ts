/**
 * 同じ realm の組み込みを、**敵対的な版**へ一時的に差し替えて同期の関数を走らせる(識別が送る引数になるまでの道が、これらに頼らないことを見る)。
 *
 * 差し替えるのは次の組み込みで、**これだけが固定の範囲である**(`HOSTILE_PATCHES`)。
 *   - `Array.prototype[Symbol.iterator]`(展開構文・`for...of`・`Array.from` の反復の道)
 *   - `Object.entries` / `Object.fromEntries`
 *   - `Array.prototype` の `map` / `filter` / `concat` / `push` / `some` / `includes` / `indexOf` / `slice` / `flat`
 * それぞれ、使えば結果が壊れる値(空・偽・別の欄)を返す。`Object.keys`・`Object.defineProperty`・`Object.hasOwn`・`Array.isArray`・
 * `Object.freeze`・添字の読み書き・`Reflect` など、ここに無い組み込みの差し替えは、**この道の脅威の範囲に入れない**(試していない)。
 *
 * 差し替えは `run` が返る(または投げる)までで、`finally` で元に戻す。`run` の中では `expect` も `console` も呼ばない(差し替えた組み込みに頼るため)。
 */

/** 差し替える対象の名前(テストが「何を固定したか」を文面に出すために公開する)。 */
export const HOSTILE_PATCHES = [
  'Array.prototype[Symbol.iterator]',
  'Object.entries',
  'Object.fromEntries',
  'Array.prototype.map',
  'Array.prototype.filter',
  'Array.prototype.concat',
  'Array.prototype.push',
  'Array.prototype.some',
  'Array.prototype.includes',
  'Array.prototype.indexOf',
  'Array.prototype.slice',
  'Array.prototype.flat',
] as const;

type Patch = { readonly target: object; readonly key: PropertyKey; readonly value: unknown };

/** 差し替えの一覧(対象・名前・敵対的な値)。 */
function patches(): readonly Patch[] {
  const proto = Array.prototype as unknown as Record<string, unknown>;
  return [
    {
      target: Array.prototype,
      key: Symbol.iterator,
      value: function* hostile(): Generator<string> {
        yield 'p_hostile';
      },
    },
    { target: Object, key: 'entries', value: () => [['p_hostile', true]] },
    { target: Object, key: 'fromEntries', value: () => ({ p_hostile: true }) },
    { target: proto, key: 'map', value: () => [] },
    { target: proto, key: 'filter', value: () => [] },
    { target: proto, key: 'concat', value: () => ['p_hostile'] },
    { target: proto, key: 'push', value: () => 0 },
    { target: proto, key: 'some', value: () => false },
    { target: proto, key: 'includes', value: () => false },
    { target: proto, key: 'indexOf', value: () => -1 },
    { target: proto, key: 'slice', value: () => [] },
    { target: proto, key: 'flat', value: () => ['p_hostile'] },
  ];
}

/**
 * 敵対的な組み込みの下で `run` を走らせ、結果を返す(元に戻すのは `finally`)。
 *
 * @param run - 同期の関数(中で `expect` と `console` を呼ばない)
 * @returns `run` の戻り
 */
export function underHostileGlobals<T>(run: () => T): T {
  const saved = patches().map((patch) => ({ patch, original: Object.getOwnPropertyDescriptor(patch.target, patch.key) as PropertyDescriptor }));
  try {
    for (let index = 0; index < saved.length; index += 1) {
      const { patch } = saved[index] as (typeof saved)[number];
      Object.defineProperty(patch.target, patch.key, { value: patch.value, writable: true, configurable: true, enumerable: false });
    }
    return run();
  } finally {
    // 差し替えの下で走るので、反復子を使わず添字で戻す(`for...of` は差し替えた反復子に頼ってしまう)。
    for (let index = 0; index < saved.length; index += 1) {
      const { patch, original } = saved[index] as (typeof saved)[number];
      Object.defineProperty(patch.target, patch.key, original);
    }
  }
}
