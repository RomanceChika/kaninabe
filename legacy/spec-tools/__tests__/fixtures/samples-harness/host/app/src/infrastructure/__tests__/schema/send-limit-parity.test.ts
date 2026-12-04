/**
 * **送信の上限の実 DB の挙動** —— 生成物 `send-limit-expectations.ts` の宣言の全部について、実 DB の関数が宣言どおりに数え・拒み・掴み・積むこと。
 *
 * 仕様: docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md §送信の上限
 *       docs/specs/backend/data/tables/jobs.md
 *
 * 本文の字面は data-table-parity が md5 で、掴む順は lock-order-parity が呼び出しの位置に差し込んで見る。ここは**挙動**を見る ——
 * 宣言の値(本数・幅・語・種別・鍵)から期待を組み、関数を直に呼んで突き合わせる(アプリの語は 1 つも書かない。宣言を変えれば期待も変わる)。
 * 各ケースは 1 本の取引の中で行い、最後に巻き戻す(ジョブの行を残さない。`now()` は取引の中で一定なので、時刻を `now() - …` で置ける)。
 *
 * 見ないもの: 鍵の `blocked`(送れない状態の行)は鍵が指す表の行を宣言から置けないので、ここでは実測しない(本文の字面は data-table-parity、
 * 製品の拒否は製品の統合テストが実測する)。
 */

