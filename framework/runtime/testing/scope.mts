/**
 * 持ち主を 1 つずつ回す手書きのテストが、実装の範囲を読むための助け(`walkInScope`)。
 *
 * 範囲の表(生成物 `implemented-scope.ts`)は、持ち主の全種類について id → 範囲の中か(`owners`)を持つ。回す手書きのテスト
 * (画面の関門の静的走査・読み取りの突合など)は、範囲を `product.md` から読み直さず、この助けを通して表から読む。
 * **黙って回さない(0 件の合格にしない)ことが、この助けの目的である**: 次のどれも、空の一覧を返さず投げる。
 *
 *   1. 回す id の集合が、表の `owners[kind]` の id の集合と食い違う(古い表・手で作った一覧・別の出どころの表)。両側の id を名指す。
 *   2. 回す id が空(回す持ち主が 1 つも無いテストは合格ではない)
 *   3. 製品が範囲(`implemented`)を宣言していない(`declared: false`)のに、回す種類に偽の値がある(宣言が無ければ全部が真なので、起きれば表が壊れている)
 *
 * 範囲の中の持ち主が実装を持つかは、**この助けの返した `inScope` の全部について、テスト自身が確かめる**。
 * 実装のファイルが在るかで絞ってはならない(絞ると、実装の無い範囲の中の持ち主が黙って通る)。
 *
 * 表の型は構造だけを要求する(生成物の型を import しない。生成物は製品の木にあり、この助けは製品なしで型検査が通る)。
 */

/** 持ち主の種類(仕組み側の `ScopeOwnerKind` と同じ 8 つ)。 */
export type WalkOwnerKind = 'action' | 'query' | 'screen' | 'table' | 'usecase' | 'scan' | 'invariant' | 'catalog';

/** 範囲の表のうち、この助けが読む部分(生成物 `implementedScope` がこれを満たす)。 */
export interface ScopeTableLike {
  /** `product.md` に `implemented` のキーがあるか。 */
  readonly declared: boolean;
  /** 持ち主の全種類ごとの id → 範囲の中か。 */
  readonly owners: Readonly<Record<WalkOwnerKind, Readonly<Record<string, boolean>>>>;
}

/** 回した結果: 範囲の中の id と、範囲の外の id(どちらも `walked` の順。足すと `walked` の全部になる)。 */
export interface WalkedOwners {
  readonly inScope: readonly string[];
  readonly outOfScope: readonly string[];
}

/** 配列を `, ` でつないで名指す(空なら `なし`)。 */
function named(ids: readonly string[]): string {
  return ids.length === 0 ? 'なし' : ids.join(', ');
}

/**
 * 回すつもりの id を、範囲の表で範囲の中と外に分ける。食い違い・空・範囲の宣言なしの空は投げる。
 *
 * @param scope 範囲の表(生成物 `implementedScope`)
 * @param kind 回す持ち主の種類
 * @param walked テストが回すつもりの id(例: 生成物の画面の表のキー)
 * @returns 範囲の中と外の id
 */
export function walkInScope(scope: ScopeTableLike, kind: WalkOwnerKind, walked: readonly string[]): WalkedOwners {
  const table = (scope as { readonly owners?: Readonly<Partial<Record<WalkOwnerKind, Readonly<Record<string, boolean>>>>> }).owners?.[kind];
  if (table === undefined) {
    throw new Error(`範囲の表に \`owners.${kind}\` がありません。表が古いか、手で作られています(\`generate\` で書き直してください)。`);
  }
  if (walked.length === 0) {
    throw new Error(`このテストは ${kind} の持ち主を 1 つも回しません(回す id が空)。0 件の合格にはしません。回す一覧の出どころを見直してください。`);
  }
  const duplicated = walked.filter((id, index) => walked.indexOf(id) !== index);
  if (duplicated.length > 0) {
    throw new Error(`回す id に重複があります(${named([...new Set(duplicated)])})。持ち主は 1 つにつき 1 回だけ数えます。`);
  }
  const inTable = Object.keys(table);
  const onlyWalked = walked.filter((id) => !Object.hasOwn(table, id));
  const onlyTable = inTable.filter((id) => !walked.includes(id));
  if (onlyWalked.length > 0 || onlyTable.length > 0) {
    throw new Error(
      `回す ${kind} の id が範囲の表の \`owners.${kind}\` と食い違います。回す側にだけ: ${named(onlyWalked)} / 表にだけ: ${named(onlyTable)}。` +
        '表が古いか、回す一覧が別の出どころです(表は `generate` で書き直し、回す一覧は表と同じ出どころから取ります)。',
    );
  }
  const inScope = walked.filter((id) => table[id] === true);
  const outOfScope = walked.filter((id) => table[id] !== true);
  if (!scope.declared && outOfScope.length > 0) {
    throw new Error(`\`implemented\` が宣言されていないのに、範囲の外の ${kind} があります(${named(outOfScope)})。宣言が無ければ全部が範囲の中のはずです(表が壊れています)。`);
  }
  return { inScope, outOfScope };
}
