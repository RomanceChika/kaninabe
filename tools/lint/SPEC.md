# lint

The local ESLint rules of the cleanliness limits of the v3 tree that the limits table (`tools/lint-limits.table.ts`) and `eslint.config.mjs` do not already give: file name, file class, history comment, doc path.

## Source of the rules

- `arch/v3/` plan, stopper `lint cleanliness`, unit ST-02: "boolean parameter, file class, file name, history comment, doc path".
- The rows of section 2 of the stoppers area (R28, R41, R89, R112): file names, comments, doc paths, the typed data-row class.
- The plan says "one local rule package `tools/lint`": the package is an ESLint plugin whose default export is `{ rules }`.

## Package

- The entry is `src/index.ts`. Its default export is `{ rules }` with exactly four rules: `file-name`, `file-class`, `no-history-comment`, `doc-path-exists`.
- The plugin is used under the name `arch`, so the rules are `arch/file-name`, `arch/file-class`, `arch/no-history-comment`, `arch/doc-path-exists`.
- The package only holds the rules and their tests. Running them on the tree (rows of the limits table, the configuration, the repair of the files that then turn red) is a later unit.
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
- LC-021: a path-shaped token of a comment (it begins at the start of the text or after a character that cannot be part of a path: a token cut out of the middle of a longer path, a token that starts with `./` or `../`, and the name of a package that starts with `@`, is not judged) that starts with `docs/`, `compiler/`, `packages/`, `tools/`, `arch/` or `conformance/` must be a file of `tree`, or a folder that holds one (a prefix of a path at a `/` boundary, with or without the last `/`). Otherwise it is an error that names the token.
- LC-022: a sentence mark that ends the token (`.`, `,`, `;`, `:`, `)`) is not part of it.
- LC-023: a token inside a URL (`https://…`) is not judged.

### arch/file-class (LC-030..LC-032)

- LC-030: a file named `*.table.ts` or `*.schema.ts` holds only imports, type and interface declarations, and `const` declarations (exported or not) whose value is built from literals (string, number, boolean, null, a number with a sign, but not a regular expression or a bigint, a template without an expression, an object with plain keys, an array, `as const` and not another cast, `satisfies`) and calls of a name or of a member of a name (`s.text(...)`) whose arguments are such values. The pattern on the left of the `const` is a plain name. Anything else in a value (a class, `new`, an operator, a read of a member or of a name, a spread, a template with an expression, a computed key, a hole in an array) is an error. Any other top-level statement is an error: a function, a class, `let`, `var`, an expression statement, a list of names exported (`export { a }`).
- LC-031: a function expression or an arrow function anywhere in such a file is an error, in the value of a `const` and in the arguments of a call.
- LC-032: a file of another name is not judged by this rule.

## Package promise

- LC-040: the default export of `src/index.ts` is `{ rules }` and `rules` has exactly four names: `file-name`, `file-class`, `no-history-comment`, `doc-path-exists`.

## Not promised (no user yet)

- A mark of history that a comment splits over two lines (`no` at the end of one line and `longer` at the start of the next), or that has two spaces in it.
- A rule name written in a comment with the prefix of a folder of the tree (`arch/file-name`) is read as a path and is an error when the tree has no such path; the unit that runs the rules writes such names another way.
- A time zone or a time of day written as a mark on its own.

- The words `review` and `round` are not markers (ruled 2026-12-24): they are words of the subject of this repository, not signs of history. This leaves the plan's word list on purpose.
- The Japanese forms of the history markers; the markers in other languages.
- A token that is not under one of the six prefixes (`README.md`, `SPEC.md`); a token with a glob.
- Whether the name that a call uses is a combinator: `Date.now()` is a call of a member of a name and is not judged further.
- `types.ts` as a type-only class (R112 took the exemption away).

## Not in this package

- Where the list of files (`tree`) comes from, and the configuration that runs these rules on the tree: `tools/arch/src/lint` and `eslint.config.mjs`.
