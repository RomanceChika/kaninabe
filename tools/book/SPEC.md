# book

A check that the interface book (`arch/v3/interfaces.md`) and the code agree.

## Source of the check

The definition below is the source of this check. K1 is a convention of the book (section 0).

## What is compared

- A section is a `## N.` section of the book. A `###` heading does not start a section.
- What stands below a `###` heading belongs to its `## N.` section.
- A section may have several `ts` blocks, and all of them are read.
- The contract file of a section is the union of what the marks of the section cover: every declaration that the entry of a mark without a list exports, and, for a mark with a list, only the names of that list (see "Marks with a list of names").
- Only marked entries are compared. An entry that is marked without a list is compared in full: every declaration it exports.
- A relative re-export inside the same module (`export * from`, `export { a } from`) is followed.
- A name that two or more `export *` of one file bring, and that the file does not export by name itself, is ambiguous. It is not in the comparable form, whether the texts are the same or differ, and the finding names it.
- They are compared, in declaration form, with all the exported declarations in the `ts` blocks of that section.
- One name that the `ts` blocks of a section export with two different texts is not in the comparable form; the same text twice (comments aside) counts once. A list of names is the exception (see "Marks with a list of names").
- An `export … from` in a `ts` block is not passed over: what it names is in the book.
- A declaration of a `ts` block that is not exported is not compared. Limit: the code may differ from it and the check stays green.
- Limit: among the entries of a section that are marked without a list, which entry exports which name is not inspected. The union is what is compared.
- Limit: a section in which two entries export the same name with different texts cannot be green with marks without a list.
- Limit: a re-export across modules that the book defines (in prose, or as `export … from` in a `ts` block) is not handled. A section that has one cannot be green with these marks.
- A function is compared by its signature only, without its body.
- A value (`export const`) is compared by its name and its written type annotation.
- When the book writes no initialiser (`export const X: T;`), the initialiser of the code is not compared.
- When the book writes an initialiser (`export const V = 1 as const;`), the text of the initialiser is compared too.
- A value of the code that has neither a type annotation nor the same initialiser as the book is not in the comparable form.
- The entry writes a declaration in the form of the book: `export function` with its return type written.
- The book omits `readonly` (K1). It is added to the book side before comparing.
- It is added only to the forms that K1 names: property, array, tuple, map and set.
- It is not added to an index signature, nor to the type of a rest parameter or a rest element.
- Both sides are normalised with the TypeScript printer, so comments and spacing do not count.
- The quote style of a string is not compared: a string with the same value is the same, whichever quotes it is written with.
- Some forms of export are not in the comparable form: a renaming export (`export { a as b }`, with or without `from`), `export { a }` without `from`, and `export default`.
- Nor are a destructuring export, `export import` and `export * as ns`.
- A `class` declaration is compared as "Classes" says.

## Frame lines

- A frame is a declaration of which the book fixes the name only. A frame line is one line of a `ts` block: `// [frame] ` at the start of the line, then one or more names separated by `, `, then `:` at the end of the line.
- For example: `// [frame] JobCatalog, TokenTables:`
- A name of a frame line is an identifier of ASCII letters, digits, `_` and `$` that does not start with a digit.
- Only the frame lines of a section with a mark are read. A frame line of a section without a mark is not read, whether it has the form or not: it declares nothing and owns nothing.
- A name of a frame line is a name that its section declares. It has no text: what the code exports under it is not compared.
- The name of a frame is resolved as any other name is, through the re-exports of the module (`export * from`, `export { a } from`, renaming ones too); only its text is not compared. Imports are never followed: no file is read because of an `import`, and an `import` that is not exported is not judged. So a tree without frames behaves as in ST-12b.
- With or without a list, the name of a frame is red in three cases. One: its export ends in another module, also through `export * from` or `export { a } from` of another module in a file of the module that is followed. Two: its export comes to a name that two or more `export *` of one file bring. Three: the file that exports it binds it by an `import` of any kind (named, default, `* as`, `= require`, `import a = B.c`) and exports it, by `export { a }`, `export { a as b }`, `export default a` or `export import`; where the `import` comes from is not looked at, so another module, a file of the module and a missing file are the same.
- The finding is the one that any other name gets. It is `re-exported from` when an `export … from` that names another module gives the name, at the entry or in a followed file, and every statement between it and the entry keeps the name (`export * from`, `export { a } from` without `as`). Every other red case is `not written in a form that can be compared`.
- Where the export of the name of a frame ends, the verdict is:

