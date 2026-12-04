/**
 * C23 の**改名の台帳**(`migration-renames.tsv`)。
 *
 * migration は追記専用の歴史であり、基点に在るファイルの改名・削除は赤である
 * (`migration-immutability.ts`)。ただし**まだどの永続環境にも当てていない** migration の
 * 番号の振り直しだけは、書き手の宣言として通す —— 台帳の 1 行がその宣言である。
 * 当てたかどうかは機械には分からない。行は書き手の宣言であり、PR のレビューの確認点である。
 *
 * 台帳が通すのは次の 2 つだけで、他の判定は何も変えない。
 *   1. 行の `old` の**改名または削除**(内容の変更は通さない)
 *   2. 行の `new` が**末尾より前**に並ぶこと(採番の判定の 1 種類だけ)
 *
 * 台帳そのものが壊れていれば赤、余った行(実際の改名・削除にも、済んだ改名・削除にも
 * 当たらない行)も赤、改名は `new` の内容が `old` と**バイト単位で等しい**ときだけ通す
 * (生成器が書く名前の部分が違うかは、このリポジトリのデモで測って等しかった —— 改名は R100)。
 */
import type { GitRunner } from './migration-diff.js';
import type { FrozenViolation } from './migration-immutability.js';
import {
  formatViolations,
  frozenViolations,
  migrationDir,
  parseNameStatus,
} from './migration-immutability.js';
import {
  addedPaths,
  formatNumberingViolations,
  numberingViolations,
  sequenceOf,
} from './migration-numbering.js';
import type { ProductRoots } from '../model/product/types.js';

/** 台帳のファイル名。 */
const LEDGER_FILE = 'migration-renames.tsv';

/** 台帳のヘッダ(列の並びの正)。 */
const HEADER = 'old\tnew\treason';

/** 削除を表す new の値。 */
const DELETED = '-';

/** 台帳の 1 行。 */
export interface RenameRow {
  /** 基点に在ったファイル名。 */
  readonly oldName: string;
  /** 新しいファイル名。削除だけなら `-`。 */
  readonly newName: string;
  /** 理由(1 行)。 */
  readonly reason: string;
}

/**
 * 台帳の置き場(migration の置き場と同じ親の直下)。
 *
 * @param roots 製品が宣言した根
 * @returns 根からの相対パス
 */
export function renameLedgerPath(roots: ProductRoots): string {
  const dir = roots.migrations.replace(/\/+$/, '');
  const at = dir.lastIndexOf('/');
  return at === -1 ? LEDGER_FILE : `${dir.slice(0, at)}/${LEDGER_FILE}`;
}

/** 行 1 つぶんの形の問題(無ければ null)。 */
function rowProblem(cols: readonly string[]): string | null {
  const [oldName = '', newName = '', reason = ''] = cols;
  if (cols.length !== 3) return `列が 3 つではありません(${cols.length} 列)`;
  if (oldName.trim() === '' || newName.trim() === '') return 'old か new が空です';
  if (reason.trim() === '') return 'reason が空です';
  if (oldName.includes('/') || newName.includes('/')) return 'old / new はファイル名だけです(ディレクトリを含めない)';
  if (oldName === newName) return 'old と new が同じです';
  if (newName !== DELETED && sequenceOf(newName) === null) return 'new が `{8 桁の日付}{6 桁の連番}_{説明}.sql` の形ではありません';
  return null;
}

/**
 * 台帳の本文を読む。
 *
 * @param body ファイルの中身
 * @returns 行と、形の問題の一覧(問題が 1 つでもあれば台帳は信用しない)
 */
export function parseRenameLedger(body: string): { rows: RenameRow[]; problems: string[] } {
  const lines = body.split('\n');
  const problems: string[] = [];
  const rows: RenameRow[] = [];
  if ((lines[0] ?? '') !== HEADER) {
    return { rows, problems: [`ヘッダが \`${HEADER.replace(/\t/g, ' <TAB> ')}\` ではありません`] };
  }
  lines.slice(1).forEach((line, index) => {
    if (line === '') return;
    const cols = line.split('\t');
    const problem = rowProblem(cols);
    if (problem !== null) {
      problems.push(`${index + 2} 行目: ${problem}`);
      return;
    }
    rows.push({ oldName: cols[0] ?? '', newName: cols[1] ?? '', reason: (cols[2] ?? '').trim() });
  });
  const seen = (pick: (row: RenameRow) => string, label: string): void => {
    const names = rows.map(pick).filter((name) => name !== DELETED);
    for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i))) {
      problems.push(`${label} が重複しています: ${name}`);
    }
  };
  seen((row) => row.oldName, 'old');
  seen((row) => row.newName, 'new');
  return { rows, problems };
}

