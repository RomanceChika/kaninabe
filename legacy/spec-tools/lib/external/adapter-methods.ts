/**
 * 同期の外部書き込み(`invocation: user_sync`。ADR-0025)のアダプタの形を、TypeScript の構文木で読む。
 *
 * X1(2 つの IF の実装・`find` の 3 値・`revoke`)と X6(`issue` の戻りが `rejected` / `unknown` の型・予約の行の id の受け渡し)が共有する。
 * 読み方の約束(external-spec-writing.md の X1 / X6):
 *   - **実装の単位**: 宣言した port が実装として数えられるのは、**export した 1 つの単位**を通したときだけである。単位とは、その port を
 *     `implements` に書く**export した**クラス、または戻りの型注釈がその port の名前を含む export したファクトリ関数
 *     (`export function` / `export const f = () =>` / 宣言してあとから `export { create }` する形)である。export しないクラスは
 *     `implements` を書いても単位ではない(外から使われない死んだクラス)。メソッドはその単位の本体から読み、別の単位と合算しない。
 *   - **曖昧は数えない**: 同じ port を実装する export した単位が 2 つ以上ある、または単位のファクトリの `return` がオブジェクトリテラル 1 つに決まらない
 *     (2 つ以上・変数・条件式・`return new X()`・式の無い `return;` が混ざる)ときは、どれを検査すべきか決められないので曖昧として扱う(呼び出し側がエラーにする。第 1 部は 1 つだけ対応)。
 *   - **実装として数えるのは本体を持つメソッドだけ**: クラスのメンバ、またはファクトリが返すオブジェクトのメソッド。
 *     interface・型リテラルの署名・本体の無い宣言(オーバーロードの署名・abstract)・コメント・文字列の中の名前は数えない。
 *   - **戻りの `kind` のリテラルは、戻りの型(`Promise<…>` を外した)の最上位の和だけ**から読む(入れ子の型の `kind` は読まない。`'kind'` も受け入れる)。
 *     型の別名は解決しない(インラインで書く)。
 *   - 仮引数は名前つきも分割代入({ reservationId }・改名した { reservationId: rid })も受け入れる(分割代入は属性の名前で数える)。
 *   - **本体は読まない**(引数をどう使うかは見ない。外部への素通しはアダプタの契約テストの役目)。
 * 判定は持たない。純粋関数であり throw しない。
 */

import ts from 'typescript';

/** アダプタの中の実装のメソッド 1 本の、読み取れる形。 */
export interface AdapterMethod {
  /** 戻りの型の最上位の和に現れる `kind: '…'` のリテラルの集合(型注釈が無い・読めないときは空)。 */
  readonly kinds: ReadonlySet<string>;
  /** 仮引数の名前(分割代入は属性の名前)。 */
  readonly params: readonly string[];
}

/** 実装の単位 1 つ(port を実装するクラス / 戻りの型が port のファクトリ)。 */
export interface AdapterUnit {
  /** この単位が実装する port の名前(`implements` / 戻りの型注釈)。 */
  readonly ports: ReadonlySet<string>;
  /** この単位の本体を持つメソッド(同名が複数あれば最初)。 */
  readonly methods: ReadonlyMap<string, AdapterMethod>;
  /** ファクトリの `return` がオブジェクトリテラル 1 つに決まらない(2 つ以上・変数経由や条件式などの読めない戻りが混ざる)。単位として読めない。 */
  readonly ambiguousReturn: boolean;
}

/** `unitFor` の結果: 単位が 1 つに決まれば `unit`、決まらなければ `ambiguity`(曖昧の理由)か両方 null(実装が無い)。 */
export interface UnitLookup {
  readonly unit: AdapterUnit | null;
  readonly ambiguity: string | null;
}

/** アダプタのソースの読み取り結果。 */
export interface AdapterShape {
  /** 実装の単位(ソースに現れる順)。 */
  readonly units: readonly AdapterUnit[];
}

/** 型ノードの括弧と `Promise<…>` を外す。 */
function unwrapType(type: ts.TypeNode): ts.TypeNode {
  if (ts.isParenthesizedTypeNode(type)) return unwrapType(type.type);
  if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName) && type.typeName.text === 'Promise' && type.typeArguments?.length === 1) {
    const [inner] = type.typeArguments;
    return inner === undefined ? type : unwrapType(inner);
  }
  return type;
}

/** 名前(識別子か文字列リテラル)を文字列にする。読めなければ null。 */
function nameOf(name: ts.PropertyName | ts.BindingName | undefined): string | null {
  if (name === undefined) return null;
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;
}

