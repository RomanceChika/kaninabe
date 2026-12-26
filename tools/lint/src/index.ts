import { docPathExists } from "./doc-path-exists.ts";
import { fileClass } from "./file-class.ts";
import { fileName } from "./file-name.ts";
import { importOnly } from "./import-only.ts";
import { noHistoryComment } from "./no-history-comment.ts";
import { dynamicSql, sqlOutside } from "./sql/emitted.ts";
import { madeSql } from "./sql/made-sql.ts";
import { valueInSql } from "./sql/value-in-sql.ts";

/** The local rules of the v3 tree, about cleanliness, about SQL and about loading, used under the plugin name `arch`. */
export default {
  rules: { "file-name": fileName, "file-class": fileClass, "no-history-comment": noHistoryComment, "doc-path-exists": docPathExists, "value-in-sql": valueInSql, "sql-outside": sqlOutside, "made-sql": madeSql, "dynamic-sql": dynamicSql, "import-only": importOnly },
};
