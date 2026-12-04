/**
 * **本文が手書きの作成 RPC** が、同じ鍵で入力の違う再送を断っているかを見る純粋関数(rpc-parity が使う。点検 20 回目 B20-1 の残り)。
 *
 * 生成の作成 RPC は再送の枝を生成器の 1 か所(legacy/spec-tools/lib/sql/rpc-resend.ts)から出すので、本文の丸ごと一致で
 * 足りる。手書きの本文(テンプレートの複製などで定型に乗らない作成の RPC)はそこを通らないので、
 * 期待(`rpc-expectations.ts` の `resendInput`。表が `resend.returns_existing: true` を宣言した作成の操作の RPC にだけ付く)
 * から次の 2 つを見る。
 *
 *   1. 拒否の語(`resend_input_mismatch`)のリテラルが本文にある
 *   2. 作成の入力から入る列のそれぞれについて、既存の行との比べ `.{列} is distinct from` が本文にある
 *      (1 列でも比べ忘れると、その列だけ違う再送に 1 回目の行を「書けた」として返す)
 *   3. 再送の印 `set_config('{設定}', p_id::text, true)` が本文にある(点検 22 回目 A22-1)
 *   4. 1 回目の行が消された後の押し直しを断る拒否の語(`resend_target_deleted`)のリテラルが本文にある(点検 23 回目 O23-2)
 *
 * 本文は `readableBody` で注釈を落として読む(注釈の中の字面で通さない)。
 */

import 'server-only';
import { hasLiteral, readableBody } from './rpc-body-writes';

/** 手書きの作成 RPC の再送の入力の比べの期待(生成物 `RpcExpectation['resendInput']` と同じ形)。 */
export interface ResendInputExpectation {
  readonly word: string;
  readonly compared: readonly string[];
  /** 再送で既存の行を返すときに立てる印の設定の名前(点検 22 回目 A22-1)。 */
  readonly signal: string;
  /** 1 回目の行が消された後の同じ鍵の押し直しを断る拒否の語(点検 23 回目 O23-2)。 */
  readonly deleted: string;
}

/**
 * 期待と本文の食い違いを列挙する。
 *
 * @param name 関数名(文言に使う)
 * @param expected 期待
 * @param body 関数本体(ドル引用符の内側)
 * @returns 食い違い(無ければ空配列)
 */
export function resendInputProblems(name: string, expected: ResendInputExpectation, body: string): string[] {
  const readable = readableBody(body);
  const problems: string[] = [];
  if (!hasLiteral(readable, expected.word)) {
    problems.push(
      `[不足] ${name}: 同じ鍵で入力の違う再送を断る拒否の語 '${expected.word}' が本文にありません` +
        '(手書きの作成 RPC も、再送で既存の行を返す前に入力を比べ、違えば UC412 で断る。生成の作成 RPC と同じ振る舞い)',
    );
  }
  const missing = expected.compared.filter((column) => !new RegExp(`\\.\\s*${column}\\s+is\\s+distinct\\s+from\\b`).test(readable.bare));
  if (missing.length > 0) {
    problems.push(
      `[不足] ${name}: 再送の入力の比べに列 ${missing.join(' / ')} がありません` +
        '(既存の行の {列} is distinct from 今回の入力、を作成の入力から入る列の全部について書く)',
    );
  }
  // 3. 再送で既存の行を返すとき、同じ txn の呼び手(保存点の複合 RPC)へ「再送だった」の印を立てる(点検 22 回目 A22-1)。
  //    印が無いと、1 回目のコミット前に届いた同じ鍵の押し直しが、複合 RPC の中で子の手順をもう 1 組作る。
  const signal = new RegExp(`\\bset_config\\s*\\(\\s*'${expected.signal.replace(/\./gu, '\\.')}'\\s*,\\s*p_id\\s*::\\s*text\\s*,\\s*true\\s*\\)`, 'iu');
  if (!signal.test(readable.code)) {
    problems.push(
      `[不足] ${name}: 再送で既存の行を返すときの印 set_config('${expected.signal}', p_id::text, true) が本文にありません` +
        '(保存点の複合 RPC がこの印で再送を知り、以降の手順を実行しない。生成の作成 RPC と同じ 1 文を再送の枝に置く)',
    );
  }
  // 4. 1 回目の行が消された後の同じ鍵の押し直しは作り直さずに断る(点検 23 回目 O23-2)。語が無いと、消した人の判断が黙って覆り、
  //    保存点では子の手順を実行しないまま「書けた」と返す。
  if (!hasLiteral(readable, expected.deleted)) {
    problems.push(
      `[不足] ${name}: 1 回目の行が消された後の同じ鍵の押し直しを断る拒否の語 '${expected.deleted}' が本文にありません` +
        '(行を入れた後に、監査ログに同じ鍵の作成が既にあれば作り直さずに UC412 で断る。生成の作成 RPC と同じ振る舞い)',
    );
  }
  return problems;
}