/** 戻りの型の最上位の和から `kind` のリテラルを集める。 */
function topLevelKinds(type: ts.TypeNode | undefined): ReadonlySet<string> {
  const kinds = new Set<string>();
  if (type === undefined) return kinds;
  const root = unwrapType(type);
  const members = ts.isUnionTypeNode(root) ? root.types.map(unwrapType) : [root];
  for (const member of members) {
    if (!ts.isTypeLiteralNode(member)) continue;
    for (const property of member.members) {
      if (!ts.isPropertySignature(property) || nameOf(property.name) !== 'kind' || property.type === undefined) continue;
      if (ts.isLiteralTypeNode(property.type) && ts.isStringLiteral(property.type.literal)) kinds.add(property.type.literal.text);
    }
  }
  return kinds;
}

/** 仮引数の名前(分割代入は属性の名前。改名 `{ reservationId: rid }` は `reservationId`)。 */
function paramNames(parameters: ts.NodeArray<ts.ParameterDeclaration>): string[] {
  const names: string[] = [];
  const visit = (binding: ts.BindingName): void => {
    if (ts.isIdentifier(binding)) {
      names.push(binding.text);
      return;
    }
    for (const element of binding.elements) {
      if (!ts.isBindingElement(element)) continue;
      const key = nameOf(element.propertyName);
      if (key !== null) names.push(key);
      if (key === null || !ts.isIdentifier(element.name)) visit(element.name);
    }
  };
  for (const parameter of parameters) visit(parameter.name);
  return names;
}

/** 関数風のノード(本体つきのメソッド・関数式)を AdapterMethod に読む。 */
function readMethod(fn: ts.SignatureDeclaration): AdapterMethod {
  return { kinds: topLevelKinds(fn.type), params: paramNames(fn.parameters) };
}

/** クラスメンバ・オブジェクトリテラルの属性から、本体を持つメソッドを (名前, 読み取り) で返す。 */
function bodiedMember(member: ts.Node): readonly [string, AdapterMethod] | null {
  if (ts.isMethodDeclaration(member) && member.body !== undefined) {
    const name = nameOf(member.name);
    return name === null ? null : [name, readMethod(member)];
  }
  if (ts.isPropertyDeclaration(member) || ts.isPropertyAssignment(member)) {
    const value = member.initializer;
    const name = nameOf(member.name);
    if (name !== null && value !== undefined && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))) return [name, readMethod(value)];
  }
  return null;
}

/** 式の括弧・`as`・`satisfies` を外す。 */
function stripExpression(expression: ts.Expression): ts.Expression {
  if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression)) return stripExpression(expression.expression);
  return expression;
}

/** 関数の `return` の読み取り(入れ子の関数の return は見ない)。 */
interface Returns {
  /** 返すオブジェクトリテラル。 */
  readonly objects: ts.ObjectLiteralExpression[];
  /** オブジェクトリテラルでない戻り(変数・条件式・`new X()`・式の無い `return;` など。読めない)の数。 */
  unreadable: number;
}

function returnsOf(fn: ts.FunctionLikeDeclaration): Returns {
  const found: Returns = { objects: [], unreadable: 0 };
  const take = (expression: ts.Expression | undefined): void => {
    if (expression === undefined) {
      found.unreadable += 1; // 式の無い `return;` も戻りが 1 つに決まらない扱い
      return;
    }
    const value = stripExpression(expression);
    if (ts.isObjectLiteralExpression(value)) found.objects.push(value);
    else found.unreadable += 1;
  };
  if (fn.body !== undefined && !ts.isBlock(fn.body)) take(fn.body);
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && node !== fn) return;
    if (ts.isReturnStatement(node)) take(node.expression);
    ts.forEachChild(node, visit);
  };
  if (fn.body !== undefined && ts.isBlock(fn.body)) visit(fn.body);
  return found;
}

/** 修飾子に `export` があるか。 */
function hasExport(node: ts.Node): boolean {
  return ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true;
}

/** 名前つきのファクトリ関数(関数宣言・`const f = () => …`)。`export` の有無は問わない(あとから `export { f }` できる)。 */
interface NamedFactory {
  readonly name: string;
  readonly fn: ts.FunctionLikeDeclaration;
  readonly exported: boolean;
  /** `const f: () => Port = …` の型注釈(あれば戻りの型の名前もこちらから読む)。 */
  readonly annotation: ts.TypeNode | undefined;
}

function namedFactories(node: ts.Node): readonly NamedFactory[] {
  if (ts.isFunctionDeclaration(node) && node.name !== undefined) return [{ name: node.name.text, fn: node, exported: hasExport(node), annotation: undefined }];
  if (!ts.isVariableStatement(node)) return [];
  return node.declarationList.declarations.flatMap((declaration) => {
    const value = declaration.initializer === undefined ? undefined : stripExpression(declaration.initializer);
    const isFn = value !== undefined && (ts.isArrowFunction(value) || ts.isFunctionExpression(value));
    return isFn && ts.isIdentifier(declaration.name) ? [{ name: declaration.name.text, fn: value, exported: hasExport(node), annotation: declaration.type }] : [];
  });
}

