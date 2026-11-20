import { graphemes } from "../../shared/chat.js";

/**
 * How a guest's words are shown. Pure: `measure(text)` answers a width in the
 * same unit as the widths given here, so the rules can be tested without a canvas.
 */

/**
 * A guest's bubble in CSS pixels: the usual narrow column while two lines hold
 * the text, then wider in `step`s up to `most`, so a long typed line still
 * reads as two lines where the screen has room for it.
 */
export const BUBBLE = { column: 190, most: 480, step: 24, lines: 2 };

/**
 * The log of what was said, at the edge of the screen: `keep` lines at most,
 * each for `seconds`, then `fade` seconds of fading out.
 */
export const LOG = { keep: 6, seconds: 10, fade: 0.6 };

/** Lines no wider than `width`: broken at spaces, and inside a word only when the word alone is too wide. */
export function wrapText(text, width, measure) {
  const lines = [];
  let line = "";
  const push = () => {
    if (line) lines.push(line);
    line = "";
  };
  for (const word of text.split(" ")) {
    const next = line ? line + " " + word : word;
    if (!line || measure(next) <= width) line = next;
    else {
      push();
      line = word;
    }
    if (measure(line) <= width) continue;
    const letters = graphemes(line);
    line = "";
    for (const letter of letters) {
      if (line && measure(line + letter) > width) push();
      line += letter;
    }
  }
  push();
  return lines;
}

/**
 * The lines of a guest's bubble. `most` is the widest the screen allows. Sixty
 * letters can be far wider than sixty Korean ones, so past one line more than
 * `BUBBLE.lines` the rest is left out and the last line ends in an ellipsis.
 */
export function bubbleLines(text, measure, most = BUBBLE.most) {
  let width = BUBBLE.column;
  let lines = wrapText(text, width, measure);
  while (lines.length > BUBBLE.lines && width < most) {
    width = Math.min(most, width + BUBBLE.step);
    lines = wrapText(text, width, measure);
  }
  const keep = BUBBLE.lines + 1;
  if (lines.length <= keep) return lines;
  const last = graphemes(lines[keep - 1]);
  while (last.length > 1 && measure(last.join("") + "…") > width) last.pop();
  return [...lines.slice(0, keep - 1), last.join("") + "…"];
}

/** Seconds a guest's bubble stays up: long enough to read a full typed line. */
export function speechSeconds(text) {
  return Math.min(7, Math.max(3.4, 2.2 + graphemes(text).length * 0.08));
}
