/**
 * A toy of two roles and one operation: a front stage that resolves the role a request names, and a judgement that
 * allows the operation while the actor stays within the limit of that role. It exists only to give the fixed cases a subject.
 */

export interface Role {
  readonly id: string;
  readonly limit: number;
}

export interface Spec {
  readonly operation: string;
  readonly roles: readonly [Role, Role];
}

/** What the actor holds already. */
export interface World {
  readonly held: number;
}

export interface Request {
  readonly role: string;
  readonly count: number;
}

export interface Decision {
  readonly operation: string;
  readonly result: "allow" | "deny";
  readonly reason: "within-limit" | "over-limit";
  readonly remaining: number;
}

/** The only way the cases call a subject. */
export interface Port {
  decide(spec: Spec, world: World, request: Request): Decision;
}

/** The front stage: the role a reference names. */
export type Resolve = (spec: Spec, ref: string) => Role;

export const resolveRole: Resolve = (spec, ref) => {
  const role = spec.roles.find((candidate) => candidate.id === ref);
  if (role === undefined) throw new Error(`no role named ${ref}`);
  return role;
};

/** The planted error: a reference to a role resolves to the other role. */
export const resolveOtherRole: Resolve = (spec, ref) => {
  const role = spec.roles.find((candidate) => candidate.id !== ref);
  if (role === undefined) throw new Error(`no role other than ${ref}`);
  return role;
};

export const makeToy = (resolve: Resolve): Port => ({
  decide: (spec, world, request) => {
    const role = resolve(spec, request.role);
    const total = world.held + request.count;
    return total <= role.limit
      ? { operation: spec.operation, result: "allow", reason: "within-limit", remaining: role.limit - total }
      : { operation: spec.operation, result: "deny", reason: "over-limit", remaining: role.limit - world.held };
  },
});
