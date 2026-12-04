/**
 * SQL の本文から、**migration を当てるときに実行される部分だけ**を取り出す(字句の読み分け)。
 *
 * 表の最初の作成(T29)を手書きの migration の本文から探すとき、`create table` の字面が出てくる場所のうち、
 * 実際に表を作るものだけを根拠にするための前処理である。字面だけで探すと、次のものが「作った」と読まれ、
 * 順の違反が消える(= 空の DB で落ちる番号が緑になる)。
 *
 * - 注釈(`--` の行注釈・`/* *\/` の塊。塊は入れ子を数える)の中
 * - 文字列(`'…'`。`''` と `E'…'` の `\` のエスケープ)の中 —— 中身は空にして残す(`''`)
 * - ドル引用(`$タグ$…$タグ$`)の本体の中 —— 関数の本文は呼ぶまで実行されず、`do` ブロックの本体も、中の文が実行されるかが
 *   分岐しだいで静的には決められない(plpgsql の制御の流れは読まない)ので、例外なく落とす。数えるのは**最上位に書かれた文**だけで、
 *   向きは偽の赤の側(安全)である。逃げ道は `create table` を最上位に書くこと
 *
 * 引用した識別子(`"public"."loans"`)はそのまま残す。閉じない文字列・ドル引用・引用した識別子は、末尾までを落とす
 * (読み落とす側 = 作成と認めない側に倒す。ここは「作った」と認める根拠を狭める側の前処理である)。
 *
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

/** `$タグ$` の開き(タグは空か、数字で始まらない識別子の文字)。位置に無ければ null。 */
function dollarTagAt(sql: string, index: number): string | null {
  if (sql[index] !== '$') return null;
  const match = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(index, index + 80));
  return match === null ? null : match[0];
}

/** 閉じ引用の直後の位置(`'` は `''` を、`E'` は `\` も飛ばす。閉じなければ末尾)。 */
function quoteEnd(sql: string, open: number, escapes: boolean): number {
  let index = open + 1;
  while (index < sql.length) {
    const char = sql[index];
    if (escapes && char === '\\') {
      index += 2;
      continue;
    }
    if (char === "'") {
      if (sql[index + 1] === "'") {
        index += 2;
        continue;
      }
      return index + 1;
    }
    index += 1;
  }
  return sql.length;
}

/** `/*` の塊の直後の位置(入れ子を数える。閉じなければ末尾)。 */
function blockEnd(sql: string, start: number): number {
  let depth = 0;
  let index = start;
  while (index < sql.length) {
    if (sql.startsWith('/*', index)) {
      depth += 1;
      index += 2;
    } else if (sql.startsWith('*/', index)) {
      depth -= 1;
      index += 2;
      if (depth === 0) return index;
    } else {
      index += 1;
    }
  }
  return sql.length;
}

/**
 * 実行される部分だけの SQL にする。
 *
 * @param sql migration の本文
 * @returns 注釈・文字列の中身・ドル引用の本体を落とした本文(最上位の文だけが残る)
 */
export function executableSql(sql: string): string {
  let out = '';
  let index = 0;
  while (index < sql.length) {
    const char = sql[index] ?? '';
    if (char === '-' && sql[index + 1] === '-') {
      const end = sql.indexOf('\n', index);
      out += ' ';
      index = end === -1 ? sql.length : end;
      continue;
    }
    if (char === '/' && sql[index + 1] === '*') {
      index = blockEnd(sql, index);
      out += ' ';
      continue;
    }
    const tag = dollarTagAt(sql, index);
    if (tag !== null) {
      const bodyStart = index + tag.length;
      const close = sql.indexOf(tag, bodyStart);
      out += " '' ";
      index = close === -1 ? sql.length : close + tag.length;
      continue;
    }
    if (char === "'") {
      const escapes = /[eE]$/.test(out) && !/[A-Za-z0-9_]e$/i.test(out);
      index = quoteEnd(sql, index, escapes);
      out += "''";
      continue;
    }
    if (char === '"') {
      const end = sql.indexOf('"', index + 1);
      // 閉じない引用符は後ろを全部落とす(残すと、後ろの `create table` を作成と数える偽の緑になる向き)。
      if (end === -1) break;
      out += sql.slice(index, end + 1);
      index = end + 1;
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
}

/**
 * 実行される部分だけの SQL を、最上位の文に分ける。
 *
 * `;` で区切る(引用した識別子の中の `;` では区切らない。文字列とドル引用は `executableSql` が空にしてある)。
 * 表の最初の作成は、この文の**先頭**から読む —— 文の途中の字面(`create schema … create table` の複合文など)や、
 * 引用した識別子の中身に `create table` と書いてあるだけのものは、作成ではない。
 *
 * @param sql migration の本文
 * @returns 前後の空白を除いた、空でない文の並び
 */
export function executableStatements(sql: string): string[] {
  const code = executableSql(sql);
  const statements: string[] = [];
  let start = 0;
  let index = 0;
  while (index < code.length) {
    const char = code[index];
    if (char === '"') {
      const end = code.indexOf('"', index + 1);
      index = end === -1 ? code.length : end + 1;
      continue;
    }
    if (char === ';') {
      statements.push(code.slice(start, index));
      start = index + 1;
    }
    index += 1;
  }
  statements.push(code.slice(start));
  return statements.map((statement) => statement.trim()).filter((statement) => statement !== '');
}
