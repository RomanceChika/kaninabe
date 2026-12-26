// What the types of `@kaninabe/spec/syntax` refuse. The line after each `control` marker must fail; the line after each `twin` marker is the nearest one that compiles.
import { s, type Infer } from "@kaninabe/spec/syntax";

const text = s.text("a text");

// control unsaid-omission
// @ts-expect-error: the omission must be said
export const unsaid = (): unknown => s.opt(text);
// twin unsaid-omission
export const said = (): unknown => s.opt(text, "neutral");

// control loose-omission
// @ts-expect-error: there is no `loose`
export const loose = (): unknown => s.opt(text, "loose");
// twin loose-omission
export const strict = (): unknown => s.opt(text, "strict");

const EVENT = s.object({ guard: text, note: s.opt(text, "neutral") });
declare const event: Infer<typeof EVENT>;

// control optional-value
// @ts-expect-error: `note` may be left out
export const note: string = event.note;
// twin optional-value
export const guard: string = event.guard;
