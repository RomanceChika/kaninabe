import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readBindings } from "../../../shared/src/bindings.ts";
import { castOf, castOfNaming } from "../casts.ts";
import { namingOf } from "../input.ts";

/** A bindings file as data: a value is a string or a flag, a block is a map of those. Text is made from it, so every case goes through the reader. */
type Value = string | boolean;
type Data = Record<string, Value | Record<string, Value>>;

const service = (app: string): Record<string, Value> => ({
  guard_scan: "before", guard_words: "before", guard_refuse: "before", guard_read: "confirmed", guard_read_model: "m-reader",
  guard_texts: "sender", git_identity: "clone", setup: "script", network: "policy", inputs: "any", start: "session", app,
});

/** Two casts: `default` (active, four actors on svc-a and svc-b) and `other` (candidate, its implementer on svc-c). */
const base = (): Data => ({
  "actor-plan": { name: "Plan", service: "svc-a", model: "m-plan", request: "session" },
  "actor-impl": { name: "Impl", service: "svc-a", model: "m-impl", request: "session" },
  "actor-rev-a": { name: "Rev A", service: "svc-a", model: "m-a", request: "subagent" },
  "actor-rev-b": { name: "Rev B", service: "svc-b", model: "m-b", request: "pr-comment", mention: "@rb" },
  "actor-impl2": { name: "Impl 2", service: "svc-c", model: "m-c", request: "cli" },
  "cast-default": { state: "active", planner: "plan", implementer: "impl", reviewer_a: "rev-a", reviewer_b: "rev-b" },
  "cast-other": { state: "candidate", planner: "plan", implementer: "impl2", reviewer_a: "rev-a", reviewer_b: "rev-b" },
  "service-svc-a": service("app-a"),
  "service-svc-b": service("app-b"),
  "service-svc-c": service("app-c"),
});

const textOf = (data: Data): string =>
  Object.entries(data)
    .flatMap(([key, value]) =>
      typeof value === "object"
        ? [`${key}:`, ...Object.entries(value).map(([k, v]) => `  ${k}: ${typeof v === "string" ? `"${v}"` : String(v)}`)]
        : [`${key}: ${typeof value === "string" ? `"${value}"` : String(value)}`],
    )
    .join("\n");

/** The data after a patch, as the gate reads it. */
const patched = (patch: (data: Data) => void): ReturnType<typeof readBindings> => {
  const data = base();
  patch(data);
  return readBindings(textOf(data));
};
const cast = (patch: (data: Data) => void, name = "default"): ReturnType<typeof castOf> => castOf(patched(patch), name);
const block = (data: Data, key: string): Record<string, Value> => {
  const value = data[key];
  if (typeof value !== "object") throw new Error(`${key} is not a block`);
  return value;
};

describe("castOf: one actor declared separately for all four roles", () => {
  const shared = (): Data => ({
    "cast-default": { state: "active", planner: "i", implementer: "i", reviewer_a: "i", reviewer_b: "i" },
    "actor-i": { name: "I", model: "m-i", service: "svc-i", request: "session" },
    "service-svc-i": { ...service("app-i"), guard_read_model: "m-r" },
  });

  it("returns all four roles", () => {
    const role = { service: "svc-i", model: "m-i" };
    expect(castOf(readBindings(textOf(shared())), "default")).toEqual({
      state: "active", roles: { planner: role, implementer: role, "reviewer-a": role, "reviewer-b": role },
    });
  });

  it.each([["cast-default", "reviewer_b"], ["actor-i", "model"]])("is malformed without %s.%s", (name, key) => {
    const data = shared();
    delete block(data, name)[key];
    expect(castOf(readBindings(textOf(data)), "default")).toBe("malformed");
  });
});

