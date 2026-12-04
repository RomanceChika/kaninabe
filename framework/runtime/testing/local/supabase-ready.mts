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
 * 決まらなければ赤)。上限を超えたら、認証と Kong のコンテナの状態と log の末尾を診断に載せる(鍵・token は伏せる)。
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

/** 伏せ字(診断に鍵・token を出さない)。 */
const REDACTED = '[伏せ字]';

/** 名前に含まれていたら、代入の右辺を伏せる語(secret / key / password / pass / token / auth / credential / cookie)。 */
const SECRET_NAME = '[\\w."-]*(?:secret|key|passw(?:or)?d|pass|token|auth|credential|cookie)[\\w."-]*';

/**
 * 診断の文から鍵・token を伏せる。**値の形を当てるのではなく、出してよい形を絞る**: 次を順に伏せる。
 * (1) URL の userinfo(`scheme://user:pw@host`)・(2) `Bearer` / `Basic` / `apikey` の次の値・(3) `sb_secret_` / `sb_publishable_` の key・
 * (4) 名前に secret / key / password / pass / token / auth / credential / cookie を含む項目の代入(値は引用符つき・空白入りも)・
 * (5) 大文字か数字を含む 32 字以上の token 状の文字列(JWT は 2 部分でも 3 部分でも、未知の形の鍵もここで落ちる。小文字だけの識別子は残す)。
 *
 * @param text - 伏せる前の文
 * @returns 伏せたあとの文
 */
export function redactSecrets(text: string): string {
  return text
    .replace(/(:\/\/)[^/\s@]*@/gu, `$1${REDACTED}@`)
    .replace(/\b(bearer|basic|apikey|api-key)\s+\S+/giu, `$1 ${REDACTED}`)
    .replace(/\bsb_(?:secret|publishable)_[\w-]+/giu, REDACTED)
    .replace(new RegExp(`(${SECRET_NAME})\\s*[:=]\\s*(?:"[^"]*"|'[^']*'|[^\\s",]+)`, 'giu'), `$1=${REDACTED}`)
    .replace(/(?=[\w+=.~-]*[0-9A-Z])[\w+=.~-]{32,}/gu, REDACTED);
}

/** docker CLI を回して出力(標準出力と標準エラー)を返す実装。失敗したら例外。 */
export type DockerRunner = (args: readonly string[]) => string;

/** `docker` を PATH の濾しつき(根の中と依存の置き場を拾わない)で回す既定の実装。 */
const runDocker: DockerRunner = (args) =>
  withPathOutsideRoot([process.cwd()], () => {
    const done = spawnSync('docker', [...args], { encoding: 'utf-8', timeout: 60_000 });
    const output = `${done.stdout ?? ''}${done.stderr ?? ''}`;
    if (done.error !== undefined) throw done.error;
    if (done.status !== 0) throw new Error(output.trim() || `docker ${args[0] ?? ''} が ${String(done.status)} で終わりました`);
    return output;
  });

/** CLI がコンテナに付ける、project の label(`docker inspect` で確かめた名前)。service の label は付かないので、service は CLI の命名 `supabase_<service>_` で絞る。 */
const PROJECT_LABEL = 'com.supabase.cli.project';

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
  const listed = docker(['ps', '-a', '--filter', `label=${PROJECT_LABEL}=${projectId}`, '--filter', `name=^/?supabase_${service}_`, '--format', '{{.ID}}'])
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (listed.length === 0) throw new Error(`project ${projectId} の ${service} のコンテナが見つかりません(label ${PROJECT_LABEL}=${projectId})`);
  if (listed.length > 1) throw new Error(`project ${projectId} の ${service} のコンテナが ${String(listed.length)} 個あり、1 つに決められません(${listed.join(' / ')})`);
  return listed[0] ?? '';
}

/** 認証と Kong のコンテナの状態と log の末尾(応答しなかったときの診断。読めない部分はその旨を書く。1 行は 300 字で切る)。 */
function containerDiagnostics(projectId: string, docker: DockerRunner): readonly string[] {
  const clip = (text: string): string =>
    redactSecrets(text.trim())
      .split('\n')
      .map((line) => (line.length > 300 ? `${line.slice(0, 300)}…` : line))
      .join('\n');
  const read = (service: string, run: (id: string) => readonly string[]): string => {
    try {
      return clip(docker(run(containerOf(projectId, service, docker))));
    } catch (error) {
      return `(読めません: ${clip(error instanceof Error ? error.message : String(error))})`;
    }
  };
  const state = '{{.State.Status}} exit={{.State.ExitCode}} restarts={{.RestartCount}} ip={{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}';
  return [
    `認証のコンテナの状態: ${read('auth', (id) => ['inspect', id, '--format', state])}`,
    `認証の log の末尾:\n${read('auth', (id) => ['logs', '--tail', '20', id])}`,
    `Kong の log の末尾(上流の IP が古いと Connection refused になる):\n${read('kong', (id) => ['logs', '--tail', '5', id])}`,
  ];
}

/**
 * `db reset` の直後に、入口(Kong)を起こし直してから、面が応答するまで待つ。
 *
 * @param args - 叩く先・キー・project_id・調整
 * @param args.apiUrl - API のベース URL
 * @param args.apiKey - surface を叩くための apikey
 * @param args.projectId - 設定の `project_id`(コンテナを引く label の値。読めなければ null)
 * @param args.docker - docker を回す実装(既定は実物)
 * @param args.options - 待ち方の調整
 * @returns 待ち合わせの結末(応答しなかったときの problems にコンテナの診断が続く)
 */
export async function readyAfterReset(args: {
  readonly apiUrl: string;
  readonly apiKey: string;
  readonly projectId: string | null;
  readonly docker?: DockerRunner;
  readonly options?: WaitOptions;
}): Promise<WaitResult> {
  const docker = args.docker ?? runDocker;
  if (args.projectId === null) {
    return { ok: false, waitedMs: 0, problems: ['設定の project_id が読めないので、再起動する Kong のコンテナを決められません(supabase/config.toml の project_id を確かめてください)'] };
  }
  try {
    docker(['restart', containerOf(args.projectId, 'kong', docker)]);
  } catch (error) {
    const reason = redactSecrets(error instanceof Error ? error.message : String(error));
    return { ok: false, waitedMs: 0, problems: [`Kong のコンテナを再起動できませんでした: ${reason}`] };
  }
  const ready = await waitForServices({ probes: localServiceProbes(args.apiUrl), apiKey: args.apiKey, ...(args.options === undefined ? {} : { options: args.options }) });
  if (ready.ok) return ready;
  return { ...ready, problems: [...ready.problems, ...containerDiagnostics(args.projectId, docker)] };
}
