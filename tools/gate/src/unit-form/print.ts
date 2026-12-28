import { FORMS } from "./schema.ts";
import type { Field, Key } from "./schema.ts";

const SHAPES = { version: "`1`", id: "unit の id", issue: "番号", path: "path", key: "key の場所", word: "決まった語", map: "key の組" } as const;

const shapeOf = (field: Field): string => {
  if (field.is === "text") return `文 1 つ、${field.max} 字まで。使える字は、かな、漢字、英字、読点、空白、語の中のハイフンだけ`;
  if (field.is !== "list") return SHAPES[field.is];
  return `${field.of.is === "map" ? "" : `${shapeOf(field.of)}。`}${field.least}〜${field.most} 個`;
};

const rowsOf = (keys: readonly Key[], at: string): string[] =>
  keys.flatMap((key) => {
    const own = `${at}${key.name}`;
    const { field } = key;
    const map = field.is === "map" ? field : field.is === "list" && field.of.is === "map" ? field.of : undefined;
    const row = `| \`${own}\` | ${key.holds} | ${shapeOf(field)}${key.optional === true ? "。無くてよい" : ""} | ${key.asks ?? "機械が見る"} |`;
    return [row, ...(map === undefined ? [] : rowsOf(map.keys, `${own}${field.is === "list" ? "[]" : ""}.`))];
  });

/** The table of every key of a brief and a plan, as the document of the rules holds it. */
export const keyTable = (): string[] =>
  (["brief", "plan"] as const).flatMap((form, i) => [
    ...(i === 0 ? [] : [""]),
    `| ${form} の key | 書くこと | 形 | review の問い |`,
    "|---|---|---|---|",
    ...rowsOf(FORMS[form], ""),
  ]);
