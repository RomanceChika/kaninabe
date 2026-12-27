# spec

## syntax (`@kaninabe/spec/syntax`)

The text of one document: its front matter, the kind it names, and its keys and values against a schema. The limits and the forbidden characters come from `legacy/spec-tools/lib/io/front-matter.ts` and `legacy/spec-tools/lib/model/safe-frontmatter.ts`; what reads two ways, and what an omission means, from section 5 of the interface book.

Where the front matter is (`sniffKind`, and `parseWith` in the same way):

- SY-001: a text whose first line does not start with `---` has no front matter: `sniffKind` returns `ok: true`, value `null` and no finding.
- SY-002: a first line that starts with `----` opens no front matter.
- SY-003: one U+FEFF before the opening line is skipped.
- SY-004: the opening line is `---` followed only by spaces and tabs, and a line may end with CR LF.
- SY-005: an opening line with other characters after `---` gives `SYN1`.
- SY-006: the front matter ends at the next line that is `---` followed only by spaces and tabs, and nothing after that line is read but for SY-031.
- SY-007: a front matter with no closing line gives `SYN1`.
- SY-031: half of a surrogate pair anywhere in the text gives `SYN1`: in the body, and in a text without front matter too.

What a readable front matter is:

- SY-008: a front matter whose lines between the opening and the closing line, without the last line feed, are longer than 1,048,576 UTF-16 code units gives `SYN1`.
- SY-009: a front matter that is not readable YAML gives `SYN1`. A key that is written twice is such a one.
- SY-010: a YAML tag, however it is written, an anchor, an alias and a merge key (`<<`) give `SYN1`.
- SY-011: a line that begins with `%`, `---` or `...` gives `SYN1`: the YAML reader takes it for a sign to itself.
- SY-012: a front matter whose content is a list, or one value, gives `SYN1`.
- SY-013: a text without quotes that YAML 1.1 or YAML 1.2 reads as a truth value, a number, a date, a time or nothing gives `SYN1`, unless it is `true`, `false`, nothing at all, or a number of plain digits: an optional `-`, no zero in front, an optional fraction, not `-0`, and a number that JavaScript does not round (a whole number lies within 9007199254740991 on either side of 0, and a fraction is printed back as the same number: `0.1` is one). The same text in quotes is a text. As a key, `on` is read as a text.
- SY-014: a key `__proto__`, `constructor`, `prototype` or `null`, at any depth, gives `SYN1`.
- SY-029: a `#` that begins a comment behind anything else on its line gives `SYN1`. A line that holds only a comment is accepted.
- SY-054: a text without quotes that goes on on the next line gives `SYN1`. A text in quotes and a block text may go on when the lines join into one: a line break that stays in the value is a forbidden character of SY-015.
- SY-055: a value that is more than 64 deep gives `SYN1`. The mapping of the front matter is the first level, and a value in a list or a mapping is one level below it.
- SY-056: a front matter of the full size of SY-008 is read in seconds, whatever stands in it.
- SY-030: a key that is a list, a mapping, a number, a truth value or nothing gives `SYN1`, with a `:` behind it or without.

The character gate:

- SY-015: a key or a text value, at any depth, that holds a forbidden character gives `SYN1`. The forbidden characters are U+0000–U+0008, U+000A–U+001F, U+007F–U+009F, U+2028, U+2029, U+200E, U+200F, U+202A–U+202E, U+2066–U+2069, U+2800, U+FFF9–U+FFFB, half of a surrogate pair, and every character with the Unicode property Default_Ignorable_Code_Point, which shows nothing.
- SY-016: U+0009 in a text value is accepted.
- SY-017: a key that, once read, is longer than 256 UTF-16 code units gives `SYN1`.
- SY-018: a text value that, once read, is longer than 16,384 UTF-16 code units gives `SYN1`.
- SY-028: a key or a text value that is not in the Unicode form NFC gives `SYN1`.
- SY-032: a forbidden character of SY-015 that stands in a line of the front matter, a comment too, gives `SYN1`. A CR at the end of a line is no such character.

The kind (`sniffKind`):

