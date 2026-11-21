// 축제: what the matsuri round shares between the room server and the page.
// Nothing here keeps state or reads a clock of its own.
import { cleanLine, graphemes } from "./chat.js";
import { dishIds } from "./dishes.js";

/** The SSAFY campuses a guest may say they come from, in the order the start card lists them. */
export const CAMPUSES = Object.freeze(["서울", "대전", "광주", "구미", "부울경"]);
/** 반: classes are numbered from 1 to this. */
export const CLASSES = 30;

/**
 * A guest's 소속, { campus, cls }, from anything a page or a file sent, or null
 * for none or for anything that is not one. Choosing none is always allowed.
 */
export function readAffiliation(value) {
  if (!value || typeof value !== "object") return null;
  const { campus, cls } = value;
  if (!CAMPUSES.includes(campus)) return null;
  if (!Number.isInteger(cls) || cls < 1 || cls > CLASSES) return null;
  return { campus, cls };
}

/** "서울 3반", or null for a guest who chose none. */
export const affiliationLabel = (affiliation) =>
  affiliation ? `${affiliation.campus} ${affiliation.cls}반` : null;

const hour = 3600000;
const day = 24 * hour;

/** The calendar day in Seoul (no summer time there), as a whole number of days since 1970-01-01. */
export const kstDay = (now) => Math.floor((now + 9 * hour) / day);
/** "2026-11-21" for a `kstDay`. */
export const kstDate = (n) => new Date(n * day).toISOString().slice(0, 10);

/**
 * 후기 판과 소원 판: what a note may be and how many the alley keeps. A guest
 * writes one note per board every `gapMs` and `perNight` in one night.
 */
export const NOTE = Object.freeze({
  boards: Object.freeze(["review", "ema"]),
  length: 40,
  keep: 80,
  keepMs: 21 * day,
  gapMs: 3 * 60000,
  perNight: 6,
  tints: 6,
  /** A review the owner may quote is at most this old, and this many letters long, so his line stays two lines of a bubble. */
  quoteMs: day,
  quoteLength: 20,
});

/**
 * A note's text as the alley keeps it: cleaned and masked like a typed line
 * (shared/chat.js), cut to `NOTE.length` letters. An empty string means there
 * was nothing to keep.
 */
export function cleanNote(value) {
  const line = cleanLine(value);
  if (!line) return "";
  return cleanLine(graphemes(line).slice(0, NOTE.length).join(""));
}

/** A note as it was kept, from a file or a server: the same shape, or null. */
export function readNote(value) {
  if (!value || typeof value !== "object") return null;
  const { id, board, text, name, tag, bowls, dish, tint, at } = value;
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{4,24}$/.test(id)) return null;
  if (!NOTE.boards.includes(board) || typeof text !== "string" || !text) return null;
  if (typeof name !== "string" || !Number.isFinite(at)) return null;
  if (!Number.isInteger(tint) || tint < 0 || tint >= NOTE.tints) return null;
  const note = { id, board, text, name, tag: typeof tag === "string" ? tag : null, tint, at };
  if (board === "review") {
    if (!Number.isInteger(bowls) || bowls < 1 || !dishIds.includes(dish)) return null;
    Object.assign(note, { bowls, dish });
  }
  return note;
}

/**
 * 오미쿠지: the grades, best first, with how many of every hundred draws come
 * out as each, and the readings each may give. Every reading is one line.
 */
export const FORTUNES = Object.freeze([
  {
    grade: "대길",
    weight: 14,
    lines: [
      "면발처럼 술술 풀리는 하루예요.",
      "오늘은 차슈가 한 장 더 올라가는 운이에요.",
      "국물 한 숟갈에 막혔던 일이 풀려요.",
    ],
  },
  {
    grade: "길",
    weight: 24,
    lines: [
      "김처럼 좋은 소식이 피어올라요.",
      "옆자리 손님과 나눈 인사가 복이 돼요.",
      "기다린 만큼 맛있는 한 그릇이 나와요.",
    ],
  },
  {
    grade: "중길",
    weight: 22,
    lines: [
      "면이 붇기 전에 시작하면 반은 이룬 거예요.",
      "간이 딱 맞는 하루. 더하지도 빼지도 마세요.",
      "따뜻한 국물이 생각나면 그게 신호예요.",
    ],
  },
  {
    grade: "소길",
    weight: 18,
    lines: [
      "작은 토핑 하나가 하루를 바꿔요.",
      "반숙 계란처럼, 서두르지 않으면 딱 좋아요.",
      "후추 한 번이 생각보다 큰 차이를 내요.",
    ],
  },
  {
    grade: "말길",
    weight: 12,
    lines: [
      "지금은 줄이 길어도 곧 자리가 나요.",
      "늦게 핀 김이 오래 남아요. 끝에 웃어요.",
      "마지막 한 입이 가장 맛있는 날이에요.",
    ],
  },
  {
    grade: "흉",
    weight: 10,
    lines: [
      "국자를 조심하세요. 라멘은 식기 전에.",
      "국물이 튀기 쉬운 날. 흰 옷은 피하세요.",
      "흉도 한 그릇 비우면 길로 바뀐대요.",
    ],
  },
]);

/** The stools of the cart, for the lucky one. */
const STOOLS = 6;

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Numbers in 0..1 that follow from `seed` alone (mulberry32). */
function numbersFrom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Today's fortune for one browser: the same `visitorKey` on the same Seoul
 * day always draws the same card, so drawing again shows it again.
 * { grade, line, dish, stool, day } with `dish` a dish id and `stool` 1..6.
 */
export function fortuneFor(visitorKey, kstDayNumber) {
  const next = numbersFrom(hash(`${visitorKey}|${kstDayNumber}`));
  const total = FORTUNES.reduce((sum, row) => sum + row.weight, 0);
  let roll = next() * total;
  const row = FORTUNES.find((entry) => (roll -= entry.weight) < 0) ?? FORTUNES.at(-1);
  return {
    grade: row.grade,
    line: row.lines[Math.floor(next() * row.lines.length)],
    dish: dishIds[Math.floor(next() * dishIds.length)],
    stool: 1 + Math.floor(next() * STOOLS),
    day: kstDayNumber,
  };
}
