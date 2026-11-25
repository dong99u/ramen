import assert from "node:assert/strict";
import test from "node:test";
import { eventsFor } from "../src/analytics.js";
import { places } from "../src/play/index.js";
import { playRefusal } from "../src/play/words.js";
import { playLine } from "../src/play/index.js";
import { bookCaption, bookModel, freshBook, isComplete, kanjiNumber, pressed, readBook, sealDate, sealedIds, wearsSeal } from "../src/rally/book.js";
import { bookHtml, momentHtml, pageHtml } from "../src/rally/sheet.js";
import { REGULAR_KEY, ate, freshRegular, loadRegular, readRegular, saveRegular, visit } from "../src/regular.js";
import { STANDS, standIndex, useSpot, withSeal } from "../shared/rally.js";

const day = (n) => new Date(2026, 10, n, 21, 30).getTime();
const ids = STANDS.map((stand) => stand.id);

test("고슈인초: 찍은 날과 함께 한 장씩 차고, 같은 곳을 두 번 들어도 처음 날짜가 남는다", () => {
  let book = freshBook();
  const first = pressed(book, "cart", day(25));
  assert.deepEqual([first.fresh, first.book.seals, first.book.doneAt], [true, { cart: day(25) }, null]);
  const again = pressed(first.book, "cart", day(26));
  assert.deepEqual([again.fresh, again.book.seals.cart], [false, day(25)]);
  assert.equal(pressed(first.book, "no_such_stand", day(26)).book, first.book, "표에 없는 곳은 책에 들지 않는다");
  book = first.book;
  for (const id of ids.slice(1, -1)) book = pressed(book, id, day(26)).book;
  assert.deepEqual([isComplete(book), wearsSeal(book), sealedIds(book)], [false, false, ids.slice(0, -1)]);
  book = pressed(book, ids.at(-1), day(27), true).book;
  assert.deepEqual([isComplete(book), wearsSeal(book), book.doneAt], [true, true, day(27)]);
  assert.equal(pressed(book, ids[0], day(28), true).book.doneAt, day(27), "다 채운 날은 처음 그날이다");
});

test("고슈인초: 책은 단골의 기록 안에 있고, 깨진 칸은 버리되 이 빌드가 모르는 스탬프대의 도장은 간직한다", () => {
  assert.deepEqual(freshRegular().goshuin, { seals: {}, doneAt: null });
  for (const raw of [null, 3, "x", [], { seals: 4 }, { seals: [1] }]) assert.deepEqual(readBook(raw), freshBook(), JSON.stringify(raw));
  const kept = readBook({ seals: { cart: day(1), arcade_gate: day(2), "Bad Id": day(3), cat: "soon", lane: -5 }, doneAt: "then" });
  assert.deepEqual(kept, { seals: { cart: day(1), arcade_gate: day(2) }, doneAt: null });
  assert.deepEqual(sealedIds(kept), ["cart"], "방에는 표에 있는 곳만 말한다");
  // The same record keeps the visits, the bowls, the stamp card and the book: none of them loses the other.
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  let record = visit(loadRegular(storage), day(1)).record;
  record = { ...record, goshuin: pressed(record.goshuin, "festival", day(1)).book };
  record = ate(record, "miso", day(1)).record;
  saveRegular(storage, record);
  const back = loadRegular(storage);
  assert.deepEqual([back.goshuin.seals, back.stamps, back.visits], [{ festival: day(1) }, ["miso"], 1]);
  assert.equal(JSON.parse(store.get(REGULAR_KEY)).goshuin.seals.festival, day(1));
  assert.deepEqual(readRegular({ visits: 2, stamps: ["miso"] }).goshuin, freshBook(), "책이 없던 예전 기록");
});

