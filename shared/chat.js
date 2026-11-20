/**
 * A typed line: what a guest may say to the cart they are in, beside the fixed
 * greetings. The room cleans and masks every line here before anyone hears it.
 * The browser runs the same code, so the solo room speaks the same way.
 */
export const lineLimits = Object.freeze({
  /** Letters as a reader counts them, so an emoji is one. */
  length: 60,
  /** UTF-8 bytes, so a `say` message stays far under `limits.messageBytes`. */
  bytes: 600,
  /** Marks stacked on one letter; the rest are dropped. */
  marks: 2,
  /** A letter of more UTF-16 units than this is dropped whole: it would draw as a row of letters. */
  graphemeUnits: 6,
  /** An emoji is one picture however many people are joined in it, so it may be longer. */
  emojiUnits: 16,
});

const segmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter("ko", { granularity: "grapheme" })
    : null;
export const graphemes = (text) =>
  segmenter
    ? Array.from(segmenter.segment(text), (part) => part.segment)
    : Array.from(text);

const encoder = new TextEncoder();
const blank = /[\s\p{Z}ᅟᅠ⠀ㅤﾠ]+/gu;
const endsInEmoji = /\p{Extended_Pictographic}[\p{Emoji_Modifier}️]*$/u;
const startsWithEmoji = /^\p{Extended_Pictographic}/u;

/** A joiner stays only where it holds one emoji together; anywhere else it is an invisible letter. */
const keepEmojiJoins = (text) =>
  text
    .split("‍")
    .reduce(
      (whole, part) =>
        whole +
        (endsInEmoji.test(whole) && startsWithEmoji.test(part) ? "‍" : "") +
        part,
    );

/**
 * The worst words, starred out. This is a courtesy for a cart that has no
 * account and no moderator, not moderation: it knows plain spellings and a mark
 * typed between the letters, and nothing more. Hiding a guest is the remedy
 * each viewer holds. Words that are also everyday words are left out on purpose.
 */
const between = "[^\\p{L}\\p{N}\\s]{0,2}";
const spelled = (word) => Array.from(word).join(between);
/** Consonant shorthand counts only on its own: inside a longer run of jamo it is some other word. */
const alone = (pair) => `(?<![ㄱ-ㅣ])(?:${spelled(pair)})+(?![ㄱ-ㅣ])`;
const anywhere = [
  ...[
    "씹할",
    "씹새",
    "씹년",
    "씹창",
    "좆",
    "좃",
    "썅",
    "미친년",
    "개새끼",
    "느금마",
    "니애미",
    "엠창",
    "짱깨",
    "쪽바리",
    "쪽발이",
    "깜둥이",
    "조센징",
    "한남충",
    "김치녀",
    "맘충",
    "틀딱",
  ].map(spelled),
  ...["ㅅㅂ", "ㅆㅂ", "ㅂㅅ", "ㅈㄹ"].map(alone),
  "f+[u*@]+c+k+",
  // not shiitake, and not the Japanese "shita", "shite", "shitsu"
  "\\b(?:bull)?sh[i1!]+t(?!a|e\\b|su)",
  "\\bbitch",
  "\\bcunt",
  "\\bn[i1]gg(?:er|a)",
  "\\bfaggot",
  "\\bfags?\\b",
  "\\bretard",
  "\\bwhore",
  "\\bslut",
  "\\ba(?:ss|rse)hole",
  "\\bpuss(?:y|ies)\\b",
  "\\bcock(?:s|sucker)?\\b",
  "\\bdickhead",
  "\\bchinks?\\b",
  "\\bkikes?\\b",
  "\\bspics?\\b",
  "\\btrann(?:y|ies)\\b",
].map((source) => new RegExp(source, "giu"));

/**
 * Spellings that sit inside ordinary words (다시 발견, 솜씨 발휘, 질병 신고, 11시 발) count
 * only at the start of a word, and not after a number.
 */
const atWordStart = [
  `${spelled("시발")}(?![점역])`,
  ...["씨바", "씨발", "씨팔", "시팔", "병신", "지랄", "창녀"].map(spelled),
  "개[새색세쉐][끼기키]",
].map((source) => new RegExp(`(^|[^가-힣0-9])((?:${source})+)`, "gu"));

const stars = (word) => "*".repeat(graphemes(word).length);

export function maskLine(text) {
  let line = text;
  for (const word of anywhere) line = line.replace(word, stars);
  for (const word of atWordStart)
    line = line.replace(word, (hit, lead, rest) => lead + stars(rest));
  return line;
}

const stacked = new RegExp(`(\\p{M}{${lineLimits.marks}})\\p{M}+`, "gu");
const pictured = /\p{Extended_Pictographic}/u;
const fits = (letter) =>
  letter.length <=
  (pictured.test(letter) ? lineLimits.emojiUnits : lineLimits.graphemeUnits);
const seen = /[^\p{M}\p{Default_Ignorable_Code_Point}\s]/u;

/** One pass over a line: nothing invisible, normalised, spaces collapsed, cut on a letter border, masked. */
function tidy(text) {
  const visible = keepEmojiJoins(
    text
      .replace(/(?!‍)\p{Cf}/gu, "")
      .replace(blank, " ")
      .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}]/gu, ""),
  )
    .normalize("NFC")
    .replace(stacked, "$1");
  const letters = graphemes(visible).filter(fits).join("").normalize("NFC");
  let line = "";
  let count = 0;
  let bytes = 0;
  for (const part of graphemes(letters.replace(/ +/g, " ").trim())) {
    bytes += encoder.encode(part).length;
    if (count === lineLimits.length || bytes > lineLimits.bytes) break;
    line += part;
    count += 1;
  }
  return maskLine(line.trim());
}

/**
 * The line as the cart hears it: with nothing invisible in it, normalised once
 * that is gone so letters typed in pieces are the letters they draw, spaces
 * collapsed, cut on a letter border at `lineLimits`, and masked. A pass can
 * leave work for another (a cut that ends a word, a star that starts one), so
 * it runs until nothing changes: a line the typist's browser cleaned is one the
 * room leaves as it is. An empty string means there was nothing to say.
 */
export function cleanLine(value) {
  if (typeof value !== "string") return "";
  let line = tidy(value);
  for (let pass = 0; pass < 8; pass += 1) {
    const again = tidy(line);
    if (again === line) break;
    line = again;
  }
  return seen.test(line) ? line : "";
}
