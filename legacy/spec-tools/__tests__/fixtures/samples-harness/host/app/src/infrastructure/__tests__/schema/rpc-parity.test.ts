/**
 * RPC 本文の期待(data_table + access_spec)⇔ 実 DB(pg_get_functiondef)の突合。
 *
 * 仕様: docs/specs/backend/data/tables/{table}.md(functions の帰属・形・併せて書く表)
 *       docs/specs/domain/{aggregate}/access.md(writes = 書き換えてよい列の正)
 *       生成物: app/src/domain/generated/rpc-expectations.ts
 *       方式の正: ARCH-BE-0013(判断は TS、原子的な書き込みは RPC)
 *
 * **migration は追記専用の歴史なので、生成した SQL では置き換えられない**(適用済みの SQL を
 * 書き換えると DB と食い違う)。代わりに data-table-parity と同じ流儀で、仕様から生成した
 * 期待と実 DB の関数定義を突き合わせる。これが無かったために、表に列を足して
 * `writes` にも並べたのに更新の RPC の許可列を作り直しておらず、**足した列に値を
 * 入れる経路が 1 つも無い**状態が緑のまま通っていた(E3 第3段の実穴)。
 *
 * **見方は 2 つに分かれる(束 ⑳-2)。**
 *
 * ① **本文が生成物のもの**(`functions[].migration` を宣言した定型 5 形)は、生成した SQL と
 *    実 DB の本文を**丸ごと**突き合わせる(空白を潰した一致。usecase-rpc-parity と同じ方式)。
 *    断片ごとの目は要らない —— 許可列も楽観的並行制御も空の扱いも、生成器が宣言から作って
 *    いるのでずれようが無く、ここで見たいのは「生成し直したが migration を当てていない」だけ
 *    だからである。
 * ② **本文が手書きのもの**(`shape: composite` と、定型だが `handwritten` を宣言するもの)は、
 *    従来どおり**意味のある断片だけ**を見る(完全一致は空白・コメントの差で落ちるので脆い)。
 *   - 許可列: `key not in (...)` と `set` 句の列集合が writes の和と一致(`shape: update`)
 *   - 楽観的並行制御: 判断時の状態を条件にしているか(composite 以外の 4 形すべて)
 *   - 空を渡された列の扱い: `clears` の宣言と本文が一致するか(`shape: transition`)
 *   - 作成の再送の入力の比べ: 再送で既存の行を返す表の作成の RPC が、拒否の語と入力の各列の比べを持つか(`resend-input-check.ts`)
 *
 * **書き込み先の表(`also_writes`)は両方に効かせる** —— 連鎖の書き忘れは形にも出どころにも
 * 依らないからである。自表への書き込み(`self_writes`。定型は形が決める)も、外部キーの連鎖で暗黙に起きる書き込み
 * (実 DB の `pg_constraint.confdeltype` で本文の削除から辿る閉包)も同じ宣言に突き合わせる。本文の読み方
 * (大文字小文字・コメント・merge / truncate / CTE・呼び出し・動的 SQL)は `rpc-body-writes.ts` にあり、単体テストで固定する。
 * 個人列を書き換える update には scrub の宣言を要求し、realized_by で名指された RPC には効果 ID の目印を要求する。
 *
 * **`create` / `delete` の楽観的並行制御も見る(E6 第1段で追加)。** 作成に「判断時の対象」は
 * 無いが、`creates[].when` を持つ集約は可否が親の状態に依存するので、判断してから書き込むまでに
 * 親が動けば 0 行になる。期待の真偽は `access_spec` の対応する規則に `when` があるかで決まり、
 * 条件が 1 本も無い作成・削除(会場・チェック項目テンプレート)には要求しない。
 *
 * pg_get_functiondef は supabase-js(PostgREST)からは読めないため、ローカル Postgres に
 * 直接つないで読む(data-table-parity / policy-parity と同じ選択)。
 *
 * **参照先は `api` スキーマである。** API スキーマ方式(手順 A)で全 RPC は
 * `alter function ... set schema api` により `public` から `api` へ移設済み(中身は不変)。
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  personalColumnsByTable,
  rpcExpectationsByName,
  type ColumnContract,
  type RpcExpectation,
} from '@/domain/generated/rpc-expectations';
import {
  assignedColumns as assignedColumnsByTable,
  calledFunctions,
  functionBody,
  hasLiteral,
  impliedWrites,
  readableBody,
  usesDynamicSql,
  writtenKinds,
  type BodyWriteKind,
  type ForeignKeyEdge,
  type ReadableBody,
} from './rpc-body-writes';
import { actorBindProblems } from './actor-bind-check';
import { resendInputProblems } from './resend-input-check';
import { unscrubbedColumns } from './scrub-columns';

/** 関数名 → 実 DB の定義(`pg_get_functiondef`)。 */
type FunctionDefs = ReadonlyMap<string, string>;

