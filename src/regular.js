import { dishById, dishIds } from "../shared/dishes.js";
import { freshBook, readBook } from "./rally/book.js";

/**
 * 단골 도장: what this browser remembers of its guest's visits, in one
 * localStorage record, and what the owner makes of it.
 *
 *   { visits, bowls: { dishId: count }, lastDish, firstAt, lastAt, stamps, goshuin }
 *
 * `visits` counts once per day per browser; `bowls` the bowls finished of each
 * dish; `lastDish` the last one finished; `firstAt`, `lastAt` epoch ms;
 * `stamps` the dishes stamped on the card, in the order they landed: one per
 * distinct dish, and the card is full at one of each. `goshuin` is another
 * thing altogether, kept here because it is the same guest's: the 고슈인초 of
 * the stamp rally (src/rally/book.js).
 *
 * Everything here is pure but `loadRegular` and `saveRegular`, the boundary.
 * A record that does not read is a fresh one, field by field; nothing throws.
 */
export const REGULAR_KEY = "ramen-regular";
export const CARD = dishIds.length;

export function freshRegular() {
  return { visits: 0, bowls: {}, lastDish: null, firstAt: null, lastAt: null, stamps: [], goshuin: freshBook() };
}

const count = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);
const time = (t) => (Number.isFinite(t) && t > 0 ? t : null);

/** The record in `raw` (its JSON text, or the parsed value), with a default for every field that does not read. */
export function readRegular(raw) {
  let value = raw;
  if (typeof raw === "string")
    try {
      value = JSON.parse(raw);
    } catch {
      return freshRegular();
    }
  if (!value || typeof value !== "object" || Array.isArray(value)) return freshRegular();
  const bowls = {};
  const kept = value.bowls && typeof value.bowls === "object" ? value.bowls : {};
  for (const id of dishIds) if (count(kept[id]) > 0) bowls[id] = count(kept[id]);
  const stamps = Array.isArray(value.stamps) ? [...new Set(value.stamps.filter((id) => dishIds.includes(id)))] : [];
  return {
    visits: count(value.visits),
    bowls,
    lastDish: dishIds.includes(value.lastDish) ? value.lastDish : null,
    firstAt: time(value.firstAt),
    lastAt: time(value.lastAt),
    stamps,
    goshuin: readBook(value.goshuin),
  };
}

/** The local calendar day of epoch ms `t`. */
const dayOf = (t) => {
  const date = new Date(t);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

/** A guest came in at `now`: a visit counts unless one already did today. */
export function visit(record, now) {
  const counted = record.visits === 0 || record.lastAt === null || dayOf(record.lastAt) !== dayOf(now);
  return {
    record: { ...record, visits: record.visits + (counted ? 1 : 0), firstAt: record.firstAt ?? now, lastAt: now },
    counted,
  };
}

/**
 * A bowl of `dish` finished at `now`. `stamped` is the dish when a new stamp
 * landed for it, else null; `filled` is true for the stamp that filled the card.
 */
export function ate(record, dish, now) {
  if (!dishIds.includes(dish)) return { record, stamped: null, filled: false };
  const fresh = !record.stamps.includes(dish);
  const stamps = fresh ? [...record.stamps, dish] : record.stamps;
  return {
    record: {
      ...record,
      bowls: { ...record.bowls, [dish]: (record.bowls[dish] ?? 0) + 1 },
      lastDish: dish,
      lastAt: now,
      stamps,
    },
    stamped: fresh ? dish : null,
    filled: fresh && stamps.length === CARD,
  };
}

export const isFull = (record) => record.stamps.length >= CARD;

/** 이었/였: the particle for a word, by whether its last letter closes on a consonant. */
function was(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 !== 0 ? "이었" : "였";
}

/**
 * What the owner says to a guest who sits down, by what this browser
 * remembered when the visit began (`visits` with this one counted, the
 * `lastDish` of an earlier visit): nothing on a first visit.
 */
export function regularLine({ visits = 0, lastDish = null } = {}) {
  if (visits < 2) return null;
  const name = dishById[lastDish]?.name;
  return name ? `또 오셨네요! 지난번엔 ${name}${was(name)}죠.` : "또 오셨네요!";
}

/** What the owner says when the card fills. */
export const FULL_LINE = "도장 다 모으셨네요! 이제 저희 집 단골이세요.";

/** The stamp card as the HUD draws it: a slot per dish, which are stamped, the one that just landed and its words. */
export function stampCard(record, stamped = null, dish = null) {
  const n = record.stamps.length;
  const name = dishById[dish ?? stamped]?.name ?? "라멘";
  const caption = isFull(record)
    ? stamped
      ? "도장 다 모았어요! 이름표에 ★이 붙어요."
      : `도장 ${CARD}개를 다 모은 단골이에요.`
    : stamped
      ? `${name} 도장 쾅! ${n}/${CARD}`
      : `${name}은 이미 찍혀 있어요. 다른 라멘을 먹으면 도장이 늘어요. ${n}/${CARD}`;
  return {
    slots: dishIds.map((id) => ({
      id,
      label: dishById[id].name.replace(/ 라멘$/, ""),
      stamped: record.stamps.includes(id),
      fresh: id === stamped,
    })),
    count: n,
    full: isFull(record),
    caption,
  };
}

/** The record this browser keeps, read at the boundary: a broken or missing one is fresh. */
export function loadRegular(storage) {
  try {
    return readRegular(storage?.getItem(REGULAR_KEY) ?? null);
  } catch {
    return freshRegular();
  }
}

export function saveRegular(storage, record) {
  try {
    storage?.setItem(REGULAR_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}
