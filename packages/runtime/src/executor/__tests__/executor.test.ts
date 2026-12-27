import type { GuardValue, PlanSet, Stage } from "@kaninabe/contract/plan";
import { openIdentity, wireArguments } from "@kaninabe/runtime/actor/wire";
import { createExecutor, FactError, type RunPlanCommand, type RunPlanDeps } from "@kaninabe/runtime/executor";
import type { CommitOutcome, Json } from "@kaninabe/runtime/ports";
import { describe, expect, it } from "vitest";
import { ANN, BOB, COPIES, NO_IDS, untyped } from "../../actor/__tests__/world.ts";
import { ACTORS, FORMS, LOAN, NOW, plan, read, RETURN, row, setWith, step, stepWith, WHO, without, type Row, type Who } from "../../permission/__tests__/world.ts";

// packages/runtime/SPEC.md RT-085 to RT-092, RT-111 and RT-128: how an operation runs.

const set = setWith();
const GOOD: CommitOutcome<Json> = { outcome: "committed", value: { id: LOAN, status: "returned", due_at: null }, effects: null };
const input = { id: LOAN, expected_status: "on_loan" };
type Input = Readonly<Record<string, GuardValue>>;

/** Ports that write down what they are asked, in the order in which they are asked. */
const ports = (given: Row | null = row(), outcome: CommitOutcome<Json> = GOOD) => {
  const asked: unknown[][] = [];
  const deps: RunPlanDeps = {
    facts: { readFields: async (...args) => { asked.push(["read", ...args]); return given; } },
    clock: { now: () => { asked.push(["clock"]); return new Date(NOW); } },
    rpc: { call: async (...args) => { asked.push(["call", ...args]); return outcome; } },
  };
  return { asked, deps, names: () => asked.map(([name]) => name) };
};
const command = (who: Who = "librarian", changed: Partial<RunPlanCommand<Input>> = {}): RunPlanCommand<Input> => ({ actor: ACTORS[who], input, ...changed });
const run = (deps: RunPlanDeps, given: RunPlanCommand<Input> = command(), from: PlanSet = set) => createExecutor(from).runPlan(RETURN)(deps, given);
/** What the caller hears of an answer of the database. Whatever it is, the database is called once (RT-092). */
const answer = async (outcome: CommitOutcome<Json>) => {
  const { deps, names } = ports(row(), outcome);
  const heard = await run(deps);
  expect(names(), JSON.stringify(outcome)).toStrictEqual(["read", "clock", "call"]);
  return heard;
};
const failed = (error: unknown) => ({ ok: false, error });
const blocked = (blockedBy: string, reason: string) => failed({ kind: "guard_unsatisfied", event: RETURN, blockedBy, reason });
const FORBIDDEN = failed({ kind: "forbidden", event: RETURN, role: "librarian,member" });
const issue = (path: string, code: string) => ({ ok: false, error: { kind: "invalid_input", issues: [{ path, code }] } });
const refused = (sqlstate: string, message: string, detail: string | null = null, hint: string | null = null): CommitOutcome<Json> => ({ outcome: "refused", failure: { sqlstate, message, detail, hint } });
const PREFIX = { UC403: "usecase_forbidden:", UC409: "usecase_conflict:", UC412: "usecase_guard:" } as const;
const told = (code: keyof typeof PREFIX, stage: Stage, word: string | null) => refused(code, `${PREFIX[code]}${RETURN}`, JSON.stringify({ stage, word }));

