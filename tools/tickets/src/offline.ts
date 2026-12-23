import type { Issues } from "./ports.ts";

/** The issues of a run that was given no way to read or send them: none are there, and nothing can be sent. */
export const offline: Issues = {
  list: () => Promise.resolve({ status: "ok", issues: [] }),
  create: () => Promise.resolve("failed"),
  update: () => Promise.resolve("failed"),
};