- SY-019: a `doc_type` that is one of the 22 kind ids gives `ok: true`, that id as the value, and no finding.
- SY-020: a front matter without `doc_type` gives `SYN2`. An empty front matter is one.
- SY-021: a `doc_type` that is not a text gives `SYN2`.
- SY-022: a `doc_type` that is a text but not one of the 22 kind ids gives `SYN2`. `term_ledger` is such a text.
- SY-023: no key other than `doc_type` is compared with a schema.

A refusal with `SYN1` or `SYN2`:

- SY-024: it is `ok: false` with exactly one finding, of severity `error`, whose `at.file` and subject are the `file` argument.
- SY-025: the finding says where. `SYN2` has `at.pointer` `doc_type`. `SYN1` has the pointer of the value that the character gate stops or that is too deep (but the line, when it is so deep that the YAML reader gives up), and for a key of SY-014 or of the character gate the pointer of the mapping that holds it (`""` is the mapping at the top); every other `SYN1` has the line instead: its `message` begins with `Line `, the number of the line in the file and a colon. A front matter that is too large, that holds a list or one value, or that the YAML reader gives up without a line has neither. A character of SY-031 or SY-032 that stands in the file as itself has the line, and a `?` with no name has one of the two.
- SY-026: no text of a finding (`message`, `fix`, `at.pointer`) holds a forbidden character.
- SY-027: when `file` is more than white space, `sniffKind` and `parseWith` do not throw, whatever the text is.

The keys and values against a schema (`parseWith`):

- SY-033: a front matter that fits the schema gives the values as they are written. A mapping that has an `s.object` also has its pointer as `$at`: `""` for the top, `a.b[0].c` below.
- SY-034: a text without front matter gives `SYN1`, and a text that `sniffKind` refuses with `SYN1` gives the same finding.
- SY-035: the key `doc_type` of the top is skipped, whatever it holds.
- SY-036: a key that the schema does not name gives `SYN3`, at any depth.
- SY-037: a key that the schema names, without `s.opt` and `s.unsupported`, and that is left out gives `SYN4`. A key with `s.opt` that is left out is not in the value.
- SY-038: a value of another form than the schema says gives `SYN5`. A text, a name and an expression are a text that is not only white space; an integer is held exactly and lies in its range; `s.oneOf` takes its own texts, letter for letter.
- SY-039: a key that is written with nothing behind it gives `SYN5`, with `s.opt` too: it is not left out.
- SY-040: a condition is an expression or `true` without quotes, which is "no condition" and stays `true` in the value. `false`, and a text that is only `true` or `false`, give `SYN5`.
- SY-041: `requires` gives `SYN6` when the key is there and the one it needs is not; with `when`, only while that key has that value, as it is written: `"true"` stands for the truth value too, and `"1"` for the number however it is written. For SY-041 to SY-043, a key is there when it is written, with nothing behind it too.
- SY-042: `excludes` gives `SYN6` when both keys are there.
- SY-043: `one_of` gives `SYN6` unless exactly one of its keys is there.
- SY-044: a key with `s.unsupported` that is there gives `SYN7`, whatever it holds.
- SY-045: every problem of `SYN3` to `SYN7` is reported, each with the pointer of the key, and there is no value when there is one. A finding of `one_of` has the pointer of the mapping, `""` at the top. The order of the findings is not promised.
- SY-046: `at` gives the pointer that a finding about that child has.

The schema:

