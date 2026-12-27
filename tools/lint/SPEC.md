# lint

The local ESLint rules of the v3 tree that ESLint and its plugins do not already give. Cleanliness: file name, file class, history comment, doc path. SQL: a value in a statement, a statement outside its file, a claim to be SQL, dynamic SQL. Loading: a module gets code only by an import.

## Source of the rules

- `arch/v3/` plan, stopper `lint cleanliness`, unit ST-02: "boolean parameter, file class, file name, history comment, doc path".
- The rows of section 2 of the stoppers area (R28, R41, R89, R112): file names, comments, doc paths, the typed data-row class.
- `arch/v3/interfaces.md` section 19.3, "SQL rules": each rule has a control that turns red when it is broken, and lint controls show that they cannot be broken by mistake (unit ST-165).
- The plan says "one local rule package `tools/lint`": the package is an ESLint plugin whose default export is `{ rules }`.

## Package

- The entry is `src/index.ts`. Its default export is `{ rules }` with exactly nine rules: `file-name`, `file-class`, `no-history-comment`, `doc-path-exists`, `value-in-sql`, `sql-outside`, `made-sql`, `dynamic-sql`, `import-only`.
- The plugin is used under the name `arch`, so a rule is `arch/file-name`, `arch/value-in-sql` and so on.
- `v3:lint` runs the four cleanliness rules on `tools/`, `compiler/`, `packages/` and `conformance/`, with their tests, by their rows in the limits table (`tools/lint-limits.table.ts`), on every file whose extension is `ts`, `mts` or `mjs` in any letter case. It runs the four SQL rules and `import-only` on `compiler/`, `packages/` and `conformance/`, without their tests, on the same extensions (`tools/arch/src/lint/config.ts`).
- The `tree` of `doc-path-exists` is the list of tracked files that `arch check` reads (`tools/arch/src/node-io.ts`), so a comment that names a new file is an error until git tracks the file.
- No SQL rule takes an option, and neither does `import-only`: the configuration cannot loosen one.
- The boolean parameter is not a rule of this package: it is the row `boolean-parameter` of the limits table and is already in force.

## Promises

### arch/file-name (LC-001..LC-005)

- LC-001: the file name is lowercase kebab-case. Dots may separate parts, and each part is kebab-case, the extension included (`commands.table.ts`, `eslint.cautions.config.mjs` are fine; `foo.TS` is an error). A capital letter, `_` or any other character is an error. The folders of the path are not checked.
- LC-002: the part of the name before the first dot ends in none of `-parts`, `-rest`, `-misc`, `-utils`, `-helpers`, `-common`.
- LC-003: the part of the name before the first dot does not end in `-<digits>`, and does not end in a letter followed directly by digits (`foo2` and `foo-2` are errors), unless its last `-` segment is a word of the closed list `sha1`, `sha256`, `sha512`, `utf8`, `base64` (`sha256.ts`, `hash-sha256.ts` are silent). A name that is only digits (`404.ts`) is an error too. A digit inside the name (`st114-record`) and a segment that ends in a letter (`s0-1b`) are not errors. A word is added to the list only by a change of this SPEC. The list is a departure from the plan, which says only "trailing number": the name of a hash or of an encoding ends in digits and is not a count of copies, and the plan's rule would turn such a name red for no reason.
- LC-005: a name whose part before the first dot is only `utils`, `helpers`, `common` or `misc` is an error (`utils.ts`, `utils.test.ts`).
- LC-004: `index.ts` and a name with a `.test`, `.table`, `.schema`, `.type-control` or `.config` part are judged by the same rules (no exemption).

### arch/no-history-comment (LC-010..LC-014)

- LC-010: a comment (`//` or `/* */`) holding a history marker is an error: an ISO date (`2026-12-24`, with or without a time after it), `PR <n>`, `#<n>`, or one of the words `previously`, `formerly`, `used to`, `no longer`, `TODO`, `FIXME`, `HACK` (whole words, any case). The message names the marker.
- LC-011: text outside comments (a string, a template, an identifier) is never judged.
- LC-012: a comment that holds an ignore directive of a tool is an error: `eslint-disable`, `@ts-ignore`, `@ts-nocheck`, `istanbul ignore`, `c8 ignore`, `v8 ignore`, `node:coverage ignore`, `prettier-ignore`, `biome-ignore`, `jscpd:ignore`. The words of a coverage directive may be separated by any amount of white space, and `@ts-nocheck` is read in any letter case, because the tools read them so.
- LC-013: `@ts-expect-error` is an error everywhere except in a file whose own name (not a folder of its path) has the part `.type-control`.
- LC-014: a block of comment lines longer than 10 lines is an error (a `/* */` comment, or consecutive `//` lines that each stand alone on their line); a block of 10 lines is not, and comments that trail code are not joined.

