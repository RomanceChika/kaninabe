/**
 * Z3 の親(`z3-host.ts`)が持つ、**確定した答えの記憶**。
 *
 * 確定した答え(`sat` とそのモデルの値・`unsat`)だけを、問い全体(文脈・`solver.set` の組・SMT-LIB の本文の並び・モデルを読むか)で引き直す。
 * `unknown`(時間切れを含む)と失敗は覚えない。問いは毎回新しいソルバーで独立に解くので、確定した答えは問いだけで決まる。
 * 覚えるのは持ち主(host = プロセス)の寿命の間で、worker を止めても捨てない。キーは問い全体の SHA-256(本文は抱えない)。
 * モデルの値は覚えるときも返すときも複製する(呼び手が書き換えても、覚えた答えは変わらない)。
 *
 * 同じ問いを何十回も流す呼び手(通し実行)が、worker の割当を使い切って入れ替えを繰り返し、入れ替えのたびに WASM を作り直す
 * (ネイティブの落ち方を観測している。known-gaps)のを増やさないための口である。
 */

import { createHash } from 'node:crypto';
import type { Answer, Question } from './z3-host-types.js';
import type { WorkerResponse } from './z3-protocol.js';

/** 覚える問いの数の上限(超えたら新しい問いは覚えない。長く走る CLI の持ち物を抱え込まない)。 */
const MEMO_LIMIT = 10_000;

/** 記憶の帳簿(問いの数・覚えた答えで済んだ数・ソルバーへ届いた数)。 */
export interface MemoStats {
  readonly asked: number;
  readonly remembered: number;
  readonly solved: number;
}

/** 覚えた答え。 */
type Values = readonly (readonly [string, string])[];

/** 答えの複製(モデルの値の組も作り直す)。 */
function copied(status: string, values: Values | undefined): Answer {
  return values === undefined ? { status } : { status, values: values.map(([name, text]) => [name, text] as const) };
}

/**
 * 問い全体の SHA-256。**欄を名指しで並べない**: 受け取った問いの欄を全部、欄の名前の順に畳む。除くのは型が除いている欄(`deadlineMs`。
 * 番号と再生の閾値は元から問いに無い)だけなので、答えを変えうる欄が問いに増えれば、足した人が何もしなくてもキーに入る(忘れて別の問いを同じ答えで済ませない)。
 */
export function memoKey(question: Omit<Question, 'deadlineMs'>): string {
  const fields = Object.entries(question).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

/** 確定した答えの記憶と、問いの数の帳簿。 */
export class AnswerMemo {
  private readonly answers = new Map<string, Answer>();
  private askedCount = 0;
  private rememberedCount = 0;
  private solvedCount = 0;

  /** 問いが 1 つ来た。 */
  asked(): void {
    this.askedCount += 1;
  }

  /** 問いがソルバーに届いた。 */
  solved(): void {
    this.solvedCount += 1;
  }

  /** 覚えた答えがあれば複製を返す(あれば「覚えた答えで済んだ」と数える)。 */
  lookup(key: string): Answer | undefined {
    const known = this.answers.get(key);
    if (known === undefined) return undefined;
    this.rememberedCount += 1;
    return copied(known.status, known.values);
  }

  /** worker の返事が確定した答え(`sat` / `unsat`)なら覚える。 */
  remember(key: string, reply: Extract<WorkerResponse, { type: 'reply' }>): void {
    if ((reply.status !== 'sat' && reply.status !== 'unsat') || this.answers.size >= MEMO_LIMIT) return;
    this.answers.set(key, copied(reply.status, reply.values));
  }

  stats(): MemoStats {
    return { asked: this.askedCount, remembered: this.rememberedCount, solved: this.solvedCount };
  }
}
