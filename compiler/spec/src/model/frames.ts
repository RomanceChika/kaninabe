import type { Origin } from "./types.ts";

/** The key of a mark that nobody outside this file can write. */
declare const unread: unique symbol;
/** A kind of document that no module reads yet. Its mark has no value and a key without a name, so an object that is written out is never one. The unit that reads the kind writes its members. */
interface Unread {
  readonly [unread]: never;
  readonly origin: Origin;
}
export interface ExclusionDecl extends Unread { readonly kind: "exclusion" }
export interface TriggerDecl extends Unread { readonly kind: "trigger" }
export interface NotificationDecl extends Unread { readonly kind: "notification" }
export interface JobDecl extends Unread { readonly kind: "job" }
export interface ConfigDecl extends Unread { readonly kind: "config" }
export interface AuthFlowDecl extends Unread { readonly kind: "auth" }
export interface GuaranteeDecl extends Unread { readonly kind: "guarantee" }
export interface ExternalDecl extends Unread { readonly kind: "external" }
export interface SurfaceDecl extends Unread { readonly kind: "surface" }
export interface Usecase extends Unread { readonly kind: "usecase" }
export interface UxPrinciples extends Unread { readonly kind: "ux_principles" }
export interface DesignTokens extends Unread { readonly kind: "design_tokens" }
