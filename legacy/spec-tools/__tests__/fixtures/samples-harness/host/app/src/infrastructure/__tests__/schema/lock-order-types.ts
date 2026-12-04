/**
 * 掴む順の走査が読んだ並びの**型**(`lock-order.ts` が作り、`lock-order-judge.ts` が裁く。D25s-1 で `lock-order.ts` から分けた)。
 */

import 'server-only';
import type { Strength } from './lock-order-forms';
import type { Conjunct } from './lock-order-values';

/** 写し元を先に掴む要求 1 つ(写しのトリガが発火した位置)。 */
export interface CopyNeed {
  readonly via: string;
  readonly fromTable: string;
  /** 写し元の行の等式(全部の and)。言えなければ null。 */
  readonly needs: readonly string[] | null;
}

/** 触った表 1 つ(advisory lock は鍵の接頭辞を表の欄に持つ)。 */
export interface Touch {
  readonly kind: 'row' | 'advisory';
  readonly table: string;
  readonly strength: Strength;
  /** 最初の書き込みより前(= 「全部掴んでから最初の書き込みをする」の段)か。 */
  readonly preAcquired: boolean;
  /** トリガ・外部キーの連鎖の中で掴んだなら、その道(本文の直の掴みは空)。 */
  readonly via: string;
  /** 掴む文(`for update` / `for share`)が掴んだ行の集合(条件の連言。言い切れない・書き込みの文なら null)。 */
  readonly cover: readonly Conjunct[] | null;
  /** 掴む文が `order by {別名}.id` の昇順で掴むか(点検 20 回目 A20-3)。 */
  readonly ordered: boolean;
  /** 1 行だけを掴むか(id か一意の索引の全部の列を 1 つの値で名指す)。 */
  readonly single: boolean;
  /** 掴まれた行を待つか(`skip locked` / `nowait` と、それが掴んだ行だけを書く書き込みは待たない)。 */
  readonly waits: boolean;
  /** 掴んだ行が満たす等式(`{列}={値}` の全部の and。値は呼び出しの言葉に揃えたもの)。空なら行を言えない。 */
  readonly needs: readonly string[];
  /**
   * 掴んだ文の字面(注釈を落として小文字にし、空白を 1 つに畳んだもの。外部キーの連鎖と advisory lock には無い)。軸 7 の表の単位の
   * 覆いを、関数と表でなく受け入れた文そのもので名指すため(点検 22 回目 A22-3。指紋は `lock-order-judge.ts` の `coverKey`)。
   */
  readonly statement?: string;
  /**
   * 本文の中の文の番号(`;` で割った位置)。畳んだ先掴みの文を枝ごとに開いた分は同じ番号を持つ(1 つの文が掴む行。軸 8 の「同じ表を
   * 2 文以上で掴む」の数えで、開いた枝どうしを別の文と数えない。点検 fix26 6 回目 D26f-2)。
   */
  readonly origin?: number;
}

/** 本文 1 つを読んだ結果。 */
export interface LockReading {
  readonly touches: readonly Touch[];
  /** 個人列を写すトリガが要る、写し元の先掴み(点検 19 回目 A19-3)。 */
  readonly copyNeeds: readonly CopyNeed[];
  /** 読めなかったもの(1 つでもあれば赤)。 */
  readonly unreadable: readonly string[];
  /** まだ無い行を名指す引数で呼んだので数えなかった掴み(`lock-order-calls.ts`。閉じた表で照らす。D26h-6)。 */
  readonly freshSkips?: readonly string[];
  /** 取引の最初の呼び出し(呼び手がその前に何も掴まず書いていない)の中で、先掴みの段として読んだ掴み(閉じた表で照らす。D26h-6)。 */
  readonly calleePrelocks?: readonly string[];
}