/** 生成した migration の置き場(リポジトリルートからの相対)。 */
const MIGRATIONS_DIR = path.join(process.cwd(), '..', 'supabase', 'migrations');

/**
 * ドル引用符(`$$` / `$function$`)の中身(関数本体)を取り出し、空白の揺れを潰す。
 *
 * migration は `$$`、`pg_get_functiondef` は `$function$` を使うので、開き記号を実測して
 * その内側だけを比べる。Postgres は関数本体を書かれたまま(prosrc)保存するので、
 * 空白を潰した一致で「生成物どおりの本文が適用されているか」がそのまま分かる
 * (usecase-rpc-parity と同じ 1 つの見方)。
 */
function normalizedBody(source: string): string {
  const open = /\$(?:function)?\$/.exec(source);
  if (open === null) return '';
  const marker = open[0];
  return source
    .slice(open.index + marker.length, source.lastIndexOf(marker))
    .split(/\s+/)
    .join(' ')
    .trim();
}

/** 生成した migration の本文と実 DB の本文を突き合わせる。 */
function generatedBodyProblems(name: string, migration: string, def: string): string[] {
  const generated = readFileSync(path.join(MIGRATIONS_DIR, migration), 'utf-8');
  if (normalizedBody(def) === normalizedBody(generated)) return [];
  return [
    `[相違] ${name}: 本文が生成物(${migration})とずれています` +
      `(npm run generate のあと migration を適用したか確認する。本文は data_table と access_spec から生成される)`,
  ];
}

/** 突合の対象になる表(期待表に 1 本でも RPC がある表)。 */
const SPEC_TABLES = [
  ...new Set(Object.values(rpcExpectationsByName).map((expectation) => expectation.table)),
].sort();

/** ローカル Postgres から public スキーマの関数定義を全部読む。 */
async function fetchFunctionDefs(): Promise<FunctionDefs> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません（@kaninabe/runtime/testing/local/local-supabase.mts）。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query<{ name: string; def: string }>(
      `select p.proname as "name", pg_get_functiondef(p.oid) as "def"
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'api' and p.prokind = 'f'
          and not exists (
              select 1 from pg_depend d
               where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
          )
        order by p.proname`,
    );
    return new Map(result.rows.map((row) => [row.name, row.def]));
  } finally {
    await client.end();
  }
}

/**
 * public の表どうしの外部キー(参照する側・参照される側・`confdeltype`)を全部読む。
 *
 * 本文が消した表から、**実 DB の**外部キーの on delete を辿って暗黙の書き込み(cascade = delete・set null = update)を
 * 求めるために使う。宣言(data_table の `foreign_keys`)と実 DB の外部キーの一致は data-table-parity が見ているので、
 * ここで実 DB を読めば「宣言の閉包(T21)」と「実際に起きる連鎖」の両方が同じ宣言(`also_writes`)に突き合わされる。
 */
async function fetchForeignKeys(): Promise<readonly ForeignKeyEdge[]> {
  const client = new Client({ connectionString: process.env['SUPABASE_DB_URL'] });
  await client.connect();
  try {
    const result = await client.query<ForeignKeyEdge>(
      `select child.relname as "child", parent.relname as "parent", c.confdeltype as "onDelete"
         from pg_constraint c
         join pg_class child on child.oid = c.conrelid
         join pg_namespace child_ns on child_ns.oid = child.relnamespace
         join pg_class parent on parent.oid = c.confrelid
         join pg_namespace parent_ns on parent_ns.oid = parent.relnamespace
        where c.contype = 'f' and child_ns.nspname = 'public' and parent_ns.nspname = 'public'`,
    );
    return result.rows;
  } finally {
    await client.end();
  }
}

/** 宣言した書き込みの種類を本文の種類に直す（`scrub` は本文では `update`）。 */
function bodyKindsOf(declared: readonly string[]): readonly BodyWriteKind[] {
  return [...new Set(declared.map((kind): BodyWriteKind => (kind === 'scrub' ? 'update' : (kind as BodyWriteKind))))].sort();
}