| the export ends in | verdict |
|---|---|
| a declaration in the module: `type`, `interface`, `const`, `function`, `class`, `enum`, `namespace`, `export default` of a declaration or of an expression (the three cases above apart), also by a local `export { }` or `export * as` of a file of the module | green |
| an `export … from` that names another module and gives the name (`export { a }`, `export { a as b }`, `export * as`), with only statements that keep the name above it | red: `re-exported from` |
| the same, with an `export { a as b } from` of a file of the module above it | red: `not written in a form that can be compared` |
| an `export * from` another module, when an `export { a } from` asks a file of the module for the name | red: `not written in a form that can be compared` |
| an `export * from` another module, reached by `export * from` only | red: `*` gets the finding of any `export * from` another module; the name itself is not exported, so a list asks for it |
| two `export *` of one file | red: `not written in a form that can be compared` |
| a binding of an `import` of any kind (named, default, `* as`, `= require`, `import a = B.c`, type only), exported by `export { a }`, `export { a as b }`, `export default a` or `export import` | red: `not written in a form that can be compared` |
| no declaration that is found | not promised (the Limit below) |

- A frame name is brought from another file of the module by `export { a } from`.
- Limit: nothing is promised for a frame name that a re-export takes from a file of the module that does not export it.
- An entry marked without a list may export the name of a frame of its section, and is not asked to export it.
- Limit: a frame that no list names may be missing from the code and the check stays green.
- A list may name a frame of its section. The entry must export the name: a type or a value, by any statement, when it reaches a declaration inside the module as above.
- An entry of a list may not export a frame that no list of its path has, as for any name.
- In a `ts` block of a section with a mark, a line that starts with `// [frame]`, after any white space or none, and does not have the form of a frame line is red. So an indented frame line is red, and so are a line without `:` at its end, text after `:`, a name that is not an identifier, and a line with no name.
- The names of such a line are not declared.
- A `[frame]` anywhere else (a comment after a statement, `/** [frame] … */`) is not a frame line.
- Limit: nothing is promised for a name that a section gives both in a frame line and as an export declaration, nor for a frame line that goes on to a second line, nor for a name repeated in one frame line (`// [frame] Aa, Aa:`).

## Classes

- A `class` is compared by its name, what it `extends`, and the names and types of its properties, `readonly` and `?` included. The order of the properties is not compared.
- K1 adds `readonly` to a property of a class of the book as to a property of an interface.
- In the code, the body of the constructor and the parameters of the constructor without a modifier are not compared. A parameter property of TypeScript (a parameter with `public`, `readonly`, `override` or a combination) is a property; one with `private` or `protected` is not promised (below). `public` on a property is not compared, and neither is the initialiser of a property that has a written type.
- A stray `;` among the members declares nothing.
- A class of the book is not in the comparable form when it has a constructor, a method, a `static` or `private` or `#` member, `abstract`, `implements` or a type parameter.
- A class of the code is not in the comparable form when the type of a property is not written, or when it has a public method, a `static` member or an accessor (`get`, `set` or `accessor`), or is `abstract` or generic, or has `implements`. The finding names the class.
- Limit: nothing is promised for the `private`, `protected` and `#` members of a class of the code, the parameter properties with `private` or `protected` included.
- Limit: nothing is promised for a `protected` member or an accessor of a class of the book, for an index signature of a class of the code, or for the public parameter properties of a `private` constructor.

## Marks

