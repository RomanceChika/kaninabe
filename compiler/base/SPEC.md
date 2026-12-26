# base

## findings (`@kaninabe/base/findings`)

- DG-001: `checkId` returns a text that matches the check id grammar unchanged.
- DG-002: `checkId` throws on a text outside the check id grammar.
- DG-003: the factory's `error` returns the input with its check id and severity `error`.
- DG-004: the factory's `warning` returns the input with its check id and severity `warning`.
- DG-005: the factory's `missing` returns the input with its check id, severity `error` and `absent: true`.
- DG-006: the factory throws on an empty `message`.
- DG-007: the factory throws on an empty `fix`.
- DG-008: the factory throws on an empty `at.file`.
- DG-009: `hasError` is true exactly when a finding has severity `error`.
- DG-010: `sortFindings` orders by `at.file` first.
- DG-011: within one file, `sortFindings` orders by `at.pointer`.
- DG-012: within one pointer, `sortFindings` orders by `at.line`.
- DG-013: within one line, `sortFindings` orders by `check`.
- DG-014: within one check, `sortFindings` orders by `message`.
- DG-015: `sortFindings` does not change the array it is given.
- DG-016: `toCanonicalJson` prints object keys in code unit order, keys of digits only too: `"10"` comes before `"2"`.
- DG-017: `toCanonicalJson` prints array items in the given order.
- DG-018: `toCanonicalJson` throws on a function.
- DG-019: `toCanonicalJson` throws on a `Map`.
- DG-020: `toCanonicalJson` throws on a `Set`.
- DG-021: `toCanonicalJson` throws on `undefined`.
- DG-022: `toCanonicalJson` throws on a cycle.
- DG-023: `inScope` is true for every subject when the scope has `all: true`.
- DG-024: when the scope has `all: false`, `inScope` is true exactly when a listed subject has the same kind and id.
- DG-025: within one file, `sortFindings` puts a finding without `at.pointer` before one with it.
- DG-026: within one pointer, `sortFindings` puts a finding without `at.line` before one with it.
- DG-027: `sortFindings` compares `at.file`, `at.pointer`, `check` and `message` by code unit.
- DG-028: when file, pointer, line, check and message are all equal, `sortFindings` orders by the code unit order of `toCanonicalJson` of each finding.
- DG-029: `sortFindings` returns the same order for every order of its input.
- DG-030: `toCanonicalJson` prints no white space between tokens and no trailing newline.
- DG-031: `toCanonicalJson` prints `null`, `true`, `false` and finite numbers as `JSON.stringify` prints them.
- DG-032: `toCanonicalJson` throws on `NaN`, `Infinity` and `-Infinity`.
- DG-033: `toCanonicalJson` throws on a bigint.
- DG-034: `toCanonicalJson` throws on a symbol.
- DG-035: `toCanonicalJson` throws on an object that is neither a plain object nor an array, such as a class instance.
- DG-036: `toCanonicalJson` prints non-ASCII keys, sorted by code unit.
- DG-037: the factory throws on a `message` of white space only.
- DG-038: the factory throws on a `fix` of white space only.
- DG-039: the factory throws on an `at.file` of white space only.
- DG-040: `findingsFor` does not throw; a factory throws when `error`, `warning` or `missing` is called with a refused input.
- DG-041: the check id, the severity and `absent` of a returned finding come from the factory: `error` and `warning` return no `absent`, also when the input they are given carries one.
- DG-042: `toCanonicalJson` throws on an array with a hole.
- DG-043: `toCanonicalJson` throws on an object or array that has a symbol key.
- DG-044: `toCanonicalJson` throws on an array that has a key of its own other than its indexes.
- DG-045: `toCanonicalJson` prints every string, key or value, as `JSON.stringify` prints it: the same escapes, a lone surrogate as `\udxxx`, and other non-ASCII text as it is.
- DG-046: `toCanonicalJson` prints `-0` as `0`.
- DG-047: `toCanonicalJson` throws on an object or array that has a `toJSON` function, and never calls it.
- DG-048: `toCanonicalJson` prints an object with a `null` prototype as it prints a plain object.
- DG-049: `toCanonicalJson` prints an own key `__proto__` like any other key.
- DG-050: `toCanonicalJson` does not normalise a key or a string value: line breaks, a BOM and the Unicode normalisation form stay as they are.
- DG-051: the factory does not change the input object it is given.