/** 本文の字面の書き込みと、外部キーの連鎖で暗黙に起きる書き込みの和(表 → 種類)。 */
function actualWrites(body: ReadableBody, edges: readonly ForeignKeyEdge[]): ReadonlyMap<string, ReadonlySet<BodyWriteKind>> {
  const { written, truncateCascade } = writtenKinds(body);
  const deleted = [...written].filter(([, kinds]) => kinds.has('delete')).map(([table]) => table);
  const merged = new Map<string, Set<BodyWriteKind>>([...written].map(([table, kinds]) => [table, new Set(kinds)]));
  for (const [table, kinds] of impliedWrites(deleted, edges, truncateCascade)) {
    merged.set(table, new Set([...(merged.get(table) ?? []), ...kinds]));
  }
  return merged;
}

/**
 * 書き込みの宣言(他の表 + 帰属表の種類)を、本文の字面と外部キーの連鎖に突き合わせる。
 *
 * 自表の書き込みも見る(以前は帰属表を除外していたので、全消しのような自表への削除が見えなかった)。
 */
function writeProblems(name: string, expected: RpcExpectation, body: ReadableBody, edges: readonly ForeignKeyEdge[]): string[] {
  const actual = actualWrites(body, edges);
  const others = [...actual.keys()].filter((table) => table !== expected.table).sort();
  const problems = diffSets('書き込み先の表', name, [...expected.alsoWrites].sort(), others);
  for (const table of expected.alsoWrites) {
    problems.push(...diffSets(`${table} への書き込みの種類`, name, bodyKindsOf(expected.alsoWriteKinds[table] ?? []), [...(actual.get(table) ?? [])].sort()));
  }
  problems.push(
    ...diffSets(
      `帰属表 ${expected.table} への書き込みの種類（self_writes。定型は形が決める）`,
      name,
      bodyKindsOf(expected.selfWriteKinds),
      [...(actual.get(expected.table) ?? [])].sort(),
    ),
  );
  return problems;
}

/**
 * `scrub`（個人列を置き換えて消す）と `update` を本文の set 句で区別する。
 *
 * 本文では scrub も update なので、種類の突合だけでは「個人列を消す更新を update と宣言した」が通ってしまう
 * （消去が destructive / touches_personal から黙って落ちる）。set 句が個人列を書き換える表は scrub の宣言を要求し、
 * scrub と宣言したのに個人列を書き換える句が無ければそれも赤にする。帰属表は self_writes を宣言した関数だけを見る
 * （定型 update の本文は本人自身の編集で個人列を書くが、それは消去ではない）。写しの表も
 * 同じ扱いである —— 写しに残る個人データを消すのは、元を消すのと同じ重さだからである。**scrub と宣言した表は、個人列の全部が set 句に要る**（点検 14 回目 A14-1）。
 */
function scrubProblems(name: string, expected: RpcExpectation, body: ReadableBody): string[] {
  const assigned = assignedColumnsByTable(body);
  const targets: [string, readonly string[]][] = [
    ...expected.alsoWrites.map((table): [string, readonly string[]] => [table, expected.alsoWriteKinds[table] ?? []]),
    ...(expected.selfWritesDeclared ? [[expected.table, expected.selfWriteKinds] as [string, readonly string[]]] : []),
  ];
  return targets.flatMap(([table, kinds]) => {
    const personal = personalColumnsByTable[table] ?? [];
    const hits = [...(assigned.get(table) ?? [])].filter((column) => personal.includes(column)).sort();
    if (hits.length > 0 && !kinds.includes('scrub')) {
      return [`[相違] ${name}: ${table} の個人列 ${hits.join(', ')} を書き換える update があるのに、宣言に scrub がありません（個人列を置き換えて消すなら scrub と書く）`];
    }
    if (!kinds.includes('scrub')) return [];
    if (personal.length === 0) return [`[相違] ${name}: ${table} に scrub を宣言していますが、この表に個人列がありません`];
    // 表の単位でなく列の単位で見る(点検 14 回目 A14-1)。1 列でも書き換えない個人列があれば、値が残る。
    const missing = unscrubbedColumns(personal, assigned.get(table));
    return missing.length === 0 ? [] : [`[相違] ${name}: ${table} に scrub を宣言していますが、個人列 ${missing.join(', ')} を書き換える set 句が本文にありません（列の単位で全部消す）`];
  });
}

