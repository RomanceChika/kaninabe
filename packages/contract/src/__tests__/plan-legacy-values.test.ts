import { describe, expect, it } from "vitest";
import { DEFENSE_FLOOR, FORMATS, FRAMEWORK_TABLE_SURFACE, parseEdgeDetail, parseRetryHint, triggerRefusalPrefix } from "@kaninabe/contract/plan";

// D-01a, arch/v3/interfaces.md 4.1 `./plan`: the values that the book declares without giving them. Every value here is copied from the legacy source that the comment names, except the example tables of email and slug, and `occurred_at` of domainEvents.
// The order of a list that is a set is not fixed, so those lists are compared sorted.

const sorted = (values: readonly string[]): string[] => [...values].sort();

describe("CT-124 framework table surface", () => {
  it("CT-124 has exactly these three tables", () => {
    expect(sorted(Object.keys(FRAMEWORK_TABLE_SURFACE))).toStrictEqual(["domainEvents", "jobs", "resendDigests"]);
  });

  // legacy/spec-tools/lib/sql/framework-tables.ts 99-132, JOBS (statuses: the status CHECK, 128).
  // insertOrder: the INSERT of lib/sql/rpc-parts.ts 282 and of lib/sql/send-limit.ts 174. claimFunction: lib/formal/premise.ts 22.
  it("CT-124 has the surface of jobs", () => {
    expect(FRAMEWORK_TABLE_SURFACE.jobs).toStrictEqual({
      table: "jobs",
      columns: {
        id: { type: "uuid", nullable: false, default: "uuid" },
        type: { type: "text", nullable: false, default: null },
        payload: { type: "jsonb", nullable: false, default: { literal: "{}" } },
        idempotency_key: { type: "text", nullable: false, default: null },
        status: { type: "text", nullable: false, default: { literal: "pending" } },
        attempts: { type: "integer", nullable: false, default: { literal: 0 } },
        max_attempts: { type: "integer", nullable: false, default: { literal: 5 } },
        next_run_at: { type: "timestamp with time zone", nullable: false, default: "now" },
        last_error: { type: "text", nullable: true, default: null },
        locked_at: { type: "timestamp with time zone", nullable: true, default: null },
        locked_by: { type: "text", nullable: true, default: null },
        created_at: { type: "timestamp with time zone", nullable: false, default: "now" },
        updated_at: { type: "timestamp with time zone", nullable: false, default: "now" },
      },
      insertOrder: ["id", "type", "payload", "idempotency_key"],
      statuses: expect.any(Array),
      claimFunction: "claim_due_jobs",
    });
  });

  it("CT-124 has the statuses of a job", () => {
    expect(sorted(FRAMEWORK_TABLE_SURFACE.jobs.statuses ?? [])).toStrictEqual(["dead", "failed", "pending", "running", "succeeded"]);
  });

  // legacy/spec-tools/lib/sql/framework-tables.ts 135-156, DOMAIN_EVENTS.
  // insertOrder: the order in which an INSERT writes columns, without the columns left to a default. The three INSERTs of
  // lib/sql/rpc-body-shapes.ts (218, 289, 294) each write a subsequence of this order, which is also the declared order.
  // occurred_at differs from the legacy source on purpose: legacy left it to the default now(). Here the writer gives the time that the guards were judged by.
  it("CT-124 has the surface of domainEvents", () => {
    expect(FRAMEWORK_TABLE_SURFACE.domainEvents).toStrictEqual({
      table: "domain_events",
      columns: {
        id: { type: "bigint", nullable: false, default: "sequence" },
        occurred_at: { type: "timestamp with time zone", nullable: false, default: null },
        event_id: { type: "text", nullable: false, default: null },
        entity: { type: "text", nullable: false, default: null },
        entity_id: { type: "uuid", nullable: false, default: null },
        actor_id: { type: "uuid", nullable: true, default: null },
        from_state: { type: "text", nullable: true, default: null },
        to_state: { type: "text", nullable: true, default: null },
        payload: { type: "jsonb", nullable: true, default: null },
      },
      insertOrder: ["occurred_at", "event_id", "entity", "entity_id", "actor_id", "from_state", "to_state", "payload"],
    });
  });

  // legacy/spec-tools/lib/sql/framework-tables.ts 159-171, RESEND_DIGESTS. insertOrder: the INSERT of lib/sql/rpc-resend-digest.ts,
  // whose text legacy/spec-tools/__tests__/unit/sql/rpc-resend-digest.test.ts 108 fixes.
  it("CT-124 has the surface of resendDigests", () => {
    expect(FRAMEWORK_TABLE_SURFACE.resendDigests).toStrictEqual({
      table: "resend_digests",
      columns: {
        id: { type: "uuid", nullable: false, default: "uuid" },
        event_id: { type: "text", nullable: false, default: null },
        entity_id: { type: "uuid", nullable: false, default: null },
        actor_id: { type: "uuid", nullable: true, default: null },
        input_digest: { type: "text", nullable: false, default: null },
        created_at: { type: "timestamp with time zone", nullable: false, default: "now" },
      },
      insertOrder: ["event_id", "entity_id", "actor_id", "input_digest"],
    });
  });

  it("CT-124 control: an insert order is made of declared columns, and one unknown name breaks that", () => {
    const declared = (columns: Readonly<Record<string, unknown>>, order: readonly string[]): boolean => order.every((name) => Object.hasOwn(columns, name));
    const { jobs, domainEvents, resendDigests } = FRAMEWORK_TABLE_SURFACE;
    expect([jobs, domainEvents, resendDigests].map((t) => declared(t.columns, t.insertOrder))).toStrictEqual([true, true, true]);
    expect(declared(jobs.columns, [...jobs.insertOrder, "tenant_id"])).toBe(false);
  });
});