/** 比較先の版でのファイルの一覧(`revision` が空ならステージ)。 */
function listAt(run: GitRunner, revision: string, spec: string): string[] | null {
  const result =
    revision === ''
      ? run(['ls-files', '--', spec])
      : run(['ls-tree', '-r', '--name-only', revision, '--', spec]);
  return result.ok ? result.stdout.split('\n').filter((line) => line !== '') : null;
}

/** 台帳が許すもの(改名・削除してよい旧名と、末尾より前を免除する新名)と、台帳の問題。 */
interface LedgerOutcome {
  readonly allowedOld: Set<string>;
  readonly exemptNew: Set<string>;
  readonly problems: string[];
}

interface LedgerInput {
  readonly run: GitRunner;
  readonly base: string;
  readonly revision: string;
  readonly roots: ProductRoots;
  readonly baseFiles: readonly string[];
}

/** 1 行を実際の歴史に当てる(許すものを outcome に足し、当たらなければ問題を足す)。 */
function judgeRow(row: RenameRow, input: LedgerInput, headFiles: ReadonlySet<string>, out: LedgerOutcome): void {
  const dir = migrationDir(input.roots);
  const oldPath = dir + row.oldName;
  const newPath = dir + row.newName;
  const atBase = new Set(input.baseFiles);
  const label = `${row.oldName} → ${row.newName}`;
  const read = (rev: string, file: string): string | null => {
    const result = input.run(['show', `${rev}:${file}`]);
    return result.ok ? result.stdout : null;
  };
  const leftover = (why: string): void => {
    out.problems.push(`余った行: ${label}(${why})。済んだ改名・削除の行でも実際の改名・削除の行でもありません。行を消してください`);
  };
  const oldAtBase = atBase.has(oldPath);
  const oldAtHead = headFiles.has(oldPath);
  if (row.newName === DELETED) {
    if (oldAtBase && !oldAtHead) out.allowedOld.add(oldPath);
    else if (!oldAtBase && !oldAtHead) return;
    else leftover('旧名のファイルがまだ在ります');
    return;
  }
  if (!oldAtBase) {
    if (headFiles.has(newPath) && !oldAtHead) return;
    leftover('旧名は基点に無く、新名も在りません');
    return;
  }
  if (oldAtHead) return leftover('旧名のファイルがまだ在ります');
  if (!headFiles.has(newPath)) {
    out.problems.push(`新名のファイルがありません: ${label}`);
    return;
  }
  if (atBase.has(newPath)) {
    out.problems.push(`新名が基点にすでに在ります: ${label}`);
    return;
  }
  const before = read(input.base, oldPath);
  const after = read(input.revision, newPath);
  if (before === null || after === null) {
    out.problems.push(`中身を読めません: ${label}`);
    return;
  }
  if (before !== after) {
    out.problems.push(`内容が違う改名です: ${label}(台帳が通すのは中身が同じ改名だけです。直したい中身は新しい番号の migration に書く)`);
    return;
  }
  out.allowedOld.add(oldPath);
  out.exemptNew.add(newPath);
}

/** ファイル名の先頭 14 桁(Supabase が履歴の鍵にする版)。 */
function versionOf(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1).slice(0, 14);
}

/**
 * 台帳の new の版(14 桁)が、比較先のほかの file と重なる件。
 *
 * 台帳が外すのは採番の「末尾より前」だけである。版の重なりは、新名どうしでも既存の file とでも、Supabase の履歴の鍵が
 * 重なるので通さない(末尾より後ろの追加では、採番の判定が連番の逆行として止めてきた形)。
 */