/**
 * 本文から読めない部分（他の関数の呼び出し・動的 SQL）を宣言と突き合わせ、効果の目印を確かめる。
 *
 * - 呼び出し: 本文の `api.f(…)` / `public.f(…)` と宣言（calls）が一致すること。宣言の無い呼び出しは、呼び先の書き込みが
 *   操作の属性に合流しないので「読めない」で赤にする
 * - 動的 SQL: `execute` は書き込み先が読めない。宣言（dynamic_sql）の無い `execute` は「読めない」で赤にする
 * - 効果の目印: realized_by でこの RPC を名指す効果 ID のリテラルが本文にあること（名指しが本当にその効果を実現しているか）。生成する遷移の RPC は除く
 */
function unreadableProblems(name: string, expected: RpcExpectation, body: ReadableBody): string[] {
  const problems: string[] = [];
  const calls = calledFunctions(body);
  for (const callee of calls.filter((item) => !expected.calls.includes(item))) {
    problems.push(`[読めない] ${name}: 本文が ${callee} を呼んでいますが、data_table の calls に宣言がありません（呼び先の書き込みが操作の属性に合流しない）`);
  }
  for (const callee of expected.calls.filter((item) => !calls.includes(item))) {
    problems.push(`[余分] ${name}: calls の ${callee} を本文が呼んでいません（宣言を直すか、本文を直す）`);
  }
  const dynamic = usesDynamicSql(body);
  if (dynamic && !expected.dynamicSql) {
    problems.push(`[読めない] ${name}: 本文が動的 SQL（execute）を使っていますが、data_table に dynamic_sql の宣言がありません（書き込み先を本文から読めない）`);
  }
  if (!dynamic && expected.dynamicSql) problems.push(`[余分] ${name}: dynamic_sql を宣言していますが、本文に execute がありません`);
  // 遷移(transition)の RPC の本文は生成器が書き、効果は同じトランザクションの記録(イベント表への挿入)で実現する。
  // 生成した本文に効果 ID のリテラルは出ないので、目印を要るのは手で書く本文(遷移以外の形)に限る。
  const markerRequired = expected.shape !== 'transition';
  for (const effect of expected.realizes.filter((item) => markerRequired && !hasLiteral(body, item))) {
    problems.push(
      `[不足] ${name}: realized_by でこの RPC を名指す効果 ${effect} の目印（'${effect}' のリテラル）が本文にありません` +
        '（名指した RPC が本当にその効果を実現しているかを確かめられない）',
    );
  }
  return problems;
}

/**
 * `key not in ('a', 'b', ...)` が列挙する許可列。
 *
 * 定型の update RPC は「宣言に無い列は例外」を第二防衛線として持つ（ARCH-BE-0013）。
 * その値域がここに現れる。
 */
function allowedColumns(def: string): string[] | null {
  const listed = /key\s+not\s+in\s+\(([^)]*)\)/.exec(def);
  if (listed === null) return null;
  return [...listed[1]!.matchAll(/'([a-z_0-9]+)'/g)].map((match) => match[1]!).sort();
}

/**
 * `set {列} = case when p_changes ? '{列}' ...` が書き換える列。
 *
 * 許可列（例外を投げる側）と SET 句（実際に書く側）は別の場所に書かれており、片方だけを
 * 直した状態が起こりうる。両方を同じ期待と突き合わせる。
 */
function assignedColumns(def: string): string[] | null {
  const clause = /\n\s*set ([\s\S]*?)\n\s*(?:from|where) /.exec(def);
  if (clause === null) return null;
  return [...clause[1]!.matchAll(/(?:^|,)\s*([a-z_0-9]+) = case/g)].map((match) => match[1]!).sort();
}

/** 判断時の状態を条件にしているか（`p_expected_…_state` の引数を持つか）。 */
function usesOptimisticLock(def: string): boolean {
  return /p_expected_\w*state/.test(def);
}

/** 2 つの文字列集合の差分を、人が直せる文面にする。 */
function diffSets(kind: string, name: string, expected: readonly string[], actual: readonly string[]): string[] {
  return [
    ...expected
      .filter((item) => !actual.includes(item))
      .map((item) => `[不足] ${name}: ${kind} ${item} が本文にありません（仕様が宣言しています。RPC を直すか宣言を直す）`),
    ...actual
      .filter((item) => !expected.includes(item))
      .map((item) => `[余分] ${name}: ${kind} ${item} は仕様にありません（宣言を直して再生成するか、RPC から外す）`),
  ];
}