describe("castOf: a cast that is well formed (brief ST-31, 4.4, 4.7)", () => {
  it("gives the state and the service and model of the four actors of the default cast", () => {
    expect(cast(() => {})).toEqual({
      state: "active",
      roles: {
        planner: { service: "svc-a", model: "m-plan" },
        implementer: { service: "svc-a", model: "m-impl" },
        "reviewer-a": { service: "svc-a", model: "m-a" },
        "reviewer-b": { service: "svc-b", model: "m-b" },
      },
    });
  });

  it("gives a candidate cast with its state, and W5 does not apply to it", () => {
    const result = cast((d) => {
      block(d, "service-svc-c")["git_identity"] = "unconfirmed";
      block(d, "service-svc-c")["guard_read"] = "unconfirmed";
      delete block(d, "service-svc-c")["guard_read_model"];
    }, "other");
    expect(result).toMatchObject({ state: "candidate", roles: { implementer: { service: "svc-c", model: "m-c" } } });
  });

  it("says absent for a name without a block, and does not take a block of another family for it", () => {
    expect(cast(() => {}, "nobody")).toBe("absent");
    expect(castOf(readBindings('actor-x: "v"'), "x")).toBe("absent");
  });

  it("does not read the other keys of an actor block, known or unknown, or their absence (W2)", () => {
    expect(cast((d) => { block(d, "actor-impl")["extra"] = "x"; })).not.toBe("malformed");
    expect(cast((d) => { delete block(d, "actor-impl")["name"]; delete block(d, "actor-impl")["request"]; })).not.toBe("malformed");
    expect(cast((d) => { block(d, "actor-rev-b")["request"] = "pr-comment"; delete block(d, "actor-rev-b")["mention"]; })).not.toBe("malformed");
  });

  it("accepts guard_read_model absent with unconfirmed, and declared on the implementer's service of the default cast", () => {
    expect(cast((d) => { block(d, "service-svc-b")["guard_read"] = "unconfirmed"; delete block(d, "service-svc-b")["guard_read_model"]; })).not.toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-a")["guard_read"] = "declared"; })).not.toBe("malformed");
  });

  it("accepts the two faults of W5 on a candidate cast", () => {
    expect(cast((d) => { block(d, "service-svc-c")["git_identity"] = "unconfirmed"; }, "other")).not.toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-c")["guard_read"] = "unconfirmed"; }, "other")).not.toBe("malformed");
  });
});

describe("castOf: W1, the cast block", () => {
  it.each([
    ["the key given as a value", (d: Data) => { d["cast-default"] = "x"; }],
    ["a missing state", (d: Data) => { delete block(d, "cast-default")["state"]; }],
    ["a missing planner (a cast of four keys)", (d: Data) => { delete block(d, "cast-default")["planner"]; }],
    ["a planner that is a flag", (d: Data) => { block(d, "cast-default")["planner"] = true; }],
    ["a planner name with a capital", (d: Data) => { block(d, "cast-default")["planner"] = "Plan"; }],
    ["a planner name that is empty", (d: Data) => { block(d, "cast-default")["planner"] = ""; }],
    ["a missing implementer", (d: Data) => { delete block(d, "cast-default")["implementer"]; }],
    ["a missing reviewer_a", (d: Data) => { delete block(d, "cast-default")["reviewer_a"]; }],
    ["a missing reviewer_b", (d: Data) => { delete block(d, "cast-default")["reviewer_b"]; }],
    ["an extra key", (d: Data) => { block(d, "cast-default")["note"] = "x"; }],
    ["a state that is a flag", (d: Data) => { block(d, "cast-default")["state"] = true; }],
    ["an implementer that is a flag", (d: Data) => { block(d, "cast-default")["implementer"] = true; }],
    ["a reviewer_a that is a flag", (d: Data) => { block(d, "cast-default")["reviewer_a"] = false; }],
    ["a reviewer_b that is a flag", (d: Data) => { block(d, "cast-default")["reviewer_b"] = true; }],
    ["a state of another word", (d: Data) => { block(d, "cast-default")["state"] = "retired"; }],
    ["an actor name with a capital", (d: Data) => { block(d, "cast-default")["implementer"] = "Impl"; }],
    ["an actor name that is empty", (d: Data) => { block(d, "cast-default")["reviewer_a"] = ""; }],
    ["an actor name with a double hyphen", (d: Data) => { block(d, "cast-default")["reviewer_b"] = "rev--b"; }],
  ])("is malformed for %s", (_name, patch) => {
    expect(cast((d) => patch(d))).toBe("malformed");
  });
});

