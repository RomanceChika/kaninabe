# `book` does not look at which entry of a section exports which name

A mark of `book` names an entry as a whole, and what is compared is the union of the exports of the entries that the marks of a section name. A name that moves from one entry of a section to another stays green. An entry that exports a name that a mark of another entry of the same section was meant to carry is not told apart.
