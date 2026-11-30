/**
 * 公開面の問い合わせ(`check:exposure`)の判定と印字(コア。**後段の綴りは 1 語も持たない**: 要求の形と返事の読み方は
 * `ExposureProbeAdapter`(`lib/model/product/exposure-probe-adapter.ts`)で受ける)。
 *
 * 3 本の要求を順に送る(リダイレクトは追わない・再試行しない・要求ごとに時間切れ): 出ているスキーマの一覧・宣言の集合に無い名指しのスキーマ・GraphQL の口。
 * 各段は `ok`(読めて一致)・`found`(読めて違反)・`unknown`(読めない)のどれかで、終了コードは
 *   0 = 全段が `ok` / 1 = `unknown` が無く `found` がある / 2 = `unknown` が 1 つでもある(読めた `found` の行も印字する)。
 * **読めないものは `ok` に倒さない**(`ok` は、肯定的に読めた返事だけ)。出力の全行は、鍵の文字列を塗りつぶしてから返す。
 * 上限(`ANSWER_BYTE_LIMIT` バイト)を超える返事は最後まで読めていないので、先頭の中身に関わらず読めない(2)。
 * URL・鍵・返事の本文・例外のメッセージは出力に入れない(例外は種類だけ)。
 */

import type { ExposureProbeAdapter, ProbeAnswer, ProbeRequest } from '../model/product/exposure-probe-adapter.js';

const PREFIX = 'check:exposure:';
/** 返事の本文の上限(バイト)。これを超える返事は最後まで読めていない扱い(読めない = 2)。 */
export const ANSWER_BYTE_LIMIT = 64 * 1024;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** 問い合わせの入力。 */
export interface ExposureProbeInput {
  readonly adapter: ExposureProbeAdapter;
  /** 宣言したスキーマの集合(後段の設定の公開スキーマ)。 */
  readonly expectedSchemas: readonly string[];
  /** API の根の URL(環境変数から読んだ値。ここで形を確かめる)。 */
  readonly url: string;
  readonly key: string;
  readonly timeoutMs: number;
  readonly fetchImpl: typeof fetch;
}

/** 問い合わせの結果。 */
export interface ExposureProbeResult {
  readonly exitCode: 0 | 1 | 2;
  readonly lines: readonly string[];
}

type State = 'ok' | 'found' | 'unknown';
interface Step {
  readonly state: State;
  readonly line: string;
}

/** URL の形を確かめる(https・または loopback の http・資格情報も query も fragment も無い)。 */
export function checkProbeUrl(raw: string): { readonly ok: true; readonly base: string } | { readonly ok: false; readonly reason: string } {
  const bad = (reason: string): { readonly ok: false; readonly reason: string } => ({ ok: false, reason });
  if (raw.includes('?') || raw.includes('#')) return bad('the URL must not carry a query or a fragment');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return bad('the URL cannot be read');
  }
  if (parsed.username !== '' || parsed.password !== '') return bad('the URL must not carry credentials');
  const secure = parsed.protocol === 'https:';
  if (!secure && !(parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname))) return bad('the URL must be https (http only for a loopback host)');
  return { ok: true, base: `${parsed.origin}${parsed.pathname.replace(/\/+$/u, '')}` };
}

/** 例外を、メッセージを含まない種類の語にする。 */
function errorClass(error: unknown): string {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
  if (name === 'TimeoutError' || name === 'AbortError') return 'timeout';
  const cause = typeof error === 'object' && error !== null ? (error as { cause?: unknown }).cause : undefined;
  const code = typeof cause === 'object' && cause !== null ? (cause as { code?: unknown }).code : undefined;
  return typeof code === 'string' && /^[A-Z0-9_]{3,40}$/u.test(code) ? `network error ${code}` : 'network error';
}

/** 本文の読み取りの結果(上限を超える・文字として読めない返事は、中身を渡さずに理由で返す)。 */
type BodyRead = { readonly text: string } | { readonly reason: string };

/**
 * 返事の本文を、上限(バイト)までだけ流れから読む。上限を**超える**返事は最後まで読めていないので理由で返す(先頭だけを返事の全部として渡さない)。
 * ちょうど上限までなら読める。文字への直しは厳密(不完全な最後の文字・不正な並びは読めない)。
 */
async function readBody(response: Response): Promise<BodyRead> {
  const reader = response.body?.getReader();
  if (reader === undefined) return { text: '' };
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.byteLength;
    if (bytes > ANSWER_BYTE_LIMIT) {
      await reader.cancel();
      return { reason: 'the answer is larger than the read limit and was not read to its end' };
    }
    chunks.push(part.value);
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)) };
  } catch {
    return { reason: 'the answer is not valid text' };
  }
}

/** 要求を 1 本送り、返事(状態と本文)か、読めない理由を返す。 */
async function send(input: ExposureProbeInput, base: string, request: ProbeRequest): Promise<{ readonly answer: ProbeAnswer } | { readonly reason: string }> {
  try {
    const response = await input.fetchImpl(`${base}${request.path}`, {
      method: request.method,
      headers: { ...request.headers },
      ...(request.body === undefined ? {} : { body: request.body }),
      redirect: 'manual',
      signal: AbortSignal.timeout(input.timeoutMs),
    });
    const body = await readBody(response);
    return 'reason' in body ? body : { answer: { status: response.status, text: body.text } };
  } catch (error) {
    return { reason: errorClass(error) };
  }
}