### arch/doc-path-exists (LC-020..LC-023)

- LC-020: the rule takes one option, `{ tree: string[] }`: the paths of the files of the repository, relative to its root. Without it, or with another shape, the rule refuses to run (the configuration is invalid).
- LC-021: a path-shaped token of a comment (it begins at the start of the text or after any character but a letter or a digit of ASCII, `_`, `.`, `/`, `@` and `-`, so one after `「` or a letter outside ASCII is judged: a token cut out of the middle of a longer path, a token that starts with `./` or `../`, and the name of a package that starts with `@`, is not judged) that starts with `docs/`, `compiler/`, `packages/`, `tools/`, `arch/` or `conformance/` must be a file of `tree`, or a folder that holds one (a prefix of a path at a `/` boundary, with or without the last `/`). Otherwise it is an error that names the token. A token goes on over letters and digits, `_`, `.`, `/`, `-` and every character outside ASCII but white space, so a word that follows a path without a space is read as part of it.
- LC-022: a sentence mark that ends the token (`.`, `,`, `;`, `:`, `)`, and any punctuation outside ASCII) is not part of it.
- LC-023: a token inside a URL (`https://…`) is not judged.

### arch/file-class (LC-030..LC-032)

- LC-030: a file named `*.table.ts` or `*.schema.ts` holds only imports, type and interface declarations, and `const` declarations (exported or not) whose value is built from literals (string, number, boolean, null, a number with a sign, but not a regular expression or a bigint, a template without an expression, an object with plain keys, an array, `as const` and not another cast, `satisfies`) and calls of a name or of a member of a name (`s.text(...)`) whose arguments are such values. The pattern on the left of the `const` is a plain name. Anything else in a value (a class, `new`, an operator, a read of a member or of a name, a spread, a template with an expression, a computed key, a hole in an array) is an error. Any other top-level statement is an error: a function, a class, `let`, `var`, an expression statement, a list of names exported (`export { a }`).
- LC-031: a function expression or an arrow function anywhere in such a file is an error, in the value of a `const` and in the arguments of a call.
- LC-032: a file of another name is not judged by this rule.

### arch/value-in-sql (LC-050..LC-056)

