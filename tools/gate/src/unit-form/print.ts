import { FORMS } from "./schema.ts";
import type { Field, Key } from "./schema.ts";

const shapeOf = (field: Field): string => {
  switch (field.is) {
    case "version":
      return "`1`";
    case "id":
      return "unit の id";
    case "issue":
      return "番号";
    case "path":
      return "path";
    case "text":
      return `文 1 つ、${field.max} 字まで`;
    case "word":
      return "決まった語";
    case "list":
      return field.of.is === "map" ? `${field.least}〜${field.most} 個` : `${shapeOf(field.of)}。${field.least}〜${field.most} 個`;
    default:
      return "key の組";
  }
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
