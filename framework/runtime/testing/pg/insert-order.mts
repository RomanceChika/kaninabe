/**
 * world の行を**入れる単位と順**を、実 DB の外部キーの宣言から決める(テストの基盤)。
 *
 * 設計図(生成物)の並びは「参照先が先」だが、参照が循環していると 1 辺は後ろ向きに残る。どの辺が遅延できるかは
 * 設計図(仕様)が持たず、実 DB のカタログだけが知っているので、挿入の直前にカタログを引いて、
 * **遅延できない外部キーの参照先を必ず先に**並べ直す。
 *
 * 遅延できる外部キーの辺は順序の制約に数えない(遅延できる外部キーを持つ製品が手で足したものは、そのまま使える)。
 * **遅延できない外部キーだけの循環**(必須で互いを指す 2 表以上。自分自身への参照は循環に数えない)は、1 つの文で入れる:
 * 1 つの文の中では普通の外部キーも文の終わりに検査されるので、循環の行を**データを変更する CTE で 1 つの文にまとめれば**、
 * 外部キーを遅延できる形にしなくても入る。そのため行は「束(入れる単位)」に分ける —— 循環していない行は 1 行の束、
 * 循環する行は強連結成分ごとに 1 つの束で、束は参照先が先の順に並ぶ。
 * (循環の両側の行の BEFORE トリガが互いに相手を見たい形は、1 つの文でも先に入る行には相手がまだ無いので、どの形でも成り立たない。)
 *
 * このファイルにアプリの語彙は 1 語も無い。
 */

/** 並べ直せる行(設計図の行のうち、順序に要る部分)。 */
export interface OrderableRow {
  readonly key: string;
  readonly table: string;
  /** 列 → 参照する行の名前。 */
  readonly refs: Readonly<Record<string, string>>;
}

/** 問い合わせを 1 回流せる口(pg の `Client` がそのまま満たす)。 */
export interface CatalogQueryable {
  query<R extends Record<string, unknown>>(text: string): Promise<{ readonly rows: R[] }>;
}

/** 挿入の 1 行ぶん(表・列・値。値はすべて束縛変数に渡る)。 */
export interface InsertSpec {
  readonly table: string;
  readonly columns: readonly string[];
  readonly values: readonly unknown[];
}

/** 流す 1 つの文(本文と束縛変数)。 */
export interface Statement {
  readonly text: string;
  readonly values: unknown[];
}

/** 文を流せる口(pg の `Client` がそのまま満たす)。 */
export interface InsertRunner extends CatalogQueryable {
  query<R extends Record<string, unknown>>(text: string): Promise<{ readonly rows: R[] }>;
  query(text: string, values: unknown[]): Promise<unknown>;
}

/** 遅延できない外部キーの列(`{表}.{列}` の集合)を引く。 */
async function immediateForeignKeyColumns(pg: CatalogQueryable): Promise<ReadonlySet<string>> {
  const result = await pg.query<{ table_name: string; column_name: string }>(
    `select cl.relname as table_name, a.attname as column_name
       from pg_constraint c
       join pg_class cl on cl.oid = c.conrelid
       join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      where c.contype = 'f'
        and not c.condeferrable
        and cl.relnamespace = 'public'::regnamespace`,
  );
  return new Set(result.rows.map((row) => `${row.table_name}.${row.column_name}`));
}

/** 行 1 つの `insert`(束縛変数の番号は `offset` の次から)。 */
function insertText(spec: InsertSpec, offset: number): string {
  const placeholders = spec.columns.map((_, index) => `$${offset + index + 1}`);
  return `insert into public.${spec.table} (${spec.columns.join(', ')}) values (${placeholders.join(', ')})`;
}

/**
 * 束 1 つを 1 つの文にする。1 行ならその行の `insert`、複数行なら先頭から順に
 * `with r0 as (insert …), r1 as (insert …) insert …` の 1 文(データを変更する CTE は、兄弟も必ず実行される)。
 * 値は全部束縛変数で、文字列に埋め込まない。
 *
 * @param batch 束の行(挿入する順)
 * @returns 流す文
 */
export function batchStatement(batch: readonly InsertSpec[]): Statement {
  const values: unknown[] = [];
  const parts = batch.map((spec) => {
    const text = insertText(spec, values.length);
    values.push(...spec.values);
    return text;
  });
  const last = parts.pop() ?? '';
  const text = parts.length === 0 ? last : `with ${parts.map((part, index) => `r${index} as (${part})`).join(', ')} ${last}`;
  return { text, values };
}

/** 遅延できない外部キーの辺(行の添字 → 参照先の行の添字。自分自身と、行に無い参照先は辺にしない)。 */
function immediateEdges<R extends OrderableRow>(rows: readonly R[], immediate: ReadonlySet<string>): readonly (readonly number[])[] {
  const indexOf = new Map(rows.map((row, index) => [row.key, index]));
  return rows.map((row, index) =>
    Object.entries(row.refs).flatMap(([column, key]) => {
      const target = indexOf.get(key);
      return target === undefined || target === index || !immediate.has(`${row.table}.${column}`) ? [] : [target];
    }),
  );
}

