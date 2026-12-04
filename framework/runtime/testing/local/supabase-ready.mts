/**
 * ローカル Supabase の**surface が応答するまで待つ**(readiness の待ち合わせ)。
 *
 * ## なぜ要るのか
 *
 * `supabase db reset` はサービスを作り直すので、コマンドが返った時点ではまだ全部が
 * 応答できるとは限らない。**REST(PostgREST)は先に上がり、認証(GoTrue)は数秒遅れる** ——
 * 速い手元では次のテストが走り出すまでに間に合うが、遅い runner では間に合わず、
 * 認証の口を叩いた最初のテストが Kong の 502(上流が応答しない旨のエラー)で落ちる。
 * **同じコードが手元で緑・CI で赤**になる形であり、
 * 実際に `samples:db` の CI ジョブがこれで赤くなった(2026-09-23)。
 *
 * 症状は「テストの失敗」ではなく「上流が応答しない」なので、テスト側をいくら読んでも
 * 原因に辿り着かない。待ち合わせを**作り直した直後の 1 か所**に置き、上限を超えたら
 * **どの口が応答しなかったか**を報告して赤くする(黙って進めて後段を不可解に落とさない)。
 *
 * ## 見る口は 2 つ
 *
 * REST だけでは足りない —— この穴はまさに「REST は応答するのに認証は応答しない」時間帯で
 * 起きる。逆に認証だけでも足りない(スキーマを読むのは REST である)。**両方が 200 を
 * 返して初めて「上がった」**とする。
 *
 * 時計と `fetch` は引数で受ける(単体で実行できるようにするため)。この口は実 DB を使う
 * テスト基盤の共有部品であり、統合テストの globalSetup と 4 題材の通し実行の両方が呼ぶ ——
 * 待ち合わせを 2 つ持つと、片方だけ直す非対称ができる。
 *
 * ## 待っても直らない 502 がある(入口 Kong の古い IP)
 *
 * `db reset` は認証と storage のコンテナを作り直すが、入口の Kong は作り直さない。IP が入れ替わる(認証の旧 IP を storage が受け取る、など)と
 * Kong は旧 IP を覚えたままなので、認証が健全でも `/auth/v1/health` は 502 のまま(実測した待ち時間 90 秒・180 秒では戻らず、Kong の log は
 * 旧 IP への `Connection refused`。手元の連続 reset の 2 回目以降で再現し、Kong の再起動で直る。CI の `db` job が 4 回に 1 回落ちた原因)。
 * そこで `readyAfterReset` は reset の直後に Kong を再起動してから待つ(コンテナは CLI の label で project を・名前で service を引き、1 つに
 * 決まらなければ赤)。**その前に `guard`(DB のロックの取り直し)を通し、取れなければ docker を 1 回も呼ばずに止まる**(別の実行が守っている
 * stack の Kong を止めない)。順は `readyAfterReset` が持つので、呼び側は順を間違えられない。上限を超えたら診断を出すが、**載せるのは構造化して
 * 許可した項目だけ**(コンテナの状態・口ごとの応答 code・log を分類した件数)で、**log の本文は載せない**(公開される CI の log に鍵が漏れうる。
 * 正規表現の伏せ字は出す形を絞る手段にならない)。log を見たいときは手元で `docker logs <コンテナ名>`。
 */

import { spawnSync } from 'node:child_process';
import { withPathOutsideRoot } from './search-path.mjs';

/** 応答を確かめる口 1 つ(名前は診断に出る)。 */
export interface ServiceProbe {
  /** 診断に出る名前(何が応答しなかったかを人が読む)。 */
  readonly name: string;
  /** 叩く URL。 */
  readonly url: string;
}

