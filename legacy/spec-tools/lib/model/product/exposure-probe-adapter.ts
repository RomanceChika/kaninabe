/**
 * 公開面の問い合わせ(`check:exposure`)の**後段が持つ部分の契約**。
 *
 * 本番のデータ API に何を送り、返事をどう読むか(要求の形・鍵の種類・返事の綴り)はプラットフォームの綴りなので後段が持ち
 * (`lib/targets/<後段>/exposure/`)、コアの判定(`lib/gates/exposure-probe.ts`)はこの型だけを読む。値を選ぶのは組み立ての根(`cli/check-exposure.ts`)だけである。
 * **読めない返事は `unrecognised` にする**(確かめられない。`ok` / `found` に倒さない)。理由の文面は鍵や本文を含まない固定の語だけにする。
 */

/** 送る要求 1 本(鍵は後段が自分の綴りの見出しに載せる。コアは鍵の置き場所を知らない)。 */
export interface ProbeRequest {
  readonly method: 'GET' | 'POST';
  /** URL の根からの相対(先頭は `/`)。 */
  readonly path: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

/** 返事(状態と本文の文字列。本文は長さを切って渡す)。 */
export interface ProbeAnswer {
  readonly status: number;
  readonly text: string;
}

/** 出ているスキーマの一覧を読んだ結果。 */
export type SchemasRead =
  | { readonly kind: 'schemas'; readonly schemas: readonly string[]; readonly detail: string }
  | { readonly kind: 'unrecognised'; readonly reason: string };

/** スキーマを名指しで尋ねた返事を読んだ結果(外へ出ていない / 出ている)。 */
export type DirectRead =
  | { readonly kind: 'not-exposed'; readonly detail: string }
  | { readonly kind: 'exposed'; readonly detail: string }
  | { readonly kind: 'unrecognised'; readonly reason: string };

/** 表のデータを別の API で出す口(GraphQL)の返事を読んだ結果。 */
export type GraphqlRead =
  | { readonly kind: 'served'; readonly detail: string }
  | { readonly kind: 'not-served'; readonly detail: string }
  | { readonly kind: 'unrecognised'; readonly reason: string };

/** 鍵の確かめ(公開の鍵だけを受ける。理由は鍵そのものも中身も含まない)。 */
export type KeyCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** 後段が持つ、問い合わせの部分(要求の形と返事の読み方)。 */
export interface ExposureProbeAdapter {
  /** 鍵が公開の鍵か(要求を 1 本も送る前に確かめる)。 */
  readonly checkKey: (key: string) => KeyCheck;
  /** 出ているスキーマの一覧を引き出す要求(存在しないスキーマを名指す)。 */
  readonly listSchemasRequest: (key: string) => ProbeRequest;
  readonly readSchemas: (answer: ProbeAnswer) => SchemasRead;
  /** 名指しで尋ねる、外へ出ていてはならないスキーマの名前(宣言した集合に無いものだけが問い合わせの対象になる)。 */
  readonly directSchemas: readonly string[];
  readonly directSchemaRequest: (schema: string, key: string) => ProbeRequest;
  readonly readDirect: (answer: ProbeAnswer) => DirectRead;
  readonly graphqlRequest: (key: string) => ProbeRequest;
  readonly readGraphql: (answer: ProbeAnswer) => GraphqlRead;
}