import type { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import { sendLimitExpectations, type SendLimitExpectation } from '@/domain/generated/send-limit-expectations';
import { withPg } from '../seed';

/** 宣言の全部(関数名と期待)。 */
const LIMITS: readonly (readonly [string, SendLimitExpectation])[] = Object.entries(sendLimitExpectations);

/** 種別の宣言の外にいる種別(どの宣言にも無い綴り)。 */
const OUTSIDE_TYPE = 'send_limit_probe_outside';

/** 実 DB の送信の上限の関数の名前(public の `send_limit_` の全部)。 */
async function liveNames(): Promise<string[]> {
  return withPg(async (pg) => {
    const { rows } = await pg.query<{ name: string }>(
      `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'send\\_limit\\_%' order by p.proname`,
    );
    return rows.map((row) => row.name);
  });
}

/** 範囲の幅(`{n} {minute|hour|day}s`)を秒にする。 */
function seconds(per: string): number {
  const [count = '0', unit = ''] = per.split(' ');
  const scale: Readonly<Record<string, number>> = { minute: 60, hour: 3600, day: 86400 };
  const factor = scale[unit.replace(/s$/, '')];
  if (factor === undefined) throw new Error(`範囲の幅 ${per} を読めません`);
  return Number(count) * factor;
}

/** 呼び出しの引数(種別・鍵・payload の欄の順)。 */
function argsOf(expectation: SendLimitExpectation, type: string, values: Readonly<Record<string, string>>): unknown[] {
  return [type, ...expectation.keys.map((key) => values[key.name]), ...expectation.payload.map((field) => `probe ${field}`)];
}

/** 関数を呼ぶ文(引数は位置で渡す)。 */
function callSql(name: string, expectation: SendLimitExpectation): string {
  return `select public.${name}(${expectation.args.map((type, index) => `$${String(index + 1)}::${type}`).join(', ')}) as id`;
}

/** 鍵の値を新しく作る(ほかのケースの行と混ざらない)。 */
function freshKeys(expectation: SendLimitExpectation): Record<string, string> {
  return Object.fromEntries(expectation.keys.map((key) => [key.name, crypto.randomUUID()]));
}

/** ジョブを 1 本置く(`ago` 秒前・payload は渡した鍵だけ)。 */
async function seedJob(pg: Client, type: string, payload: Readonly<Record<string, string>>, ago: number): Promise<void> {
  const id = crypto.randomUUID();
  await pg.query(
    `insert into public.jobs (id, type, payload, idempotency_key, created_at) values ($1, $2, $3::jsonb, $4, now() - make_interval(secs => $5))`,
    [id, type, JSON.stringify(payload), `${type}:${id}`, ago],
  );
}

/** 失敗を捕まえる(成功なら null)。 */
async function failureOf(pg: Client, sql: string, args: readonly unknown[]): Promise<{ code?: string; detail?: string; hint?: string; message: string } | null> {
  await pg.query('savepoint probe');
  try {
    await pg.query(sql, [...args]);
    await pg.query('release savepoint probe');
    return null;
  } catch (error) {
    await pg.query('rollback to savepoint probe');
    return error as { code?: string; detail?: string; hint?: string; message: string };
  }
}

/** 1 本の取引の中で実行し、最後に巻き戻す。 */
async function inRollback(run: (pg: Client) => Promise<void>): Promise<void> {
  await withPg(async (pg) => {
    await pg.query('begin');
    try {
      await run(pg);
    } finally {
      await pg.query('rollback');
    }
  });
}

/** 取引の `now()`(UNIX 時刻の秒。マイクロ秒まで。ミリ秒の Date に丸めると秒の切り上げが 1 秒ずれうる)。 */
async function nowOf(pg: Client): Promise<number> {
  const { rows } = await pg.query<{ now: string }>('select extract(epoch from now())::text as now');
  return Number(rows[0]?.now ?? 0);
}

/** 置いたジョブ(鍵・何秒前)から、宣言が期待する拒否(最初に当たった上限の語と、当たった上限の全部の最も遅い時刻)を組む。 */
function expectedRefusal(expectation: SendLimitExpectation, jobs: readonly { readonly key: string; readonly ago: number }[], now: number): { word: string; hint: string } | null {
  let word: string | null = null;
  let retry = -Infinity;
  for (const limit of expectation.limits) {
    const within = jobs
      .filter((job) => job.key === limit.key && job.ago < seconds(limit.per))
      .map((job) => now - job.ago)
      .sort((a, b) => b - a);
    if (within.length < limit.max) continue;
    word ??= limit.word;
    retry = Math.max(retry, (within[limit.max - 1] ?? 0) + seconds(limit.per));
  }
  return word === null ? null : { word, hint: new Date(Math.ceil(retry) * 1000).toISOString().replace('.000Z', 'Z') };
}

describe('送信の上限の実 DB の挙動(send-limit-expectations の全部)', () => {
  it('送信の上限の関数は宣言どおりの署名と定義者の権限で実 DB に在り、面のロールからは呼べない(名前の閉世界)', async () => {
    await withPg(async (pg) => {
      const { rows } = await pg.query<{ name: string; args: string; params: string[] | null; definer: boolean; returns: string; anon: boolean; authenticated: boolean }>(
        `select p.proname as name, oidvectortypes(p.proargtypes) as args, p.proargnames as params, p.prosecdef as definer,
                format_type(p.prorettype, null) as returns,
                has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('authenticated', p.oid, 'execute') as authenticated
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname like 'send\\_limit\\_%'
         order by p.proname`,
      );
      expect(rows.map((row) => row.name)).toEqual(LIMITS.map(([name]) => name).sort());
      for (const [name, expectation] of LIMITS) {
        const row = rows.find((candidate) => candidate.name === name);
        expect(row, name).toMatchObject({
          args: expectation.args.join(', '),
          params: [...expectation.params],
          definer: true,
          returns: 'uuid',
          anon: false,
          authenticated: false,
        });
      }
    });
  });

  it('上限ごとに、範囲の中に max 本あれば宣言の語と次に送れる時刻で拒み、max - 1 本なら鍵と欄を payload に載せて 1 本積む(範囲の外・種別の外は数えない)', async () => {
    // 回す母集合は実 DB の送信の上限の全部と同じ(宣言が無い製品は 0 本どうしで一致し、回すものが無い)。
    expect(await liveNames()).toEqual(LIMITS.map(([name]) => name).sort());
    for (const [name, expectation] of LIMITS) {
      for (const limit of expectation.limits) {
        await inRollback(async (pg) => {
          const keys = freshKeys(expectation);
          const type = expectation.types[0] ?? '';
          const step = Math.floor(seconds(limit.per) / (limit.max + 1));
          const placed: { key: string; ago: number }[] = [];
          // 範囲の外と、種別の外は数えない(同じ鍵で max 本ずつ置いても拒まれない)。
          for (let index = 0; index < limit.max; index += 1) {
            await seedJob(pg, type, { [limit.key]: keys[limit.key] ?? '' }, seconds(limit.per) + 60 + index);
            placed.push({ key: limit.key, ago: seconds(limit.per) + 60 + index });
            await seedJob(pg, OUTSIDE_TYPE, { [limit.key]: keys[limit.key] ?? '' }, step);
          }
          for (let index = 0; index < limit.max - 1; index += 1) {
            const ago = step * (index + 1);
            await seedJob(pg, type, { [limit.key]: keys[limit.key] ?? '' }, ago);
            placed.push({ key: limit.key, ago });
          }
          const now = await nowOf(pg);
          const label = `${name} の ${limit.word}`;
          expect(expectedRefusal(expectation, placed, now), label).toBeNull();
          await pg.query('savepoint accepted');
          const { rows } = await pg.query<{ id: string }>(callSql(name, expectation), argsOf(expectation, type, keys));
          const job = await pg.query<{ type: string; payload: Record<string, string>; idempotency_key: string }>('select type, payload, idempotency_key from public.jobs where id = $1', [rows[0]?.id]);
          expect(job.rows[0], label).toEqual({
            type,
            payload: Object.fromEntries<string>([
              ...expectation.keys.map((key): [string, string] => [key.name, keys[key.name] ?? '']),
              ...expectation.payload.map((field): [string, string] => [field, `probe ${field}`]),
            ]),
            idempotency_key: `${type}:${rows[0]?.id ?? ''}`,
          });
          await pg.query('rollback to savepoint accepted');
          // max 本目を範囲の中に置くと拒む。
          const ago = step * limit.max;
          await seedJob(pg, type, { [limit.key]: keys[limit.key] ?? '' }, ago);
          placed.push({ key: limit.key, ago });
          const refused = await failureOf(pg, callSql(name, expectation), argsOf(expectation, type, keys));
          const expected = expectedRefusal(expectation, placed, now);
          expect(expected?.word, label).toBeDefined();
          expect(refused, label).toMatchObject({ code: 'UC412', message: `usecase_guard:${expectation.event}`, detail: expected?.word, hint: expected?.hint });
        });
      }
    }
  });

  it('種別が宣言の外なら何も積まずに例外で返す(数える種別と積む種別は同じ 1 つの並び)', async () => {
    // 回す母集合は実 DB の送信の上限の全部と同じ(宣言が無い製品は 0 本どうしで一致し、回すものが無い)。
    expect(await liveNames()).toEqual(LIMITS.map(([name]) => name).sort());
    for (const [name, expectation] of LIMITS) {
      await inRollback(async (pg) => {
        const before = await pg.query<{ n: string }>('select count(*) as n from public.jobs');
        const refused = await failureOf(pg, callSql(name, expectation), argsOf(expectation, OUTSIDE_TYPE, freshKeys(expectation)));
        expect(refused?.message, name).toContain(name);
        expect(refused?.message, name).toContain(OUTSIDE_TYPE);
        expect(refused?.code, name).not.toBe('UC412');
        const after = await pg.query<{ n: string }>('select count(*) as n from public.jobs');
        expect(after.rows[0]?.n, name).toBe(before.rows[0]?.n);
      });
    }
  });

  it('advisory lock は鍵の全部について宣言の接頭辞と鍵の値で取り、取引の終わりまで持つ', async () => {
    // 回す母集合は実 DB の送信の上限の全部と同じ(宣言が無い製品は 0 本どうしで一致し、回すものが無い)。
    expect(await liveNames()).toEqual(LIMITS.map(([name]) => name).sort());
    for (const [name, expectation] of LIMITS) {
      await inRollback(async (pg) => {
        const keys = freshKeys(expectation);
        await pg.query(callSql(name, expectation), argsOf(expectation, expectation.types[0] ?? '', keys));
        const held = await pg.query<{ key: string }>(
          `select ((l.classid::bigint << 32) | l.objid::bigint)::text as key
           from pg_locks l where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.objsubid = 1`,
        );
        const wanted = await Promise.all(
          expectation.locks.map(async (prefix) => {
            const key = expectation.keys.find((candidate) => prefix.endsWith(`:${candidate.name}=`))?.name ?? '';
            const { rows } = await pg.query<{ key: string }>('select hashtext($1)::bigint::text as key', [`${prefix}${keys[key] ?? ''}`]);
            return rows[0]?.key;
          }),
        );
        expect(held.rows.map((row) => row.key).sort(), name).toEqual([...wanted].sort());
        expect(expectation.locks, name).toEqual([...expectation.locks].sort());
        expect(expectation.locks.length, name).toBe(expectation.keys.length);
      });
    }
  });
});