- LC-050: what is sent as a statement is written in the source. A send is a call of a member `exec` or `query` (with a dot, `?.` or a key in brackets that is written there) or of a name `exec` or `query`; its first argument is judged. It is the same send behind parentheses, `!`, a cast, type arguments, `a ? b : c`, `??`, `||`, the right side of `&&` and a comma. A call without an argument is silent; a spread is an error.
- LC-051: the closed list of what counts as written: a string or a number; a template and a `+` whose parts are all written; `a ? b : c` when both `b` and `c` are; a name declared once in the file with `const`, whose value is written; a call of `String` of the language on something written; the second parameter of the arrow function given to `map`, which is a number, when nothing writes to it again; `list.map(each).join(between)`, where `between` is written and `each` is `quoted` or an arrow function whose body is one written expression; a call of a `const` arrow function of the file whose body is one expression, where a parameter is written when its argument is. At most 256 different texts (the ways through `? :` and `join`) and 20 names behind each other are worked out; beyond that the expression is an error. The work for one expression ends at 10,000 steps (a part that is read, two texts that are joined), and a joined text at 16,000 characters (a text that is written in one piece may be longer), so a function that calls itself is an error and does not hold the check up. A call with a spread among its arguments, and a parameter that something writes to again, are not written. Everything else is an error: a parameter, a name of another file, a `let`, a member, a call, a tagged template, an object, a cast. A name means what it means at its place, whatever else of the file has the same name.
- LC-052: `quoted(name)` puts a name into a statement. It is believed when the file declares it with exactly the text ``(name: string): string => `"${name.replaceAll('"', '""')}"` `` and never by its name; an imported one is an error.
- LC-053: a quoted name stands where SQL reads a name. One inside `'…'`, `"…"`, a comment or a body between dollars (the letters of its tag are those of SQL, in any language) is an error, and so is one after a literal with a backslash or a comment inside a comment.
- LC-054: a whole statement that a file got from elsewhere passes only by a row of `src/sql/handed-on.table.ts` (the file, the text of the expression, the reason), and only when the name at its root was given to the file and nothing writes to it again: a parameter of the function that an object has as its `exec` or `query`, a parameter of a function with a name that the file never uses (`export function f` is not a use, `export { f }` is one), or the variable of a `for … of` over something given. A member of something given is given, and so is a list of it that is spread into another, sorted, filtered or cut. A parameter of a callback, of a method or of a function that the file calls is not given, and neither is one with a default value, in a loop too.
- LC-055: a template or a `+` that reads as a statement is judged where it is made, sent or not. It reads so when it begins with `select`, `insert`, `update`, `delete`, `merge`, `values`, `create`, `alter`, `drop`, `grant`, `revoke`, `truncate`, `lock`, `set`, `do`, `call`, `begin`, `comment`, `copy` or `with`, and later has `from`, `into`, `function`, `table`, `set`, `on`, `database`, `role`, `schema`, `policy`, `trigger`, `index`, `view`, `extension` or a word with a `(` after it, in any letter case. In `compiler/emit/src/sql/` a template with a tag that is a plain name is left to LC-060; a tag such as `String.raw` is judged.
- LC-056: `exec` and `query` are not taken under another name: `const send = db.exec`, `send = db.exec`, `{ send: db.exec }`, `{ exec: send } = db`, a member of a class, a default value and `db.exec.call(…)` (`apply`, `bind`) are errors. What LC-050 looks through is looked through here, and a key in quotes is read as one without, and `#exec` as `exec`. Every other use without a call is silent: `{ exec: db.exec }`, `{ exec } = db`, `f(db.exec)`, `request.query.id`, and taking a member of it apart (`{ id } = request.query`, `{ query: { id } } = request`). `exec` of a regular expression is silent when the expression is a literal or a `const` of the file with such a literal.

### arch/sql-outside (LC-060..LC-062)

- LC-060: in `compiler/emit/src/sql/` a tagged template, whatever the tag, holds the words of a statement only in `statement.ts` and `catalog.ts`: a part that begins with `create`, `alter`, `drop`, `grant`, `revoke`, `truncate`, `lock`, `do`, `call`, `comment`, `copy`, `set` or `with` and white space, or that has the word `select`, `insert`, `update`, `delete`, `merge`, `values`, `returning`, `union` or `perform` anywhere, in any letter case.
- LC-061: in the same folder a string or a template without a tag that begins with one of the first words of LC-055 and goes on after white space is an error, in `statement.ts` and `catalog.ts` too. One word alone (`'select'`, the name of a right) is silent.
- LC-062: `text.ts`, which makes the pieces, and every file outside the folder are not judged by this rule.

### arch/made-sql (LC-070)

- LC-070: no type says that something is a piece of SQL without making one. A type named `Sql` or `Statement` (alone, in a list, behind a module name or behind `import("…")`) is an error in a cast, in a predicate (`x is Sql`, `asserts x is Sql`), in a `declare const`, in a `const` of a `declare global`, a `declare module` or a `declare namespace`, in a name or a member that is declared with `declare` or `!`, in a member of a `declare class`, and as the result of a function without a body (`declare function`, an overload). In the type of a name or a member that is declared so, it is an error wherever it stands (`declare const f: (x: Sql) => void` too); of a function without a body only the result counts. As the type of a parameter or the result of a function with a body it is silent.

### arch/dynamic-sql (LC-080..LC-082)

- LC-080: in `compiler/emit/src/sql/`, the word `execute` in a string or a template is an error, whatever follows it (white space, `(`, a quote, a gap).
- LC-081: silent are `execute function`, `execute on`, `execute to`, and the name of the right: `'execute'` in its own quotes inside a text, and the string `"execute"` alone.
- LC-082: the one sweep is silent: in `statement.ts`, once in the file, `execute pg_catalog.format('…', pg_catalog.current_database());`, where the format holds no `%` but `%I` and `%L` and no gap of the template. A second one, `%s`, another file, or text put on after the call is an error.

### arch/import-only (LC-090..LC-095)