- SY-047: `keysOfSchema` gives every key path in declaration order, a key before the keys inside it. A path has no index and no key of an `s.map`: `events.guard`. `omitted` is there exactly for a key with `s.opt`. `type` is the name of the function of `s` that made the schema, `doc` the text it was given (empty when none), and `expr` the position of an expression or a condition, also of one inside lists and mappings.
- SY-048: `defineKind` returns the object that it is given. It throws for a `docType` that is not the `id`, for a body that is no `s.object`, and for one with the key `doc_type` at the top.
- SY-049: `defineKind` throws when one of these keys may be left out: `events.guard`, `events.by`, `machines.events.guard` and `machines.events.by` of a `state_spec`; `reads.by`, `reads.scope`, `reads.when`, `creates.by`, `creates.when`, `writes.by`, `writes.fields`, `writes.when`, `deletes.by` and `deletes.when` of an `access_spec`; `gate.requires_auth` and `gate.roles` of a `screen_spec`.
- SY-050: `defineKind` throws when one of these keys is declared `neutral`: `reads` of an `access_spec`, `fields.max_length` and `fields.session` of an `entity_spec`, `paging` of a `query_spec`.
- SY-051: `defineKind` throws when the schema has the place of a key of SY-049 or SY-050 but not the key, or has the key as not supported. The place is the key in front of it (`events` of `events.guard`), whatever the schema says it holds; for `reads` and `paging` it is the front matter itself, which is always there.
- SY-052: `defineKind` throws when the place of a key of SY-049 or SY-050, or a place around it, is declared `neutral`.
- SY-053: a function of `s` and `keysOfSchema` throw for a schema that `s` did not make, and `s.object` throws for an empty key, a key `$at` and a key that holds a `.`.
- SY-057: a schema does not change after it is made: a later change to the fields, the range, the values or the relations that were given to `s` changes nothing. The kind that `defineKind` gives back cannot be changed.

## The layer units (`@kaninabe/spec/product`, `domain`, `access`, `data`, `ops`, `ui`)

The schema of each kind that has one, as one const for each layer. A kind takes the keys that the unit `model` reads in this version, and no other: a key that says something and changes nothing would mislead the one who wrote it. The unit of work that reads a key adds it. What a key is for stands in its schema file, and what an omission means comes from section 5 of the interface book. The findings below are about a front matter that the reading above takes: one that it refuses gives the `SYN1` of that reading (SY-034), whatever its keys are.

- SY-058: the entry of a layer unit exports one const and nothing else: `PRODUCT_KINDS` (`product_roots`), `DOMAIN_KINDS` (`entity_spec`, `state_spec`, `action_spec`), `ACCESS_KINDS` (`role_spec`, `access_spec`), `DATA_KINDS` (`data_table`, `query_spec`), `OPS_KINDS` and `UI_KINDS` (empty). The value at a key is the kind of that id, and stands in the layer that `module-tree.json` gives it.
- SY-059: `standard` of a kind is a file of this repository that speaks of the kind.
- SY-060: each kind has the keys of this table. `?` stands behind a key that may be left out and whose omission is `neutral`, `?strict` behind one whose omission is `strict`. The expressions stand in the positions `guard`, `reads_when` (`when`), `index_where` (`where`) and `query_filter` (`filters`).

| kind | keys |
|---|---|
| `product_roots` | `scope`, `id`, `roots` (`specs`), `migrations?` (`opening`, `closing`), `uses` |
| `entity_spec` | `scope`, `id`, `entity`, `table?`, `fields` (`name`, `type`, `required?`, `auto?`, `session?strict`, `max_length?strict`, `unbounded?strict`, `min?`, `max?`; `personal` is not supported) |
| `state_spec` | `scope`, `id`, `state_machine`, `states` (`id`), `initial`, `final`, `events` (`id`, `from`, `to`, `by`, `guard`) |
| `action_spec` | `scope`, `id`, `handles`, `input`, `errors` (`inherits`) |
| `role_spec` | `scope`, `id`, `roles` (`id`, `kind?strict`, `claim?strict`) |
| `access_spec` | `scope`, `id`, `entity`, `reads` (`by`, `scope`, `when`) |
| `data_table` | `scope`, `id`, `table`, `entity?`, `framework?`, `internal?`, `ddl_migration`, `indexes?` (`name`, `on`, `unique?`, `where?`), `functions?` (`name`, `shape`, `migration`) |
| `query_spec` | `scope`, `id`, `name`, `for`, `source`, `scope_used`, `returns`, `filters?`, `sort?`, `paging`, `projection` |