- The book itself says which entries have landed. A mark is one line for one entry: `Landed:`, one space, and the path of the entry in backticks, from the root of the tree. Nothing else is on the line. It means the whole entry.
- For example: Landed: `compiler/base/src/findings/index.ts`
- A mark may list the names that have landed: after the path, `:`, one space, and the names, each in backticks, separated by `, `. Nothing else is on the line. It means those names of the entry and no other.
- For example: Landed: `compiler/spec/src/syntax/index.ts`: `KindId`, `sniffKind`
- A name of a list is an identifier of ASCII letters, digits, `_` and `$` that does not start with a digit.
- A path may be marked in two or more sections when every mark of it has a list. No name stands in two lists of one path, a list does not name one name twice, and one section has at most one mark of one path.
- A mark stands inside a section (below its `## N.` heading) and outside fences. A section may have several.
- The path is not made from a unit name.
- The entries of the module tree are `<module dir>/src/<unit>/index.ts` for each unit, `<module dir>/src/index.ts` for each module, and `<module dir>/src/<entry>/index.ts` for each name of the `entries` of a module (an `<entry>` may hold a `/`), as `arch sync` resolves them.
- The file of an entry that only `entries` gives may be absent while no mark names it: it then exports nothing. A file that is there and cannot be read is no verdict.
- A module with units has its own entry too: without a mark it is red when it exports something, and it is not compared when it is empty.
- The module folders, units and `entries` come from `arch/v3/module-tree.json`. A module may have no `entries`.
- A section without a mark whose entry exports something is red. It is found from the side of the entry: an entry of the module tree that no mark names and that exports something.
- An entry of the module tree that no mark names and that is empty (`export {};`) is not compared.
- Limit: which entry belongs to an unmarked section is known only for the units, modules and `entries` of the module tree. An entry that is neither marked nor in the module tree is not inspected.
- Limit: nothing is promised for a dangling symlink at the path of an unmarked entry that `entries` gives.

## Marks with a list of names

- Each name of a list is compared with the `ts` blocks of the section that the mark stands in. In a section whose marks all have lists, the other declarations of the section are not compared with that entry and are not asked of it.
- A name of a list that the `ts` blocks of its section neither export nor name in a frame line is red, whether the entry exports it or not.
- A name of a list that its entry does not export is red, also when another entry of the section exports it.
- When the `ts` blocks of a section export one name with two or more texts, the export of an entry that lists the name agrees when it is the same as any one of them. An entry of that section that is marked without a list is compared as before: the name is not in the comparable form.
- Limit: which of those texts belongs to which entry is not told apart. Two entries that have each other's text stay green.
- An entry that exports a name that no list of its path has is red, even when a section that marks it declares the name. It is one finding for each name, of no section, and that export is not compared with a section. Only the finding of the owner (see "Owners") may be given besides it.
- A section that has marks with and without a list asks every declaration that its `ts` blocks export of the union of what its marks cover. A mark without a list covers every export of its entry. A mark with a list covers the names of its own list only: a name that only a list of the path in another section has is not compared here with that entry.
- An entry with a list may still export only the names of the lists of its path. For a name that such an entry of the section exports and no list of its path has, "in the book only" is not said in that section beside the finding for the export.

## Removed marks

- The fourth argument, the text of the book at the base, is optional. Without it, removed marks are not checked, and nothing is said about them.
- Only the marks of the base book are read: its `ts` blocks are not parsed, and no file of an entry is read for it.
- A base book with no `## N.` section, an empty file included, is no verdict. A base book that has sections and no mark is a normal book.
- A path that a mark of the base book names and no mark of the book names is red: one finding that names the path, and none for each name.
- A path that is marked without a list in the base book and only with lists in the book is red: one finding that names the path.
- A name that a list of the base book has for a path, and that the marks of that path in the book do not cover, is red: the finding names the path and the name. A mark without a list covers every name.
- Marks only grow: more names, a mark with a list that becomes a mark without one, and a name that moves to the list of the same path in another section are not red.

## Owners

- A section that declares a type name, a function name or the name of a frame owns it. A name that two sections declare has an owner in each.
- The module of each declaring section may export the name. The modules of a section are those of all the entries that its marks name.
- A module with no section that declares the name, and that exports it, is red.
- That finding is given only when every section that declares the name has a mark that covers the name: a mark without a list, or a list that has the name. While one of them has none, such an entry is red by the comparison with its section, or by the rule for an entry that no mark names.

## Red

- A member or declaration is in the code only.
- A member or declaration is in the book only.
- The same name has a different text, also when only one of the marked entries of a section has the other text.
- A name of the book, other than the name of a frame, is exported, in a section that has a mark without a list, by no export that a mark of the section covers, whatever its form (a `class` or a re-export included). The exception is in "Marks with a list of names".
- A name of a list is not exported or named in a frame line by the `ts` blocks of its section, or not exported by its entry.
- A line of a `ts` block of a section with a mark starts like a frame line and does not have its form.
- An entry exports a name that no list of its path has, when all its marks have a list.
- A mark of the base book says something that the book no longer says.
- A type name, a function name or the name of a frame of the book is exported by a module that is not its owner.
- An entry that is marked without a list exports a name that is not in its section.
- An entry of the module tree that exports something is marked by no section.
- A declaration of a compared entry cannot be brought to the comparable form (for example a const arrow function, or a return type that is not written). The finding names it.
- A compared entry re-exports from outside its module: a relative path that leaves the module folder, or a package name. The finding names what `from` names.

