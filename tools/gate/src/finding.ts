/** One thing a gate refuses: the rule, the path it names (`(pr)` when it is about the PR as a whole) and a sentence. */
export interface Finding {
  readonly rule: string;
  readonly path: string;
  readonly message: string;
}

export const PR = "(pr)";

export const finding = (rule: string, path: string, message: string): Finding => ({ rule, path, message });
