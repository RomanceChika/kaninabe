/**
 * ローカル Supabase を**一時 workdir の migration で作り直す**口(と、リポジトリの形へ戻す口)。
 *
 * ## なぜ `--workdir` なのか
 *
 * 4 題材は「空の DB に仕様の生成物だけを当てて立ち上がるか」を見たい。ローカルスタック
 * (コンテナ・ポート・鍵)はリポジトリのものを使い回したいが、当てる migration は題材のもの
 * だけにしたい —— `supabase db reset --workdir <一時ディレクトリ>` はちょうどそれで、
 * **リポジトリの `supabase/` を一切読まない**。
 *
 * ## 戻すこと
 *
 * 作り直した DB には製品の表が 1 つも無いので、そのままでは統合テストの前提が壊れる。
 * 実行のあとに**リポジトリの workdir で作り直す**ことが後始末である(統合テストの
 * `global-setup` が「スキーマが無ければ作り直す」のと同じ操作を、こちらから先に済ませる)。
 *
 * ## 多重起動を止める
 *
 * この実行はローカルの実 DB を**破壊的に**使う。統合テスト・E2E・撮影走査と同じ 1 つの DB
 * なので、ガードも同じもの(`@kaninabe/runtime/testing/local/db-lock.mts` の advisory lock)を共有する ——
 * 別のキーにすると互いを排除できない。ロックを持つのは子プロセスである(`pg` が要るが、
 * この通し実行の依存にそれは無い。app の依存を借りる 1 点をここに閉じる)。
 *
 * ## 作り直した直後は「まだ応答しない」
 *
 * `db reset` はサービスを作り直すので、コマンドが返った時点で全部が応答できるとは限らない。
 * **REST は先に上がり、認証は数秒遅れる** —— 速い手元では次のテストが走り出すまでに
 * 間に合い、遅い runner では間に合わずに Kong の 502 で落ちる(2026-09-23 に CI の
 * `samples-db` ジョブが実際にこれで赤くなった)。待ち合わせの実体は統合テストと共有する
 * (`@kaninabe/runtime/testing/local/supabase-ready.mts`)—— 2 つ持つと片方だけ直す非対称ができる。
 */

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { childEnvOutsideRoot } from '../../../io/safe-path.js';
import {
  describeWait,
  readyAfterReset,
  type WaitResult,
} from '@kaninabe/runtime/testing/local/supabase-ready';
import { projectIdAt } from '@kaninabe/runtime/testing/local/expected-project';
import { requireStackMark } from '@kaninabe/runtime/testing/local/stack-mark';

/** ロックを保持する子プロセスの入口(この通し実行と同じディレクトリ)。 */
const LOCK_HOLDER = 'db-lock-holder.mjs';

/**
 * 錠を持つ子プロセスを起こす設定。作業ディレクトリは**リポジトリルート**である(製品の実装の木 `app/` は、この木には無い。
 * 子は `@kaninabe/runtime` を自分の置き場から解くので、どの作業ディレクトリでも動く)。
 *
 * @param repoRoot リポジトリルート
 * @returns `spawn` の設定
 */
export function lockHolderSpawnOptions(repoRoot: string): { readonly cwd: string; readonly stdio: ['pipe', 'pipe', 'inherit'] } {
  return { cwd: repoRoot, stdio: ['pipe', 'pipe', 'inherit'] };
}

/** ローカルスタックの接続情報のうち、ここで使う項目。 */
export interface LocalStack {
  readonly apiUrl: string;
  readonly anonKey: string;
  readonly serviceRoleKey: string;
  readonly databaseUrl: string;
}

/** 実 DB を破壊的に使ってよいことの証拠(ロックを持つ子プロセス。`db reset` で接続が切れるので、取り直すと差し替わる)。 */
export interface DbLease {
  holder: ChildProcess;
  /** 取り直せなかった(別の実行が入り込んだ)。**一度立ったら下ろさない** — 以後、この許可で DB を作り直す口は閉じる。 */
  lost: boolean;
}

/**
 * いま許可を持っているか(取り直しに失敗していない・ロックを持つ子が生きている)。DB を作り直す口(`resetWithWorkdir`)は、
 * これが偽なら CLI も docker も呼ばずに失敗を返す。
 *
 * @param lease 許可
 * @returns 持っていれば true
 */
export function leaseHeld(lease: DbLease): boolean {
  return !lease.lost && lease.holder.exitCode === null && lease.holder.signalCode === null;
}

/**
 * `supabase` CLI を回して標準出力を返す(鍵を含むので標準エラーだけ捨てる)。名前は根の中と依存の置き場を落とした PATH で引く
 * (`npm run` が足す `node_modules/.bin` の同名の bin を拾わない。7 回目 C7-6)。
 */