- SY-061: a key of SY-060 without `?` that is left out of a mapping that is there gives `SYN4`, but for `personal`.
- SY-072: a key of SY-060 with `?` may be left out, and may be written, whatever other keys are there, but for what SY-066, SY-067 and SY-068 say.
- SY-062: a key that is not in SY-060, and is not the `doc_type` of the top, gives `SYN3`, one that a standard names too: a label, `test_cases`, `implies`, `creates`, `writes`, `deletes`, `errors.additional`, `bounded_by`.
- SY-063: `personal` of a field gives `SYN7`, whatever it holds.
- SY-064: these keys take these words only, and another gives `SYN5`: `scope` of a document `common` (`backend` for `action_spec`, `data_table` and `query_spec`), `uses` the 14 groups of `KindGroup`, `errors.inherits` `common`, `kind` of a role `authenticated_default`, `scope` of a read rule `all` and `none`, `framework` `domain_events`, `shape` `transition` and `list`, `scope_used` `all`, `returns` `many`, `paging` `cursor`.
- SY-065: `guard` of an event and `when` of a read rule must be written: an expression, or `true` for no condition. Left out they give `SYN4`; `false`, a text that is only `true` or `false`, and an empty text give `SYN5`.
- SY-066: a field does not have both `max_length` and `unbounded` (`SYN6`). `max_length` is a whole number of 1 or more, and `unbounded` is the reason, a text that is not only white space.
- SY-073: `min` and `max` of a field are whole numbers with no range of their own: every one that SY-013 lets a document write, so from -9007199254740991 to 9007199254740991. One beyond that gives `SYN1`, for `max_length` too.
- SY-067: a role has exactly one ground, `kind` or `claim`. None and both give `SYN6`.
- SY-068: a table has either `entity`, or `internal` and `framework` together. Anything else gives `SYN6`.
- SY-069: the type of a parsed value has the keys of its kind: what `parseWith` gives for a kind of a layer is read without a cast.
- SY-070: an item of `final`, `from`, `by`, `input`, `on`, `for`, `filters`, `sort` and `projection`, and `where` of an index, are texts. `true` for no condition is not taken there: it gives `SYN5`, as a number does.
- SY-071: `reads` must be written (`SYN4`). An empty list is accepted, and says that nobody reads.

## Not promised

- The wording of `message` and `fix`, but for the line number of SY-025.
- Which problem is reported when a front matter has more than one that gives `SYN1`.
- What happens with a `file` that is empty or only white space.
- That a name is spelled as a name: `s.name` takes any text that is not only white space, and the units that look the name up check it.
- U+0009 in a key, and in a comment.
- The order of the keys of an `s.map`: JavaScript puts a key of digits only first.
- A pointer that is unique when a key is empty or holds a `.` or a `[`.
- That a text field has either `max_length` or `unbounded`: the schema language cannot say it, and the unit `model` does.
- What a file without front matter means: `sniffKind` says `null`, and who reads the files of a product decides.
- That an expression can be read: that is the work of the module `expr`.
- What a key left out with `strict` means to the reader of the value: the module that reads it takes the strict side.
- That a group of `uses` is one that this version can read, that `internal` is `true`, that `max_length`, `unbounded`, `min` and `max` fit the type of the field, that `min` is not above `max`, that a name is there once, that a list is not empty, and that a name, a type, a sort key or a path means something: the unit `model` looks at what a value means.

## model (`@kaninabe/spec/model`)

The types of a specification that was read, its names, and the reading of `product.md` and of the tree of the specs. In this version `readSpec` finds the documents of the domain and says so; resolving them into the types comes with the next unit, and the other groups (actions, queries, tables and the rest) after it. The table-name rule comes from `legacy/spec-tools/lib/model/table-name.ts`; the rest from sections 5.3 and 7 of the interface book. SM-002 to SM-006 say what the types refuse where a value is written as one of them, in code that is compiled with the options of `tsconfig.base.json` and that has no `any`, no type assertion (`!` is one), no type predicate and no comment that switches an error off.

