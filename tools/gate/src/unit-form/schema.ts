import { KINDS } from "../input.ts";
import { checks } from "../done-when/checks.table.ts";

/** What a value of a brief, a plan or the list of the parents may be. There is no other kind of value, so nothing else can be written. */
export type Field =
  | { readonly is: "version" }
  | { readonly is: "id" }
  | { readonly is: "issue" }
  | { readonly is: "path" }
  | { readonly is: "key" }
  | { readonly is: "text"; readonly max: number }
  | { readonly is: "word"; readonly of: readonly string[] }
  | { readonly is: "list"; readonly of: Field; readonly least: number; readonly most: number }
  | { readonly is: "map"; readonly keys: readonly Key[] };

/** One key. A key is there unless `optional` says otherwise; a key that no row names is an error. `asks` is the one question a reader answers for it (none: the machine judges it). */
export interface Key {
  readonly name: string;
  readonly field: Field;
  readonly optional?: true;
  readonly holds: string;
  readonly asks?: string;
}

const list = (of: Field, least: number, most: number): Field => ({ is: "list", of, least, most });
const text = (max: number): Field => ({ is: "text", max });

const BRIEF: readonly Key[] = [
  { name: "brief", field: { is: "version" }, holds: "形の版" },
  { name: "id", field: { is: "id" }, holds: "unit の id。file の名前と同じ" },
  { name: "parent", field: { is: "issue" }, holds: "親の PBI の Issue の番号。`plan/pbis.yaml` に在る" },
  { name: "kind", field: { is: "word", of: KINDS }, holds: "PR の種類。記録の `kind` と同じ" },
  { name: "goal", field: list(text(60), 1, 3), holds: "merge の後に成り立つこと。`stops` と合わせて 240 字まで", asks: "親の目的に合うか" },
  {
    name: "scope",
    field: {
      is: "map",
      keys: [
        { name: "touches", field: list({ is: "path" }, 1, 20), holds: "差分が収まる path。設計書は `#` の後に節の番号を書ける", asks: "goal に要る所だけか" },
        { name: "not_ours", field: list({ is: "id" }, 0, 12), holds: "隣の unit の id。base に在るもの", asks: "隣の unit との境目が合うか" },
      ],
    },
    holds: "権限の範囲",
  },
  { name: "stops", field: list(text(40), 0, 5), holds: "担当が決めずに戻す所", asks: "担当が決めてはいけない所か" },
];

const PLAN: readonly Key[] = [
  { name: "plan", field: { is: "version" }, holds: "形の版" },
  { name: "brief", field: { is: "id" }, holds: "brief の id。file の名前と同じ" },
  {
    name: "design_changes",
    field: list(
      {
        is: "map",
        keys: [
          { name: "at", field: { is: "path" }, holds: "決めた文を書く文書。設計書は `#` の後に節の番号を書く" },
          { name: "decides", field: text(40), holds: "何を決めるか。決めた文は文書の差分に書く", asks: "brief の範囲の中の決めか" },
        ],
      },
      0,
      8,
    ),
    holds: "設計を変える決め",
  },
  { name: "content_at", field: list({ is: "path" }, 0, 30), holds: "中身を書く所。足す file と、足すか変える文書は、全部ここに書く。`__tests__/` は、その folder の test の file をまとめて指す" },
  {
    name: "done_when",
    field: list(
      {
        is: "map",
        keys: [
          { name: "check", field: { is: "word", of: checks.map((row) => row.id) }, holds: "検査の id", asks: "この検査で goal を判定できるか" },
          { name: "target", field: { is: "path" }, optional: true, holds: "検査に渡す path。取る検査にだけ書く" },
        ],
      },
      1,
      12,
    ),
    holds: "完了を判定する検査",
  },
  { name: "questions", field: list({ is: "map", keys: [{ name: "at", field: { is: "key" }, holds: "決められない brief か plan の key" }] }, 0, 5), holds: "担当が決められない所。空でなければ実装に進めない" },
];

const PBIS: readonly Key[] = [
  {
    name: "pbis",
    field: list(
      {
        is: "map",
        keys: [
          { name: "issue", field: { is: "issue" }, holds: "Issue の番号" },
          { name: "title", field: text(40), holds: "Issue の題" },
        ],
      },
      1,
      200,
    ),
    holds: "PBI の一覧",
  },
];

/** The three files that have a schema of their own. */
export const FORMS = { brief: BRIEF, plan: PLAN, pbis: PBIS } as const;
export type FormName = keyof typeof FORMS;

type Place = Pick<Key, "field" | "asks">;

/** The place that one step of a path of keys such as `scope.touches[2]` leads to, or undefined when the schema has no such place. An entry of a list is asked what the list is asked. */
const stepInto = ({ field, asks }: Place, step: string): Place | undefined => {
  const index = /^\[([0-9]|[1-9][0-9]+)\]$/.exec(step)?.[1];
  if (index === undefined) return field.is === "map" ? field.keys.find((key) => key.name === step) : undefined;
  return field.is === "list" && Number(index) < field.most ? { field: field.of, ...(asks === undefined ? {} : { asks }) } : undefined;
};

/** Whether `at` names a place of a brief or a plan that a reader is asked about: a finding can point nowhere else. */
export const isKeyPath = (form: "brief" | "plan", at: string): boolean => {
  if (!/^[a-z_]+(?:\[[0-9]+\]|\.[a-z_]+)*$/.test(at)) return false;
  let place: Place | undefined = { field: { is: "map", keys: FORMS[form] } };
  for (const [step] of at.matchAll(/\[[0-9]+\]|[a-z_]+/g)) place = place === undefined ? undefined : stepInto(place, step);
  return place?.asks !== undefined;
};