describe("the order", () => {
  it("RT-085 the input, the role, the facts, the decision and the call, and nothing after a refusal", async () => {
    const steps: readonly (readonly [string, Row | null, RunPlanCommand<Input>, readonly string[]])[] = [
      ["a wrong input of someone without a role", row(), command("anonymous", { input: {} }), []],
      ["no role", row(), command("anonymous"), []],
      ["a hidden target", row(), command("stranger"), ["read", "clock"]],
      ["no target", null, command(), ["read", "clock"]],
      ["another state", row({ status: "returned" }), command(), ["read", "clock"]],
      ["a guard that does not hold", row({ due_at: "2027-01-01T00:00:00Z" }), command(), ["read", "clock"]],
    ];
    for (const [title, given, asks, names] of steps) {
      const { deps, names: found } = ports(given);
      expect((await run(deps, asks)).ok, title).toBe(false);
      expect(found(), title).toStrictEqual(names);
    }
    expect(await run(ports().deps, command("anonymous", { input: {} }))).toMatchObject({ error: { kind: "invalid_input" } });
  });
  it("RT-085 control: an allowed operation reads once, asks the clock once and calls once, in this order", async () => {
    const { deps, names } = ports();
    expect(await run(deps)).toStrictEqual({ ok: true, value: { id: LOAN, state: "returned" } });
    expect(names()).toStrictEqual(["read", "clock", "call"]);
  });
});

describe("the input", () => {
  it("RT-086 is refused, before anything is asked, unless it has exactly the declared keys and their forms", async () => {
    const wrong: readonly (readonly [unknown, string, string])[] = [
      [null, "", "invalid"], [undefined, "", "invalid"], ["text", "", "invalid"], [[LOAN], "", "invalid"],
      [{}, "id", "required"], [{ id: LOAN }, "expected_status", "required"], [{ expected_status: "on_loan" }, "id", "required"], [Object.create(input), "id", "required"],
      [{ ...input, note: "x" }, "note", "unknown"], [{ ...input, p_actor_id: ANN }, "p_actor_id", "unknown"], [{ ...input, [Symbol("id")]: 1 }, "Symbol(id)", "unknown"],
      [Object.defineProperty({ ...input }, "hidden", { value: 1, enumerable: false }), "hidden", "unknown"], [JSON.parse(`{"id":"${LOAN}","expected_status":"on_loan","__proto__":1}`), "__proto__", "unknown"],
      ...[`${LOAN}' or '1'='1`, `${LOAN}\0`, Object(LOAN), ...NO_IDS, null, 1, true, [LOAN], undefined, { toString: () => LOAN }].map((id): readonly [unknown, string, string] => [{ ...input, id }, "id", "invalid"]),
      ...["on_loan'--", "gone", "", "ON_LOAN", "on_loan ", null, 1, ["on_loan"], undefined, "constructor"].map((state): readonly [unknown, string, string] => [{ ...input, expected_status: state }, "expected_status", "invalid"]),
    ];
    for (const [given, path, code] of wrong) {
      const { deps, asked } = ports();
      expect(await run(deps, command("librarian", { input: untyped(given) })), String(path)).toMatchObject(issue(path, code));
      expect(asked).toStrictEqual([]);
    }
    const { deps, asked } = ports();
    for (const idempotencyKey of ["again", "", untyped<string>(null)]) expect(await run(deps, command("librarian", { idempotencyKey }))).toMatchObject(issue("idempotencyKey", "unknown"));
    expect(asked).toStrictEqual([]);
  });
  it("RT-086 control: the declared keys are taken, in any order and from an object without a prototype", async () => {
    for (const given of [{ expected_status: "on_loan", id: LOAN }, Object.assign(Object.create(null), input)]) expect(await run(ports().deps, command("librarian", { input: given }))).toMatchObject({ ok: true });
  });

  it("RT-111 what travels to the database is only the checked id, the checked state, and texts of the plan", async () => {
    const { deps, asked } = ports();
    const reads: string[] = [];
    const turning = Object.defineProperties({}, Object.fromEntries(Object.entries({ id: LOAN, expected_status: "on_loan" }).map(([key, value]) => [key, { enumerable: true, get: () => { reads.push(key); return reads.filter((one) => one === key).length === 1 ? value : "x"; } }])));
    await run(deps, command("librarian", { input: turning }));
    expect(reads.sort()).toStrictEqual(["expected_status", "id"]);
    expect(asked.at(-1)?.slice(0, 3)).toStrictEqual(["call", "apply_loan_transition", { p_id: LOAN, p_expected_status: "on_loan", p_next_state: "returned", p_event_id: RETURN }]);
  });
  it("RT-111 control: the adapter's own check takes these arguments, and adds who acts", async () => {
    const { deps, asked } = ports();
    await run(deps, command("borrower"));
    const [, rpc, args, identity] = asked.at(-1) ?? [];
    expect(wireArguments(set.functions, String(rpc), untyped(args), untyped(identity))).toStrictEqual(Object.assign(Object.create(null), { p_id: LOAN, p_expected_status: "on_loan", p_next_state: "returned", p_event_id: RETURN, p_actor_id: ANN }));
  });
});

