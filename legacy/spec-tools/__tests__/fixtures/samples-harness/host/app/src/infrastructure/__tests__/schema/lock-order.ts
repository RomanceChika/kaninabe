/**
 * **掴む順の読み方**(`lock-order-parity.test.ts` の判定の本体。DB にもファイルにも触れない純関数)。
 * 仕様: ARCH-SP-BE-0001 §書き込み RPC の形(「この txn が触る行を全部、表名のバイト順で掴んでから最初の書き込みをする」)。
 *
 * **触る** = 既存の行にロックを掛ける操作。読める形は閉じた表(`lock-order-forms.ts`。点検 19 回目 A19-2)にあるものだけで、
 * 表の外の形は読めないとして赤にする。`insert` は数えない(新しい行は既存の行のロックを取らない)が、発火させるトリガは読む。
 * 内部テーブル(data_table の `internal: true`)も**数える**(点検 20 回目 O20-3。以前は「追記しかしない」として外していたが、
 * 更新・削除される表(追記だけでない表)は数える。追記だけの表は insert しか無いので数えても変わらない)。
 *
 * **掴みには強さと行がある**(点検 19 回目 A19-1)。触った表ごとに強さ(共有 / 排他)を持ち、先掴みの文は自分が掴んだ行の集合を
 * 条件の連言で持つ(言い切れなければ無し。点検 20 回目 A20-2)。トリガ・連鎖の中の掴みが要る行は等式(`{列}={値}`)の全部の and で持ち、
 * 先掴みの行の集合が**その行を含み、その強さ以上で**掴んだと言えるときだけ「掴み済み」とする(包含の本体は `lock-order-rowsets.ts`)。言えなければ、その位置での新しい掴みとして数える(判定は `lock-order-judge.ts`)。
 * 値は呼び出しの言葉に揃える(`new.{列}` は、発火させた update の対象の行 `{表}[p_id].{列}`、insert なら入れた値)。
 *
 * **トリガの中で掴む分も数える**(点検 18 回目 O18-1)。書き込み(`insert` も)が発火させるトリガの本文と、削除が連鎖させる
 * 外部キーの動作(`cascade` / `set null` / `set default`)を、カタログ({@link LockCatalog})から**閉包まで**辿って発火の位置に
 * 差し込む。読めないもの(本文の言語が plpgsql / sql でないトリガ・相手の表を引き当てられない掴み)は赤にする。
 * 発火しないと言えるのは、`update of` の列が書き換わらないときと、本文の先頭の門(`if new.{列} <> '{値}'` / `not in (…)` で
 * `return new`)に、書き込みが門の外の文字列の定数を入れるときだけである(ほかは発火すると読む)。
 *
 * **advisory lock も数える**(点検 19 回目 O19-2)。鍵の接頭辞は宣言の写し({@link LockCatalog} の `advisory`)にあるものだけが
 * 読め、宣言の無い鍵は赤である。送信の上限の関数・宣言の `calls` の呼ばれる側・複合の usecase の RPC の手順の RPC は、呼び出しの位置に本文を差し込んで
 * 読む(`callees`。引数の結び方は `lock-order-calls.ts`)。更新の外部キーの確かめが親に掛ける `for key share` も数える(`foreignKeyChecks`)。
 * @oversize 1 つの読み(本文 → 触る行の並び)の本体で、文ごとの読み・トリガと連鎖の閉包・呼び出しの差し込みが同じ置き場(Sink)と枠(Frame)を共有する。
 * @split-review 外部キーの確かめ(lock-order-fk.ts)と呼び出しの見つけ方・引数の結び方(lock-order-calls.ts)は割った。残る文ごとの読みと閉包は、
 *   置き場と枠を引数で引き回す形に割ると読みの順(先掴みの段・書いた表)が 2 か所に漏れるので、1 本のままにした。
 * **見ないもの**: `auth.*` の表(持ち主の順)・差し込みの表(`callees`)に無い呼び出し・作成(insert)の外部キーの確かめ。
 */