describe("castOf: W2, the actors", () => {
  it.each([
    ["an implementer without an actor block", (d: Data) => { delete d["actor-impl"]; }],
    ["a reviewer_a without an actor block", (d: Data) => { delete d["actor-rev-a"]; }],
    ["a reviewer_b without an actor block", (d: Data) => { delete d["actor-rev-b"]; }],
    ["an actor that is a value", (d: Data) => { d["actor-impl"] = "x"; }],
    ["a planner without an actor block", (d: Data) => { delete d["actor-plan"]; }],
    ["a planner without a service", (d: Data) => { delete block(d, "actor-plan")["service"]; }],
    ["a planner without a model", (d: Data) => { delete block(d, "actor-plan")["model"]; }],
    ["a planner whose service has a capital", (d: Data) => { block(d, "actor-plan")["service"] = "Svc-a"; }],
    ["a planner whose model has a capital", (d: Data) => { block(d, "actor-plan")["model"] = "M-plan"; }],
    ["an actor without a service", (d: Data) => { delete block(d, "actor-impl")["service"]; }],
    ["an actor without a model", (d: Data) => { delete block(d, "actor-impl")["model"]; }],
    ["an actor whose service has a capital", (d: Data) => { block(d, "actor-impl")["service"] = "Svc-a"; }],
    ["an actor whose service is empty", (d: Data) => { block(d, "actor-impl")["service"] = ""; }],
    ["an actor whose model has a capital", (d: Data) => { block(d, "actor-rev-a")["model"] = "M-a"; }],
    ["an actor whose model starts with a dot", (d: Data) => { block(d, "actor-rev-a")["model"] = ".m"; }],
    ["an actor whose service is a flag", (d: Data) => { block(d, "actor-rev-b")["service"] = true; }],
    ["an actor whose model is a flag", (d: Data) => { block(d, "actor-rev-b")["model"] = false; }],
  ])("is malformed for %s", (_name, patch) => {
    expect(cast((d) => patch(d))).toBe("malformed");
  });
});

const KEY_VALUES: Record<string, string> = {
  guard_scan: "never", guard_words: "never", guard_refuse: "never", guard_read: "maybe", guard_read_model: "M-Reader", guard_texts: "both",
  git_identity: "maybe", setup: "hand", network: "open", inputs: "none", start: "never", app: "App",
};

describe("castOf: the public check on the implementer's service (ST-100)", () => {
  it.each(["declared", "confirmed"])("accepts the same model, accepts no model, and requires a valid name when there is one with %s", (mode) => {
    const check = (model?: string) => cast((d) => {
      const svc = block(d, "service-svc-a");
      svc["guard_read"] = mode;
      if (model === undefined) delete svc["guard_read_model"];
      else svc["guard_read_model"] = model;
    });
    expect(check("m-impl")).toMatchObject({ state: "active", roles: { implementer: { model: "m-impl" } } });
    expect(check()).toMatchObject({ state: "active" });
    expect(check("Bad")).toBe("malformed");
  });

  it("allows unconfirmed without a reader model only for a candidate", () => {
    const check = (state: string) => cast((d) => {
      block(d, "cast-other")["state"] = state;
      block(d, "service-svc-c")["guard_read"] = "unconfirmed";
      delete block(d, "service-svc-c")["guard_read_model"];
    }, "other");
    expect(check("active")).toBe("malformed");
    expect(check("candidate")).toMatchObject({ state: "candidate" });
  });
});