The code that a module runs is what the module table, `arch check` and a reader see in its imports. So a file names what it uses from outside itself in an import, and the rest comes from two closed lists in `src/import-only.table.ts`. The lists hold for every module, so a row is added, with the change that needs it, only for what any module may use. What one module alone needs waits for a permission of that module in the table.

- LC-090: a name that the file does not make itself is an error, unless it has a row in `names`: the values of the language but for a few that the tests list, and the few of the host that a module needs. What gives code to run from a text or from a name (`eval`, `Function`) and what holds other things to reach (`globalThis`, `process`) have no row. A file makes a name with an import, a parameter, a variable, a function, a class or an enum. A `declare`, a type, an import of a type, a function without a body and a namespace make none, so a name that has only these is judged like one without a declaration.
- LC-091: `import.meta` is an error, whatever is read from it.
- LC-092: reading the member `constructor` is an error, with a dot and in a pattern. The text `constructor` is an error too. Silent are the text as an element of the list in `new Set([…])`, and the key that an object or a class declares without brackets.
- LC-093: an import, a re-export or an `import(…)` of a part of Node is an error, unless it has a row in `builtins`, and it takes only names of that row: all of the part at once (its default, `*`, `import(…)`) is an error. A part is written with `node:`; the name without it is an error for each part.
- LC-094: a type is not judged but by LC-095, because it is gone when the code runs: `typeof process` in a type, a key of an interface, `import type`, `export type`. An `import { type A }` is judged by its part of Node, because the import itself stays, but the name of the type is not looked up in the row.
- LC-095: the name `prepareStackTrace` is an error wherever the code writes it: a member, a key, a name of its own, a whole text. A host calls the member of that name with the parts of a stack. No module needs it, so it is silent only in these places, and there wherever it stands: an interface with its name, the literal of a type (`{ … }`), the text of a type, the `typeof` of a type and the result `x is A`. Outside them it is an error in a type too: the name of a `type`, a parameter of the type of a function, a name in `import type` or `export type`.
- The rule reads the text of one file: no types, and no other file.

## Package promise

- LC-040: the default export of `src/index.ts` is `{ rules }` and `rules` has exactly nine names: `file-name`, `file-class`, `no-history-comment`, `doc-path-exists`, `value-in-sql`, `sql-outside`, `made-sql`, `dynamic-sql`, `import-only`.

## Not promised (no user yet)

- A mark of history that a comment splits over two lines (`no` at the end of one line and `longer` at the start of the next), or that has two spaces in it.
- A rule name written in a comment with the prefix of a folder of the tree (`arch/file-name`) is read as a path and is an error when the tree has no such path; a comment writes the name without the prefix.
- A time zone or a time of day written as a mark on its own.
- The SQL rules read one file and no types. They do not see a statement sent by a member of another name (`db.unsafe(text)`, `db[key](text)`), unless the text itself reads as a statement; `call`, `apply` or `bind` that is taken out of a send (`const { call } = db.exec`); a function that gets `db.exec` as an argument under another name; a name `exec` that is given a second name (`const send = exec`); a `map` of something that is not a list, whose second parameter is a value; a word cut into two strings; a thing given to the file that the file changes before it sends it (`d.list.push(text)`).
- Where the text of LC-082 ends up: that the sweep is a `do` block of a migration and never part of a function (`arch/v3/interfaces.md` section 19.3) is a promise about the SQL that is made, and the tests of `compiler/emit/src/sql/` keep it (unit C-16a).
- SQL in a file of `compiler/` outside `compiler/emit/src/sql/`: LC-055 judges what is put into it, and nothing says that it may not stand there.

- The words `review` and `round` are not markers (ruled 2026-12-24): they are words of the subject of this repository, not signs of history. This leaves the plan's word list on purpose.
- A name that the code puts together or is given when it runs: `import-only` reads only what is written. The review looks for it (`docs/rules/process/common/standards/review-viewpoints.md`).
- Which outside packages a module may import, and the form of the name in an import: `import-only` judges the parts of Node only.
- The Japanese forms of the history markers; the markers in other languages.
- A token that is not under one of the six prefixes (`README.md`, `SPEC.md`); a token with a glob.
- Whether the name that a call uses is a combinator: `Date.now()` is a call of a member of a name and is not judged further.
- `types.ts` as a type-only class (R112 took the exemption away).

## Not in this package

- Where the list of files (`tree`) comes from, and the configuration that runs the rules on the tree: `tools/arch/src/lint` and `eslint.config.mjs`.