/** `export { a, b as c }`(モジュール指定子なし)・`export default a` が外へ出す、手元の名前。 */
function exportedNames(node: ts.Node): readonly string[] {
  if (ts.isExportAssignment(node) && ts.isIdentifier(node.expression)) return [node.expression.text];
  if (!ts.isExportDeclaration(node) || node.moduleSpecifier !== undefined || node.exportClause === undefined || !ts.isNamedExports(node.exportClause)) return [];
  return node.exportClause.elements.map((element) => (element.propertyName ?? element.name).text);
}

/** 型注釈に現れる型の名前。 */
function typeNames(type: ts.TypeNode | undefined, into: Set<string>): void {
  if (type === undefined) return;
  const visit = (node: ts.Node): void => {
    if (ts.isTypeReferenceNode(node)) {
      if (ts.isIdentifier(node.typeName)) into.add(node.typeName.text);
      else into.add(node.typeName.right.text); // `ns.Port` は末尾の名前
    }
    ts.forEachChild(node, visit);
  };
  visit(type);
}

/** メソッドの表(同名は最初のものが勝つ)。 */
function methodTable(entries: readonly (readonly [string, AdapterMethod] | null)[]): ReadonlyMap<string, AdapterMethod> {
  const methods = new Map<string, AdapterMethod>();
  for (const entry of entries) if (entry !== null && !methods.has(entry[0])) methods.set(entry[0], entry[1]);
  return methods;
}

/** クラスを実装の単位に読む(`implements` が無ければ port が空の単位 = どの port も満たさない)。 */
function classUnit(node: ts.ClassDeclaration | ts.ClassExpression): AdapterUnit {
  const ports = new Set<string>();
  for (const clause of node.heritageClauses ?? []) {
    if (clause.token !== ts.SyntaxKind.ImplementsKeyword) continue;
    for (const type of clause.types) {
      const expression = type.expression;
      if (ts.isIdentifier(expression)) ports.add(expression.text);
      else if (ts.isPropertyAccessExpression(expression)) ports.add(expression.name.text); // `implements ns.Port` は末尾の名前
    }
  }
  return { ports, methods: methodTable(node.members.map(bodiedMember)), ambiguousReturn: false };
}

/** ファクトリの戻りの型注釈に現れる port の名前。 */
function factoryPorts(factory: NamedFactory): Set<string> {
  const ports = new Set<string>();
  typeNames(factory.annotation !== undefined && ts.isFunctionTypeNode(factory.annotation) ? factory.annotation.type : factory.fn.type, ports);
  return ports;
}

/**
 * ファクトリ関数を実装の単位に読む(port は戻りの型注釈の型名・メソッドは返すオブジェクトの本体つきメソッド)。
 * 読めるのは「オブジェクトリテラルをちょうど 1 つだけ返す」形だけで、ほかの戻りが混ざれば曖昧(黙って無視しない)。
 */
function factoryUnit(factory: NamedFactory, returns: Returns): AdapterUnit {
  const ambiguous = returns.objects.length > 1 || returns.unreadable > 0;
  return { ports: factoryPorts(factory), methods: methodTable(returns.objects.flatMap((object) => object.properties.map(bodiedMember))), ambiguousReturn: ambiguous };
}

/**
 * アダプタのソースを構文木で読む。
 *
 * @param text アダプタの TypeScript のソース(コメント・文字列を潰していない生の文)
 * @returns 実装の単位(クラス・export したファクトリ)ごとの、実装する port と本体を持つメソッド
 */
export function readAdapterShape(text: string): AdapterShape {
  const source = ts.createSourceFile('adapter.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const units: AdapterUnit[] = [];
  const reexported = new Set(source.statements.flatMap(exportedNames));
  // 単位になれるのは export した最上位のクラス・ファクトリだけ(export しないクラスは implements を書いても数えない)
  for (const statement of source.statements) {
    if (ts.isClassDeclaration(statement) && (hasExport(statement) || (statement.name !== undefined && reexported.has(statement.name.text)))) units.push(classUnit(statement));
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const value = declaration.initializer === undefined ? undefined : stripExpression(declaration.initializer);
        const exported = hasExport(statement) || (ts.isIdentifier(declaration.name) && reexported.has(declaration.name.text));
        if (exported && value !== undefined && ts.isClassExpression(value)) units.push(classUnit(value));
      }
    }
    for (const factory of namedFactories(statement)) if (factory.exported || reexported.has(factory.name)) units.push(factoryUnit(factory, returnsOf(factory.fn)));
  }
  return { units };
}

export { unitFor } from './adapter-lookup.js';
export { FIND_KINDS, ISSUE_FAILURE_KINDS, RESERVATION_ID_SYMBOL, missingKinds } from './adapter-kinds.js';