test("고슈인초: 날짜는 붓으로 쓰는 대로, 그리고 읽는 대로", () => {
  assert.deepEqual([1, 9, 10, 11, 20, 25, 30, 31].map(kanjiNumber), ["一", "九", "十", "十一", "二十", "二十五", "三十", "三十一"]);
  assert.deepEqual(sealDate(new Date(2026, 10, 25, 23, 59).getTime()), { era: "令和八年", day: "十一月二十五日", plain: "2026. 11. 25." });
  assert.deepEqual(sealDate(new Date(2027, 0, 1).getTime()), { era: "令和九年", day: "一月一日", plain: "2027. 1. 1." });
  assert.equal(sealDate(new Date(2019, 4, 1).getTime()).era, "令和元年");
});

test("고슈인초의 모양: 스탬프대마다 한 장이고, 찍은 장에는 붉은 도장과 붓글씨와 날짜가, 아닌 장에는 자리만 있다", () => {
  const book = pressed(pressed(freshBook(), "cat", day(25)).book, "park", day(26)).book;
  const model = bookModel(book, "park");
  assert.deepEqual([model.count, model.total, model.complete, model.worn], [2, STANDS.length, false, false]);
  assert.deepEqual(model.pages.map((page) => page.id), ids, "표의 순서대로");
  assert.deepEqual(model.pages.filter((page) => page.sealed).map((page) => [page.id, page.date.plain, page.fresh]), [["cat", "2026. 11. 25.", false], ["park", "2026. 11. 26.", true]]);
  assert.equal(bookCaption(model), `${STANDS.length}곳 가운데 2곳의 도장을 받았어요. ${STANDS.length - 2}곳이 남았어요.`);
  assert.equal(bookCaption(bookModel(freshBook())), "골목과 공원 곳곳의 스탬프대에서 도장을 받아 보세요.");

  const sealed = pageHtml(model.pages[standIndex("cat")]);
  assert.match(sealed, /class="gs-page sealed"[^>]*data-stand="cat"/);
  assert.match(sealed, /filter="url\(#gs-red\)"[\s\S]*>猫<\/text>/, "붉은 도장에 그곳의 글자");
  for (const char of "路地の猫奉拝令和八年十一月二十五日") assert.ok(sealed.includes(`>${char}</text>`), `붓글씨 ${char}`);
  assert.match(sealed, /<figcaption><b>고양이 골목<\/b><small>2026\. 11\. 25\.<\/small>/);
  const blank = pageHtml(model.pages[standIndex("clock")]);
  assert.match(blank, /class="gs-page blank"/);
  assert.equal(blank.includes("gs-red") || blank.includes("gs-brush"), false, "찍지 않은 장에는 먹도 인주도 없다");
  assert.match(blank, /gs-faint[\s\S]*>時<\/text>[\s\S]*<small>아직<\/small>/, "어디의 도장이 올 자리인지는 흐리게 보인다");
  assert.match(pageHtml(model.pages[standIndex("park")]), /class="gs-page sealed gs-fresh"/, "방금 찍은 장");

  const html = bookHtml(model);
  assert.equal(html.match(/<li class="gs-page/g).length, STANDS.length);
  assert.match(html, new RegExp(`gs-cover[\\s\\S]*御朱印帳[\\s\\S]*<b>2</b><i>/</i>${STANDS.length}<`));
  assert.equal(html.includes("満"), false, "다 채우지 않은 책의 표지에는 満願이 없다");
  assert.match(html, /단골 도장과는 다른 책이에요/, "단골 도장과 헷갈리지 않게 말해 둔다");
  assert.match(momentHtml(model.pages[standIndex("park")], model), new RegExp(`gs-fresh[\\s\\S]*<b>公園</b> 어린이공원 도장 <i>2 / ${STANDS.length}</i>`));
});

test("고슈인초: 다 채운 책은 満願을 달고, 나중에 스탬프대가 늘어도 표는 그대로다", () => {
  let book = freshBook();
  for (const id of ids) book = pressed(book, id, day(20), id === ids.at(-1)).book;
  const full = bookModel(book);
  assert.deepEqual([full.complete, full.worn, full.doneDate.plain], [true, true, "2026. 11. 20."]);
  assert.match(bookHtml(full), /gs-cover worn[\s\S]*>満<\/text>[\s\S]*>願<\/text>[\s\S]*2026\. 11\. 20\. 만원/);
  assert.equal(bookCaption(full), "모든 스탬프대를 돌았어요. 満願! 이름표에 붉은 도장이 붙어요.");
  // What the book of a guest who finished an earlier, smaller rally looks like: the mark stays, the new pages are blank.
  const { [ids.at(-1)]: later, ...earlier } = book.seals;
  const grown = bookModel({ seals: earlier, doneAt: book.doneAt });
  assert.deepEqual([grown.complete, grown.worn, grown.count], [false, true, STANDS.length - 1]);
  assert.equal(bookCaption(grown), "새 스탬프대가 생겼어요. 1곳이 남았어요.");
});

/** The play view of a guest on their feet at (x, z) in a room that takes `kinds`. */
const viewAt = ({ x, z }, { seals = 0, kinds = ["goshuin"] } = {}) => {
  const me = { id: "me", x, z, yaw: 0, stool: null, visit: { phase: "street" }, ...(seals ? { seals } : null) };
  return { now: 1000, sky: "rain", me, eating: false, asking: false, cooling: {}, rules: {}, cart: { guests: [me], waiting: [], held: [] }, kinds, staged: [] };
};

test("고슈인의 키: 찍지 않은 스탬프대 앞에서만 뜨고, 이미 찍은 곳은 까닭을 말하며, 예전 방에서는 아예 없다", () => {
  const cat = useSpot(STANDS[standIndex("cat")]);
  const mine = (view) => places(view).filter((spot) => spot.kind === "goshuin");
  const spots = mine(viewAt(cat));
  assert.equal(spots.length, STANDS.length);
  const here = spots[standIndex("cat")];
  assert.deepEqual([here.label, here.off, here.status, here.away], ["도장 찍기", null, "고양이 골목 스탬프대예요.", 0]);
  assert.deepEqual(here.stand, cat, "한두 걸음 밖에서 누르면 그 앞까지 걸어간다");
  assert.deepEqual(spots[standIndex("lane")].off, { reason: "far" });
  const done = mine(viewAt(cat, { seals: withSeal(0, standIndex("cat")) }))[standIndex("cat")];
  assert.deepEqual(done.off, { reason: "stamped" }, "이미 찍은 곳에는 키가 없다(play/focus.js)");
  assert.equal(playRefusal({ ...done.off, play: "goshuin" }), "이 스탬프대의 도장은 이미 받았어요.");
  assert.deepEqual(mine(viewAt(cat, { kinds: ["clap", "can"] })), [], "스탬프 랠리를 모르는 방에서는 키가 뜨지 않는다");
});

test("고슈인의 말과 집계: 도장 하나, 그리고 책을 채운 도장", () => {
  const names = new Map([["a", "동규"]]);
  const press = { kind: "played", play: "goshuin", id: "a", stand: "cat", t: 1 };
  assert.equal(playLine(press, { myId: "a", names }), "고양이 골목 도장을 찍었어요.");
  assert.equal(playLine(press, { myId: "b", names }), "동규 님이 고양이 골목 도장을 찍었어요.");
  assert.equal(playLine({ ...press, full: true }, { myId: "b", names }), "동규 님이 고양이 골목 도장으로 고슈인초를 다 채웠어요.");
  assert.deepEqual(eventsFor(press, "a", { guests: 2 }), [["goshuin_stamped", { stand: "cat", full: false }]]);
  assert.deepEqual(eventsFor({ ...press, full: true }, "a", { guests: 2 }), [
    ["goshuin_stamped", { stand: "cat", full: true }],
    ["goshuin_completed", { stand: "cat" }],
  ]);
  assert.deepEqual(eventsFor(press, "b", { guests: 2 }), [], "다른 손님의 도장은 내 집계가 아니다");
});