function versionCollisions(exempt: ReadonlySet<string>, headFiles: readonly string[]): string[] {
  const problems: string[] = [];
  for (const file of [...exempt].sort()) {
    const clash = headFiles.filter((other) => other !== file && versionOf(other) === versionOf(file));
    if (clash.length > 0) {
      problems.push(`新名の版が重なります: ${file} の 14 桁の版 ${versionOf(file)} は ${clash.join(' / ')} と同じです(台帳が外すのは「末尾より前」だけ。版は 1 本ずつ別の番号にする)`);
    }
  }
  return problems;
}

/** 台帳を読んで歴史に当てる。 */
function readLedger(input: LedgerInput): LedgerOutcome {
  const out: LedgerOutcome = { allowedOld: new Set(), exemptNew: new Set(), problems: [] };
  const ledgerPath = renameLedgerPath(input.roots);
  const present = listAt(input.run, input.revision, ledgerPath);
  if (present === null) {
    out.problems.push(`${ledgerPath} の有無を読めません`);
    return out;
  }
  if (present.length === 0) return out;
  const shown = input.run(['show', `${input.revision}:${ledgerPath}`]);
  if (!shown.ok || !present.includes(ledgerPath)) {
    out.problems.push(`${ledgerPath} を読めません${shown.ok ? '(ファイルではありません)' : `: ${shown.reason}`}`);
    return out;
  }
  const parsed = parseRenameLedger(shown.stdout);
  if (parsed.problems.length > 0) {
    out.problems.push(...parsed.problems.map((p) => `${ledgerPath}: ${p}`));
    return out;
  }
  const headFiles = listAt(input.run, input.revision, migrationDir(input.roots));
  if (headFiles === null) {
    out.problems.push('比較先の migration の一覧を読めません');
    return out;
  }
  const headSet = new Set(headFiles);
  for (const row of parsed.rows) judgeRow(row, input, headSet, out);
  out.problems.push(...versionCollisions(out.exemptNew, headFiles));
  return out;
}

/** 判定の結果(読めなければ「判定できない」= 赤)。 */
export type JudgeResult =
  | { readonly kind: 'unavailable'; readonly reason: string }
  | { readonly kind: 'judged'; readonly lines: string[] };

/** 判定への入力。 */
export interface JudgeInput {
  readonly run: GitRunner;
  /** 基点の ref。 */
  readonly base: string;
  /** `git diff --name-status -z` の出力。 */
  readonly raw: string;
  /** 比較先の版(`''` = ステージ)。 */
  readonly revision: string;
  readonly roots: ProductRoots;
  /** 今日の 8 桁(次に使う番号の日付部分)。 */
  readonly today: string;
}

/**
 * C23 の不変則と採番を、台帳を踏まえて判定する(拡張の置き場は別)。
 *
 * @param input 判定への入力
 * @returns 印字する行(空なら違反なし)。基点の一覧が読めなければ `unavailable`
 */
export function judgeMigrations(input: JudgeInput): JudgeResult {
  const baseResult = input.run(['ls-tree', '-r', '--name-only', input.base, '--', migrationDir(input.roots)]);
  if (!baseResult.ok) return { kind: 'unavailable', reason: `基点 ${input.base} の migration の一覧を読めませんでした` };
  const baseFiles = baseResult.stdout.split('\n').filter((line) => line !== '');
  const changes = parseNameStatus(input.raw);
  const ledger = readLedger({ run: input.run, base: input.base, revision: input.revision, roots: input.roots, baseFiles });

  const frozen: FrozenViolation[] = frozenViolations(changes, input.roots).filter(
    (v) => v.kind === '変更' || !ledger.allowedOld.has(v.file),
  );
  const numbering = numberingViolations(
    baseFiles,
    addedPaths(changes).filter((file) => !ledger.exemptNew.has(file)),
    input.roots,
  );
  const lines = [
    ...formatViolations(frozen, input.base),
    ...formatNumberingViolations(numbering, input.base, input.today),
  ];
  if (ledger.problems.length > 0) {
    lines.push(`C23 改名の台帳: ${ledger.problems.length} 件(${renameLedgerPath(input.roots)})`);
    for (const problem of ledger.problems) lines.push(`  - ${problem}`);
    lines.push('  正: docs/rules/process/backend/system/standards/conventions/migrations.md §採番(改名の台帳)');
  }
  return { kind: 'judged', lines };
}