/** RPC 1 本の期待と実 DB の本文の食い違いを列挙する。 */
function diffFunction(name: string, expected: RpcExpectation, def: string | undefined, edges: readonly ForeignKeyEdge[]): string[] {
  if (def === undefined) {
    // 実在そのものは data-table-parity が閉世界で見ている（ここは二重に落とさない）。
    return [];
  }
  // 書き込み・呼び出し・動的 SQL は、コメントを落として大文字小文字を畳んだ本文で読む（rpc-body-writes.ts）。
  const body = readableBody(functionBody(def));
  const problems: string[] = [
    ...writeProblems(name, expected, body, edges),
    ...scrubProblems(name, expected, body),
    ...unreadableProblems(name, expected, body),
  ];

  // 本文が生成物なら、断片ではなく本文そのものを突き合わせる(束 ⑳-2)。
  if (expected.migration !== undefined) {
    problems.push(...generatedBodyProblems(name, expected.migration, def));
    return problems;
  }

  if (expected.columns !== undefined) {
    problems.push(...columnProblems(name, expected.columns, def));
  }
  if (expected.columnContracts !== undefined) {
    problems.push(...contractProblems(name, expected.columnContracts, def));
  }
  if (expected.actorBound !== undefined) {
    problems.push(...actorBindProblems(name, expected.actorBound, functionBody(def)));
  }
  if (expected.resendInput !== undefined) {
    problems.push(...resendInputProblems(name, expected.resendInput, functionBody(def)));
  }
  if (expected.optimisticLock !== undefined) {
    const actual = usesOptimisticLock(def);
    if (actual !== expected.optimisticLock) {
      problems.push(
        `[相違] ${name}: 楽観的並行制御の有無が宣言(${expected.optimisticLock})と本文(${actual})で食い違います` +
          `（access_spec の writes に条件つきの規則があるなら、判断時の状態を条件に書き込む）`,
      );
    }
  }
  return problems;
}

/**
 * 空を渡された列の扱い（`coalesce` か代入か）を、実行計画の契約と突き合わせる（束 ⑰-3）。
 *
 * 実行計画は「この遷移はその列を自分で決めない」を**空**として渡すだけであり、その空が
 * 「触れない」のか「空にする」のかを実現するのは RPC の本文である。state_spec の `clears` が
 * その意図を宣言するようになったので、宣言と本文が一致することをここで確かめる ——
 * 一致していなければ、`coalesce` を外した瞬間に「触れないはずの列が黙って消える」
 * （あるいは `clears` を宣言したのに空にならない）。
 *
 * **期待は（イベント × 列）で来る（束 ⑰-3b）。** 遷移の RPC は集約に 1 本なので、同じ列に
 * 別々の契約を要求する遷移が**同居**しうる。同居したら本文は `p_event_id` で分岐していな
 * ければならず、分岐が無ければ片方の遷移が黙って壊れる（列単位に潰していたころは、その
 * 同居が機械には見えないまま `assign` の形になっていた。独立レビュー 3-A）。
 */
function contractProblems(
  name: string,
  contracts: Readonly<Record<string, Readonly<Record<string, ColumnContract>>>>,
  def: string,
): string[] {
  const problems: string[] = [];
  for (const [column, wanted] of byColumn(contracts)) {
    const kinds = new Set(wanted.map(([, contract]) => contract));
    if (kinds.size > 1) {
      problems.push(...mixedContractProblems(name, column, wanted, def));
      continue;
    }
    const expected = wanted[0]?.[1];
    if (expected === undefined) continue;
    const actual = bodyContract(column, def);
    if (actual === expected) continue;
    problems.push(
      actual === null
        ? `[不足] ${name}: 列 ${column} を p_${column} から書く句が本文にありません` +
          `（state_spec がこの列を遷移の書き込み対象として宣言しています）`
        : `[相違] ${name}: 列 ${column} の扱いが宣言(${expected})と本文(${actual})で食い違います` +
          `（空にするなら state_spec の clears に並べて RPC は代入、触れないなら clears から外して RPC は coalesce）`,
    );
  }
  return problems;
}

/** （イベント × 列）の期待を列ごとに束ね直す（列 → [イベント, 契約] の並び）。 */
function byColumn(
  contracts: Readonly<Record<string, Readonly<Record<string, ColumnContract>>>>,
): ReadonlyMap<string, readonly (readonly [string, ColumnContract])[]> {
  const grouped = new Map<string, (readonly [string, ColumnContract])[]>();
  for (const [event, columns] of Object.entries(contracts)) {
    for (const [column, contract] of Object.entries(columns)) {
      const entries = grouped.get(column) ?? [];
      entries.push([event, contract]);
      grouped.set(column, entries);
    }
  }
  return grouped;
}

