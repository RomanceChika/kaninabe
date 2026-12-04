import { releaseDbLock, type DbLock } from './db-lock.mjs';

/**
 * 多重起動ガードのロックを**いま持っているもの**の置き場。`db reset` で接続が切れるとロックは外れるので、持ち直す途中は null になる
 * (外れたロックを、持っているつもりで触らないため)。
 */
export interface LockSlot {
  current: DbLock | null;
}

/**
 * ロックを取ったあとの準備(`body`)を、**例外で終わったら自分のロックを返してから元の例外を投げ直す**形で包む。
 *
 * 包まないと、準備が途中で落ちたとき(reset・取り直し後の Kong の再起動・待ち合わせ・migration のどれでも)後始末を返せず、プロセスが
 * 生きている間ロックを持ったままになる。返すのは**いま持っているロックだけ**(取り直しに失敗して持っていなければ何も触らない)で、
 * 返すのに失敗しても元の例外を隠さない。
 *
 * @param args - 取ったロックと準備
 * @param args.lock - 取ったロック
 * @param args.body - 準備(ロックの置き場を受け取る。持ち直すときは `current` を差し替える)
 * @param args.release - ロックを返す実装(既定は実物)
 * @returns 全テスト終了後に走る後始末(いま持っているロックを返す)
 */
export async function runLocked(args: {
  readonly lock: DbLock;
  readonly body: (slot: LockSlot) => Promise<void>;
  readonly release?: (lock: DbLock, unlock: boolean) => Promise<void>;
}): Promise<() => Promise<void>> {
  const release = args.release ?? releaseDbLock;
  const slot: LockSlot = { current: args.lock };
  const giveBack = async (): Promise<void> => {
    const held = slot.current;
    slot.current = null;
    if (held !== null) await release(held, true);
  };
  try {
    await args.body(slot);
  } catch (error) {
    try {
      await giveBack();
    } catch {
      // 返すのに失敗しても、元の例外を隠さない。
    }
    throw error;
  }
  return giveBack;
}

/**
 * 置き場のロックを持ち直す(外れた古いロックを返してから取り直す。取れなければ置き場は空のまま例外が出る)。
 *
 * @param slot - ロックの置き場
 * @param acquire - 取る実装
 * @param release - 返す実装(既定は実物)
 */
export async function retake(slot: LockSlot, acquire: () => Promise<DbLock>, release: (lock: DbLock, unlock: boolean) => Promise<void> = releaseDbLock): Promise<void> {
  const old = slot.current;
  slot.current = null;
  if (old !== null) await release(old, true);
  slot.current = await acquire();
}

/**
 * 置き場のロックを取り出す(空なら、持っていないのに進もうとしたということなので例外)。
 *
 * @param slot - ロックの置き場
 * @returns いま持っているロック
 */
export function held(slot: LockSlot): DbLock {
  if (slot.current === null) throw new Error('多重起動ガードのロックを持っていません(取り直しに失敗したあとは進めません)');
  return slot.current;
}