describe("who acts", () => {
  it("RT-087 is the actor that the runtime made, read once, and the one who is judged is the one who travels", async () => {
    for (const [title, copy] of COPIES) {
      const { deps, asked } = ports();
      await expect(run(deps, command("librarian", { actor: untyped(copy(ACTORS.librarian)) })), title).rejects.toThrow("not an actor that the runtime made");
      expect(asked, title).toStrictEqual([]);
    }
    const { deps, asked } = ports();
    let turns = 0;
    const turning = { input, get actor() { turns += 1; return turns === 1 ? ACTORS.borrower : ACTORS.librarian; } };
    expect(await run(deps, turning)).toMatchObject({ ok: true });
    expect(turns).toBe(1);
    expect(openIdentity(untyped(asked.at(-1)?.[3]))).toStrictEqual({ actorId: ANN, assurance: "single" });
  });
  it("RT-087 two commands that run at the same time keep their own person, target and state", async () => {
    const { deps, asked } = ports();
    const start = createExecutor(set).runPlan(RETURN);
    const waiting: (() => void)[] = [];
    const slow: RunPlanDeps = { ...deps, facts: { readFields: (_table, id) => new Promise((done) => { waiting.push(() => done(id === LOAN ? row() : row({ status: "overdue" }))); }) } };
    const both = [start(slow, command("borrower")), start(slow, command("librarian", { input: { id: BOB, expected_status: "overdue" } }))];
    for (const go of waiting.reverse()) go();
    await Promise.all(both);
    const sent = asked.filter(([name]) => name === "call").map(([, , args, identity]) => [args, openIdentity(untyped(identity)).actorId]);
    expect(sent).toStrictEqual(expect.arrayContaining([[expect.objectContaining({ p_id: LOAN, p_expected_status: "on_loan" }), ANN], [expect.objectContaining({ p_id: BOB, p_expected_status: "overdue" }), BOB]]));
    expect(sent).toHaveLength(2);
  });
  it("RT-087 control: another person travels under another id, and nobody without a role gets as far", async () => {
    const { deps, asked } = ports();
    await run(deps);
    expect(openIdentity(untyped(asked.at(-1)?.[3]))).toStrictEqual({ actorId: BOB, assurance: "single" });
    for (const who of ["former", "unknown", "anonymous", "system"] as const) expect(await run(ports().deps, command(who)), who).toStrictEqual(FORBIDDEN);
  });
});

/** The plan that reads one column more, of the given type. */
const withExtra = (type: string): PlanSet => setWith({ reads: [{ ...read, fields: [...read.fields, "extra"], types: { ...read.types, extra: untyped(type) } }] });

