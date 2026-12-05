/**
 * 同期の外部書き込み(`invocation: user_sync`。ADR-0025)のアダプタの形を、TypeScript の構文木で読む。
 *
 * X1(2 つの IF の実装・`find` の 3 値・`revoke`)と X6(`issue` の戻りが `rejected` / `unknown` の型・予約の行の id の受け渡し)が共有する。
 * **構文木で読むので、コメントや文字列の中の字面は接地に数えない**。型の別名は解決しない(`kind` のリテラルの和を戻りの型注釈にインラインで書く)。
 * 判定は持たない。純粋関数であり throw しない。
 */

import ts from 'typescript';

/** アダプタの中のメソッド 1 本の、戻りの型注釈から読み取れる形。 */
export interface AdapterMethod {
  /** 戻りの型注釈に現れる `kind: '…'` のリテラルの集合(型注釈が無い・読めないときは空)。 */
  readonly kinds: ReadonlySet<string>;
  /** 仮引数の名前(分割代入など名前を持たないものは含まない)。 */
  readonly params: readonly string[];
}

/** アダプタのソースの読み取り結果。 */
export interface AdapterShape {
  /** 名前で引いたメソッド(クラスのメソッド・オブジェクトのメソッド・関数を持つプロパティ。同名が複数あれば最初)。 */
  readonly methods: ReadonlyMap<string, AdapterMethod>;
  /** コードに現れる識別子の集合(コメント・文字列は含まない)。 */
  readonly identifiers: ReadonlySet<string>;
}

/** 型ノードの中の `kind: '…'` のリテラルを集める。 */
function collectKinds(type: ts.TypeNode | undefined, into: Set<string>): void {
  if (type === undefined) return;
  const visit = (node: ts.Node): void => {
    if (ts.isPropertySignature(node) && node.type !== undefined && node.name.getText() === 'kind') {
      const literal = ts.isLiteralTypeNode(node.type) ? node.type.literal : null;
      if (literal !== null && ts.isStringLiteral(literal)) into.add(literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(type);
}

/** メソッドの名前(読めなければ null)。 */
function nameOf(name: ts.PropertyName | undefined): string | null {
  if (name === undefined) return null;
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;
}

/**
 * アダプタのソースを構文木で読む。
 *
 * @param text アダプタの TypeScript のソース(コメント・文字列を潰していない生の文)
 * @returns メソッドの戻りの型注釈の形と、コードに現れる識別子
 */
export function readAdapterShape(text: string): AdapterShape {
  const source = ts.createSourceFile('adapter.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const methods = new Map<string, AdapterMethod>();
  const identifiers = new Set<string>();
  const addMethod = (name: string | null, type: ts.TypeNode | undefined, parameters: ts.NodeArray<ts.ParameterDeclaration>): void => {
    if (name === null || methods.has(name)) return;
    const kinds = new Set<string>();
    collectKinds(type, kinds);
    const params = parameters.flatMap((parameter) => (ts.isIdentifier(parameter.name) ? [parameter.name.text] : []));
    methods.set(name, { kinds, params });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) identifiers.add(node.text);
    if (ts.isMethodDeclaration(node) || ts.isMethodSignature(node)) addMethod(nameOf(node.name), node.type, node.parameters);
    if (ts.isPropertyDeclaration(node) || ts.isPropertyAssignment(node)) {
      const value = node.initializer;
      if (value !== undefined && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))) addMethod(nameOf(node.name), value.type, value.parameters);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { methods, identifiers };
}

/** `issue` の戻りに要る 2 つの失敗の種類(外部が作らなかったと確かに返した / それ以外すべて)。 */
export const ISSUE_FAILURE_KINDS = ['rejected', 'unknown'] as const;

/** `find` の戻りに要る 3 つの値。 */
export const FIND_KINDS = ['found', 'absent', 'indeterminate'] as const;

/** 予約の行の id を運ぶ識別子(アダプタが冪等キーまたは目印として外部に渡す)。 */
export const RESERVATION_ID_SYMBOL = 'reservationId';

/** 戻りの型注釈に足りない `kind` の並び。 */
export function missingKinds(method: AdapterMethod, required: readonly string[]): readonly string[] {
  return required.filter((kind) => !method.kinds.has(kind));
}