/** 名前の集合の差(並びは初めに出た順)。 */
function difference(left: readonly string[], right: readonly string[]): string[] {
  return left.filter((name) => !right.includes(name));
}

/** 出ているスキーマの一覧の段。 */
async function schemaListStep(input: ExposureProbeInput, base: string): Promise<Step> {
  const sent = await send(input, base, input.adapter.listSchemasRequest(input.key));
  if ('reason' in sent) return { state: 'unknown', line: `${PREFIX} rest: could not read (${sent.reason})` };
  const read = input.adapter.readSchemas(sent.answer);
  if (read.kind === 'unrecognised') return { state: 'unknown', line: `${PREFIX} rest: could not read (${read.reason})` };
  const extra = difference(read.schemas, input.expectedSchemas);
  const missing = difference(input.expectedSchemas, read.schemas);
  if (extra.length === 0 && missing.length === 0) return { state: 'ok', line: `${PREFIX} rest: ok (exposed: ${read.schemas.join(', ')})` };
  const parts = [...(extra.length > 0 ? [`extra: ${extra.join(', ')}`] : []), ...(missing.length > 0 ? [`missing: ${missing.join(', ')}`] : [])];
  return { state: 'found', line: `${PREFIX} rest: found (${parts.join('; ')})` };
}

/** 名指しのスキーマ 1 つの段。 */
async function directStep(input: ExposureProbeInput, base: string, schema: string): Promise<Step> {
  const sent = await send(input, base, input.adapter.directSchemaRequest(schema, input.key));
  if ('reason' in sent) return { state: 'unknown', line: `${PREFIX} ${schema}: could not read (${sent.reason})` };
  const read = input.adapter.readDirect(sent.answer);
  if (read.kind === 'unrecognised') return { state: 'unknown', line: `${PREFIX} ${schema}: could not read (${read.reason})` };
  return read.kind === 'not-exposed'
    ? { state: 'ok', line: `${PREFIX} ${schema}: not exposed (${read.detail})` }
    : { state: 'found', line: `${PREFIX} ${schema}: found (answers when asked directly; ${read.detail})` };
}

/** GraphQL の口の段。 */
async function graphqlStep(input: ExposureProbeInput, base: string): Promise<Step> {
  const sent = await send(input, base, input.adapter.graphqlRequest(input.key));
  if ('reason' in sent) return { state: 'unknown', line: `${PREFIX} graphql: could not read (${sent.reason})` };
  const read = input.adapter.readGraphql(sent.answer);
  if (read.kind === 'unrecognised') return { state: 'unknown', line: `${PREFIX} graphql: could not read (${read.reason})` };
  return read.kind === 'served' ? { state: 'found', line: `${PREFIX} graphql: served (${read.detail})` } : { state: 'ok', line: `${PREFIX} graphql: not served (${read.detail})` };
}

/** 出力の全行から鍵の文字列を塗りつぶす。 */
function scrubbed(lines: readonly string[], key: string): readonly string[] {
  return key === '' ? lines : lines.map((line) => line.split(key).join('***'));
}

/** 要求を 1 本も送らずに止めた結果(2)。 */
function stopped(reason: string, key: string): ExposureProbeResult {
  return { exitCode: 2, lines: scrubbed([`${PREFIX} could not run (${reason})`], key) };
}

/**
 * 問い合わせを回し、終了コードと印字する行を返す。
 *
 * @param input 問い合わせの入力
 */
export async function runExposureProbe(input: ExposureProbeInput): Promise<ExposureProbeResult> {
  const url = checkProbeUrl(input.url);
  if (!url.ok) return stopped(url.reason, input.key);
  if (/[\u0000-\u001f\u007f]/u.test(input.key)) return stopped('the key has a character that cannot be sent (a line break or another control character)', input.key);
  const key = input.adapter.checkKey(input.key);
  if (!key.ok) return stopped(key.reason, input.key);

  const steps: Step[] = [await schemaListStep(input, url.base)];
  for (const schema of input.adapter.directSchemas.filter((name) => !input.expectedSchemas.includes(name))) steps.push(await directStep(input, url.base, schema));
  steps.push(await graphqlStep(input, url.base));

  const unknown = steps.some((step) => step.state === 'unknown');
  const found = steps.some((step) => step.state === 'found');
  const exitCode = unknown ? 2 : found ? 1 : 0;
  const verdict =
    exitCode === 0
      ? `${PREFIX} passed`
      : exitCode === 1
        ? `${PREFIX} found — the data API serves more than the spec declares; hidden columns can be read through it. Apply the reissued grants migration; if a pre-config function or a manual role setting overrides it, remove that; then run again.`
        : `${PREFIX} could not determine — at least one answer could not be read; this is not a pass. Fix the cause (the lines above name it) and run again.`;
  return { exitCode, lines: scrubbed([...steps.map((step) => step.line), verdict], input.key) };
}
