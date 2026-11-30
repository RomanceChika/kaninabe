/**
 * `check:exposure` の引数と環境変数の読み方(純関数。CLI が `process.argv` と `process.env` を渡す)。
 *
 * URL と鍵は**環境変数の名前でだけ**受ける(`--url-env` / `--key-env`)。値を引数に書くと、プロセスの一覧と CI のログに残る。
 * 読めない理由の文面には、引数の値も環境変数の値も入れない(名前の位置に鍵を書き間違えても出ない)。
 */

/** 既定の時間切れ(ミリ秒。要求 1 本ごと)。 */
const DEFAULT_TIMEOUT_MS = 10_000;
/** 環境変数の名前の形。 */
const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/u;
/** 時間切れの値の形(正の整数・7 桁まで)。 */
const TIMEOUT_VALUE = /^[1-9][0-9]{0,6}$/u;

/** 読んだ結果。 */
export type ProbeArgs =
  | { readonly ok: true; readonly url: string; readonly key: string; readonly timeoutMs: number }
  | { readonly ok: false; readonly reason: string };

/** `--name value` / `--name=value` を 1 つずつ取り出す(知らない引数・値のない指定・重なりは理由を返す)。 */
function collect(args: readonly string[]): { readonly values: Map<string, string> } | { readonly reason: string } {
  const known = new Set(['--url-env', '--key-env', '--timeout-ms']);
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    const equals = arg.indexOf('=');
    const name = equals === -1 ? arg : arg.slice(0, equals);
    if (!known.has(name)) return { reason: 'unknown argument' };
    const value = equals === -1 ? args[index + 1] : arg.slice(equals + 1);
    if (value === undefined || value === '' || value.startsWith('--')) return { reason: `${name} needs a value` };
    if (equals === -1) index += 1;
    if (values.has(name)) return { reason: `${name} is given twice` };
    values.set(name, value);
  }
  return { values };
}

/** 環境変数の名前から値を引く(名前も値も理由に入れない)。 */
function fromEnv(option: string, name: string | undefined, env: Readonly<Record<string, string | undefined>>): { readonly value: string } | { readonly reason: string } {
  if (name === undefined) return { reason: `${option} is required` };
  if (!VARIABLE_NAME.test(name)) return { reason: `the value of ${option} is not an environment variable name` };
  const value = env[name];
  return value === undefined || value === '' ? { reason: `the variable named by ${option} is not set` } : { value };
}

/**
 * 引数と環境変数を読む。
 *
 * @param args `--root` を除いた CLI の引数
 * @param env 環境変数
 */
export function parseProbeArgs(args: readonly string[], env: Readonly<Record<string, string | undefined>>): ProbeArgs {
  const collected = collect(args);
  if ('reason' in collected) return { ok: false, reason: collected.reason };
  const url = fromEnv('--url-env', collected.values.get('--url-env'), env);
  if ('reason' in url) return { ok: false, reason: url.reason };
  const key = fromEnv('--key-env', collected.values.get('--key-env'), env);
  if ('reason' in key) return { ok: false, reason: key.reason };
  const timeout = collected.values.get('--timeout-ms');
  if (timeout !== undefined && !TIMEOUT_VALUE.test(timeout)) return { ok: false, reason: '--timeout-ms must be a positive integer' };
  return { ok: true, url: url.value, key: key.value, timeoutMs: timeout === undefined ? DEFAULT_TIMEOUT_MS : Number(timeout) };
}
