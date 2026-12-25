import type { Rule } from "eslint";

/** The shape that every rule of the package reports with: one message id, whose text is the data. */
export const REPORTING: Pick<Rule.RuleMetaData, "messages"> = { messages: { problem: "{{text}}" } };

export const problem = (text: string): { messageId: "problem"; data: { text: string } } => ({ messageId: "problem", data: { text } });
