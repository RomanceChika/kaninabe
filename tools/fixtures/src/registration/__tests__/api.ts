// The registration signatures of the book (arch/v3/interfaces.md sections 3, 20, 21.1) on a toy map of three keys.
// The declarations below are compared with the book by `bookCompared` in registration.ts.
export interface Slices { 'a.num': number; 'b.str': string | number; 'c.flags': readonly boolean[] }
export type SliceKey = keyof Slices & string;
export interface PlanSlices { 'a.num': number; 'b.str': string | number }
export type PlanKey = keyof PlanSlices & string;
export type TupleOnly<N extends readonly unknown[]> = number extends N['length'] ? never : unknown;
export type Basis = 'front' | 'lowering' | 'spec' | 'evidence' | 'migration';
export interface Finding { check: string; reason: string }
export interface SolverQuery { id: string }
export interface SolverAnswers { answered: string[] }
export interface Artifact { path: string; text: string }
export interface PlacementLayout { root: string }
export interface HandPoint { path: string }
export interface Scope { implemented: string[] }
export type SliceOutcome<T> = { state: 'ready'; value: T } | { state: 'blocked'; by: 'depends'; on?: SliceKey };

export interface Check<N extends readonly SliceKey[]> {
  id: string;
  needs: N;
  queries?(inputs: Readonly<Pick<Slices, N[number]>>): SolverQuery[];
  run(inputs: Readonly<Pick<Slices, N[number]>>, answers: SolverAnswers): Finding[];
}
export interface RegisteredCheck {
  id: string; needs: readonly SliceKey[];
  queries(inputs: Partial<Slices>): SolverQuery[];
  run(inputs: Partial<Slices>, answers: SolverAnswers): Finding[];
}
export function defineCheck<const N extends readonly SliceKey[]>(check: Check<N> & TupleOnly<N>): RegisteredCheck {
  return { id: check.id, needs: check.needs, queries: check.queries ?? (() => []), run: check.run };
}

export interface EmitterRow<N extends readonly PlanKey[]> {
  id: string; needs: N;
  emit(inputs: Readonly<Pick<PlanSlices, N[number]>>): Artifact[];
}
export interface RegisteredEmitter { id: string; needs: readonly PlanKey[]; emit(inputs: Partial<PlanSlices>): Artifact[] }
export function defineEmitter<const N extends readonly PlanKey[]>(row: EmitterRow<N> & TupleOnly<N>): RegisteredEmitter {
  return { id: row.id, needs: row.needs, emit: row.emit };
}

export interface HandPointRow<N extends readonly PlanKey[]> { ep: string; needs: N; points(inputs: Readonly<Pick<PlanSlices, N[number]>>, layout: PlacementLayout): HandPoint[] }
export interface RegisteredHandPoint { ep: string; needs: readonly PlanKey[]; points(inputs: Partial<PlanSlices>, layout: PlacementLayout): HandPoint[] }
export function defineHandPoint<const N extends readonly PlanKey[]>(row: HandPointRow<N> & TupleOnly<N>): RegisteredHandPoint {
  return { ep: row.ep, needs: row.needs, points: row.points };
}

export interface SliceRow<K extends SliceKey, N extends readonly SliceKey[]> {
  key: K; needs: N; basis: Basis;
  compute(inputs: Pick<Slices, N[number]>): SliceOutcome<Slices[K]>;
  restrict?(value: Slices[K], scope: Scope): Slices[K];
}
export interface ProvidedSlice<K extends SliceKey> { key: K; needs: readonly SliceKey[]; basis: Basis; compute(inputs: Partial<Slices>): SliceOutcome<Slices[K]>; restrict?(value: Slices[K], scope: Scope): Slices[K] }
export function defineSlice<K extends SliceKey, const N extends readonly SliceKey[]>(row: SliceRow<K, N> & TupleOnly<N>): ProvidedSlice<K> {
  return { key: row.key, needs: row.needs, basis: row.basis, compute: row.compute, ...(row.restrict === undefined ? {} : { restrict: row.restrict }) };
}
export type SliceProviders = { [K in SliceKey]: ProvidedSlice<K> };
export interface Registry { slices: SliceProviders; checks: RegisteredCheck[]; emitters: RegisteredEmitter[]; handPoints: RegisteredHandPoint[] }