describe("CT-119 format pattern of url", () => {
  // legacy/spec-tools/lib/kernel/url-format.ts, urlRegexSource("http_https")
  const pattern =
    "^[Hh][Tt][Tt][Pp][Ss]?://[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:[.][A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*(?::[0-9]{1,5})?(?:[/?#][-A-Za-z0-9._~:/?#@!$&()*+,;=%]*)?$";

  it("CT-119 is the text of the legacy grammar, which compiles", () => {
    expect(FORMATS.url.pattern).toBe(pattern);
    expect(() => new RegExp(FORMATS.url.pattern)).not.toThrow();
  });

  it("CT-119 control: another scheme on the same address does not match", () => {
    const matches = (value: string): boolean => new RegExp(FORMATS.url.pattern).test(value);
    expect(matches("https://example.com/a")).toBe(true);
    expect(matches("ftps://example.com/a")).toBe(false);
  });
});

describe("CT-120 format pattern of slug", () => {
  // the source of these patterns is this table (no legacy source exists); the pattern is the narrow one that satisfies it
  const examples = {
    accepted: ["a", "abc", "abc-def", "a1-b2-c3", "a-b-c-d", "a-b-c-d-e-f", "2026"],
    rejected: ["", "-a", "a-", "a--b", "A", "aBc", "a_b", "abc-Def", "abc-d_e", "a b", "a.b", "a/b", "あ", "a\n", "a\nb", " a"],
  } as const;

  const matches = (value: string): boolean => new RegExp(FORMATS.slug.pattern).test(value);

  it("CT-120 the pattern of slug matches the accepted table and nothing of the rejected one", () => {
    expect(examples.accepted.filter((value) => !matches(value))).toStrictEqual([]);
    expect(examples.rejected.filter(matches)).toStrictEqual([]);
  });

  it.each(examples.accepted)("CT-120 the pattern of slug matches %j", (value) => {
    expect(matches(value)).toBe(true);
  });

  it.each(examples.rejected)("CT-120 the pattern of slug does not match %j", (value) => {
    expect(matches(value)).toBe(false);
  });

  it("CT-120 control: one more separator turns a matching value into a rejected one", () => {
    expect(matches("abc-def")).toBe(true);
    expect(matches("abc--def")).toBe(false);
  });
});