describe("the facts", () => {
  it("RT-088 a row that lacks a column or holds a value in another form is a fault, and nothing is sent", async () => {
    const wrong: readonly (readonly [string, unknown])[] = [
      ["no due_at", without("due_at")], ["no status", without("status")], ["no borrower_id", without("borrower_id")], ["an inherited column", Object.create(row())], ["undefined", undefined], ["a list", [row()]], ["a text", "row"],
      ["an undefined column", { ...row(), status: undefined }], ["another offset", row({ due_at: "2027-01-10T09:00:00+09:00" })], ["a flag for a text", row({ status: true })], ["an id in capitals", row({ borrower_id: ANN.toUpperCase() })],
    ];
    for (const [title, given] of wrong) for (const who of ["librarian", "stranger"] as const) {
      const { deps, names } = ports();
      await expect(run({ ...deps, facts: { readFields: async () => untyped(given) } }, command(who)), `${title} for the ${who}`).rejects.toThrow(FactError);
      expect(names(), title).not.toContain("call");
    }
    for (const [type, { bad }] of Object.entries(FORMS)) for (const value of bad) await expect(run(ports(row({ extra: untyped<GuardValue>(value) })).deps, command(), withExtra(type)), `${type} ${String(value)}`).rejects.toThrow(FactError);
    for (const date of [new Date(Number.NaN), new Date(8.64e15)]) await expect(run({ ...ports().deps, clock: { now: () => date } })).rejects.toThrow(FactError);
  });
  it("RT-088 a column is read once, so what is checked is what is judged", async () => {
    const turning = (first: string, then: string) => { let turns = 0; return Object.defineProperty({ ...row() }, "borrower_id", { enumerable: true, get: () => { turns += 1; return turns === 1 ? first : then; } }); };
    expect(await run(ports(turning(BOB, ANN)).deps, command("borrower"))).toStrictEqual(FORBIDDEN);
    expect(await run(ports(turning(ANN, "no id")).deps, command("borrower"))).toMatchObject({ ok: true });
  });
  it("RT-088 the time of the clock is judged to the millisecond, and a column to the microsecond", async () => {
    const clock = { now: () => new Date("2027-01-05T09:00:00.500Z") };
    for (const [due, ok] of [["09:00:00.4", false], ["09:00:00.499999", false], ["09:00:00.5", false], ["09:00:00.500001", true]] as const) expect((await run({ ...ports(row({ due_at: `2027-01-05T${due}Z` })).deps, clock })).ok, due).toBe(ok);
  });
  it("RT-088 control: asks for the columns of the plan and the row of the input, and takes a column more", async () => {
    for (const [type, { good }] of Object.entries(FORMS)) for (const value of good) expect(await run(ports(row({ extra: value })).deps, command(), withExtra(type)), `${type} ${String(value)}`).toMatchObject({ ok: true });
    const { deps, asked } = ports(row({ note: "x" }));
    expect(await run(deps)).toMatchObject({ ok: true });
    expect(asked[0]).toStrictEqual(["read", "loans", LOAN, ["status", "due_at", "borrower_id"]]);
  });
});

describe("decide", () => {
  it("RT-089 gives the decision and the sealed identity, and calls nothing", async () => {
    const { deps, names } = ports();
    const decided = await createExecutor(set).decide(RETURN)(deps, command("borrower"));
    if (!decided.ok) throw new Error(decided.error.kind);
    const { identity, ...rest } = decided.value;
    expect(rest).toStrictEqual({ decisions: [{ step: 0, op: RETURN, kind: "transition", permit: {}, nextState: "returned", effects: [], fields: null }], idempotencyKey: LOAN });
    expect(openIdentity(identity)).toStrictEqual({ actorId: ANN, assurance: "single" });
    expect(names()).toStrictEqual(["read", "clock"]);
  });
  it("RT-089 control: refuses what `runPlan` refuses, in the same words", async () => {
    for (const who of WHO) for (const given of [null, row(), row({ status: "lost" }), row({ due_at: null }), row({ borrower_id: BOB })]) {
      const [decided, ran] = [await createExecutor(set).decide(RETURN)(ports(given).deps, command(who)), await run(ports(given).deps, command(who))];
      expect(decided.ok ? "allowed" : decided).toStrictEqual(ran.ok ? "allowed" : ran);
    }
  });
});

