import { docPathExists } from "./doc-path-exists.ts";
import { fileClass } from "./file-class.ts";
import { fileName } from "./file-name.ts";
import { noHistoryComment } from "./no-history-comment.ts";

/** The cleanliness rules of the v3 tree, used under the plugin name `arch`. */
export default {
  rules: { "file-name": fileName, "file-class": fileClass, "no-history-comment": noHistoryComment, "doc-path-exists": docPathExists },
};
