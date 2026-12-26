# A limit that the kind of a column does not read is dropped in silence

A `ColumnShape` of `@kaninabe/contract/test-data` may carry `values`, `min`, `max` and `maxLength` whatever its `kind` is. `admitWorld` reads `min` and `max` for `integer` and `decimal`, and `values` and `maxLength` for `text`. A limit on another kind, such as a `max` on a `date`, is not read, and nothing says so.

- **Why it is not refused here.** `admitWorld` judges a world and takes the shape as correct. Making a correct shape from a specification is the promise of the side that makes it.
- **What is missing.** No place refuses such a limit yet: neither the reading of the specification nor the making of the shape. A limit that is written and read by nobody loosens the specification in silence.
- **Where it closes.** In the unit that brings `shapeOf` of the reference side: it gives a finding, or stops, for a limit that the kind does not read.