## Order of the findings

- By the number of the section, then by the name in code unit order.
- The findings of the lines of a section that are not frame lines come before the findings of that section that name a name, in the order in which the lines stand in the book.
- A finding of no section comes after every finding of a section, ordered by the path of its entry, then by the name, in code unit order.
- A finding of no section names the path of its entry and the name. A finding of a removed mark that names only the path comes before the findings of the same entry that name a name.
- When the export of a name and a removed mark of the same name and path are both red, the finding of the export comes first.

## Messages

Each finding is a line `book: <finding>`. `<at>` is `section <n> (<marked entries of the section>)`.

| When | Finding |
|---|---|
| in the book only | `<at>: <name> is in the book but not exported by the code` |
| in the code only | `<at>: <name> is exported by the code but not by the book` |
| different text | `<at>: <name> differs between the book and the code` |
| not in the comparable form | `<at>: <name> is not written in a form that can be compared` |
| re-export across modules (`<name>` is `*` for `export *`) | `<at>: <name> is re-exported from <specifier>, which is outside the module` |
| exported by a module that is not the owner | `<at>: <name> is exported by <entry>, which is not its owner` |
| exported without a mark | `<entry> exports <name>, but no section of the book marks it as landed` |
| not a frame line (`<line>` as it stands in the book) | `<at>: this line is not a frame line: <line>` |
| listed, and not in the `ts` blocks of the section | `<at>: <name> is listed by a mark but not exported by the ts blocks of the section` |
| exported, and in no list of the path | `<entry> exports <name>, but no mark of it lists the name` |
| removed mark | `<entry> is marked as landed in the base book, but not in the book` |
| mark without a list that became a list | `<entry> is marked without a list in the base book, but only with lists in the book` |
| removed name | `<entry>: <name> is marked as landed in the base book, but not in the book` |

| Other output | Text |
|---|---|
| verdict, last line of standard output | `book: green` or `book: <count> finding(s)` |
| arguments that do not fit, standard output | `usage: book <book> <modules> <tree> [<base book>]` |
| no verdict, standard error | `book: cannot read the book` (or `the base book`, `the module tree`, or the path of an entry file) |
| two headings with one number, standard error | `book: two sections have the number <n>` |
| a line that is not a mark, standard error | `book: this line is not a mark: <line>` |
| a path marked twice, standard error | `book: <entry> is marked twice` |
| a name listed twice for a path, standard error | `book: <entry> lists <name> twice` |
| the base book is malformed, standard error | `book: the base book: <what would be said of the book>` |
| the base book has no section, standard error | `book: the base book: it has no section` |

## Cannot judge

- The book, the base book (when given), the module tree or an entry file is missing, unreadable or malformed (for example a fence left open). The exception is the absent file of an entry that only `entries` gives and no mark names.
- The `entries` of a module of the module tree are not a list of names.
- The base book has no `## N.` section.
- Two `## N.` headings of the book have the same number.
- A line outside fences starts with `Landed:` and does not have the form of a mark, also before the first `## N.` heading.
- A mark, in its correct form, stands before the first `## N.` heading.
- A `ts` block of any section does not parse, also of a section without a mark.
- The file that a relative re-export inside the module names is missing.
- The same path is marked twice in one section, or in two sections when one of its marks has no list.
- A name is listed twice for one path, in one list or in two.
- The file of a marked path is missing.
- This is neither green nor red: the program exits 2.

## Result

- Exit 0 is green, exit 1 is findings, exit 2 is no verdict.
- The last line of a verdict is `book: green` or `book: <count> finding(s)`.

## Not in this check

- Section 26 against `module-tree.json` (`arch check`, `book-table-drift`).
- Area documents.
- Starting the command with the base book: no workflow or hook does it yet.
- Workflow and CI files. The command is started by hand.
