# `book` sees a removed mark only when it is started by hand with the base book

That something a mark of the base book said is gone is red only when the text of the book at the base is given as the fourth argument. The command is started by hand (`when` is `hand`): no workflow or hook runs it with a base book. The v3 test that runs `book` on the tree of this repository gives no base book, so a change that removes a mark and empties its entry again stays green there.