describe("castOf: W3, the service blocks", () => {
  it("is malformed for a missing service block, and for a service block given as a value", () => {
    expect(cast((d) => { delete d["service-svc-b"]; })).toBe("malformed");
    expect(cast((d) => { d["service-svc-b"] = "x"; })).toBe("malformed");
    expect(cast((d) => { delete d["service-svc-a"]; })).toBe("malformed");
  });

  it.each(Object.entries(KEY_VALUES))("is malformed for a value of %s outside its set", (key, bad) => {
    expect(cast((d) => { block(d, "service-svc-b")[key] = bad; })).toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-a")[key] = true; })).toBe("malformed");
  });

  it.each(Object.keys(KEY_VALUES).filter((key) => key !== "guard_read_model"))("is malformed for a missing %s", (key) => {
    expect(cast((d) => { delete block(d, "service-svc-b")[key]; })).toBe("malformed");
  });

  it("is well formed for a missing guard_read_model with confirmed and with declared, and malformed for an extra key", () => {
    expect(cast((d) => { delete block(d, "service-svc-b")["guard_read_model"]; })).not.toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-a")["guard_read"] = "declared"; delete block(d, "service-svc-a")["guard_read_model"]; })).not.toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-b")["extra"] = "x"; })).toBe("malformed");
  });

  it("is malformed for a planner on a service without a block, and reads the planner's service block as it reads the others", () => {
    expect(cast((d) => { block(d, "actor-plan")["service"] = "svc-d"; })).toBe("malformed");
    expect(cast((d) => { block(d, "actor-plan")["service"] = "svc-d"; d["service-svc-d"] = service("app-d"); })).not.toBe("malformed");
    expect(cast((d) => { block(d, "actor-plan")["service"] = "svc-d"; d["service-svc-d"] = { ...service("app-d"), guard_scan: "never" }; })).toBe("malformed");
  });

  it("does not read the service block of a service that none of the four actors is on", () => {
    expect(cast((d) => { d["service-svc-c"] = "x"; })).not.toBe("malformed");
  });
});

describe("castOf: W4, the means of a service", () => {
  it.each(["guard_scan", "guard_words", "guard_refuse"])("is malformed for %s after with network policy, and with inputs any", (key) => {
    expect(cast((d) => { block(d, "service-svc-b")[key] = "after"; block(d, "service-svc-b")["inputs"] = "public-only"; })).toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-b")[key] = "after"; block(d, "service-svc-b")["network"] = "off"; })).toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-b")[key] = "after"; block(d, "service-svc-b")["network"] = "off"; block(d, "service-svc-b")["inputs"] = "public-only"; })).not.toBe("malformed");
  });

  it("is well formed for declared with start task, and without guard_read_model (the reader is not named by a model)", () => {
    expect(cast((d) => { block(d, "service-svc-a")["guard_read"] = "declared"; block(d, "service-svc-a")["start"] = "task"; })).not.toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-a")["guard_read"] = "declared"; delete block(d, "service-svc-a")["guard_read_model"]; })).not.toBe("malformed");
  });
});

describe("castOf: W5, a cast that is active", () => {
  it("is malformed for git_identity unconfirmed and guard_read unconfirmed on the implementer's service, in the default cast and in another cast", () => {
    expect(cast((d) => { block(d, "service-svc-a")["git_identity"] = "unconfirmed"; })).toBe("malformed");
    expect(cast((d) => { block(d, "service-svc-a")["guard_read"] = "unconfirmed"; })).toBe("malformed");
    expect(cast((d) => { block(d, "cast-other")["state"] = "active"; block(d, "service-svc-c")["git_identity"] = "unconfirmed"; }, "other")).toBe("malformed");
    expect(cast((d) => { block(d, "cast-other")["state"] = "active"; block(d, "service-svc-c")["guard_read"] = "unconfirmed"; }, "other")).toBe("malformed");
  });

  it("holds the implementer's service to W5 when the planner is on another service, and does not hold the planner's service to it", () => {
    const apart = (d: Data): void => { block(d, "actor-plan")["service"] = "svc-d"; d["service-svc-d"] = service("app-d"); };
    expect(cast((d) => { apart(d); block(d, "service-svc-a")["git_identity"] = "unconfirmed"; })).toBe("malformed");
    expect(cast((d) => { apart(d); block(d, "service-svc-a")["guard_read"] = "unconfirmed"; })).toBe("malformed");
    expect(cast((d) => { apart(d); block(d, "service-svc-d")["git_identity"] = "unconfirmed"; block(d, "service-svc-d")["guard_read"] = "unconfirmed"; })).not.toBe("malformed");
  });

  it("does not hold the services of the reviewers to W5", () => {
    expect(cast((d) => { block(d, "service-svc-b")["git_identity"] = "unconfirmed"; block(d, "service-svc-b")["guard_read"] = "unconfirmed"; })).not.toBe("malformed");
  });
});

const other = (d: Data): void => { block(d, "cast-other")["state"] = "active"; };
const declared = (d: Data, key: string): void => { block(d, key)["guard_read"] = "declared"; };
/** The actor `role` on its own service svc-d, which is declared, so that no other role of any cast shares it. */
const declaredApart = (d: Data, role: string): void => { block(d, `actor-${role}`)["service"] = "svc-d"; d["service-svc-d"] = { ...service("app-d"), guard_read: "declared" }; };

