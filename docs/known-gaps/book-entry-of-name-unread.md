# `book` does not always see which entry of a section exports which name

A mark of `book` without a list names an entry as a whole, and what is compared is the union of the exports of the entries that the marks of a section name. A name that moves from one such entry of a section to another stays green. A mark with a list says which names have landed in which entry, but when the `ts` blocks of a section export one name with two texts, the export of a listing entry may be any of them: two entries that have each other's text stay green.
