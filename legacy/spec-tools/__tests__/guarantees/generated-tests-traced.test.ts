/**
 * 生成したテストは、生成の後の木で、手書きのテストと同じ突合(A 群)を通る保証の見張り。
 *
 * 題材の通し実行は verify を実装の木を置く前に回す(置くと手書きの実装との突合が全部落ちる)ので、生成器が出したテストに注釈(`@spec` / `@tc`)が
 * 無くても、通し実行では緑のままだった。製品は generate のあとで verify を回すので、そこで初めて A12(注釈の無いテストファイル)が赤になる。
 * ここは、実装の木のある全題材で generate のあとの木に**全検査**を回し直し、**生成したテストファイルに触れる error が 0 件**であることを見る。
 *
 * 「触れる」とは、次のどれかである(検証器の名前では絞らない)。
 *   - 指摘の位置(`location.file`)が生成したテストファイルである
 *   - 反例の `places` / `file`(注釈が実際に在る場所を言う欄)が、生成したテストファイルのパスを含む(例: Z3 の重複は先に見つけた側の位置を持ち、もう片方は `places` にだけ出る)
 *   - 指摘の文面・反例に出る `TC-` の id を、生成したテストファイルが注釈に持つ
 *
 * 生成したテストファイルは、生成物の目録(`generatedFiles`)から、突合が数える「テストファイル」の判定(`isTestFile`)で引く。手で挙げた一覧ではないので、
 * 次に注釈を付け忘れる生成器が現れても、その出力は目録に載った時点でここの対象になる。
 *
 * **除くのは 1 種類だけ**: A6 の「宣言が無い `@tc`」(孤児。指摘の反例が `tc` / `file` / `test` の 3 欄の形)のうち、その id が、生成したテストが注釈に持つ id のうち仕組みの台帳の予約(`TC-FW-` 始まり)でないものであるもの。A16(assert が 1 つも無い)は台帳を要さずテストの本体だけで決まるので、除かない。
 * その id が製品の仕様の行に宣言されているか(生成器が宣言の無い id を出していないか)は、この木では判定できない(CLI の generate のあとの製品の verify の A6 が見る)。
 * 通し実行は生成した仕様の行も製品の保証台帳の行も木へ書かないので、生成器が出すテストが注釈に持つ操作・RLS・ブラウザ防御などの id は、この木では宣言が見つからず、
 * ここで数えると全題材で誤って赤になる。仕組みの台帳の予約の綴りの id は、宣言が台帳にあるかどうかに依らず必ず判定される(台帳に無い `TC-FW-` の id の A6 の孤児も隠さない)。
 *
 *   001 実装の木のある全題材で、生成したテストファイルに触れる error が 1 件も無い
 *   002 見張りは効いている(生成したテストファイルから注釈を消すと、A12 が赤になる)
 *   003 見張りは根をまたぐ重複に効いている(仕組みの台帳の id を生成したテストに複写すると、赤になる。A12 と A6 だけを見ていたときは緑のまま通った)
 *   004 見張りは予約の綴りの宣言漏れに効いている(生成したテストの `TC-FW-` の id が台帳に無いと、赤になる)
 *   005 見張りは中身の消えた生成テストに効いている(製品の側の id の注釈を残したまま assert を全部消すと、A16 が赤になる。A16 は除かない)
 *   006 見張りは製品の側の id の重複に効いている(生成したテストの製品の側の id を同じファイルの別の it の注釈に複写すると、A6 の重複が赤になる。孤児の形の判定が緩むと隠れる)
 */

import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Finding } from '../../lib/kernel/finding.js';
import { runAllVerifications } from '../../lib/compose/verify-pipeline.js';
import { frameworkHostRoot } from '../../lib/io/framework-paths.js';
import { FRAMEWORK_TC_ID_PREFIX } from '../../lib/model/guarantee/namespace.js';
import { isTestFile } from '../../lib/trace/scan-collect.js';
import { TEST_VERIFY_INPUTS } from '../helpers/platform.js';
import { runSampleSystem } from '../samples/harness.js';

const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;
/** 反例の欄のうち、注釈が実際に在る場所を言うもの。 */
const PLACE_KEYS = ['places', 'file'] as const;

const TC_ID = /TC-[A-Z0-9_]+-[A-Z0-9_]+-\d{3,}/gu;

/** 生成したテストファイルが注釈に持つ `@tc` の id(生成の後の木から読む)。 */
function carriedIds(root: string, tests: readonly string[]): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const file of tests) {
    for (const match of readFileSync(path.join(root, file), 'utf-8').matchAll(/@tc\s+(TC-[A-Z0-9_]+-[A-Z0-9_]+-\d{3,})/gu)) ids.add(match[1] ?? '');
  }
  return ids;
}

/** 指摘の文面と反例の値に出る `TC-` の id。 */
function idsIn(finding: Finding): readonly string[] {
  const texts = [finding.message, ...Object.values(finding.counterexample ?? {})];
  return [...new Set(texts.flatMap((text) => text.match(TC_ID) ?? []))];
}