describe("castOf: declared may stand on the service of any actor of any cast (ST-51)", () => {
  it("is well formed for declared on the implementer's service of an active cast other than default, and reads its four roles", () => {
    expect(cast((d) => { other(d); declared(d, "service-svc-c"); }, "other")).toEqual({
      state: "active",
      roles: {
        planner: { service: "svc-a", model: "m-plan" },
        implementer: { service: "svc-c", model: "m-c" },
        "reviewer-a": { service: "svc-a", model: "m-a" },
        "reviewer-b": { service: "svc-b", model: "m-b" },
      },
    });
  });

  it.each([
    ["the planner", "plan"],
    ["reviewer-a", "rev-a"],
  ])("is well formed for declared on a service of %s that no other role of the cast is on, in the default cast and in another cast", (_name, role) => {
    expect(cast((d) => { declaredApart(d, role); })).not.toBe("malformed");
    expect(cast((d) => { other(d); declaredApart(d, role); }, "other")).not.toBe("malformed");
  });

  it("is well formed for declared on the service of reviewer-b, in the default cast and in another cast", () => {
    expect(cast((d) => { declared(d, "service-svc-b"); })).not.toBe("malformed");
    expect(cast((d) => { other(d); declared(d, "service-svc-b"); }, "other")).not.toBe("malformed");
  });

  it("is well formed for declared on the implementer's service of a candidate cast, as it is on an active one", () => {
    expect(cast((d) => { declared(d, "service-svc-c"); }, "other")).toMatchObject({ state: "candidate", roles: { implementer: { service: "svc-c", model: "m-c" } } });
  });

  it("is well formed for declared on more than one service of a cast", () => {
    expect(cast((d) => { declared(d, "service-svc-a"); declared(d, "service-svc-b"); })).not.toBe("malformed");
    expect(cast((d) => { other(d); declared(d, "service-svc-c"); declared(d, "service-svc-b"); declaredApart(d, "plan"); }, "other")).not.toBe("malformed");
  });

  it("is well formed for declared with start task on any role's service", () => {
    expect(cast((d) => { declared(d, "service-svc-b"); block(d, "service-svc-b")["start"] = "task"; })).not.toBe("malformed");
    expect(cast((d) => { other(d); declared(d, "service-svc-c"); block(d, "service-svc-c")["start"] = "task"; }, "other")).not.toBe("malformed");
  });

  it("judges a cast other than default on its own blocks, whether cast-default is readable and active or not", () => {
    const own = (d: Data): void => { other(d); declared(d, "service-svc-c"); };
    expect(cast((d) => { own(d); delete d["cast-default"]; }, "other")).not.toBe("malformed");
    expect(cast((d) => { own(d); delete block(d, "cast-default")["state"]; }, "other")).not.toBe("malformed");
    expect(cast((d) => { own(d); block(d, "cast-default")["state"] = "candidate"; }, "other")).not.toBe("malformed");
    expect(cast((d) => { delete d["cast-default"]; }, "other")).not.toBe("malformed");
    expect(cast((d) => { delete block(d, "cast-default")["state"]; block(d, "cast-other")["state"] = "active"; block(d, "service-svc-c")["guard_read"] = "unconfirmed"; }, "other")).toBe("malformed");
  });
});