import 'server-only';
import type { CatalogTrigger, LockCatalog } from './lock-order-catalog';
import { isOrdered, readForms, type LockForm, type Strength, type TableRef } from './lock-order-forms';
import { gateSkips, maskLiterals, setAssignments, splitStatements, stripComments, type WriteEvent } from './lock-order-sql';
import { collapseOutsideLiterals, lowerOutsideLiterals } from './sql-literals';
import { calledBodies, createdRowVariable, namesFreshRow, reassigns } from './lock-order-calls';
import { foreignKeyChecks } from './lock-order-fk';
import { expandMergedLock } from './lock-order-merged';
import { nonWaiting, orderedById } from './lock-order-rowsets';
import { UNKNOWN_ROW, guardFacts, loopRow, statementValues, type Fact, type RowValue, type StatementValues } from './lock-order-values';
import { singleNames } from './lock-order-single';
import { insertedRowFor, joinFacts, writtenRow } from './lock-order-written';
import type { CopyNeed, LockReading, Touch } from './lock-order-types';

export type { CatalogCascade, CatalogCopy, CatalogForeignKey, CatalogTrigger, LockCatalog } from './lock-order-catalog';
export type { Strength } from './lock-order-forms';
export { coverKey, inversion, inversions, sameTablePreLockNeeds } from './lock-order-judge';
export { triggerEvents, type WriteEvent } from './lock-order-sql';
export type { CopyNeed, LockReading, Touch } from './lock-order-types';

/** トリガの本文として読める言語。 */
const READABLE_LANGUAGES: ReadonlySet<string> = new Set(['plpgsql', 'sql']);

/** `for {変数} in select … loop` の頭。 */
const LOOP_HEAD = /\bfor\s+([a-z_][a-z0-9_]*)\s+in\s+(select\b[\s\S]*?)\s+loop\b/g;

/** `returning * into {変数}`(書いた行を変数に受ける)。 */
const RETURNING_INTO = /\breturning\s+(?:[a-z_][a-z0-9_]*\.)?\*\s+into\s+([a-z_][a-z0-9_]*)/;

/** 閉包の深さの上限(トリガの中の書き込みがトリガを発火させる鎖。越えたら読めないとする)。 */
const MAX_DEPTH = 8;

/** 読み進める文脈(閉包の道と深さ・発火させた行)。 */
interface Frame {
  readonly via: string;
  readonly depth: number;
  /** 本文の直の掴みか(トリガ・連鎖の中なら false = 先掴みの段に入らない)。 */
  readonly top: boolean;
  /** `new.{列}` / `old.{列}` の値(本文の直では使わない)。 */
  readonly row: RowValue;
  /** 発火させた行の表(本文の直では null)。 */
  readonly rowTable: string | null;
  /** 発火させた書き込みが `where exists` で確かめた行の手がかり。 */
  readonly facts: readonly Fact[];
  /** まだ無い行を名指す引数で結んだ、呼ばれる側の引数の名前(`lock-order-calls.ts`)。トリガ・連鎖の枠は発火させた本文の言葉で値を持つので引き継ぐ(D26i-5)。 */
  readonly fresh?: ReadonlySet<string>;
  /**
   * 値の名前の空間(本文の直は ''、呼び出しの枠はその道。トリガ・連鎖の枠は発火させた本文の空間を引き継ぐ)。同じ字面の値(`p_id`)でも、呼び手と
   * 呼ばれる側では別の値なので、この取引が入れた行の id はこの空間で修飾して持つ(点検 fix26 9 回目 D26i-3)。
   */
  readonly scope: string;
}

/** 読み取りの途中の置き場(コミット時に発火するトリガは最後にまとめて読む)。 */
interface Sink {
  readonly touches: Touch[];
  readonly copyNeeds: CopyNeed[];
  readonly unreadable: string[];
  readonly deferred: { readonly trigger: CatalogTrigger; readonly frame: Frame }[];
  /**
   * この取引が行を入れた・書き換えた表(本文・トリガ・連鎖・呼び出しの全部の枠をまたぐ)。更新の外部キーの確かめが「同じ取引が先に書いた行」を
   * 書き直すときに走るかの読み。消した表は入れない —— 消した行は書き直せない(点検 fix26 8 回目 D26h-3 / D26h-4)。
   */
  readonly written: Set<string>;
  /**
   * この取引が入れた行の id の値(表ごと。値は名前の空間で修飾した `{空間}\u0000{値}`。upsert の作成の形は衝突した既存の行を返しうるので入れない)。
   * 確かめの親がこの取引の入れた行なら、ほかの取引はその行を掴めないので待ちにならない。
   */
  readonly inserted: Map<string, Set<string>>;
  readonly freshSkips: string[];
  readonly calleePrelocks: string[];
  /** 読む本文が、冪等キーの再送を手順の呼び出しより前に打ち切る複合の RPC か(catalog.idempotentComposites)。 */
  readonly idempotentCaller: boolean;
}