- SM-001: the entry exports the 45 types that section 7 of the book declares, the type `RawDoc`, the tables `KINDS` and `PLACEMENTS`, and the functions `aggregateOf`, `tableNameOf`, `subjectOf`, `keysOf`, `parseDoc`, `readProduct`, `wantedGlobs` and `readSpec`. The 12 kinds of SM-005 have no name here. The 45 types stand in `types.ts`, and those 12 in `frames.ts`.
- SM-002: `CompleteSpec` is a `Spec` in which no group can be `blocked`. A `Spec` is not taken where a `CompleteSpec` is asked for; the other way round it is.
- SM-003: every `Ref` in these types is a `Ref` of an `Aggregate`, an `Event`, a `Field`, a `Query` or a `Role`. Such a `Ref` has a target, never `null` or `undefined`, and the origin of the place that names it. `Ref<T>` itself says no more of its target than `T` does: with a `T` that allows `null`, `null` is a target.
- SM-004: a key of these types cannot be left out, but for `Blocked.on` and the four `Field.limits`. So the `guard` of an `Event` and the `when` of a `ReadRule` or an `AccessRule` are always written: `null` says that the document says "no condition".
- SM-005: the types of the 12 kinds of declaration that no module reads yet (exclusion, trigger, notification, job, config, auth, guarantee, external, surface, usecase, ux principles, design tokens) have a key that has no name outside. So an object that is written out with the names of its keys is refused as one of them, alone or in a list, and an empty list is taken. Each has an `origin`.
- SM-006: every key and every list of these types is `readonly`.
- SM-007: `aggregateOf` gives the aggregate of the specification whose own `name` is the name that is asked for, whatever its entity is called and whichever groups are blocked.
- SM-008: `aggregateOf` throws for a name that no aggregate has, and the message holds the name as a JSON text.
- SM-009: `tableNameOf` gives the table that the entity names, as it is written.
- SM-010: without such a name, `tableNameOf` gives the plural of the entity: `es` behind `s`, `x`, `z`, `ch` and `sh`, `ies` for a `y` behind any other sign than `a`, `e`, `i`, `o` and `u`, and `s` otherwise.
- SM-011: `subjectOf` gives the kind and the id that it is given.
- SM-012: `KINDS` holds every kind that a layer unit declares, under its id, and cannot be written to. It is frozen, and its kinds stand in the order product, domain, access, data, ops, ui, those of one unit as the unit declares them.
- SM-013: `parseDoc` and `keysOf` read a document and list the keys with the schema that `KINDS` has for the kind.
- SM-014: `PLACEMENTS` says where a kind lives: `product.md`, and the directory `domain` right below the root of the specs for roles, entities, state machines, access rules and invariants, in this order. No kind has two places. A document may stand at any depth below the directory. The guide of the product is `none` and that of the domain `prose`, the product comes first, and neither resolves after anything.
- SM-015: `wantedGlobs` asks for the whole tree below `roots.specs`, as the one glob `<specs>/**/*`, so that `readSpec` can name what stands in a wrong place. Without a root, or with one that SM-017 refuses, it asks for nothing.
- SM-016: `readProduct` gives what `product.md` says and where each part of it stands. What this version has no key for is empty when it is a list (`targets`) and `null` otherwise (`name`, `summary`, `implemented` and the other roots), and `at` names the key all the same. `migrations` is `null` when the file does not have it.
- SM-017: `readProduct` refuses a file that is not one document of the kind `product_roots` (`P0`), and looks at the keys only of one that is. It refuses, with its findings alone, what the module `syntax` refuses; and then an id that SM-026 refuses (`P4`), a group that `uses` names again (`P6` at every item behind the first), a `roots.specs` or a migration that is no relative path of parts made of ASCII letters, digits, `_`, `.` and `-`, with one `/` between two parts and no part that is empty, `.` or `..` (`P4`), and one file as both migrations (`P6`). The kind is named at `doc_type`, beside the findings of SM-023, and the one file at `closing`.
- SM-018: a group in `uses` is not supported yet: `P5` at its place, and its status is `blocked`, with the reason `missing` when no document of it was found, and `invalid` when there is one, wherever it stands, because each is refused (SM-022). What to do is to take the group out of `uses`, but for `data_tables`, which SM-019 asks for. A group that `uses` leaves out is `unselected`. A kind belongs to the group with its name (`action_spec` to `actions`, `data_table` to `data_tables`), and `screen_spec` and `chrome_spec` belong to `screens`.
- SM-019: `complete` is `null` for every product, and at least one finding is an error. `uses` without `data_tables` is `P7`. It stands at the product.
- SM-020: this version resolves no document of the domain, so `spec` is `null` and the domain `blocked` for every product, and an error always says why. Each document of the domain that stands in its place is `P5` at `doc_type`. When there is none, and nothing of SM-022, SM-023 or SM-024 is wrong with the domain either, the domain is `missing`, which is `P7` at the product. Otherwise it is `invalid`: a file or a document that is refused in the directory of the domain, and a document of one of its kinds that is refused elsewhere, belong to the domain. What is wrong elsewhere does not, not even a file whose kind cannot be read, and prose does not count as a document.
- SM-021: a declaration that no file wrote is held to the same rules: `implemented` is `P5`, an empty list too, and a missing `roots.specs`, or one that SM-017 refuses, is `P7` at the product, beside the one of SM-020, because no document is found. A finding stands at the place that the declaration gives (`$at`, `at`).
- SM-022: nothing below the root of the specs is passed over in silence, whatever its name. A file without the ending `.md` and a document that stands outside of the place of its kind are `P0`; a document of a kind that has no place in this version is `P5`, `auth_spec` among them (the row of section 28.1 of `arch/v3/interfaces.md` that says `P0` for it is to be corrected). Prose is taken, and what stands outside of the root is not looked at. What is wrong with the kind or its place is named at `doc_type`, also when the module `syntax` does not know the kind (its finding), and the ending at the file, of which nothing else is looked at then.
- SM-023: one file is one document. A line of three or more dashes, alone or with a text behind a blank, with or without blanks in front, or a line that begins, after blanks and signs, with `doc_type` and, behind it or behind more signs, a `:` (also `doctype`, `doc-type` and `doc type`, in capitals too), that stands outside of the block at the start of the file is `P0`, in a document and in prose: one finding for the dashes and one for the kind, however many lines there are. A line ends with LF, CR LF or CR. A file whose block at the start the module `syntax` refuses has the findings of that module alone. One U+FEFF at the very start is skipped (SY-003), and a second one is a blank, so the block behind two of them does not stand at the start. A blank is what `\s` takes in a pattern of JavaScript, and any number of blanks and signs may stand together. A sign is what is neither `\p{L}` nor `\p{N}` in such a pattern, a letter or a number of any script, so `1. doc_type:` and `① doc_type:` are sentences. Which characters are letters and numbers is what the Node that runs it says. A character that a newer Unicode adds was a sign before and gave `P0`.
- SM-024: a path below the root of the specs, or one that holds the root, that cannot be read is `P7`, with the reason in the message, and so is a file that ends with `.md`, is listed and gives no text (an empty one is prose). At, above or below the directory of the domain it makes the domain `invalid`, also without a document; elsewhere it does not. A path outside of the root is not named.
- SM-025: the findings of `readProduct` and of `readSpec` are sorted as `sortFindings` sorts them.
- SM-026: the id of `product.md` is made of lower-case letters and digits, begins with a letter, and may join its parts with one `-` or `_` (`P4`).
- SM-027: a finding that this module makes (`P0` and `P4` to `P7`; those of the module `syntax` stay as they are) names in its subject whom it concerns: the file, or the path that cannot be read, for what is wrong with it as a whole, with its kind, its block or its place, and the product, whose id is `product`, for everything else. Its message says what is wrong, with the name, the path, the kind or the key that it is about, when there is one, between backticks, and its fix what to do. A file as a whole and the product as a whole are the pointer `""`.

Not promised by `model`:

- That a name is spelled as a name, or is short enough for a database: resolving the domain checks it.
- That a document of the domain has the keys of its kind: this version looks at its `doc_type` and at the text around its block alone.
- That `readSpec` looks again at the id, the targets, the migrations, the other roots of a declaration, or at a group that is there twice: `readProduct` does, for the ones that it makes.
- That the shell finds every file: `readSpec` looks at the ones that it is given, and whether `**` takes a name that begins with `.` is for the shell to see to.
- That every document without a kind was meant as prose: a file that has neither a block nor a `doc_type` of SM-023 is prose.
- That `migrations` is there beside `data_tables`, or that the opening one is the first of all files and the closing one the last.
- That two aggregates have different names, or two entities different tables, and which aggregate `aggregateOf` gives when two have the name.
- That a `CompleteSpec` was made by reading a product: the types refuse one that is blocked, not one that is made by hand.
- That no code gets around SM-002 to SM-006. TypeScript has ways that no type can close, and they are open here too: a value that is written to under a wider type, a key that a function is given, `new Array(1)`.
- That a `Field` of a text without `maxLength` was declared without a bound on purpose: the reading of a product checks it.
