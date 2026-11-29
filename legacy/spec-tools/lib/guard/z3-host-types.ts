/**
 * Z3 の親(`z3-host.ts`)の口の型(worker の最小の形・問いと答え・組み立ての指定)。実装を持たない型だけなので、`z3-host.ts` と `z3-memo.ts` が
 * 互いを読まずに共有できる(`z3-host.ts` が再エクスポートするので、利用側の import 先は変わらない)。
 */

import type { CheckReply, CheckRequest, WorkerRequest, WorkerResponse } from './z3-protocol.js';

/** worker の必要な口だけ(`worker_threads` の `Worker` がそのまま満たす)。 */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  on(event: 'message', listener: (message: WorkerResponse) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'exit', listener: (code: number) => void): unknown;
  terminate(): Promise<number>;
  ref(): void;
  unref(): void;
}

/** 親が worker に頼む 1 問(番号と、再生の閾値は親が付ける)。 */
export type Question = Omit<CheckRequest, 'type' | 'id' | 'recycleAboveBytes'> & {
  /** host の期限(ミリ秒)。超えたら worker を止めてセッションを死亡にする。 */
  readonly deadlineMs: number;
};

/** 1 問の答え(Z3 の答えそのまま)。 */
export type Answer = Pick<CheckReply, 'status' | 'values'>;

/** 親の組み立て。 */
export interface HostOptions {
  /** worker を新しく起動する。 */
  readonly spawn: () => WorkerLike;
  /** Z3 の割当の見積りがこの値(バイト)を超えたら、問いの間で worker を入れ替える。 */
  readonly recycleAboveBytes: number;
  /** 入れ替え・停止を開発時に気づけるよう残す行の出し先。 */
  readonly log: (line: string) => void;
  /**
   * worker が「問いを始めた」と知らせるまでの待ち(ミリ秒。既定 `START_DEADLINE_MS`)。超えたら worker が死んでいるとみて
   * 死亡にする。問いの期限(`deadlineMs`)は、この知らせを受けてから数える。
   */
  readonly startDeadlineMs?: number;
  /** 止めた worker の `terminate()` が返るまでの待ち(ミリ秒。既定 `TERMINATE_DEADLINE_MS`)。超えたら失敗として残す。 */
  readonly terminateDeadlineMs?: number;
  /** 確定した答えを覚えて、同じ問いを 2 度ソルバーに渡さない(既定は無し。中身は `z3-memo.ts`)。 */
  readonly memo?: boolean;
}

/** host の統計(問いの数・覚えた答えで済んだ数・ソルバーへ届いた数・worker を入れ替えた数)。 */
export interface HostStats {
  readonly asked: number;
  readonly remembered: number;
  readonly solved: number;
  /** 静止点または abort で worker を入れ替えた回数(死亡は数えない)。入れ替えの後にネイティブの落ち方を観測している(known-gaps)。 */
  readonly replaced: number;
}