/** 書き込み 1 つ(表・種類・書き換える列・発火させた行の値)。 */
interface Write {
  readonly table: string;
  readonly event: WriteEvent;
  readonly columns: readonly string[] | null;
  readonly statement: string;
  readonly row: RowValue;
  readonly facts: readonly Fact[];
}

/**
 * 本文が触る表を、出てくる順に並べる(トリガと外部キーの連鎖の閉包を、発火させた文の位置に差し込む。
 * コミット時に発火するトリガの掴みは本文の全部の文の後に置く)。
 *
 * @param body - 関数の本文(`pg_get_functiondef` か `prosrc`)
 * @param catalog - トリガと外部キーの動作・宣言された advisory lock の鍵
 * @returns 触った表の並び(重複を含む)と、読めなかったもの
 */
export function readLocks(body: string, catalog: LockCatalog): LockReading {
  const sink: Sink = { touches: [], copyNeeds: [], unreadable: [], deferred: [], written: new Set(), inserted: new Map(), freshSkips: [], calleePrelocks: [], idempotentCaller: catalog.idempotentComposites?.has(/\bfunction\s+([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\s*\(/i.exec(body)?.[1]?.toLowerCase() ?? '') === true };
  readBody(body, catalog, { via: '', depth: 0, top: true, row: UNKNOWN_ROW, rowTable: null, facts: [], scope: '' }, sink);
  // コミット時のトリガは、その中の書き込みが発火させるトリガもここで読む(その間に足された分も順に読む)。
  for (let index = 0; index < sink.deferred.length; index += 1) {
    const pending = sink.deferred[index];
    if (pending !== undefined) readTrigger(pending.trigger, catalog, pending.frame, sink);
  }
  return {
    touches: sink.touches,
    copyNeeds: sink.copyNeeds,
    unreadable: sink.unreadable,
    freshSkips: sink.freshSkips,
    calleePrelocks: sink.calleePrelocks,
  };
}

/** 本文 1 つを読む(`readLocks` と、トリガの本文の再帰が共有する)。 */
function readBody(body: string, catalog: LockCatalog, frame: Frame, sink: Sink): boolean {
  let wrote = false;
  const insertedVariables = new Set<string>();
  let called = false;
  // ループの深さ(ループの中の呼び出しは何度も回るので、取引の最初の呼び出しにしない。点検 fix26 9 回目 D26i-4)。
  let loopDepth = 0;
  const prefix = frame.via === '' ? '' : `${frame.via}: `;
  // 本文の変数: `for {変数} in select [{別名}.]id … loop`(その行の集合)と `returning * into {変数}`(書いた行)。
  const variables = new Map<string, RowValue>();
  // 文字列の外だけを小文字にする(指紋と値は文字列の中の大文字と小文字を潰さない。点検 fix26 9 回目 D26i-5)。
  const text = lowerOutsideLiterals(stripComments(body));
  const names = singleNames(text);
  // 生成 RPC の同じ表の畳んだ先掴みは、枝ごとの先掴みの文に開いて読む(`lock-order-merged.ts`。点検 fix26 5 回目 D26e-1)。開いた枝は元の文の番号を持つ。
  const parts = splitStatements(text).flatMap((part, origin) => expandMergedLock(part).map((statement) => ({ statement, origin })));
  for (const { statement, origin } of parts) {
    const inLoop = loopDepth > 0;
    loopDepth += loopOpens(statement) - loopCloses(statement);
    for (const found of statement.matchAll(LOOP_HEAD)) {
      const row = loopRow(found[2] ?? '', names);
      if (row !== null) variables.set(found[1] ?? '', row);
    }
    const read = readForms(statement);
    sink.unreadable.push(...read.unreadable.map((problem) => `${prefix}${problem}`));
    const writes = read.forms.some((form) => form.kind === 'write' || form.kind === 'upsert');
    const preAcquired = frame.top && !wrote && !writes;
    const scope = { row: frame.row, rowTable: frame.rowTable, variables, facts: frame.facts, schema: catalog, names };
    const values = statementValues(statement, read.refs, scope);
    const ordered = (ref: TableRef, at: number): boolean => orderedById(statement, ref, read.refs.length === 1, at);
    const waits = (ref: TableRef, at: number): boolean => !nonWaiting(statement, at, ref);
    const flat = collapseOutsideLiterals(statement);
    // この文より前に書いた表(1 つの文は自分の書いた行を書き直さない。upsert の作成の形を同じ文の更新の「先に書いた」と数えない)。
    const writtenBefore = new Set(sink.written);
    for (const form of read.forms) touchesOf(form, { values, ordered, waits, preAcquired, frame, catalog, sink, text: flat, origin });
    const created = createdRowVariable(statement, catalog.callees, catalog.createRpcs, insertedVariables, frame.via === '' && sink.idempotentCaller);
    // 呼び出しの位置に呼ばれる側の本文を差し込む(見つけ方と引数の結び方は lock-order-calls.ts。呼び手がまだ書いていなければ先掴みの段のまま。D26h-6)。
    for (const call of calledBodies(statement, catalog.callees, insertedVariables)) {
      // 取引の最初の呼び出し(呼び手がその前に何も掴まず書いていない)だけ、呼ばれる側の書き込みの前の掴みを取引の先掴みの段として読む。
      const first = frame.top && !wrote && !called && !inLoop && sink.touches.length === 0;
      called = true;
      if (frame.depth >= MAX_DEPTH) sink.unreadable.push(`${frame.via}: 呼び出しの鎖が ${String(MAX_DEPTH)} 段を越えました(${call.name})`);
      else {
        const via = `${frame.via === '' ? '' : `${frame.via} → `}呼び出し ${call.name}`;
        if (readBody(call.body, catalog, { via, depth: frame.depth + 1, top: first, row: UNKNOWN_ROW, rowTable: null, facts: [], fresh: call.fresh, scope: via }, sink)) wrote = true;
      }
    }
    // 引数はこの文の書き換えより前の値で結ぶ。書き換えた変数は文の後で外す(作成の RPC の返り値を受けた変数だけ足し直す)。
    for (const variable of [...insertedVariables]) if (reassigns(statement, variable)) insertedVariables.delete(variable);
    if (created !== null) insertedVariables.add(created);
    // upsert の作成の形が返す行は衝突した既存の行でありうるので、入れた行と読まない(D26i-3)。
    const upserted = new Set(read.forms.filter((form) => form.kind === 'upsert').map((form) => form.ref.table));
    for (const form of read.forms) {
      if ((form.kind !== 'write' && form.kind !== 'upsert') || !isOrdered(form.ref)) continue;
      if (form.kind === 'upsert') {
        const assigned = setAssignments(statement.slice(form.setFrom));
        const columns = assigned === null ? null : [...assigned.keys()];
        // 衝突した行の更新(do update)も更新の確かめを実行させる(点検 fix26 8 回目 D26h-4)。
        foreignKeyChecks(form.ref.table, columns, writtenBefore.has(form.ref.table), { catalog, touches: sink.touches, text: flat, origin, needs: [], inserted: sink.inserted, scope: frame.scope });
        sink.written.add(form.ref.table);
        fire({ table: form.ref.table, event: 'update', columns, statement: `update ${statement.slice(form.setFrom)}`, row: UNKNOWN_ROW, facts: [] }, catalog, frame, sink);
        continue;
      }
      const assigned = form.event === 'update' ? setAssignments(statement.slice(form.index)) : null;
      const columns = form.event !== 'update' || assigned === null ? null : [...assigned.keys()];
      const row = writtenRow(form, statement, values);
      if (form.event === 'update') foreignKeyChecks(form.ref.table, columns, writtenBefore.has(form.ref.table), { catalog, touches: sink.touches, text: flat, origin, needs: values.needsOf(form.ref), inserted: sink.inserted, scope: frame.scope });
      if (form.event !== 'delete') sink.written.add(form.ref.table);
      const insertedId = form.event === 'insert' && !upserted.has(form.ref.table) ? row('id') : null;
      if (insertedId !== null) sink.inserted.set(form.ref.table, new Set([...(sink.inserted.get(form.ref.table) ?? []), `${frame.scope}\u0000${insertedId}`]));
      // 呼び手の `insert … returning * into {変数}` の変数は、呼び出しの引数の結び(まだ無い行)に使わない(実在の結び 0 件。断る側に倒す。D26i-3)。
      const into = RETURNING_INTO.exec(statement.slice(form.index))?.[1];
      if (into !== undefined) variables.set(into, row);
      fire({ table: form.ref.table, event: form.event, columns, statement: statement.slice(form.index), row, facts: [...guardFacts(statement.slice(form.index), scope), ...joinFacts(form, statement, read.refs, values, catalog)] }, catalog, frame, sink);
    }
    if (writes) wrote = true;
  }
  return wrote;
}

/** 1 文の形 1 つが触る表を置き場に足す。 */
function touchesOf(
  form: LockForm,
  context: {
    readonly values: StatementValues;
    readonly ordered: (ref: TableRef, at: number) => boolean;
    readonly waits: (ref: TableRef, at: number) => boolean;
    readonly preAcquired: boolean;
    readonly frame: Frame;
    readonly catalog: LockCatalog;
    readonly sink: Sink;
    readonly text: string;
    readonly origin: number;
  },
): void {
  const { values, ordered, waits, preAcquired, frame, catalog, sink, text, origin } = context;
  if (form.kind === 'advisory') {
    if (catalog.advisory?.has(form.key) === true) sink.touches.push({ kind: 'advisory', table: form.key, strength: 'update', preAcquired: false, via: frame.via, cover: null, ordered: false, single: true, waits: true, needs: [] });
    else sink.unreadable.push(`${frame.via === '' ? '' : `${frame.via}: `}宣言の無い advisory lock の鍵「${form.key}」(送信の上限・天井・トリガの advisory の宣言に載せる)`);
    return;
  }
  if (form.kind === 'write' && form.event === 'insert') return;
  const refs = form.kind === 'clause' ? form.refs : [form.ref];
  const strength: Strength = form.kind === 'clause' ? form.strength : 'update';
  for (const ref of refs) {
    if (!isOrdered(ref)) continue;
    // id を空の値で名指す掴みは行を掴まない(`where r.id = {空の参照の欄}`。set null の連鎖が発火させたトリガの中の形。fix25s)。
    if (form.kind === 'clause' && values.needsOf(ref).includes(`id=${NULL_VALUE}`)) continue;
    // まだ無い行を名指す引数で結んだ id の掴み・書き込みは既存の行を掴まない(数えず、閉じた表で照らすために残す。D26h-6)。
    if (namesFreshRow(frame.fresh, values.needsOf(ref))) {
      sink.freshSkips.push(`${frame.via}: ${text}`);
      continue;
    }
    if (preAcquired && form.kind === 'clause' && frame.via !== '') sink.calleePrelocks.push(`${frame.via}: ${text}`);
    sink.touches.push({
      kind: 'row',
      table: ref.table,
      strength,
      preAcquired: preAcquired && form.kind === 'clause',
      via: frame.via,
      cover: form.kind === 'clause' ? values.coverOf(ref) : null,
      ordered: form.kind === 'clause' && ordered(ref, form.index),
      // upsert が掴むのは、入れる 1 行と衝突した 1 行(衝突の鍵は一意)。
      single: form.kind === 'upsert' || values.singleOf(ref),
      waits: waits(ref, form.index),
      needs: values.needsOf(ref),
      statement: text,
      origin,
    });
  }
}

/** トリガ 1 本の本文を読む(言語が読めなければ赤)。 */
function readTrigger(trigger: CatalogTrigger, catalog: LockCatalog, frame: Frame, sink: Sink): void {
  if (!READABLE_LANGUAGES.has(trigger.language)) {
    sink.unreadable.push(`${frame.via}: 本文の言語 ${trigger.language} は読めません`);
    return;
  }
  readBody(trigger.body, catalog, frame, sink);
}

/** そのトリガが書き込みで発火するか(種類・`update of` の列・先頭の門)。 */
function fires(trigger: CatalogTrigger, write: Write): boolean {
  if (trigger.table !== write.table || !trigger.events.includes(write.event)) return false;
  if (write.event === 'update' && trigger.updateOf.length > 0 && write.columns !== null) {
    if (!write.columns.some((column) => trigger.updateOf.includes(column))) return false;
  }
  return !gateSkips(trigger.body, write.event, write.statement);
}

/** 文が開くループの数(`for … loop` / `foreach … loop` / `while … loop` / `loop`。`end loop` は数えない。文字列の中は伏せて数え、空白は改行も複数も読む。D26j-4)。 */
function loopOpens(statement: string): number {
  return [...maskLiterals(statement).matchAll(/(?<!\bend\s+)\bloop\b/g)].length;
}

/** 文が閉じるループの数(`end loop`。文字列の中は伏せて数える)。 */
function loopCloses(statement: string): number {
  return [...maskLiterals(statement).matchAll(/\bend\s+loop\b/g)].length;
}

/** 空の値(set null の連鎖が書いた列)。 */
const NULL_VALUE = 'null';

/** 書き込み 1 つが発火させるトリガと外部キーの連鎖を、閉包まで読む。 */
function fire(write: Write, catalog: LockCatalog, frame: Frame, sink: Sink): void {
  if (frame.depth >= MAX_DEPTH) {
    sink.unreadable.push(`${frame.via}: トリガの鎖が ${String(MAX_DEPTH)} 段を越えました(${write.table} の ${write.event})`);
    return;
  }
  const prefix = frame.via === '' ? '' : `${frame.via} → `;
  for (const trigger of catalog.triggers) {
    if (!fires(trigger, write)) continue;
    const via = `${prefix}${trigger.deferred ? 'コミット時の' : ''}トリガ ${trigger.name}(${write.table} の ${write.event})`;
    // insert の後のトリガには、名前の順で先に発火した写しのトリガが入れた列も見える(点検 24 回目 B24-1)。
    const row = write.event === 'insert' ? insertedRowFor(write.row, write.table, trigger.name, catalog.copiedColumns ?? []) : write.row;
    const next: Frame = { via, depth: frame.depth + 1, top: false, row, rowTable: write.table, facts: write.facts, scope: frame.scope, ...(frame.fresh === undefined ? {} : { fresh: frame.fresh }) };
    for (const copy of (catalog.copies ?? []).filter((candidate) => candidate.trigger === trigger.name && candidate.table === trigger.table)) {
      const needs = Object.entries(copy.match).map(([source, own]) => {
        const value = write.row(own);
        return value === null ? null : `${source}=${value}`;
      });
      sink.copyNeeds.push({ via, fromTable: copy.fromTable, needs: needs.some((need) => need === null) ? null : needs.filter((need): need is string => need !== null) });
    }
    if (trigger.deferred) sink.deferred.push({ trigger, frame: next });
    else readTrigger(trigger, catalog, next, sink);
  }
  if (write.event !== 'delete') return;
  const parentId = write.row('id');
  for (const cascade of catalog.cascades) {
    if (cascade.parent !== write.table) continue;
    const via = `${prefix}外部キーの連鎖(${write.table} の delete → ${cascade.child} の ${cascade.childEvent})`;
    const column = cascade.columns[0];
    const rows = parentId === null || column === undefined || cascade.columns.length !== 1 ? null : `${column}=${parentId}`;
    sink.touches.push({ kind: 'row', table: cascade.child, strength: 'update', preAcquired: false, via, cover: null, ordered: false, single: false, waits: true, needs: rows === null ? [] : [rows] });
    // set null の連鎖が書いた後の子の行は、参照の列が空(`null`。その列で親を掴む文は行を掴まない。fix25s)。
    const childRow: RowValue = (name) =>
      cascade.nulls === true && cascade.columns.includes(name) ? NULL_VALUE : rows === null || name !== 'id' ? null : `${cascade.child}{${rows}}.id`;
    const columns = cascade.childEvent === 'update' ? cascade.columns : null;
    // set null / set default の連鎖が書き換えた子の行も、この取引が書いた行である(後の更新の確かめが走る)。
    if (cascade.childEvent === 'update') sink.written.add(cascade.child);
    fire({ table: cascade.child, event: cascade.childEvent, columns, statement: '', row: childRow, facts: [] }, catalog, { via, depth: frame.depth + 1, top: false, row: childRow, rowTable: cascade.child, facts: [], scope: frame.scope, ...(frame.fresh === undefined ? {} : { fresh: frame.fresh }) }, sink);
  }
}
