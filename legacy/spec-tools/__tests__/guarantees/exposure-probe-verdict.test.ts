/**
 * 公開面の問い合わせ(`check:exposure`)の**フェイルクローズ**の見張り(TC-FW-EXPOSURE-004): 読めない返事を 0 にしない。
 *
 * 一覧・名指し・GraphQL の返事の形を組み合わせ、終了コードが 0 になるのは **3 つが全部「読めて、宣言と一致」**のときだけであることを、全部の組で見る。
 * 返事の読み方そのものは `unit/targets/supabase/exposure/` が、終了コードの表は `unit/gates/exposure-probe.test.ts` が見る。
 */

import { describe, expect, it } from 'vitest';
import { runExposureProbe } from '../../lib/gates/exposure-probe.js';
import { SUPABASE_EXPOSURE_ADAPTER } from '../../lib/targets/supabase/exposure/adapter.js';

interface Reply {
  readonly status: number;
  readonly text: string;
}

const hint = (list: string): string => JSON.stringify({ code: 'PGRST106', hint: `Only the following schemas are exposed: ${list}`, message: 'Invalid schema: x' });
const CLOSED: Reply = { status: 406, text: hint('api') };

/** 3 本の要求に、それぞれの返事を返す偽の fetch。 */
function fakeFetch(list: Reply, direct: Reply, graphql: Reply): typeof fetch {
  return ((input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const pick = String(input).includes('/graphql/v1') ? graphql : headers['Accept-Profile'] === 'public' ? direct : list;
    return Promise.resolve(new Response(pick.text, { status: pick.status }));
  }) as typeof fetch;
}

describe('終了コードのフェイルクローズ', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-EXPOSURE-004
  it('どの返事の組み合わせでも、0 は 3 つが全部「読めて一致」のときだけ', async () => {
    const lists: Reply[] = [CLOSED, { status: 200, text: '{}' }, { status: 406, text: hint('api, public') }, { status: 406, text: hint('other') }, { status: 500, text: '' }, { status: 302, text: '' }];
    const directs: Reply[] = [CLOSED, { status: 200, text: '{}' }, { status: 500, text: '' }, { status: 401, text: '{}' }];
    const graphqls: Reply[] = [
      CLOSED,
      { status: 404, text: '' },
      { status: 404, text: '{"message":"no Route matched"}' },
      { status: 200, text: '{"errors":[{"message":"pg_graphql extension is not enabled."}]}' },
      { status: 200, text: '{"data":{"__typename":"Query"}}' },
      { status: 200, text: '{"errors":[{"message":"limited"}]}' },
      { status: 500, text: '' },
    ];
    const zeros: { list: Reply; direct: Reply; graphql: Reply }[] = [];
    for (const list of lists) {
      for (const direct of directs) {
        for (const graphql of graphqls) {
          const result = await runExposureProbe({
            adapter: SUPABASE_EXPOSURE_ADAPTER,
            expectedSchemas: ['api'],
            url: 'https://project.example.test',
            key: 'sb_publishable_verdict_key',
            timeoutMs: 1000,
            fetchImpl: fakeFetch(list, direct, graphql),
          });
          if (result.exitCode === 0) zeros.push({ list, direct, graphql });
        }
      }
    }
    // 0 になる組は、「一覧 = 宣言・public は断られ・GraphQL は答えない(406 か拡張が無い文面)」の 2 つだけ(404 は読めない)。
    expect(zeros).toHaveLength(2);
    for (const zero of zeros) {
      expect(zero.list).toBe(CLOSED);
      expect(zero.direct).toBe(CLOSED);
      expect([CLOSED, graphqls[3]]).toContain(zero.graphql);
    }
  });
});