/** 強連結成分(Tarjan)。成分ごとの行の添字(昇順)の並びを、見つけた順に返す。 */
function components(edges: readonly (readonly number[])[]): readonly (readonly number[])[] {
  const order = edges.map(() => -1);
  const low = edges.map(() => 0);
  const onStack = new Set<number>();
  const stack: number[] = [];
  const found: number[][] = [];
  let counter = 0;
  const visit = (node: number): void => {
    order[node] = counter;
    low[node] = counter;
    counter += 1;
    stack.push(node);
    onStack.add(node);
    for (const next of edges[node] ?? []) {
      if (order[next] === -1) {
        visit(next);
        low[node] = Math.min(low[node] ?? 0, low[next] ?? 0);
      } else if (onStack.has(next)) {
        low[node] = Math.min(low[node] ?? 0, order[next] ?? 0);
      }
    }
    if (low[node] !== order[node]) return;
    const members: number[] = [];
    for (let member = stack.pop(); member !== undefined; member = stack.pop()) {
      onStack.delete(member);
      members.push(member);
      if (member === node) break;
    }
    found.push(members.sort((a, b) => a - b));
  };
  edges.forEach((_, node) => {
    if (order[node] === -1) visit(node);
  });
  return found;
}

/** 束の中の並び: 束の中の参照先が揃った行を先に(循環の中で揃う行が無ければ、元の順)。 */
function orderWithin(members: readonly number[], edges: readonly (readonly number[])[]): readonly number[] {
  const pending = [...members];
  const placed = new Set<number>();
  const ordered: number[] = [];
  while (pending.length > 0) {
    const at = pending.findIndex((node) => (edges[node] ?? []).every((target) => !members.includes(target) || placed.has(target)));
    const [node] = pending.splice(at === -1 ? 0 : at, 1);
    if (node === undefined) break;
    placed.add(node);
    ordered.push(node);
  }
  return ordered;
}

/**
 * 行を「入れる単位(束)」に分け、参照先が先になる順に並べる(安定。動かす必要が無い束は元の順のまま)。
 * 束は 1 行か、遅延できない外部キーで互いに参照する行の集まり(循環)である。
 *
 * @param pg カタログを引く口
 * @param rows 設計図の行(設計図の順)
 * @returns 入れる順の束
 */
export async function batchesForInsert<R extends OrderableRow>(pg: CatalogQueryable, rows: readonly R[]): Promise<R[][]> {
  const edges = immediateEdges(rows, await immediateForeignKeyColumns(pg));
  const groups = components(edges);
  const groupOf = new Map(groups.flatMap((members, group) => members.map((node) => [node, group] as const)));
  const needs = groups.map((members) => new Set(members.flatMap((node) => edges[node] ?? []).map((target) => groupOf.get(target) ?? -1)));
  const pending = groups.map((_, group) => group).sort((a, b) => (groups[a]?.[0] ?? 0) - (groups[b]?.[0] ?? 0));
  const placed = new Set<number>();
  const batches: R[][] = [];
  while (pending.length > 0) {
    const at = pending.findIndex((group) => [...(needs[group] ?? [])].every((need) => need === group || placed.has(need)));
    const [group] = pending.splice(at === -1 ? 0 : at, 1);
    if (group === undefined) break;
    placed.add(group);
    batches.push(orderWithin(groups[group] ?? [], edges).flatMap((node) => (rows[node] === undefined ? [] : [rows[node]])));
  }
  return batches;
}

/**
 * 遅延できない外部キーの参照先が先に来るように並べ直す(安定。動かす必要が無い行は元の順のまま)。
 *
 * @param pg カタログを引く口
 * @param rows 設計図の行(設計図の順)
 * @returns 挿入する順の行(束を並べたもの)
 */
export async function orderForInsert<R extends OrderableRow>(pg: CatalogQueryable, rows: readonly R[]): Promise<R[]> {
  return (await batchesForInsert(pg, rows)).flat();
}

/**
 * 行を束ごとに入れる(循環の束は 1 つの文)。トランザクションは呼び手が張る。
 * 循環の束の挿入が拒否されたときは、どの行を 1 つの文で入れたかを添えて投げ直す。
 *
 * @param pg 文を流せる口
 * @param rows 設計図の行
 * @param specOf 行を挿入の指定に直す(列名と値は設計図が決めている)
 */
export async function insertInOrder<R extends OrderableRow>(pg: InsertRunner, rows: readonly R[], specOf: (row: R) => InsertSpec): Promise<void> {
  for (const batch of await batchesForInsert(pg, rows)) {
    const statement = batchStatement(batch.map(specOf));
    try {
      await pg.query(statement.text, statement.values);
    } catch (cause) {
      if (batch.length === 1) throw cause;
      const detail = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`循環する行(${batch.map((row) => row.key).join(', ')})を 1 つの文で入れましたが、拒否されました: ${detail}`, { cause });
    }
  }
}

/**
 * world の行を 1 トランザクションで入れる入口(`begin` → `set constraints all deferred` → 束ごとに挿入 → `commit`。失敗は `rollback` して投げ直す)。
 * 生成した RLS・一致の証明の world を組む 2 つの作り手が**同じこの 1 本**を呼ぶ。`set constraints all deferred` は、遅延できる外部キーと、
 * コミット時に効く制約トリガ(不変条件)を、文ごとでなくコミットの時に評価させるためで、必須の循環の外部キーを遅延できる形にする必要は無い。
 *
 * @param pg 文を流せる口(接続 1 本。トランザクションはこの関数が張る)
 * @param rows 設計図の行
 * @param specOf 行を挿入の指定に直す
 */
export async function insertWorld<R extends OrderableRow>(pg: InsertRunner, rows: readonly R[], specOf: (row: R) => InsertSpec): Promise<void> {
  await pg.query('begin');
  try {
    await pg.query('set constraints all deferred');
    await insertInOrder(pg, rows, specOf);
    await pg.query('commit');
  } catch (cause) {
    await pg.query('rollback');
    throw cause;
  }
}