/** 待ち合わせの調整(既定は実時間・実 fetch)。 */
export interface WaitOptions {
  /** 口を叩く実装(既定はグローバルの `fetch`)。 */
  readonly fetchImpl?: typeof fetch;
  /** 待つ実装(既定は `setTimeout`)。 */
  readonly sleep?: (ms: number) => Promise<void>;
  /** 時刻(既定は `Date.now`)。 */
  readonly now?: () => number;
  /** 叩く間隔(ミリ秒)。 */
  readonly intervalMs?: number;
  /** 諦めるまでの上限(ミリ秒)。 */
  readonly timeoutMs?: number;
}

/** 待ち合わせの結末。 */
export interface WaitResult {
  /** 全部の口が応答したか。 */
  readonly ok: boolean;
  /** 待った時間(ミリ秒)。 */
  readonly waitedMs: number;
  /** 応答しなかった口の診断(通ったときは空)。 */
  readonly problems: readonly string[];
}

/** 既定の間隔(1 秒)。 */
const DEFAULT_INTERVAL_MS = 1_000;

/**
 * 待ちの上限(既定 180 秒)。`db reset` 後の GoTrue の再起動は手元で 2〜5 秒だが、CI の runner では
 * 60 秒を超えることがある(2026-09-25 の samples-db ジョブで 2 回連続、別の題材で 60.8 秒待って 502 のまま
 * = 上限 60 秒では足りない実測)。180 秒はその 3 倍で、超えたら「上がらない」と判断して診断つきで赤にする
 * (見積もりではなくハングを止めるための上限)。待った秒数は毎回印字されるので、実測が伸びれば見える。
 */
const DEFAULT_TIMEOUT_MS = 180_000;

/**
 * ローカルスタックで応答を確かめる口の全数。
 *
 * @param apiUrl API のベース URL(`supabase status` の `API_URL`)
 * @returns 口(REST と認証)
 */
export function localServiceProbes(apiUrl: string): readonly ServiceProbe[] {
  const base = apiUrl.replace(/\/+$/, '');
  return [
    { name: 'REST(PostgREST)', url: `${base}/rest/v1/` },
    { name: '認証(GoTrue)', url: `${base}/auth/v1/health` },
  ];
}

/** その口が 200 を返すか(落ちた理由は診断の文にする)。 */
async function probe(
  target: ServiceProbe,
  apiKey: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  try {
    const response = await fetchImpl(target.url, {
      headers: { apikey: apiKey },
    });
    if (response.ok) return null;
    return `${target.name} が ${String(response.status)} を返しました(${target.url})`;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return `${target.name} に繋がりません: ${reason}(${target.url})`;
  }
}

/**
 * 全部の口が 200 を返すまで待つ。
 *
 * @param args 叩く口・API キー・調整
 * @param args.probes 叩く口の一覧
 * @param args.apiKey surface を叩くための apikey
 * @param args.options 待ち方の調整(間隔・上限・時計・fetch の差し替え)
 * @returns 通ったか・待った時間・応答しなかった口の診断
 */
export async function waitForServices(args: {
  readonly probes: readonly ServiceProbe[];
  readonly apiKey: string;
  readonly options?: WaitOptions;
}): Promise<WaitResult> {
  const options = args.options ?? {};
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ??
    ((ms: number): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, ms)));
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const started = now();
  let problems: string[] = [];
  for (;;) {
    problems = [];
    for (const target of args.probes) {
      const problem = await probe(target, args.apiKey, fetchImpl);
      if (problem !== null) problems.push(problem);
    }
    if (problems.length === 0)
      return { ok: true, waitedMs: now() - started, problems: [] };
    // **上限は「待った時間」で測る** —— 回数で測ると、口が遅いときに上限が伸びる。
    if (now() - started >= timeoutMs)
      return { ok: false, waitedMs: now() - started, problems };
    await sleep(intervalMs);
  }
}

/**
 * 待ち合わせの結末を 1 行にする(印字する側が文を組み立てないため)。
 *
 * @param result 待ち合わせの結末
 * @param timeoutMs 諦めるまでの上限(診断に出す)
 * @returns 人が読む 1 行 + 診断の行
 */