describe("the answer", () => {
  it("RT-090 is the same whether the runtime or the database finds the refusal", async () => {
    const expected = { ...input, expected_status: "returned" };
    const events: readonly (readonly [string, Who, Row | null, Input, CommitOutcome<Json>, unknown])[] = [
      ["a hidden target", "stranger", row(), input, told("UC403", "role", null), FORBIDDEN],
      ["a state that is not open to the role", "borrower", row({ status: "overdue" }), { ...input, expected_status: "overdue" }, told("UC403", "role", null), FORBIDDEN],
      ["no target", "librarian", null, input, told("UC409", "premise", "target_missing"), blocked("state", "target_missing")],
      ["another state than was seen", "librarian", row({ status: "lost" }), input, told("UC409", "premise", "stale"), blocked("state", "stale")],
      ["a state without a way out", "librarian", row({ status: "returned" }), expected, told("UC409", "state", "invalid_from"), blocked("state", "invalid_from")],
      ["a guard that does not hold", "librarian", row({ due_at: "2027-01-01T00:00:00Z" }), input, told("UC412", "guard", "guard_unsatisfied"), blocked("guard", "guard_unsatisfied")],
      ["a guard that is unknown", "librarian", row({ due_at: null }), input, told("UC412", "guard", "guard_unsatisfied"), blocked("guard", "guard_unsatisfied")],
    ];
    for (const [title, who, given, asks, outcome, error] of events) {
      expect(await run(ports(given).deps, command(who, { input: asks })), title).toStrictEqual(error);
      expect(await answer(outcome), title).toStrictEqual(error);
    }
    expect(await answer(told("UC409", "state", "unknown_event"))).toStrictEqual(blocked("state", "unknown_event"));
    expect(await answer(told("UC409", "race", "stale"))).toStrictEqual(blocked("state", "stale"));
    expect(await answer(told("UC412", "guard", null))).toStrictEqual(blocked("guard", "guard_unsatisfied"));
    expect(await answer(told("UC412", "guard", "too_late"))).toStrictEqual(blocked("guard", "too_late"));
    expect(await answer(told("UC409", "post", null))).toStrictEqual(blocked("state", "post"));
  });
  it("RT-090 control: a refusal of another operation is none of this one", async () => {
    expect(await answer(refused("UC403", "usecase_forbidden:loan.lose", '{"stage":"role","word":null}'))).toStrictEqual(failed({ kind: "temporarily_unavailable", commit: "not_committed" }));
  });

  it("RT-091 a success that does not show the row and the state that were asked for is not told as one", async () => {
    const value = { id: LOAN, status: "returned" };
    for (const wrong of [Object.create(value), JSON.stringify(value), { ...value, id: LOAN.toUpperCase() }, { ...value, id: ANN }, { ...value, status: "on_loan" }, { id: LOAN }, { status: "returned" }, null, [value], "returned", true, {}]) expect(await answer({ outcome: "committed", value: wrong, effects: null }), JSON.stringify(wrong)).toStrictEqual(failed({ kind: "temporarily_unavailable", commit: "unknown" }));
  });
  it("RT-091 control: a success with more columns is one", async () => {
    expect(await answer(GOOD)).toStrictEqual({ ok: true, value: { id: LOAN, state: "returned" } });
  });

  it("RT-128 keeps what is known about the commit, and every class of a failure", async () => {
    const down = (commit: string) => failed({ kind: "temporarily_unavailable", commit });
    for (const commit of ["not_committed", "unknown"] as const) {
      expect(await answer({ outcome: "transport_failed", commit })).toStrictEqual(down(commit));
      expect(await answer({ outcome: "unknown_failure", commit, sqlstate: "23505" })).toStrictEqual(down(commit));
    }
    expect(await answer(refused("UC500", RETURN))).toStrictEqual(failed({ kind: "misconfigured", commit: "not_committed" }));
    expect(await answer(refused("UC500", "loan.lose"))).toStrictEqual(down("not_committed"));
    expect(await answer(refused("23505", 'violates "loans_one_open"'))).toStrictEqual(failed({ kind: "invariant_violated", invariant: "INV-LOAN-001" }));
    expect(await answer(refused("23514", "no", "loans_guard: INV-LOAN-001: 3"))).toStrictEqual(failed({ kind: "invariant_violated", invariant: "INV-LOAN-001", edge: { trigger: "loans_guard", count: 3 } }));
    for (const [sqlstate, commit] of [["40001", "not_committed"], ["42501", "not_committed"], ["57014", "unknown"], ["53100", "unknown"], ["08006", "unknown"]] as const) expect(await answer(refused(sqlstate, "no")), sqlstate).toStrictEqual(down(commit));
    for (const detail of [null, '{"stage":', '{"stage":"role","word":null}', '{"stage":"state","word":"stale"}']) expect(await answer(refused("UC409", `usecase_conflict:${RETURN}`, detail)), String(detail)).toStrictEqual(down("not_committed"));
  });
  it("RT-128 a refusal at a stage that a change of state does not have is no answer of this operation", async () => {
    for (const [code, word] of [["UC409", "resend_already_saved"], ["UC412", "resend_expired"]] as const) expect(await answer(told(code, "resend", word)), word).toStrictEqual(failed({ kind: "temporarily_unavailable", commit: "not_committed" }));
  });
  it("RT-128 what a port does not say about the commit is told as unknown", async () => {
    for (const told of [{ outcome: "lost" }, { outcome: "transport_failed", commit: "perhaps" }, { outcome: "unknown_failure" }]) expect(await answer(untyped(told)), JSON.stringify(told)).toStrictEqual(failed({ kind: "temporarily_unavailable", commit: "unknown" }));
  });
  it("RT-128 control: a failure that is told as unknown differs from one that is told as not committed", async () => {
    expect(await answer(refused("57014", "no"))).not.toStrictEqual(await answer(refused("40001", "no")));
  });

  it("RT-092 an error of a port goes up as it is, and nothing is tried again", async () => {
    const broken = new Error("the port broke");
    let tried = 0;
    const fail = async (): Promise<never> => { tried += 1; throw broken; };
    const reading = ports();
    await expect(run({ ...reading.deps, facts: { readFields: fail } })).rejects.toBe(broken);
    expect([reading.names(), tried]).toStrictEqual([[], 1]);
    const timing = ports();
    await expect(run({ ...timing.deps, clock: { now: () => { tried += 1; throw broken; } } })).rejects.toBe(broken);
    expect([timing.names(), tried]).toStrictEqual([["read"], 2]);
    const calling = ports();
    await expect(run({ ...calling.deps, rpc: { call: fail } })).rejects.toBe(broken);
    expect([calling.names(), tried]).toStrictEqual([["read", "clock"], 3]);
  });
  it("RT-090 of two calls at the same time that saw the same state, the one that the database refuses is stale", async () => {
    let status = "on_loan";
    const call: RunPlanDeps["rpc"]["call"] = async (_rpc, args) => { if (args["p_expected_status"] !== status) return told("UC409", "race", "stale"); status = String(args["p_next_state"]); return GOOD; };
    expect(await Promise.all([1, 2].map(() => run({ ...ports().deps, rpc: { call } })))).toStrictEqual([{ ok: true, value: { id: LOAN, state: "returned" } }, blocked("state", "stale")]);
  });
  it("RT-092 control: a failure that a port tells is an answer, after one call", async () => {
    for (const outcome of [{ outcome: "transport_failed", commit: "unknown" },
      { outcome: "transport_failed", commit: "not_committed" }, { outcome: "unknown_failure", commit: "not_committed", sqlstate: null }, { outcome: "committed", value: null, effects: null }, ...["40001", "40P01", "55P03", "55006", "53300", "57014", "08006", "UC409", "UC500", "XX000"].map((code) => refused(code, "no"))] satisfies CommitOutcome<Json>[]) {
      expect((await answer(outcome)).ok).toBe(false);
    }
  });
});

