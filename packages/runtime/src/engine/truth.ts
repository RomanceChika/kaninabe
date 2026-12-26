/** The three values of Kleene logic. */
export type Truth = boolean | "unknown";

export const and = (left: Truth, right: Truth): Truth => {
  if (left === false || right === false) return false;
  return left === true && right === true ? true : "unknown";
};

export const or = (left: Truth, right: Truth): Truth => {
  if (left === true || right === true) return true;
  return left === false && right === false ? false : "unknown";
};

export const not = (operand: Truth): Truth => (operand === "unknown" ? "unknown" : !operand);
