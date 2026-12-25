# book

A check that the interface book (`arch/v3/interfaces.md`) and the code agree.

## Source of the check

The definition below is the source of this check. K1 is a convention of the book (section 0).

## What is compared

- A section is a `## N.` section of the book. A `###` heading does not start a section.
- What stands below a `###` heading belongs to its `## N.` section.
- A section may have several `ts` blocks, and all of them are read.
- The contract file of a section is the union of the declarations exported from all the entries that the marks of the section name.
- Only marked entries are compared. A marked entry is compared in full: every declaration it exports.
- A relative re-export inside the same module (`export * from`, `export { a } from`) is followed.
- A name that two or more `export *` of one file bring, and that the file does not export by name itself, is ambiguous. It is not in the comparable form, whether the texts are the same or differ, and the finding names it.
- They are compared, in declaration form, with all the exported declarations in the `ts` blocks of that section.
- One name that the `ts` blocks of a section export with two different texts is not in the comparable form; the same text twice (comments aside) counts once.
- An `export … from` in a `ts` block is not passed over: what it names is in the book.
- A declaration of a `ts` block that is not exported is not compared. Limit: the code may differ from it and the check stays green.
- Limit: which entry of a section exports which name is not inspected. The union is what is compared.
- Limit: a section in which two entries export the same name with different texts cannot be green with these marks.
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
- Nor are a `class` declaration, a destructuring export, `export import` and `export * as ns`.

## Marks

- The book itself says which entries have landed. A mark is one line for one entry: `Landed:`, one space, and the path of the entry in backticks, from the root of the tree. Nothing else is on the line. It means the whole entry.
- For example: Landed: `compiler/base/src/findings/index.ts`
- The named form of a mark, which lists the landed names after the path, comes with ST-12b. Until then such a line does not have the form of a mark.
- A mark stands inside a section (below its `## N.` heading) and outside fences. A section may have several.
- The path is not made from a unit name.
- The entries of the module tree are `<module dir>/src/<unit>/index.ts` for each unit, and `<module dir>/src/index.ts` for each module.
- A module with units has its own entry too: without a mark it is red when it exports something, and it is not compared when it is empty.
- The module folders and units come from `arch/v3/module-tree.json`.
- A section without a mark whose entry exports something is red. It is found from the side of the entry: an entry of the module tree that no mark names and that exports something.
- An entry of the module tree that no mark names and that is empty (`export {};`) is not compared.
- Limit: which entry belongs to an unmarked section is known only for the units and modules of the module tree. An entry that is neither marked nor in the module tree is not inspected.

## Owners

- A section that declares a type name or a function name owns it. A name that two sections declare has an owner in each.
- The module of each declaring section may export the name.
- A module with no section that declares the name, and that exports it, is red.
- That finding is given only when every section that declares the name has a mark. While one of them has no mark, such an entry is red by the comparison with its section, or by the rule for an entry that no mark names.

## Red

- A member or declaration is in the code only.
- A member or declaration is in the book only.
- The same name has a different text, also when only one of the marked entries of a section has the other text.
- A name of the book is exported by no marked entry, whatever its form (a `class` or a re-export included).
- A type name or a function name of the book is exported by a module that is not its owner.
- A compared entry exports a name that is not in its section.
- An entry of the module tree that exports something is marked by no section.
- A declaration of a compared entry cannot be brought to the comparable form (for example a const arrow function, or a return type that is not written). The finding names it.
- A compared entry re-exports from outside its module: a relative path that leaves the module folder, or a package name. The finding names what `from` names.

## Order of the findings

- By the number of the section, then by the name in code unit order.
- A finding of no section comes after every finding of a section, ordered by the path of its entry, then by the name, in code unit order.
- A finding of no section names the path of its entry and the name.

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

| Other output | Text |
|---|---|
| verdict, last line of standard output | `book: green` or `book: <count> finding(s)` |
| arguments that do not fit, standard output | `usage: book <book> <modules> <tree>` |
| no verdict, standard error | `book: cannot read the book` (or `the module tree`, or the path of an entry file) |
| two headings with one number, standard error | `book: two sections have the number <n>` |

## Cannot judge

- The book, the module tree or an entry file is missing, unreadable or malformed (for example a fence left open).
- Two `## N.` headings of the book have the same number.
- A line outside fences starts with `Landed:` and does not have the form of a mark, also before the first `## N.` heading.
- A mark, in its correct form, stands before the first `## N.` heading.
- A `ts` block of any section does not parse, also of a section without a mark.
- The file that a relative re-export inside the module names is missing.
- The same path is marked twice, in one section or in two.
- The file of a marked path is missing.
- This is neither green nor red: the program exits 2.

## Result

- Exit 0 is green, exit 1 is findings, exit 2 is no verdict.
- The last line of a verdict is `book: green` or `book: <count> finding(s)`.

## Not in this check

- Section 26 against `module-tree.json` (`arch check`, `book-table-drift`).
- Area documents.
- Removed marks: a mark that was in the book at the base and is not in the book (ST-12b).
- Workflow and CI files. The command is started by hand.