describe("CT-121 format pattern of email", () => {
  // the source of these patterns is this table (no legacy source exists); the pattern is the narrow one that satisfies it
  const examples = {
    accepted: [
      "a@example.com",
      "first.last@example.com",
      "a+b@example.org",
      "a_b-c@sub.mail.example",
      "a1@example.com",
      "A@example.com",
      "a@my-site.example",
      "a@site1.example",
      "a@Example.example",
      // the local part may begin with any of its characters but the dot
      "_a@example.com",
      "+a@example.com",
      "-a@example.com",
    ],
    rejected: [
      "",
      "a",
      "a@",
      "@example.com",
      "a@b",
      "a@.com",
      "a@example.",
      "a@@example.com",
      "a b@example.com",
      "a@exa mple.com",
      "a@example.com\n",
      " a@example.com",
      "a@example..com",
      // a line break or a tab, at the start and inside, in the local part and in the domain
      "\na@example.com",
      "\r\na@example.com",
      "\ta@example.com",
      "a\nb@example.com",
      "a\r\nBcc:x@example.com",
      "a\tb@example.com",
      "a@\nexample.com",
      "a@\r\nexample.com",
      "a@\texample.com",
      "a@sub\n.example.com",
      "a@sub\r\n.example.com",
      "a@sub\t.example.com",
      // one address only, dots inside the local part only, no hyphen at the end of a label
      "a,b@example.com",
      "<a@example.com",
      ".a@example.com",
      "a..b@example.com",
      "a@-x.example",
      "a@x-.example",
      "a.@example.com",
      "a@mail.-x.example",
      "a@mail.x-.example",
      "a@example.com.",
      "a%b@example.com",
      "a@my_site.example",
      "a@mail.example_x.example",
      // an RFC allows these characters; the pattern is narrow on purpose, and the source is this table, not an RFC
      "o'brien@example.com",
      "a/b@example.com",
    ],
  } as const;

  const matches = (value: string): boolean => new RegExp(FORMATS.email.pattern).test(value);

  it("CT-121 the pattern of email matches the accepted table and nothing of the rejected one", () => {
    expect(examples.accepted.filter((value) => !matches(value))).toStrictEqual([]);
    expect(examples.rejected.filter(matches)).toStrictEqual([]);
  });

  it.each(examples.accepted)("CT-121 the pattern of email matches %j", (value) => {
    expect(matches(value)).toBe(true);
  });

  it.each(examples.rejected)("CT-121 the pattern of email does not match %j", (value) => {
    expect(matches(value)).toBe(false);
  });

  it("CT-121 control: one more separator turns a matching value into a rejected one", () => {
    expect(matches("a@example.com")).toBe(true);
    expect(matches("a@example..com")).toBe(false);
  });
});

