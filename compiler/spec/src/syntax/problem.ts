/** Why a front matter is not read. The texts are fixed: they never quote the document. */
export interface Problem {
  readonly message: string;
  readonly fix: string;
}

/** A problem and where it is: a line of the file, counted from 1, or the pointer of a value. */
export interface Placed {
  readonly problem: Problem;
  readonly line?: number;
  readonly pointer?: string;
}

/** Stops the reader. */
export class Stop extends Error {
  readonly placed: Placed;
  constructor(placed: Placed) {
    super(placed.problem.message);
    this.placed = placed;
  }
}

export const PROBLEMS = {
  brokenText: {
    message: "The file holds half of a surrogate pair, which is no character.",
    fix: "Write the whole character, or remove the half.",
  },
  noFrontMatter: {
    message: "The document has no front matter.",
    fix: "Start the document with a line that is `---` alone, the declarations, and a second such line.",
  },
  openingLine: {
    message: "The opening line of the front matter holds more than `---`.",
    fix: "Write the opening line as `---` alone. A language such as `---js` is never evaluated.",
  },
  unclosed: {
    message: "The front matter has no closing line.",
    fix: "End the front matter with a line that is `---` alone.",
  },
  tooLarge: {
    message: "The front matter is larger than 1,048,576 characters.",
    fix: "Keep only declarations in the front matter and move long text to the body.",
  },
  yaml: {
    message: "The front matter is not readable YAML.",
    fix: "Check indentation, quotes and repeated keys.",
  },
  tooDeep: {
    message: "The front matter nests lists and mappings more than 64 deep.",
    fix: "Declare the inner part in a document of its own.",
  },
  marker: {
    message: "A line of the front matter is a sign to the YAML reader (`%`, `---` or `...`), which would be dropped.",
    fix: "Remove the line. The front matter is one document between two lines that are `---` alone.",
  },
  openText: {
    message: "A text without quotes goes on on the next line.",
    fix: "Write the text on one line or in double quotes. An item of a list begins with `- `, a key ends with `: `.",
  },
  twoWays: {
    message: "A value without quotes can be read in two ways: a second form of a truth value, of a number, of a date or of nothing.",
    fix: "Write `true` or `false`, a number as plain digits without a zero in front, and every text that looks like one of these in double quotes.",
  },
  lateComment: {
    message: "A comment stands behind something else on the same line. What was meant to belong to the value would be dropped.",
    fix: "Write the comment on a line of its own, or the whole value in double quotes.",
  },
  keyNoText: {
    message: "A key is a list, a mapping, a number, a truth value or nothing.",
    fix: "Write every key as a plain word, or in double quotes.",
  },
  indirect: {
    message: "The front matter uses a tag, an anchor or an alias.",
    fix: "Write the value itself where it is used, without `!`, `&` and `*` in front.",
  },
  notNormal: {
    message: "A key or a text value has a character that is written as two, where one stands for both.",
    fix: "Write the text in the Unicode form NFC.",
  },
  notMapping: {
    message: "The front matter is not a mapping.",
    fix: "Write the front matter as `key: value` lines.",
  },
  forbiddenKey: {
    message: "The front matter uses a key that is not allowed.",
    fix: "Rename the key: `__proto__`, `constructor`, `prototype` and `null` cannot be used, and neither can a key of nothing.",
  },
  forbiddenCharacter: {
    message: "The front matter holds a control, line separator, text direction or invisible character. A line break inside a text is a control character.",
    fix: "Remove the character. A text that is written over more lines must join them into one (`>-`); long text belongs to the body.",
  },
  tooLong: {
    message: "A key or a text value is too long.",
    fix: "Keep keys within 256 characters and values within 16,384, and move long text to the body.",
  },
} as const satisfies Record<string, Problem>;