/** 指摘が、生成したテストファイルに触れるか(位置・反例のパス・注釈の id)。 */
function touches(finding: Finding, tests: ReadonlySet<string>, carried: ReadonlySet<string>): boolean {
  if (finding.location.file !== undefined && tests.has(finding.location.file)) return true;
  // 注釈が実際に在る場所を言う欄だけ読む(`places` = 重複した注釈の場所の並び・`file` = 注釈のあるファイル)。
  // `expected_file` のように「ここにあるはずだった」と言う欄は読まない(あるはずの注釈が無い、という指摘は、そのファイルの中身の指摘ではない)。
  const values = PLACE_KEYS.flatMap((key) => finding.counterexample?.[key] ?? []);
  if ([...tests].some((file) => values.some((value) => value.includes(file)))) return true;
  return idsIn(finding).some((id) => carried.has(id));
}

/**
 * 生成したテストが注釈に持つ id のうち、**仕組みの台帳の予約(`TC-FW-` 始まり)でないもの**(= 製品の側が仕様の行で宣言する id。通し実行の木にはその行が無い)。
 * 予約の綴りの id はここに入らない —— 台帳に宣言があるかを見ずに、必ず判定する(台帳に無い id も、重複も隠さない)。
 */
function productSideIds(carried: ReadonlySet<string>): ReadonlySet<string> {
  return new Set([...carried].filter((id) => !id.startsWith(FRAMEWORK_TC_ID_PREFIX)));
}

/**
 * 除く指摘: A6 の「宣言が無い `@tc`」(孤児)のうち、その id が**製品の側が仕様の行で宣言する id**(`productSideIds`)であるものだけ。
 * 孤児かどうかは指摘の反例の形で読む(孤児の指摘だけが `tc` / `file` / `test` の 3 欄で、重複は `places` / `declared_in` を持ち、
 * 宣言済みの行の突合は `test_case` を持つ)。文面では読まない。A16(アサーションが 1 つも無い)は、テストの本体だけで決まり台帳を要さないので、
 * 製品の仕様の行が無いことは除く理由にならない —— 注釈が正しいまま中身の検査が消えた生成テストを通さないために、決して除かない。
 */
function excluded(finding: Finding, productSide: ReadonlySet<string>): boolean {
  if (finding.verifier !== 'A6') return false;
  const cx = finding.counterexample;
  if (cx === undefined || Object.keys(cx).sort().join(',') !== 'file,tc,test') return false;
  return productSide.has(cx['tc'] ?? '');
}

/** 題材の仕様の木(`specs`)の test_cases に宣言された `TC-` の id(`- id: TC-…` の行)。 */
function declaredIds(dir: string): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    for (const match of readFileSync(path.join(entry.parentPath, entry.name), 'utf-8').matchAll(/^\s*- id: (TC-[A-Z0-9_]+-[A-Z0-9_]+-\d{3,})\s*$/gmu)) ids.add(match[1] ?? '');
  }
  return ids;
}