export function describeWait(
  result: WaitResult,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): readonly string[] {
  const waited = (result.waitedMs / 1000).toFixed(1);
  if (result.ok)
    return [`ローカル Supabase の面が応答しました(待ち ${waited} 秒)`];
  return [
    `ローカル Supabase の面が ${String(Math.round(timeoutMs / 1000))} 秒以内に応答しませんでした` +
      `(待ち ${waited} 秒)。db reset の直後はサービスが作り直されるので、遅い実行環境では` +
      `認証(GoTrue)が REST より遅れて上がる`,
    ...result.problems.map((problem) => `  - ${problem}`),
  ];
}

/**
 * docker CLI を回して**標準出力**を返す実装。失敗したら例外。`withStderr` を立てたときだけ標準エラーも連結する(`logs` は
 * コンテナの標準エラーを docker の標準エラーに流すので、log を数えるときだけ要る。`ps` / `inspect` の警告の行を値に混ぜない)。
 */
export type DockerRunner = (args: readonly string[], options?: { readonly withStderr?: boolean }) => string;

/** `docker` を PATH の濾しつき(根の中と依存の置き場を拾わない)で回す既定の実装。 */
export const runDocker: DockerRunner = (args, options) =>
  withPathOutsideRoot([process.cwd()], () => {
    const done = spawnSync('docker', [...args], { encoding: 'utf-8', timeout: 60_000 });
    if (done.error !== undefined) throw done.error;
    if (done.status !== 0) throw new Error(`docker ${args[0] ?? ''} が ${String(done.status)} で終わりました`);
    return options?.withStderr === true ? `${done.stdout ?? ''}${done.stderr ?? ''}` : (done.stdout ?? '');
  });

/** CLI がコンテナに付ける、project の label(`docker inspect` で確かめた名前)。service の label は付かないので、service は CLI の命名 `supabase_<service>_` で絞る。 */
const PROJECT_LABEL = 'com.supabase.cli.project';

/** コンテナを 1 つに決められなかった(診断に載せてよい、自分で組んだ理由の文だけを持つ)。 */
export class LookupError extends Error {}

/**
 * その project の、ある service のコンテナを 1 つに決める(label で project を、名前の `supabase_<service>_` で service を絞る)。
 *
 * @param projectId - 設定の `project_id`
 * @param service - service 名(`kong` / `auth`)
 * @param docker - docker を回す実装
 * @returns コンテナの ID
 * @throws 見つからない・複数あるとき(理由つき)
 */
export function containerOf(projectId: string, service: string, docker: DockerRunner): string {
  let output: string;
  try {
    output = docker(['ps', '-a', '--filter', `label=${PROJECT_LABEL}=${projectId}`, '--filter', `name=^/?supabase_${service}_`, '--format', '{{.ID}}']);
  } catch {
    throw new LookupError('docker ps が失敗しました(出力は載せません)');
  }
  const listed = output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (listed.length === 0) throw new LookupError(`project ${projectId} の ${service} のコンテナが見つかりません(label ${PROJECT_LABEL}=${projectId})`);
  if (listed.length > 1) throw new LookupError(`project ${projectId} の ${service} のコンテナが ${String(listed.length)} 個あり、1 つに決められません(${listed.join(' / ')})`);
  return listed[0] ?? '';
}

/** log を分類する窓(直近の行数)。 */
const LOG_WINDOW = 200;

