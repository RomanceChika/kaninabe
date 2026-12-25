# The screen-spec standard differs from the screen section of the design book

[screen-spec-writing.md](../rules/process/frontend/specification/standards/screen-spec-writing.md) was written before the generated screens of skeleton 2. Section 28 of `arch/v3/interfaces.md` is the text that the reader and the lowering follow, and they differ in these places:

- The standard writes the route as `route`, the roles as `for`, and `requires_auth` and `chrome` at the top level of the document. The reader reads `path`, `gate.roles` and `gate.requires_auth`, and has no `chrome` (section 28.1).
- `requires_auth` is optional in the standard (default `false`); the reader requires it and has no default (sections 5 and 28.1).
- `label` of a screen and of a part is optional in the standard; the lowering needs a label for a title, a part heading, a column, a button and a state that a screen shows, and a label that nothing shows is a finding (`UI2`, `P5`).
- The standard has no `container` key; the reader reads `container` (`generated` or `hand`, `generated` when it is left out), and the generated page and the hand container are different files (sections 28.1 and 28.6).
- The standard describes keys that the reader stops (`variants`, `detail`, `overlays`, forms, row links, sort, filter, confirm dialogs, `loading` / `error` / `not_found`); section 28.1 names the finding of each.

The standard is not changed here. The SBI `ST-154` (`docs/rules`) is to make the standard say what the book says, before the first module PR that implements `lower/screens`.