/** 生成の後の木に全検査を回し直し、生成したテストファイルに触れる error を `file: 検証器 ID(文面の頭)` で返す。 */
async function tracedProblems(name: string, edit?: (file: string, text: string, declared: ReadonlySet<string>) => string | null): Promise<{ readonly tests: readonly string[]; readonly problems: readonly string[]; readonly messages: readonly string[] }> {
  const run = await runSampleSystem(name, { keepRoot: true, skipTypecheck: true });
  const root = run.root as string;
  try {
    const tests = [...run.generatedFiles.keys()].filter((file) => isTestFile(file)).sort();
    if (edit !== undefined) {
      const declared = declaredIds(path.join(root, run.roots.specs));
      for (const file of tests) {
        const text = readFileSync(path.join(root, file), 'utf-8');
        const next = edit(file, text, declared);
        if (next !== null) writeFileSync(path.join(root, file), next);
      }
    }
    const { findings } = await runAllVerifications({ ...TEST_VERIFY_INPUTS, frameworkRoot: frameworkHostRoot(), domainRoot: path.join(root, run.roots.specs, 'domain') });
    const wanted = new Set(tests);
    const carried = carriedIds(root, tests);
    const productSide = productSideIds(carried);
    const touching = findings.filter((finding) => finding.severity === 'error' && touches(finding, wanted, carried) && !excluded(finding, productSide));
    const problems = touching.map((finding) => `${finding.location.file ?? '(位置なし)'}: ${finding.verifier}`);
    return { tests, problems: [...new Set(problems)].sort(), messages: touching.map((finding) => finding.message) };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('生成したテストは生成の後の木で注釈の突合を通る', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-GENTRACE-001
  it('実装の木のある全題材で、生成したテストファイルに触れる error(全検査・位置か反例か注釈の id で判定)が 1 件も無い', async () => {
    const seen: string[] = [];
    for (const name of SAMPLES) {
      const { tests, problems } = await tracedProblems(name);
      expect(tests.length, `${name}: 生成したテストファイルが目録に無い`).toBeGreaterThan(0);
      seen.push(...problems.map((problem) => `${name} ${problem}`));
    }
    expect(seen).toEqual([]);
  }, 600_000);

  // @spec framework-guarantee-catalog @tc TC-FW-GENTRACE-002
  it('見張りは効いている(生成したテストファイルから注釈を消すと、A12 が赤になる)', async () => {
    const { problems } = await tracedProblems('library', (_file, text) => text.replace(/^\s*\/\/ @spec .*@tc .*\n/gm, '').replace(/^\s*\/\/ @tc-each .*\n/gm, ''));
    expect(problems.some((problem) => problem.endsWith(': A12'))).toBe(true);
  }, 300_000);

  // @spec framework-guarantee-catalog @tc TC-FW-GENTRACE-003
  it('見張りは根をまたぐ重複に効いている(仕組みの台帳の id を生成したテストに複写すると、赤になる)', async () => {
    const copied = 'TC-FW-GENTRACE-001';
    const { messages } = await tracedProblems('library', (file, text) => (file.endsWith('lint-wiring.unit.test.ts') ? text.replace(/@tc TC-FW-LINTWIRE-\d+/u, `@tc ${copied}`) : null));
    expect(messages.some((message) => message.includes(copied) && message.includes('複数'))).toBe(true);
  }, 300_000);

  // @spec framework-guarantee-catalog @tc TC-FW-GENTRACE-004
  it('見張りは予約の綴りの宣言漏れに効いている(生成したテストの TC-FW- の id が台帳に無いと、赤になる)', async () => {
    const undeclared = 'TC-FW-LINTWIRE-999';
    const { messages } = await tracedProblems('library', (file, text) => (file.endsWith('lint-wiring.unit.test.ts') ? text.replace(/@tc TC-FW-LINTWIRE-\d+/u, `@tc ${undeclared}`) : null));
    expect(messages.some((message) => message.includes(undeclared))).toBe(true);
  }, 300_000);

  // @spec framework-guarantee-catalog @tc TC-FW-GENTRACE-005
  it('見張りは中身の消えた生成テストに効いている(製品の側の id の注釈を残したまま assert を全部消すと、A16 が赤になる)', async () => {
    // 仕組みの台帳の id を持つファイル(配線の見張り)は触らない —— そのファイルの A16 で緑になると、製品の側の id の A16 を再び除く変異を拾えない。
    const emptied = new Set<string>();
    const { problems, messages } = await tracedProblems('library', (file, text) => {
      if (!file.endsWith('.test.ts') || text.includes(`@tc ${FRAMEWORK_TC_ID_PREFIX}`) || !/@tc TC-/u.test(text)) return null;
      emptied.add(file);
      return text.replace(/expect/gu, 'noAssert');
    });
    expect(emptied.size, '製品の側の id だけを持つ生成テストが無い').toBeGreaterThan(0);
    expect([...emptied].some((file) => problems.includes(`${file}: A16`)), `${messages.length} 件の指摘に、中身を消した製品の側の id のファイルの A16 が無い`).toBe(true);
  }, 300_000);

  // @spec framework-guarantee-catalog @tc TC-FW-GENTRACE-006
  it('見張りは製品の側の id の重複に効いている(生成したテストの製品の側の id を同じファイルの別の it の注釈に複写すると、A6 の重複が赤になる)', async () => {
    // 複写する id は、題材の仕様の行に宣言があり、かつ生成したテストが注釈に持つ製品の側の最初の id を実行から取る(題材が変わっても腐らない)。
    // 宣言の無い id の重複は A6 が見ない(宣言元が無い)ので、宣言のある id でなければ、この見張りは何も見ない。
    let copied = '';
    const { messages } = await tracedProblems('archive', (file, text, declared) => {
      if (copied !== '') return null;
      const lines = text.split('\n');
      const first = lines.findIndex((line) => {
        const id = /^\s*\/\/ @spec .*@tc (TC-(?!FW-)\S+)/u.exec(line)?.[1];
        return id !== undefined && declared.has(id);
      });
      const last = lines.map((line, i) => (/^\s*it\(/u.test(line) ? i : -1)).filter((i) => i >= 0).at(-1);
      if (first < 0 || last === undefined || last - 1 <= first) return null;
      copied = /@tc (TC-\S+)/u.exec(lines[first] ?? '')?.[1] ?? '';
      lines[last - 1] = lines[first] ?? '';
      return lines.join('\n');
    });
    expect(copied, '仕様に宣言のある製品の側の id を注釈に持つ生成したテストが題材に無い').not.toBe('');
    // 重複そのものの指摘の文面で見る(宣言のある行の突合などの別の指摘は、除かれないので、ゆるい判定を赤のままにしてしまう)。
    expect(messages.some((message) => message.includes(`"@tc ${copied}" が複数のテストに付いています`))).toBe(true);
  }, 300_000);
});

