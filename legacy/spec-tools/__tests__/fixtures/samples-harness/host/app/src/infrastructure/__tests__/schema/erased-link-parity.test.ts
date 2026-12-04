/**
 * **消去された行への紐づけの関所の閉世界** —— ライブ DB の `api` 関数のうち、`refuse_erased` を宣言した外部キーの列を
 * 関所なしに書く本文と、`freezes_personal` の表の個人列を入力の値で関所なしに書き換える本文が 1 本も無いこと
 * (点検 19 回目 A19-4・20 回目 A20-1。関所は掴んだ行と断る値が結びついていること = O20-2)。
 *
 * 仕様: docs/specs/backend/data/tables/{table}.md(`foreign_keys[].refuse_erased`)
 *       docs/specs/backend/guarantees.md(`erasure_honored`)
 *
 * 宣言は生成物(`lock-expectations.ts` の `refuseErasedKeys`)から引く(手で並べない)。読み方は `erased-link.ts`。
 * 名前を持たないので、別題材の通し実行(samples:db)からも回る。宣言の無い題材では関所を見るものが無い(fix19 の merge-check の samples の赤 5 題材)。
 */

import { describe, expect, it } from 'vitest';
import { refuseErasedKeys } from '@/domain/generated/lock-expectations';
import { withPg } from '../seed';
import { unguardedLinks, writesFrozen, writesLink } from './erased-link';

describe('消去された行への紐づけの関所(ライブ DB の api 関数)', () => {
  it('宣言した外部キーの列・凍結した個人列を書く本文は、指す行の掴みと、同じ値を見て断る拒否の語の関所を持つ', async () => {
    const functions = await withPg(async (pg) =>
      (
        await pg.query<{ name: string; body: string }>(
          `select p.proname as name, pg_get_functiondef(p.oid) as body
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'api' order by p.proname, p.oid`,
        )
      ).rows,
    );
    // api 関数を読めたこと(問い合わせが空振りしていない)。
    expect(functions.length).toBeGreaterThan(0);
    // 宣言した列を書く本文が見つかること(走査が空振りしていない)。このファイルは別題材の通し実行(samples:db)からも回り、
    // refuse_erased を宣言しない題材には見る関所が無いので、宣言が空のときだけ 0 本でよい(テストを飛ばす形にはしない)。
    const linking = functions.filter((fn) => refuseErasedKeys.some((key) => writesLink(fn.body, key)));
    expect(linking.length > 0 || refuseErasedKeys.length === 0, '宣言した列を書く本文が 1 本も見つからない(走査の空振り)').toBe(true);
    // 凍結を宣言した表の個人列を入力の値で書き換える本文も見つかること(凍結の走査の空振りの確かめ)。
    const freezing = functions.filter((fn) => refuseErasedKeys.some((key) => writesFrozen(fn.body, key)));
    expect(freezing.length > 0 || refuseErasedKeys.every((key) => key.freezes === undefined), '凍結した個人列を書く本文が 1 本も見つからない(走査の空振り)').toBe(true);
    const violations = functions.flatMap((fn) => unguardedLinks(fn.body, refuseErasedKeys).map((problem) => `${fn.name}: ${problem}`));
    expect(violations, violations.join('\n')).toEqual([]);
  });
});