/** 応答しなかったときの診断。**許可した項目だけ**を組む(状態の 4 項目・log の分類の件数)。log の本文・docker の出力は 1 文字も載せない。 */
function containerDiagnostics(projectId: string, docker: DockerRunner): readonly string[] {
  const read = (service: string, args: (id: string) => readonly string[], withStderr = false): string | null => {
    try {
      return docker(args(containerOf(projectId, service, docker)), { withStderr });
    } catch {
      return null;
    }
  };
  const count = (text: string, pattern: RegExp): number => text.split('\n').filter((line) => pattern.test(line)).length;
  const state = '{{.State.Status}} exit={{.State.ExitCode}} restarts={{.RestartCount}} ip={{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}';
  const parsed = /^(\w+) exit=(-?\d+) restarts=(\d+) ip=([\d.]*)$/u.exec((read('auth', (id) => ['inspect', id, '--format', state]) ?? '').trim());
  const authLog = read('auth', (id) => ['logs', '--tail', String(LOG_WINDOW), id], true);
  const kongLog = read('kong', (id) => ['logs', '--tail', String(LOG_WINDOW), id], true);
  return [
    parsed === null ? '認証のコンテナの状態: 読めませんでした' : `認証のコンテナの状態: status=${parsed[1] ?? ''} exit=${parsed[2] ?? ''} restarts=${parsed[3] ?? ''} ip=${parsed[4] ?? ''}`,
    authLog === null ? '認証の log: 読めませんでした' : `認証の log(直近 ${String(LOG_WINDOW)} 行): 起動完了の行 ${count(authLog, /GoTrue API started/u) > 0 ? 'あり' : 'なし'} / error の行 ${String(count(authLog, /"level":"(?:error|fatal)"/u))} 行`,
    kongLog === null ? 'Kong の log: 読めませんでした' : `Kong の log(直近 ${String(LOG_WINDOW)} 行): 上流への connection refused ${String(count(kongLog, /connection refused/iu))} 行 / timeout ${String(count(kongLog, /timed out|timeout/iu))} 行`,
    `log の本文は載せません。見るには手元で \`docker logs <コンテナ名>\` を打ってください(名前は \`docker ps -a --filter label=${PROJECT_LABEL}=${projectId}\` で分かる)`,
  ];
}

/**
 * `db reset` の直後に、**ロックを取り直してから**入口(Kong)を起こし直し、面が応答するまで待つ。順はここだけが持つ
 * (取れなければ docker に一切触れない)。
 *
 * @param args - 叩く先・キー・project_id・ロックの取り直し・調整
 * @param args.apiUrl - API のベース URL
 * @param args.apiKey - surface を叩くための apikey
 * @param args.projectId - 設定の `project_id`(コンテナを引く label の値。読めなければ null)
 * @param args.guard - DB のロックの取り直し(reset で接続が切れてロックが外れている。取れなければ例外を投げる。**必須** — これを通らずに docker へ進めない)
 * @param args.docker - docker を回す実装(既定は実物)
 * @param args.options - 待ち方の調整
 * @returns 待ち合わせの結末(応答しなかったときの problems にコンテナの診断が続く)
 * @throws guard が例外を投げたとき(そのまま。docker は呼ばれていない)
 */
export async function readyAfterReset(args: {
  readonly apiUrl: string;
  readonly apiKey: string;
  readonly projectId: string | null;
  readonly guard: () => Promise<void>;
  readonly docker?: DockerRunner;
  readonly options?: WaitOptions;
}): Promise<WaitResult> {
  await args.guard();
  const docker = args.docker ?? runDocker;
  if (args.projectId === null) {
    return { ok: false, waitedMs: 0, problems: ['設定の project_id が読めないので、再起動する Kong のコンテナを決められません(supabase/config.toml の project_id を確かめてください)'] };
  }
  try {
    docker(['restart', containerOf(args.projectId, 'kong', docker)]);
  } catch (error) {
    // 理由は自分で組んだ文(コンテナが見つからない・複数ある)だけを載せる。docker の出力は載せない。
    const reason = error instanceof LookupError ? error.message : 'docker restart が失敗しました(出力は載せません。手元で同じ操作を打って確かめてください)';
    return { ok: false, waitedMs: 0, problems: [`Kong のコンテナを再起動できませんでした: ${reason}`] };
  }
  const ready = await waitForServices({ probes: localServiceProbes(args.apiUrl), apiKey: args.apiKey, ...(args.options === undefined ? {} : { options: args.options }) });
  if (ready.ok) return ready;
  return { ...ready, problems: [...ready.problems, ...containerDiagnostics(args.projectId, docker)] };
}
