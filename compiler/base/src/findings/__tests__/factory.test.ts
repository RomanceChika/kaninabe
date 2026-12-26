import { checkId, findingsFor, type FindingInput } from "@kaninabe/base/findings";
import { describe, expect, it } from "vitest";

const input: FindingInput = {
  message: "the loan has no due date",
  at: { file: "docs/specs/loan.yaml", pointer: "events[2].guard", line: 3 },
  fix: "add a due date",
  subject: { kind: "event", id: "lend" },
  reason: "no_date",
  example: { loan: "1" },
};
const written = {
  message: "the loan has no due date",
  at: { file: "docs/specs/loan.yaml", pointer: "events[2].guard", line: 3 },
  fix: "add a due date",
  subject: { kind: "event", id: "lend" },
  reason: "no_date",
  example: { loan: "1" },
};
const methods = ["error", "warning", "missing"] as const;
const factory = () => findingsFor(checkId("V21"));
const blanks = [" ", "   ", "\t", "\n", " \r\n\t ", "\u3000", "\u00A0"];
const blankCases = methods.flatMap((method) => blanks.map((text) => [method, text] as const));

describe("findingsFor", () => {
  it("DG-003 error adds the check id and severity error to the input", () => {
    expect(factory().error(input)).toStrictEqual({ ...written, check: "V21", severity: "error" });
  });

  it("DG-003 control: another check id in the factory changes only the check", () => {
    expect(findingsFor(checkId("V22")).error(input)).toStrictEqual({ ...written, check: "V22", severity: "error" });
  });

  it("DG-004 warning adds the check id and severity warning to the input", () => {
    expect(factory().warning(input)).toStrictEqual({ ...written, check: "V21", severity: "warning" });
  });

  it("DG-004 control: error in place of warning changes the severity", () => {
    expect(factory().warning(input).severity).toBe("warning");
    expect(factory().error(input).severity).toBe("error");
  });

  it("DG-005 missing adds the check id, severity error and absent true to the input", () => {
    expect(factory().missing(input)).toStrictEqual({ ...written, check: "V21", severity: "error", absent: true });
  });

  it("DG-005 control: error in place of missing leaves absent out", () => {
    expect(factory().missing(input).absent).toBe(true);
    expect("absent" in factory().error(input)).toBe(false);
  });

  it("DG-006 error, warning and missing throw on an empty message", () => {
    for (const method of methods) {
      const made = factory();
      expect(() => made[method]({ ...input, message: "" })).toThrow();
    }
  });

  it("DG-006 control: each method takes a message of one character", () => {
    for (const method of methods) {
      const made = factory();
      expect(made[method]({ ...input, message: "x" }).message).toBe("x");
      expect(() => made[method]({ ...input, message: "" })).toThrow();
    }
  });

  it("DG-007 error, warning and missing throw on an empty fix", () => {
    for (const method of methods) {
      const made = factory();
      expect(() => made[method]({ ...input, fix: "" })).toThrow();
    }
  });

  it("DG-007 control: each method takes a fix of one character", () => {
    for (const method of methods) {
      const made = factory();
      expect(made[method]({ ...input, fix: "x" }).fix).toBe("x");
      expect(() => made[method]({ ...input, fix: "" })).toThrow();
    }
  });

  it("DG-008 error, warning and missing throw on an empty at.file", () => {
    for (const method of methods) {
      const made = factory();
      expect(() => made[method]({ ...input, at: { file: "" } })).toThrow();
    }
  });

  it("DG-008 control: each method takes an at.file of one character", () => {
    for (const method of methods) {
      const made = factory();
      expect(made[method]({ ...input, at: { file: "a" } }).at).toStrictEqual({ file: "a" });
      expect(() => made[method]({ ...input, at: { file: "" } })).toThrow();
    }
  });

  it("DG-037 each method throws on a message of white space only", () => {
    for (const [method, text] of blankCases) {
      const made = factory();
      expect(() => made[method]({ ...input, message: text })).toThrow();
    }
  });

  it("DG-037 control: each method takes white space around one character in message", () => {
    for (const method of methods) {
      const made = factory();
      const padded = (text: string) => made[method]({ ...input, message: text });
      expect(padded(" x ").message).toBe(" x ");
      expect(() => padded("   ")).toThrow();
    }
  });

  it("DG-038 each method throws on a fix of white space only", () => {
    for (const [method, text] of blankCases) {
      const made = factory();
      expect(() => made[method]({ ...input, fix: text })).toThrow();
    }
  });

  it("DG-038 control: each method takes white space around one character in fix", () => {
    for (const method of methods) {
      const made = factory();
      const padded = (text: string) => made[method]({ ...input, fix: text });
      expect(padded(" x ").fix).toBe(" x ");
      expect(() => padded("   ")).toThrow();
    }
  });

  it("DG-039 each method throws on an at.file of white space only", () => {
    for (const [method, text] of blankCases) {
      const made = factory();
      expect(() => made[method]({ ...input, at: { file: text } })).toThrow();
    }
  });

  it("DG-039 control: each method takes white space around one character in at.file", () => {
    for (const method of methods) {
      const made = factory();
      const padded = (text: string) => made[method]({ ...input, at: { file: text } });
      expect(padded(" x ").at.file).toBe(" x ");
      expect(() => padded("   ")).toThrow();
    }
  });

  it("DG-040 findingsFor returns a factory, and the call of a method is what throws", () => {
    for (const method of methods) {
      expect(() => factory()).not.toThrow();
      const made = factory();
      expect(typeof made[method]).toBe("function");
      expect(() => made[method]({ ...input, message: "" })).toThrow();
    }
  });

  it("DG-040 control: after a refused call, the same factory takes a good input", () => {
    for (const method of methods) {
      const made = factory();
      expect(() => made[method]({ ...input, message: "" })).toThrow();
      expect(made[method](input).message).toBe(input.message);
    }
  });

  it("DG-041 error and warning drop the absent, severity and check of the input", () => {
    const carried = findingsFor(checkId("V22")).missing(input);
    expect(factory().error(carried)).toStrictEqual({ ...written, check: "V21", severity: "error" });
    expect(factory().warning(carried)).toStrictEqual({ ...written, check: "V21", severity: "warning" });
    const warned = findingsFor(checkId("V22")).warning(input);
    expect(factory().error(warned)).toStrictEqual({ ...written, check: "V21", severity: "error" });
    expect(factory().missing(warned)).toStrictEqual({ ...written, check: "V21", severity: "error", absent: true });
  });

  it("DG-041 control: missing in place of error keeps absent", () => {
    const carried = factory().missing(input);
    expect("absent" in factory().error(carried)).toBe(false);
    expect(factory().missing(carried).absent).toBe(true);
  });

  it("DG-051 each method leaves the input object as it was", () => {
    for (const method of methods) {
      // A whole finding with absent: true is the input that a factory has something to take off from.
      const given = findingsFor(checkId("V22")).missing(input);
      const before = structuredClone(given);
      factory()[method](given);
      expect(given).toStrictEqual(before);
    }
  });

  it("DG-051 control: the returned finding differs from the input, which stays", () => {
    const given = findingsFor(checkId("V22")).missing(input);
    expect(factory().error(given).check).toBe("V21");
    expect(given.check).toBe("V22");
    expect(given.absent).toBe(true);
  });
});
