import 'server-only';
import type { EqRpcSource, HarnessPorts } from '@kaninabe/runtime/testing/harness/ports';
import { SESSION_FIELDS } from '@/domain/generated/session-profile';
import { createServiceRoleClient } from '../supabase/client';
import { writeSessionProfile } from '../supabase/session';
import { connectPg, createRlsClient, resetDatabase, seedAuthUser, signIn, withPg } from './seed';

/**
 * ハーネスに渡す**口の実装**(ADR-0013 の裏返し。設計メモ `runtime-package.md` §3-1)。
 *
 * 一致の証明と RLS のハーネス本体は `@kaninabe/runtime/testing/**` に住み、実 DB とセッションに触る手を
 * ここから受け取る。**この 1 ファイルだけが両側を知っている** —— パッケージは製品の接続層の型を
 * 1 つも知らず(だから `as unknown as` はここに集まる)、製品はハーネスの中身を知らない。
 *
 * `createServiceRoleClient()` を毎回呼ぶのは、シードの関数が今までそうしていたのと同じ形である
 * (クライアントは薄い持ち物であり、接続を開くのは pg 側だけである)。
 */
export const HARNESS_PORTS: HarnessPorts = {
  sessionFields: SESSION_FIELDS,
  resetDatabase: async () => {
    await resetDatabase(createServiceRoleClient());
  },
  seedAuthUser: () => seedAuthUser(createServiceRoleClient()),
  signIn: (user) => signIn(user),
  writeSessionProfile: async (userId) => {
    await writeSessionProfile(createServiceRoleClient(), userId);
  },
  readSessionProfile: async (userId) => {
    const fetched = await createServiceRoleClient().auth.admin.getUserById(userId);
    const metadata = fetched.data.user?.app_metadata as
      | { readonly profile?: Readonly<Record<string, unknown>> }
      | undefined;
    return metadata?.profile;
  },
  withPg: (run) => withPg(run),
  connectPg: () => connectPg(),
  // 読み取り用クライアントは**構造として既に適合している**(`from(...).select(...)` の 2 手だけを
  // 宣言しているので、キャストが要らない)。RPC の口だけは関数名を実行時に決める形なので、
  // 製品の側で 1 か所だけ `as unknown as` を引き受ける。
  createRlsClient: (accessToken) => createRlsClient(accessToken),
  rpcSource: () => createServiceRoleClient() as unknown as EqRpcSource,
};