## artifact (`@kaninabe/base/artifact`)

- AR-001: `relPath` returns a relative, `/` separated path unchanged.
- AR-002: `relPath` returns `null` for a path with a leading `/`.
- AR-003: `relPath` returns `null` for a path with a `..` segment.
- AR-004: `list` returns the files under a directory, at any depth.
- AR-005: `list` returns the files sorted by code unit.
- AR-006: `list` returns `[]` for a missing directory.
- AR-007: `read` returns the content of a file, and `null` for a missing file.
- AR-008: `has` is true for a file, and false for a missing file.
- AR-009: a tree built by `treeOf` does not change when the given record changes later.
- AR-010: a tree built by `treeOf` has nothing in `unreadable`.
- AR-011: `relPath` returns `null` for the empty string.
- AR-012: `relPath` returns `null` for a path with a trailing `/`.
- AR-013: `relPath` returns `null` for a path that contains `\`.
- AR-014: `relPath` returns `null` for a path with a `.` segment.
- AR-015: `relPath` returns `null` for a path with `//`.
- AR-016: `relPath` returns a path with `..` inside a name, such as `a..b`, unchanged.
- AR-017: `list` returns `[]` for the path of a file.
- AR-018: `read` returns `null` for the path of a folder.
- AR-019: `has` is false for the path of a folder.
- AR-020: `treeOf` throws when a key is a text for which `relPath` returns `null`.
- AR-021: `relPath` returns `null` for a path that contains a control character U+0000 to U+001F, or U+007F.
- AR-022: `relPath` returns `null` for a path that contains U+0085, U+2028 or U+2029.
- AR-023: `relPath` returns `null` for a path with a segment made only of characters that JavaScript `\s` matches.
- AR-024: `relPath` returns `null` for a path whose first segment is exactly one ASCII letter and `:`.
- AR-025: `treeOf` throws when one key is also a folder of another key, such as `a` and `a/b`.
- AR-026: `sha256Of` returns the SHA-256 of the UTF-8 bytes of the text, as 64 lower-case hex digits.
- AR-027: `sha256Of` throws on a text with a lone surrogate, which has no UTF-8 bytes.
- AR-028: a name that every JavaScript object has, such as `constructor`, `toString` or `__proto__`, is a missing file and folder unless a key of the record names it.
- AR-029: `treeOf` takes an own key of the record such as `__proto__` or `constructor` as a file like any other.
- AR-030: `relPath` returns `null` for a path that contains an unpaired surrogate.
- AR-031: `read` returns the content as the record gives it: CRLF and a leading BOM are kept.
- AR-032: `relPath` and `treeOf` keep the Unicode normalisation form of a path: a key in NFD is not found by its NFC spelling, nor the other way round.
- AR-033: `SchemaObject.reapply` takes the value `create` and no other: the type check refuses `replace`, `guarded_create` and `reassert`.

## Not promised

- No function in this unit builds a `Result`. "`ok` is false exactly when `hasError(findings)`" is a promise of whoever builds one.
- The root listing of a `FileTree` is not promised. The first unit that needs it brings it as a contract change.
- The text of a thrown error is not promised.
- The factory does not check that `at.file` has the form of a path, nor that `at.line` is 1 or more.
- What `toCanonicalJson` does with a getter, a non-enumerable property or a `Proxy` is not promised.
- What `treeOf` does with a symbol key of the record, or with a value that is not a text, is not promised.
