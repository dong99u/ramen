import test from "node:test";
import assert from "node:assert/strict";
import { BUBBLE, LOG, bubbleLines, speechSeconds, wrapText } from "./speech.js";

/** Ten units a letter, so widths can be read off the text. */
const measure = (text) => Array.from(text).length * 10;

test("말풍선의 글은 빈칸에서 줄을 바꾸고, 낱말 하나가 너무 길 때만 낱말 안에서 끊는다", () => {
  const table = [
    ["안녕하세요!", 190, ["안녕하세요!"]],
    ["어서 오세요! 추운데 얼른 앉으세요.", 200, ["어서 오세요! 추운데 얼른 앉으세요."]],
    ["어서 오세요! 추운데 얼른 앉으세요.", 190, ["어서 오세요! 추운데 얼른", "앉으세요."]],
    ["어서 오세요! 추운데 얼른 앉으세요.", 100, ["어서 오세요!", "추운데 얼른", "앉으세요."]],
    ["가나다라마바사아자차카타파하", 50, ["가나다라마", "바사아자차", "카타파하"]],
    ["짧은 가나다라마바사아자차 말", 50, ["짧은", "가나다라마", "바사아자차", "말"]],
    ["가나다 라마바사아자차", 50, ["가나다", "라마바사아", "자차"]],
    ["👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦", 80, ["👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦"]],
    ["", 190, []],
  ];
  for (const [text, width, lines] of table)
    assert.deepEqual(wrapText(text, width, measure), lines, `${text} @${width}`);
});

test("손님의 말풍선은 두 줄에 담기는 동안은 좁게, 길어지면 두 줄이 되도록 넓어진다", () => {
  const short = "맛있게 드세요!";
  assert.deepEqual(bubbleLines(short, measure), [short]);
  const greeting = "먼저 갈게요. 안녕히 계세요! 다음에 또 봐요";
  assert.equal(bubbleLines(greeting, measure).length, 2, "두 줄이면 넓히지 않는다");
  assert.ok(bubbleLines(greeting, measure).every((line) => measure(line) <= BUBBLE.column));

  const long = "가나다라마 ".repeat(10).trim();
  const lines = bubbleLines(long, measure);
  assert.equal(lines.length, 2, "긴 말도 두 줄");
  assert.equal(lines.join(" "), long, "글자를 잃지 않는다");
  assert.ok(lines.every((line) => measure(line) <= BUBBLE.most));

  const unbroken = "가".repeat(60);
  assert.equal(bubbleLines(unbroken, measure).length, 2, "빈칸 없는 60자도 두 줄");
  assert.equal(bubbleLines(unbroken, measure).join(""), unbroken);

  const narrow = bubbleLines(unbroken, measure, 240);
  assert.equal(narrow.length, 3, "좁은 화면에서는 화면 너비까지만 넓어지고 줄이 는다");
  assert.ok(narrow.every((line) => measure(line) <= 240));
  const brief = "가".repeat(40);
  assert.equal(bubbleLines(brief, measure, 100).join(""), brief, "화면이 기둥보다 좁아도 세 줄에 드는 글은 그대로다");
});

test("손님의 말풍선은 글자가 아무리 넓어도 세 줄을 넘지 않고, 넘친 글은 말줄임표로 끝난다", () => {
  /** A letter as wide as eight ordinary ones, like the widest single letters of Unicode. */
  const wide = (text) => Array.from(text).reduce((sum, letter) => sum + (letter === "﷽" ? 80 : 10), 0);
  const table = [
    ["﷽".repeat(60), wide, BUBBLE.most, "넓은 글자 60자"],
    ["﷽".repeat(60), wide, 300, "좁은 화면의 넓은 글자"],
    ["가".repeat(60), measure, 100, "기둥보다 좁은 화면의 60자"],
    ["가나 ".repeat(20).trim(), measure, 60, "낱말마다 줄이 바뀌는 좁은 화면"],
  ];
  for (const [text, width, most, why] of table) {
    const lines = bubbleLines(text, width, most);
    assert.equal(lines.length, BUBBLE.lines + 1, why);
    assert.ok(lines.at(-1).endsWith("…"), why + ": 말줄임표");
    const column = Math.max(BUBBLE.column, most);
    assert.ok(lines.every((line) => width(line) <= column), why + ": 말줄임표를 붙여도 너비 안");
    const kept = lines.join("").replace(/…$/, "");
    assert.ok(text.replaceAll(" ", "").startsWith(kept.replaceAll(" ", "")), why + ": 앞에서부터 차례로 남긴다");
  }
  assert.deepEqual(bubbleLines("﷽﷽﷽", wide), ["﷽﷽", "﷽"], "세 줄 안이면 그대로");
});

test("말풍선은 긴 말일수록 오래 떠 있고, 대화 기록은 그보다 늦게 사라진다", () => {
  assert.equal(speechSeconds("안녕하세요!"), 3.4);
  assert.equal(speechSeconds("가".repeat(60)), 7);
  assert.ok(speechSeconds("가".repeat(30)) > speechSeconds("가".repeat(20)));
  assert.equal(speechSeconds("가".repeat(500)), 7);
  assert.ok(LOG.seconds > speechSeconds("가".repeat(60)), "말풍선이 사라진 뒤에도 기록에서 읽을 수 있다");
});