/** 本文がその列に何をしているか（`coalesce` / 代入 / どちらでもない）。 */
function bodyContract(column: string, def: string): ColumnContract | null {
  if (new RegExp(`${column}\\s*=\\s*coalesce\\s*\\(\\s*p_${column}\\b`).test(def)) return 'coalesce';
  if (new RegExp(`${column}\\s*=\\s*p_${column}\\b`).test(def)) return 'assign';
  return null;
}

/**
 * 同じ列に別々の契約を要求する遷移が同居しているとき、本文がイベントで分岐しているかを見る。
 *
 * 分岐の形までは縛らない（`case when p_event_id = '…'` でも `if` でも書ける）。見るのは
 * 「その列を書く句が `p_event_id` を見ていること」と「代入を要求する遷移の ID が本文に
 * 現れていること」の 2 つである。どちらも無ければ、本文は全遷移に同じ扱いをしている。
 */
function mixedContractProblems(
  name: string,
  column: string,
  wanted: readonly (readonly [string, ColumnContract])[],
  def: string,
): string[] {
  const branches = def.includes('p_event_id');
  const missing = wanted
    .filter(([, contract]) => contract === 'assign')
    .map(([event]) => event)
    .filter((event) => !def.includes(event));
  if (branches && missing.length === 0) return [];
  return [
    `[相違] ${name}: 列 ${column} は遷移ごとに扱いが違う（` +
      wanted.map(([event, contract]) => `${event}=${contract}`).join(' / ') +
      `）のに、本文が p_event_id で分岐していません` +
      `（分岐が無いと、触れないはずの遷移がこの列を空にするか、clears を宣言した遷移が空にできません）`,
  ];
}

/** 許可列と SET 句の列を、宣言（writes の和）と突き合わせる。 */
function columnProblems(name: string, columns: readonly string[], def: string): string[] {
  const allowed = allowedColumns(def);
  const assigned = assignedColumns(def);
  if (allowed === null) {
    return [`[不足] ${name}: 許可列の閉じた集合（key not in (...)）が本文にありません（定型 update の第二防衛線）`];
  }
  if (assigned === null) {
    return [`[不足] ${name}: 部分更新の SET 句（set {列} = case when p_changes ? '{列}' …）が本文にありません`];
  }
  return [
    ...diffSets('許可列', name, columns, allowed),
    ...diffSets('SET 句の列', name, columns, assigned),
  ];
}

let defs: FunctionDefs;
let foreignKeys: readonly ForeignKeyEdge[];

beforeAll(async () => {
  defs = await fetchFunctionDefs();
  foreignKeys = await fetchForeignKeys();
});

describe('RPC 本文の期待（data_table + access_spec）⇔ 実 DB の突合', () => {
  // **表ごとの `it` は手で並べない。** 並べるとこのファイルが**アプリの表名の一覧**になり、
  // 別題材の通し実行（`npm run samples:db` の 3 段目）は 1 本も実行できない。回すのは期待表が
  // RPC を宣言する表（1 本でも持つ表）全部であり、テストケースの宣言は data_table の `test_cases` が持つ。
  // ひな形（`tc-each`）が台帳のテスト名に当たって 1 件ずつの注釈に展開される
  // （legacy/spec-tools/lib/trace/expand-each.ts）。覆い漏れは母集合が期待表そのものなので起きない。
  // tc-each {table} の RPC が宣言どおりの本文である
  for (const table of SPEC_TABLES) {
    it(`${table} の RPC が宣言どおりの本文である`, () => {
      expectRpcParity(table);
    });
  }
});

/** 1 テーブル分の RPC を全部突き合わせて、食い違いを並べて落とす。 */
function expectRpcParity(table: string): void {
  const problems = Object.entries(rpcExpectationsByName)
    .filter(([, expectation]) => expectation.table === table)
    .flatMap(([name, expectation]) => diffFunction(name, expectation, defs.get(name), foreignKeys));
  expect(
    problems,
    `RPC の本文が宣言とずれています。正は docs/specs/backend/data/tables/${table}.md と ` +
      `対応する access_spec です:\n${problems.join('\n')}`,
  ).toEqual([]);
}
