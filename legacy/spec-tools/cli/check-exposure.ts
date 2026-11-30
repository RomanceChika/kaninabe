/**
 * 公開面の問い合わせ `check:exposure` の CLI。
 *
 * 使い方: `kaninabe check:exposure --url-env <名前> --key-env <名前> [--timeout-ms <ミリ秒>]`(URL と鍵は環境変数の名前でだけ渡す)。
 * 本番のデータ API に公開の鍵だけで尋ね、出ているスキーマの集合が後段の設定の `exposedSchema` と等しいこと・`public` が名指しでも断られること・
 * GraphQL が答えないことを見る。終了コード: 0 = 一致 / 1 = 違反 / 2 = 確かめられない(**読めなかったものは 0 にしない**)。
 *
 * ここが持つのは引数・環境変数・`fetch`・印字だけで、判定は `lib/gates/exposure-probe.ts` にある。値(後段の設定と問い合わせの部分)を選ぶのは
 * 組み立ての根であるこの CLI だけ。製品の根を決められない・設定が契約を満たさないときも 2(この CLI は「違反」の 1 を、読めた違反のためだけに使う)。
 */

import process from 'node:process';
import { parseProbeArgs } from '../lib/gates/exposure-probe-args.js';
import { runExposureProbe } from '../lib/gates/exposure-probe.js';
import { loadProductRoots } from '../lib/model/product/loader.js';
import { platformProfileProblems } from '../lib/sql/platform-sql.js';
import { SUPABASE_EXPOSURE_ADAPTER } from '../lib/targets/supabase/exposure/adapter.js';
import { DEFAULT_TARGET_NAMES } from './default-targets.js';
import { resolveRepoRoot, withoutRootOption } from './repo-root.js';
import { defaultTargetsFor } from './select-targets.js';

const PREFIX = 'check:exposure:';

/** 後段の名前から問い合わせの部分を引く表(選べる後段の全部。名前は `default-targets.ts` が選ぶ)。 */
const ADAPTERS = { supabase: SUPABASE_EXPOSURE_ADAPTER } as const;

/** 印字して終える(読めない理由は常に 2)。 */
function stop(reason: string): never {
  console.log(`${PREFIX} could not run (${reason})`);
  process.exit(2);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const parsed = parseProbeArgs(withoutRootOption(argv), process.env);
  if (!parsed.ok) stop(parsed.reason);

  const resolved = resolveRepoRoot(argv);
  if (!resolved.ok) stop('the product root cannot be found');
  const roots = loadProductRoots(resolved.root).model.roots;
  if (roots === null) stop('the product root declaration cannot be read');
  const platform = defaultTargetsFor(roots).find((target) => target.role === 'platform')?.platform;
  if (platform === undefined || platformProfileProblems(platform).length > 0) stop('the platform profile cannot be used');
  if (platform.surfaceExposure.kind !== 'sql-is-api') stop('the platform does not serve the surface through a data API; there is nothing to compare');

  const result = await runExposureProbe({
    adapter: ADAPTERS[DEFAULT_TARGET_NAMES.platform],
    expectedSchemas: [platform.exposedSchema],
    url: parsed.url,
    key: parsed.key,
    timeoutMs: parsed.timeoutMs,
    fetchImpl: fetch,
  });
  for (const line of result.lines) console.log(line);
  process.exitCode = result.exitCode;
}

main().catch(() => {
  console.log(`${PREFIX} could not run (unexpected failure)`);
  process.exit(2);
});
