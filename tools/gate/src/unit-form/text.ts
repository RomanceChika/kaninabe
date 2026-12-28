/** The characters of a free text: hiragana, katakana, the common kanji, Latin letters, one space at a time, `、`, and `-` between two letters. Nothing else can be written, so no digit, mark or other script has to be named. */
const TEXT = /^[ぁ-ゖァ-ヺー々一-鿿A-Za-z、]+(?:(?: |(?<=[A-Za-z])-(?=[A-Za-z]))[ぁ-ゖァ-ヺー々一-鿿A-Za-z、]+)*$/;

/** A word that YAML reads as something other than a text. */
const NOT_TEXT = /^(?:true|false|null|yes|no|on|off|y|n|、+)$/i;

/** What is wrong with a free text of at most `max` characters, or undefined. The text itself is never in the answer. */
export const textError = (text: string, max: number): string | undefined => {
  if (text.length > max) return `${text.length} characters, at most ${max}`;
  if (NOT_TEXT.test(text)) return "not a text";
  return TEXT.test(text) ? undefined : "holds a character that is not kana, kanji, a Latin letter, 、, a single space or a hyphen inside a word";
};