describe("castOfNaming: the four roles named by actor, with no block cast-<name> (ST-107)", () => {
  const NAMING = "planner=plan,implementer=impl,reviewer-a=rev-a,reviewer-b=rev-b";
  const named = (patch: (data: Data) => void, value = NAMING): ReturnType<typeof castOfNaming> => castOfNaming(patched(patch), value);

  it("reads the actors and services of the four roles, active, without any cast block", () => {
    const expected = castOf(patched(() => {}), "default");
    expect(named(() => {})).toEqual(expected);
    expect(named((d) => { delete d["cast-default"]; delete d["cast-other"]; })).toEqual(expected);
    expect(named(() => {}, "planner=impl,implementer=plan,reviewer-a=rev-b,reviewer-b=rev-a")).toEqual({
      state: "active",
      roles: {
        planner: { service: "svc-a", model: "m-impl" }, implementer: { service: "svc-a", model: "m-plan" },
        "reviewer-a": { service: "svc-b", model: "m-b" }, "reviewer-b": { service: "svc-a", model: "m-a" },
      },
    });
  });

  it("allows one actor for all four roles, as a cast does", () => {
    expect(named(() => {}, "planner=impl,implementer=impl,reviewer-a=impl,reviewer-b=impl")).toMatchObject({ state: "active" });
  });

  it.each(["planner", "implementer", "reviewer-a", "reviewer-b"])("is malformed when the actor of %s has no block", (role) => {
    const value = NAMING.replace(new RegExp(`${role}=[a-z-]+`), `${role}=nobody`);
    expect(named(() => {}, value)).toBe("malformed");
  });

  it.each([
    ["an actor without a service", (d: Data) => { delete block(d, "actor-rev-a")["service"]; }],
    ["an actor without a model", (d: Data) => { delete block(d, "actor-plan")["model"]; }],
    ["an actor on a service that has no block", (d: Data) => { delete d["service-svc-b"]; }],
    ["a service block of a wrong form", (d: Data) => { block(d, "service-svc-a")["start"] = "never"; }],
    ["a service block that has an `after` where it may not", (d: Data) => { block(d, "service-svc-b")["guard_scan"] = "after"; }],
  ])("is malformed for %s", (_name, patch) => {
    expect(named(patch)).toBe("malformed");
  });

  it.each([
    ["git_identity", "unconfirmed"],
    ["guard_read", "unconfirmed"],
  ])("is malformed when the implementer's service has %s %s (C6), and not for another role's service", (key, word) => {
    const down = (d: Data, service: string): void => {
      block(d, service)[key] = word;
      if (key === "guard_read") delete block(d, service)["guard_read_model"];
    };
    const implementerDown = (d: Data): void => { down(d, "service-svc-a"); };
    expect(named(implementerDown)).toBe("malformed");
    expect(named((d) => { down(d, "service-svc-b"); })).not.toBe("malformed");
    expect(named((d) => { implementerDown(d); }, "planner=plan,implementer=impl2,reviewer-a=rev-a,reviewer-b=rev-b")).toMatchObject({ state: "active" });
  });

  it("is not made well formed by a cast block of the same name or of the same actors, and returns malformed for a value that is not a naming", () => {
    expect(named(() => {}, "default")).toBe("malformed");
    expect(named(() => {}, "planner=plan,implementer=impl,reviewer-a=rev-a")).toBe("malformed");
  });
});

describe("namingOf: the form of a per-role naming", () => {
  it("gives the four actors in the order of the roles", () => {
    expect(namingOf("planner=a,implementer=b-c,reviewer-a=d1,reviewer-b=a")).toEqual(["a", "b-c", "d1", "a"]);
  });

  it.each(["default", "a1", "", "planner=a", "planner=a,implementer=b,reviewer-a=c,reviewer-b=d,", "implementer=a,planner=b,reviewer-a=c,reviewer-b=d", "planner=A,implementer=b,reviewer-a=c,reviewer-b=d"])("gives nothing for %j", (value) => {
    expect(namingOf(value)).toBeUndefined();
  });
});

describe("castOfNaming on the bindings of this repository: a cloud implementer named per role (ST-130)", () => {
  const bindings = readBindings(readFileSync(new URL("../../../../bindings.yaml", import.meta.url), "utf8"));
  const naming = (implementer: string): string => `planner=fable,implementer=${implementer},reviewer-a=opus,reviewer-b=codex`;

  it("takes the actor of the cloud implementer as the implementer of an active cast, with the service that has no model of the reader", () => {
    expect(castOfNaming(bindings, naming("codex-cloud"))).toMatchObject({ state: "active", roles: { implementer: { service: "openai-cloud", model: "codex" } } });
  });

  it("still takes the implementer on the CLI service, and refuses an actor that has no block", () => {
    expect(castOfNaming(bindings, naming("astra-cli"))).toMatchObject({ state: "active" });
    expect(castOfNaming(bindings, naming("nobody"))).toBe("malformed");
  });
});