describe("CT-102 patterns are also the text of a DDL CHECK", () => {
  // The rule: the comment at the top of legacy/spec-tools/lib/kernel/url-format.ts. Only constructs that mean the same in JavaScript and PostgreSQL.
  // Allowed: a bracket list that is not empty and has no backslash or `[`, `(…)`, `(?:…)`, the greedy `*` `+` `?` `{m,n}` with bounds up to 255 (the limit of PostgreSQL), `|` `^` `$` and plain characters.
  // Not allowed: any backslash, a bare `.` (it differs on a line break), a named group, a look-around, a lazy quantifier.
  const common = /^(?:\[(?:\^[^[\]\\]+|[^[\]\\^][^[\]\\]*)\]|\(\?:|\((?!\?)|\)|(?:[*+?]|\{(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:,(?:25[0-5]|2[0-4]\d|1?\d?\d)?)?\})(?![*+?{])|[|^$]|[A-Za-z0-9_@:/#=,;!&'"%~<> -])*$/u;

  it("CT-102 writes a repetition bound of at most 255", () => {
    expect("a{255}").toMatch(common);
    expect("a{256}").not.toMatch(common);
    expect(Object.values(FORMATS).filter(({ pattern }) => !common.test(pattern))).toStrictEqual([]);
  });

  it.each(["url", "email", "slug"] as const)("CT-102 the pattern of %s uses only the constructs of both", (name) => {
    expect(FORMATS[name].pattern).toMatch(common);
  });

  it.each(["(?<name>a)", "(?<=a)b", "a(?=b)", "\\d+", "[\\s]", "[[:alpha:]]", "a.b", "a+?", "[^]", "[]", "a{1,300}", "a{256}"])("CT-102 control: %j is not made of those constructs", (pattern) => {
    expect(pattern).not.toMatch(common);
  });
});

describe("CT-118 retry hint", () => {
  // The writer: RETRY_AT of legacy/spec-tools/lib/sql/send-limit.ts 34-36, whose format is RETRY_HINT.sqlFormat.
  it("CT-118 gives back a text of the writer for an instant that exists, and null for one that does not", () => {
    expect(["2024-02-29T00:00:00Z", "2025-02-29T00:00:00Z"].map(parseRetryHint)).toStrictEqual(["2024-02-29T00:00:00Z", null]);
    expect([null, undefined, ""].map(parseRetryHint)).toStrictEqual([null, null, null]);
  });

  it.each(["2026-12-24T12:00:00Z", "1999-01-02T23:59:58Z", "2024-02-29T00:00:00Z", "2000-02-29T00:00:00Z"])("CT-118 gives back %j, which the writer emits", (hint) => {
    expect(parseRetryHint(hint)).toBe(hint);
  });

  it.each([
    null,
    undefined,
    "",
    "2026-12-24 12:00:00Z",
    "2026-12-24T12:00:00",
    "2026-12-24T12:00:00+09:00",
    "2026-12-24T12:00:00.000Z",
    "2026-12-24T12:00Z",
    " 2026-12-24T12:00:00Z",
    "2026-12-24T12:00:00Z\n",
    // the writer puts capital letters
    "2026-12-24T12:00:00z",
    "2026-12-24t12:00:00Z",
    "2026-12-24t12:00:00z",
    "not a date",
    // a letter where the writer puts a digit, and other separators
    "abcdefghijTklmnopqrZ",
    "abcd-12-24T12:00:00Z",
    "2026-ab-24T12:00:00Z",
    "2026-12-abT12:00:00Z",
    "2026-12-24Taa:00:00Z",
    "2026-12-24T12:aa:00Z",
    "2026-12-24T12:00:aaZ",
    "2026/12/24T12-00-00Z",
    // the shape of the writer, but no instant of UTC
    "2026-99-99T99:99:99Z",
    "2026-00-24T12:00:00Z",
    "2026-13-01T12:00:00Z",
    "2026-12-00T12:00:00Z",
    "2026-02-30T00:00:00Z",
    "2025-02-29T00:00:00Z",
    "2026-04-31T00:00:00Z",
    "2100-02-29T00:00:00Z",
    "2026-12-24T24:00:00Z",
    "2026-12-24T12:60:00Z",
    "2026-12-24T12:00:60Z",
  ])("CT-118 gives null for %j", (hint) => {
    expect(parseRetryHint(hint)).toBeNull();
  });

  it("CT-118 control: the same text without its last letter gives null", () => {
    expect(parseRetryHint("2026-12-24T12:00:00Z")).not.toBeNull();
    expect(parseRetryHint("2026-12-24T12:00:00")).toBeNull();
  });
});

describe("CT-123 forbidden static header", () => {
  // FORBIDDEN_STATIC_HEADER: legacy matches the whole header name without regard to case. The source text carries no flag, so it matches either case by itself.
  const forbidden = (name: string): boolean => new RegExp(DEFENSE_FLOOR.forbiddenStaticHeader).test(name);

  it("CT-123 forbids the CSP header and every access-control- header, in either case, and no other", () => {
    expect(["Content-Security-Policy", "access-control-allow-origin", "x-frame-options"].map(forbidden)).toStrictEqual([true, true, false]);
  });

  it.each([
    "content-security-policy",
    "Content-Security-Policy",
    "CONTENT-SECURITY-POLICY",
    "access-control-allow-origin",
    "Access-Control-Allow-Origin",
    "ACCESS-CONTROL-MAX-AGE",
    "access-control-allow-credentials",
    "Access-Control-Allow-Headers",
    "Access-Control-Allow-Methods",
    "Access-Control-Expose-Headers",
    "access-control-x",
    // the bare prefix: legacy matches it too (`access-control-.*`)
    "access-control-",
    "Content-security-policy",
    "cOnTeNt-SeCuRiTy-PoLiCy",
    "aCcEsS-cOnTrOl-Allow-Methods",
  ])("CT-123 forbids the static header %s", (name) => {
    expect(forbidden(name)).toBe(true);
  });

  it.each(["x-frame-options", "strict-transport-security", "referrer-policy", "x-content-security-policy", "content-security-policy-report-only", "x-access-control-foo", "access-controlled"])("CT-123 does not forbid the static header %s", (name) => {
    expect(forbidden(name)).toBe(false);
  });

  it("CT-123 control: a prefix in front of a forbidden name makes it pass", () => {
    expect(forbidden("Content-Security-Policy")).toBe(true);
    expect(forbidden("X-Content-Security-Policy")).toBe(false);
  });
});

describe("CT-122 defense floor", () => {
  // Every value: legacy/spec-tools/lib/model/product/browser-defense.ts
  const wideOpen = ["*", "http:", "https:", "data:", "blob:"];

  it("CT-122 has exactly these members", () => {
    expect(sorted(Object.keys(DEFENSE_FLOOR))).toStrictEqual(
      sorted(["hstsMinMaxAge", "hstsIncludeSubDomains", "requiredHeaders", "contentTypeOptions", "strictReferrer", "frameOptions", "forbiddenStaticHeader", "csp", "productionBanned", "nonceRequired", "noStore", "clearSiteData", "gatePrefix"]),
    );
  });

  // HSTS_MIN_MAX_AGE, and the includeSubDomains rule of HEADER_FLOORS
  it("CT-122 has the floor of HSTS", () => {
    expect(DEFENSE_FLOOR.hstsMinMaxAge).toBe(31536000);
    expect(DEFENSE_FLOOR.hstsIncludeSubDomains).toBe(true);
  });

  // the keys of HEADER_FLOORS
  it("CT-122 has the required headers", () => {
    expect(sorted(DEFENSE_FLOOR.requiredHeaders)).toStrictEqual(["referrer-policy", "strict-transport-security", "x-content-type-options", "x-frame-options"]);
  });

  // STRICT_REFERRER, and the x-frame-options rule of HEADER_FLOORS
  it("CT-122 has the accepted values of Referrer-Policy and X-Frame-Options", () => {
    expect(sorted(DEFENSE_FLOOR.strictReferrer)).toStrictEqual(["no-referrer", "same-origin", "strict-origin", "strict-origin-when-cross-origin"]);
    expect(sorted(DEFENSE_FLOOR.frameOptions)).toStrictEqual(["deny", "sameorigin"]);
  });

  // CSP_FLOORS and WIDE_OPEN
  const directives = [
    ["script-src", ["'strict-dynamic'", "'report-sample'"], ["'strict-dynamic'"], true, ["'unsafe-inline'", "'unsafe-hashes'", ...wideOpen]],
    ["default-src", ["'self'"], ["'self'"], true, wideOpen],
    ["connect-src", ["'self'"], ["'self'"], true, wideOpen],
    ["img-src", ["'self'", "data:"], ["'self'"], true, ["*", "http:", "https:", "blob:"]],
    ["object-src", ["'none'"], ["'none'"], false, []],
    ["base-uri", ["'none'"], [], true, wideOpen],
    ["frame-ancestors", ["'none'"], [], true, wideOpen],
  ] as const;

  it("CT-122 has a floor for exactly these directives", () => {
    expect(sorted(Object.keys(DEFENSE_FLOOR.csp))).toStrictEqual(sorted(directives.map(([name]) => name)));
  });

  it.each(directives)("CT-122 has the floor of %s", (name, allowed, required, relaxable, banned) => {
    const floor = DEFENSE_FLOOR.csp[name];
    expect(sorted(Object.keys(floor ?? {}))).toStrictEqual(["allowed", "banned", "relaxable", "required"]);
    expect(sorted(floor?.allowed ?? [])).toStrictEqual(sorted(allowed));
    expect(sorted(floor?.required ?? [])).toStrictEqual(sorted(required));
    expect(floor?.relaxable).toBe(relaxable);
    expect(sorted(floor?.banned ?? [])).toStrictEqual(sorted(banned));
  });

  // PRODUCTION_BANNED
  it("CT-122 has the sources that production bans", () => {
    expect(DEFENSE_FLOOR.productionBanned).toStrictEqual({ "script-src": ["'unsafe-eval'"] });
  });

  // the x-content-type-options rule of HEADER_FLOORS
  it("CT-122 has the accepted value of X-Content-Type-Options", () => {
    expect(DEFENSE_FLOOR.contentTypeOptions).toBe("nosniff");
  });

  // the rule of cspProblems that `nonceDirectives` holds script-src
  it("CT-122 has the directives that need a nonce", () => {
    expect(DEFENSE_FLOOR.nonceRequired).toStrictEqual(["script-src"]);
  });

  // the noStore and clearSiteData rules of headerProblems
  it("CT-122 has the headers of no-store and of the clearing at sign-out", () => {
    expect(DEFENSE_FLOOR.noStore).toStrictEqual({ name: "cache-control", directive: "no-store" });
    expect({ name: DEFENSE_FLOOR.clearSiteData.name, kinds: sorted(DEFENSE_FLOOR.clearSiteData.kinds) }).toStrictEqual({ name: "clear-site-data", kinds: ['"cache"', '"cookies"', '"storage"'] });
  });

  // SAFE_PREFIX
  it("CT-122 has the spelling of a prefix that the gate leaves out", () => {
    expect(DEFENSE_FLOOR.gatePrefix).toBe("^[A-Za-z0-9_.-]+(\\/[A-Za-z0-9_.-]+)*\\/?$");
    const spelled = (prefix: string): boolean => new RegExp(DEFENSE_FLOOR.gatePrefix).test(prefix);
    expect(["_next/static", "favicon.ico", "assets/"].map(spelled)).toStrictEqual([true, true, true]);
    expect(["", "/api", "a//b", "a(b)", "a|b", ".*"].map(spelled)).toStrictEqual([false, false, false, false, false, false]);
  });

  it("CT-122 control: a source that one directive bans is not banned by the directive that cannot be relaxed", () => {
    const bans = (name: string): boolean => DEFENSE_FLOOR.csp[name]?.banned.includes("'unsafe-inline'") ?? false;
    expect(bans("script-src")).toBe(true);
    expect(bans("object-src")).toBe(false);
  });
});

describe("CT-117 edge detail", () => {
  // The shape: framework/runtime/src/refusal/classify.ts, EDGE_DETAIL. The comparison with the expected invariant stays with the caller.
  // The cases: framework/runtime/src/refusal/__tests__/classify.test.ts
  it("CT-117 gives the trigger, the invariant id and the count", () => {
    expect(parseEdgeDetail("constraint_x: INV-X-001: 3")).toStrictEqual({ trigger: "constraint_x", invariantId: "INV-X-001", count: 3 });
  });

  it.each([
    ["constraint_x: INV-X-001: 123456789", "constraint_x", 123456789],
    ["check_x1: INV-X-001: 3", "check_x1", 3],
    ["_x: INV-X-001: 3", "_x", 3],
  ])("CT-117 reads %j", (detail, trigger, count) => {
    expect(parseEdgeDetail(detail)).toStrictEqual({ trigger, invariantId: "INV-X-001", count });
  });

  it.each([
    ["constraint_x: INV-STOCK-RECEIPT-001: 3", "INV-STOCK-RECEIPT-001", 3],
    ["constraint_x: INV-A2-B: 3", "INV-A2-B", 3],
    ["constraint_x: INV-X-001: 0", "INV-X-001", 0],
    ["constraint_x: INV-X-001: 007", "INV-X-001", 7],
  ])("CT-117 reads %j: an id of several parts, and a count of one to nine digits", (detail, invariantId, count) => {
    expect(parseEdgeDetail(detail)).toStrictEqual({ trigger: "constraint_x", invariantId, count });
  });

  // legacy/spec-tools/lib/sql/ddl-ref-check-ends.ts writes the detail as counterpartDetailPrefix (lib/model/data/ref-check-refusal.ts) followed by the count.
  it("CT-117 reads a detail that is the prefix of a trigger refusal followed by the count", () => {
    const detail = `${triggerRefusalPrefix("check_loan_member", "INV-LOAN-001")}2`;
    expect(parseEdgeDetail(detail)).toStrictEqual({ trigger: "check_loan_member", invariantId: "INV-LOAN-001", count: 2 });
  });

  it.each([
    "constraint_x: INV-X-001: 3 件",
    "Key (id)=(1) already exists. CONSTRAINT_X",
    // the next four follow from EDGE_DETAIL itself
    "Constraint_x: INV-X-001: 3",
    "constraint_x: inv-x-001: 3",
    "constraint_x: INV-X-001: 1234567890",
    "constraint_x: INV-X-001: ",
    "constraint_x: INV-X-001: -1",
    "constraint_x: INV-X-001: +1",
    "constraint_x: INV-X-001: 1e3",
    "constraint_x: INV-X-001: 3.5",
    "1check: INV-X-001: 3",
    // the whole text is one line in that shape: nothing before, between or after
    "constraint_x: INV-X-001: 3\nfoo",
    "constraint_x: INV-X-001: 3\n",
    "constraint_X: INV-X-001: 3",
    "constraint_x: INV-x-001: 3",
    "constraint_x:INV-X-001:3",
    " constraint_x: INV-X-001: 3",
    "constraint_x: INV-X-001: 3 ",
    "constraint_x: INV-: 3",
    "check-x: INV-X-001: 3",
    "constraint_x: INV-X-001:  3",
  ])("CT-117 gives undefined for %j", (detail) => {
    expect(parseEdgeDetail(detail)).toBeUndefined();
  });

  it("CT-117 control: one text after the count makes the same detail unreadable", () => {
    expect(parseEdgeDetail("constraint_x: INV-X-001: 3")?.count).toBe(3);
    expect(parseEdgeDetail("constraint_x: INV-X-001: 3x")).toBeUndefined();
  });
});
