import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BRIEF_TEXT } from "./support.ts";
import { attempt, recordFile, repos } from "../../collect/__tests__/repo.ts";

const make = repos();

/** The text `gate collect` writes for a PR of two commits with a record and a brief (S0-2b3a, 4.3; ST-26, 4.6: the split of the facts must not move a byte; ST-63: plus the net diff with modes). */
const LITERAL = "{\n  \"base\": \"<base>\",\n  \"head\": \"<head>\",\n  \"mergeBase\": \"<base>\",\n  \"repository\": \"owner/name\",\n  \"pr\": 7,\n  \"recordPath\": \"records/ST-99.json\",\n  \"records\": [\n    {\n      \"path\": \"records/ST-99.json\",\n      \"status\": \"added\"\n    }\n  ],\n  \"commits\": [\n    {\n      \"sha\": \"<one>\",\n      \"parents\": [\n        \"<base>\"\n      ],\n      \"paths\": [\n        \"docs/handoffs/ST-99.md\",\n        \"records/ST-99.json\"\n      ],\n      \"record\": \"{\\\"record\\\":1,\\\"id\\\":\\\"ST-99\\\",\\\"kind\\\":\\\"stopper\\\",\\\"rounds\\\":[],\\\"unit\\\":\\\"ST-99\\\"}\",\n      \"form\": \"plain\",\n      \"author\": {\n        \"name\": \"t\",\n        \"email\": \"t@example.com\"\n      },\n      \"committer\": {\n        \"name\": \"t\",\n        \"email\": \"t@example.com\"\n      },\n      \"keys\": []\n    },\n    {\n      \"sha\": \"<head>\",\n      \"parents\": [\n        \"<one>\"\n      ],\n      \"paths\": [\n        \"tools/gate/src/a.ts\"\n      ],\n      \"record\": \"{\\\"record\\\":1,\\\"id\\\":\\\"ST-99\\\",\\\"kind\\\":\\\"stopper\\\",\\\"rounds\\\":[],\\\"unit\\\":\\\"ST-99\\\"}\",\n      \"form\": \"plain\",\n      \"author\": {\n        \"name\": \"t\",\n        \"email\": \"t@example.com\"\n      },\n      \"committer\": {\n        \"name\": \"t\",\n        \"email\": \"t@example.com\"\n      },\n      \"keys\": []\n    }\n  ],\n  \"netDiff\": [\n    {\n      \"path\": \"docs/handoffs/ST-99.md\",\n      \"mode\": \"100644\"\n    },\n    {\n      \"path\": \"records/ST-99.json\",\n      \"mode\": \"100644\"\n    },\n    {\n      \"path\": \"tools/gate/src/a.ts\",\n      \"mode\": \"100644\"\n    }\n  ],\n  \"brief\": {\n    \"sha256\": \"5ae40fc7fdc6064ea5bbab163a0d24f01407958650e5e054a1111d41a6045530\"\n  }\n}\n";

describe("the facts file of gate collect (ST-26, 4.6)", () => {
  it("is the same text as before the split of the chain facts and the identity of the PR", () => {
    const repo = make();
    const base = repo.commit({ "base.txt": "b\n" }, "base");
    const one = repo.commit({ "records/ST-99.json": recordFile({ unit: "ST-99" }), "docs/handoffs/ST-99.md": BRIEF_TEXT }, "one");
    const head = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "two");
    const a = attempt(repo, base, head);
    expect(a.code).toBe(0);
    const text = readFileSync(path.join(a.dest, "facts.json"), "utf8");
    expect(text.split(base).join("<base>").split(one).join("<one>").split(head).join("<head>")).toBe(LITERAL);
  });
});