function cli(args: readonly string[], repoRoot: string): string {
  return execFileSync('supabase', [...args], {
    cwd: repoRoot,
    env: childEnvOutsideRoot(process.env, repoRoot),
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

/**
 * 起動しているローカルスタックの接続情報を読む。
 *
 * **起動はしない。** 起動していないなら、それは「統合テストを 1 度も回していない手元」で
 * あり、この通し実行が勝手にコンテナを上げるより先に `npm run test:integration` を通すべき
 * 局面である(何が起きたか分かる形で止める)。
 *
 * @param repoRoot リポジトリルート
 * @returns 接続情報。起動していなければ null
 */
export function readLocalStack(repoRoot: string): LocalStack | null {
  try {
    const parsed: unknown = JSON.parse(cli(['status', '-o', 'json'], repoRoot));
    const status = parsed as Partial<Record<string, string>>;
    const apiUrl = status['API_URL'];
    const anonKey = status['ANON_KEY'];
    const serviceRoleKey = status['SERVICE_ROLE_KEY'];
    const databaseUrl = status['DB_URL'];
    if (
      apiUrl === undefined ||
      anonKey === undefined ||
      serviceRoleKey === undefined ||
      databaseUrl === undefined
    ) {
      return null;
    }
    return { apiUrl, anonKey, serviceRoleKey, databaseUrl };
  } catch {
    return null;
  }
}

/**
 * 実 DB を破壊的に使う許可を取る(取れなければ待たずに失敗する)。
 *
 * 待って順番に流す方式は採らない —— 待つと「なぜか終わらない」になり、同時に実行してしまった
 * こと自体が見えなくなる(`db-lock.mts` と同じ判断)。
 *
 * @param databaseUrl ローカル Postgres への接続文字列
 * @param repoRoot リポジトリルート(子プロセスの作業ディレクトリ。`@kaninabe/runtime` と `pg` は子の置き場から依存として解ける)
 * @returns ロックを持つ子プロセス。取れなければ null
 */
export async function acquireDbLease(databaseUrl: string, repoRoot: string): Promise<DbLease | null> {
  const holder = spawn(process.execPath, [path.join(import.meta.dirname, LOCK_HOLDER), databaseUrl], lockHolderSpawnOptions(repoRoot));
  const locked = await new Promise<boolean>((resolve) => {
    let answered = false;
    const settle = (value: boolean): void => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    holder.stdout?.on('data', (chunk: Buffer) => settle(chunk.toString().includes('locked')));
    holder.on('exit', () => settle(false));
  });
  if (locked) return { holder, lost: false };
  holder.kill();
  return null;
}

/**
 * 許可を返す(子プロセスの標準入力を閉じると、ロックを外して終わる)。
 *
 * @param lease `acquireDbLease` が返した許可
 */
export async function releaseDbLease(lease: DbLease): Promise<void> {
  // 終わらせる相手は呼んだ時点の子に固定する(取り直しで `lease.holder` が新しい子に差し替わっても、遅れて動く後始末が新しい子を殺さない)。
  const holder = lease.holder;
  if (holder.exitCode !== null || holder.signalCode !== null) return;
  holder.stdin?.end();
  await new Promise<void>((resolve) => {
    // 子が応答しない場合でも通し実行を止めない(ロックはセッションが切れれば外れる)。
    const timer = setTimeout(() => {
      holder.kill();
      resolve();
    }, 5_000);
    timer.unref();
    holder.on('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * `db reset` のあとに許可を**取り直す**(reset は接続を切るので、ロックはそこで外れている)。古い子を終わらせてから新しい子で取る。
 * 取れなければ別の実行が入り込んでいる。
 *
 * @param lease 取り直す許可(取れたら `holder` が新しい子に差し替わる)
 * @param databaseUrl ローカル Postgres への接続文字列
 * @param repoRoot リポジトリルート
 * @param acquire 許可を取る実装(既定は実物。単体テストが差し替える)
 * @returns 取れたか
 */
export async function reacquireDbLease(lease: DbLease, databaseUrl: string, repoRoot: string, acquire: typeof acquireDbLease = acquireDbLease): Promise<boolean> {
  await releaseDbLease(lease);
  const next = await acquire(databaseUrl, repoRoot);
  if (next === null) {
    lease.lost = true;
    return false;
  }
  lease.holder = next.holder;
  lease.lost = false;
  return true;
}

/** 許可を持っていないときの理由(出力に出す)。 */
export const LEASE_LOST =
  '別の実 DB の実行が入り込み、多重起動ガードのロックを持てなくなりました(`db reset` は接続を切るので、その間だけロックが外れます)。' +
  '以後、DB の作り直しも docker の操作もしません。DB の状態は信用できないので、別の実行が終わってからやり直してください';

/** `db reset` 1 回の結末。 */
export interface ResetResult {
  /** 全 migration が通り、**作り直した surface が応答するようになった**か。 */
  readonly ok: boolean;
  /** 所要(ミリ秒。surface が応答するまでの待ちを含む)。 */
  readonly elapsedMs: number;
  /** 落ちたときの出力(通ったときは空)。 */
  readonly output: string;
  /**
   * 作り直したあとの待ち合わせ(migration が落ちて待つ段に届かなければ null)。
   *
   * 待った秒数を呼び側が印字するために持つ —— 「待ちが 0 秒だった」と「待ち合わせを
   * していない」は別のことであり、区別がつかないと CI で遅れて上がる口の穴が戻ってくる。
   */
  readonly ready: WaitResult | null;
}

/**
 * その workdir の migration で DB を作り直し、**surface が応答するまで待つ**。
 *
 * 待たずに返すと、呼び側は「まだ認証が上がっていない DB」を相手にテストを実行する ——
 * 落ち方は Kong の 502 であり、テストの中身をいくら読んでも原因に辿り着かない
 * (このファイルの docstring §作り直した直後は「まだ応答しない」)。
 *
 * @param workdir `supabase/` を持つディレクトリ
 * @param stack ローカルスタックの接続情報(応答を確かめる口とキー)
 * @param repoRoot リポジトリの根(PATH の濾しの根。一時ツリーと両方を落とす)
 * @param lease 許可(**DB を作り直す口はここだけ**。`leaseHeld` が証すのは「取り直しに失敗しておらず、ロックを持つ子が生きている」ことで、偽なら CLI も docker も呼ばずに失敗を返す。reset を打ったあとは成功でも失敗でも取り直し、取れなければ以後閉じる)
 * @param acquire 許可を取る実装(既定は実物。単体テストが差し替える)
 * @returns 通ったか・所要・落ちたときの出力・待ち合わせの結末
 */
export async function resetWithWorkdir(workdir: string, stack: LocalStack, repoRoot: string, lease: DbLease, acquire: typeof acquireDbLease = acquireDbLease): Promise<ResetResult> {
  const started = Date.now();
  if (!leaseHeld(lease)) {
    return { ok: false, elapsedMs: 0, output: LEASE_LOST, ready: null };
  }
  // CLI を打った(DB に触れた)か。打たなかった失敗(印の照らしで止まる等)は DB を触っていないので、取り直さない。
  let touched = false;
  let failure: string | null = null;
  try {
    // 名指し(か使い捨ての runner)があり、写した設定が名指しの stack を指したままかを見る(無い・違えば作り直さずに赤。照らしの本体は
    // @kaninabe/runtime の stack-mark / expected-project。点検 20 回目 C20-1・safety1 = 包まずに起こした samples:db が共用を作り直した事故の再発止め)。
    requireStackMark(workdir);
    // 一時ツリーの外の CLI を、リポジトリの根と一時ツリーの両方の中と依存の置き場を落とした PATH で引く(7 回目 C7-6・8 回目 C8-6:
    // 一時ツリーだけを根にすると、人が PATH に入れたリポジトリの中の置き場 — `<根>/bin` など — が残る)。
    touched = true;
    execFileSync('supabase', ['db', 'reset', '--workdir', workdir], {
      cwd: workdir,
      env: childEnvOutsideRoot(process.env, [repoRoot, workdir]),
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const out = error as { readonly stdout?: string; readonly stderr?: string };
    failure = `${out.stdout ?? ''}${out.stderr ?? ''}` || String(error);
  } finally {
    // **reset を打ったあとは、成功でも失敗でも必ず取り直す**(reset は DB の接続を切るのでロックはそこで外れている。失敗した reset でも同じ)。
    // 取り直しはここ 1 か所で、取れなければ `lease.lost` が立ち、以後この口は開かない。docker には触れない(Kong の再起動はそのあと、取れたときだけ)。
    if (touched && !(await reacquireDbLease(lease, stack.databaseUrl, repoRoot, acquire))) {
      failure = `${failure === null ? '' : `${failure}\n`}${LEASE_LOST}`;
    }
  }
  if (failure !== null) return { ok: false, elapsedMs: Date.now() - started, output: failure, ready: null };
  // 入口 Kong を起こし直してから待つ(reset で認証のコンテナの IP が入れ替わると、Kong が古い IP を覚えたまま 502 になる。supabase-ready.mts)。
  let ready: WaitResult;
  try {
    ready = await readyAfterReset({
      apiUrl: stack.apiUrl,
      apiKey: stack.anonKey,
      projectId: projectIdAt(workdir),
      // 取り直しは reset の直後に済んでいる。ここは「その結果がいま持てている」ことだけを見る(helper の順の入口)。
      guard: () => (leaseHeld(lease) ? Promise.resolve() : Promise.reject(new Error(LEASE_LOST))),
    });
  } catch (error) {
    return { ok: false, elapsedMs: Date.now() - started, output: error instanceof Error ? error.message : String(error), ready: null };
  }
  return {
    ok: ready.ok,
    elapsedMs: Date.now() - started,
    output: ready.ok ? '' : describeWait(ready).join('\n'),
    ready,
  };
}
