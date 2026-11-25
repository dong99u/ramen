// 고슈인초 (御朱印帳): the book of seals this browser keeps for its guest, and
// what a page of it shows. The book is part of the record that remembers a
// regular (src/regular.js, `ramen-regular`), so it belongs to the same guest
// across visits; the room is told which stands it has in the hello, and
// judges each new press (shared/rally.js).
//
//   { seals: { standId: epochMs }, doneAt }
//
// `seals` is when each stand was pressed; `doneAt` when the book was first
// full, or null. A seal of a stand this build does not know is kept and not
// shown: a later build may know it. Everything here is pure.
import { STANDS, standById } from "../../shared/rally.js";

export const freshBook = () => ({ seals: {}, doneAt: null });

const time = (t) => (Number.isFinite(t) && t > 0 ? t : null);
const isId = (id) => typeof id === "string" && /^[a-z][a-z0-9_]{1,23}$/.test(id);
/** Seals a record keeps at most: every page of the largest book and room for stands that came and went. */
const MOST = 96;

/** The book in a stored record's `goshuin`, with a default for whatever does not read. */
export function readBook(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return freshBook();
  const kept = value.seals && typeof value.seals === "object" && !Array.isArray(value.seals) ? value.seals : {};
  const seals = {};
  for (const [id, at] of Object.entries(kept).slice(0, MOST)) if (isId(id) && time(at)) seals[id] = at;
  return { seals, doneAt: time(value.doneAt) };
}

/** The ids of the stands of the table this book has, in the table's order: what the hello tells the room. */
export const sealedIds = (book) => STANDS.filter((stand) => book.seals[stand.id]).map((stand) => stand.id);
export const sealedCount = (book) => sealedIds(book).length;
/** The book has every page of the table. */
export const isComplete = (book) => sealedCount(book) >= STANDS.length;
/** The guest wears the mark: the book was full once, whatever pages a later district added. */
export const wearsSeal = (book) => book.doneAt !== null;

/**
 * The room took a press at stand `id` at `now`, and with `full` said that it
 * filled the book. `fresh` is false for a seal the book already had (the
 * room's word came twice): its first date stays.
 */
export function pressed(book, id, now, full = false) {
  if (!standById[id]) return { book, fresh: false };
  const fresh = !book.seals[id];
  const seals = fresh ? { ...book.seals, [id]: now } : book.seals;
  const next = { seals, doneAt: book.doneAt ?? (full ? now : null) };
  return { book: next, fresh };
}

const DIGITS = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
/** 1..99 as a date is brushed: 十一, 二十五, 三十. */
export function kanjiNumber(n) {
  if (!Number.isInteger(n) || n < 0) return "";
  if (n < 10) return DIGITS[n];
  if (n < 100) return (n >= 20 ? DIGITS[Math.floor(n / 10)] : "") + "十" + (n % 10 ? DIGITS[n % 10] : "");
  return [...String(n)].map((digit) => DIGITS[Number(digit)]).join("");
}

/**
 * The day a seal was pressed, as it is brushed down the left of a 御朱印
 * (令和八年 十一月二十五日) and as a guest reads it (2026. 11. 25.), in the
 * guest's own time zone.
 */
export function sealDate(at) {
  const date = new Date(at);
  const [year, month, day] = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  const reiwa = year - 2018;
  return {
    era: reiwa >= 1 ? `令和${reiwa === 1 ? "元" : kanjiNumber(reiwa)}年` : `${kanjiNumber(year)}年`,
    day: `${kanjiNumber(month)}月${kanjiNumber(day)}日`,
    plain: `${year}. ${month}. ${day}.`,
  };
}

/**
 * The book as it is drawn: a page per stand of the table, in the table's
 * order. A page that is sealed carries its date; `fresh` marks the page whose
 * seal has just landed.
 *   { pages: [{ id, n, kanji, ja, name, sealed, at, date, fresh }], count, total, complete, worn, doneDate }
 */
export function bookModel(book, fresh = null) {
  const pages = STANDS.map((stand, n) => {
    const at = book.seals[stand.id] ?? null;
    return {
      id: stand.id,
      n: n + 1,
      kanji: stand.seal.kanji,
      ja: stand.seal.ja,
      name: stand.seal.name,
      sealed: at !== null,
      at,
      date: at === null ? null : sealDate(at),
      fresh: stand.id === fresh,
    };
  });
  const count = pages.filter((page) => page.sealed).length;
  return {
    pages,
    count,
    total: pages.length,
    complete: count >= pages.length,
    worn: wearsSeal(book),
    doneDate: book.doneAt === null ? null : sealDate(book.doneAt),
  };
}

/** What the book says under its title. */
export function bookCaption(model) {
  if (model.complete) return "모든 스탬프대를 돌았어요. 満願! 이름표에 붉은 도장이 붙어요.";
  if (model.worn) return `새 스탬프대가 생겼어요. ${model.total - model.count}곳이 남았어요.`;
  if (model.count === 0) return "골목과 공원 곳곳의 스탬프대에서 도장을 받아 보세요.";
  return `${model.total}곳 가운데 ${model.count}곳의 도장을 받았어요. ${model.total - model.count}곳이 남았어요.`;
}

/** A number a seal's rough edge is drawn from, the same for the same stand on every screen. */
export function sealSeed(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 997;
}
