// 데마에: the result card's words. Nothing here keeps state: a result and the board always read the same.
import { addressById } from "../../shared/demae.js";
import { affiliationLabel } from "../../shared/festival.js";
import { rankOf } from "../../shared/leaderboard.js";

/** Milliseconds as a delivery's clock reads them: "1:07". */
export const clock = (ms) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
};

/** A place with 로 or 으로 after it, by how its last letter ends: "달빛다방으로", "정글짐으로", "장미빌라로". */
export function toward(name) {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return name + "(으)로";
  return name + (code % 28 === 0 || code % 28 === 8 ? "로" : "으로");
}

/** Tonight, as the alley counts it: the night turns over at 06:00 in Seoul (alley.js). */
export const nightOf = (ms) => Math.floor((ms + 3 * 3600000) / 86400000);

/** Why a delivery ended without a bowl handed over, as the card says it (shared/demae.js `ended`, `judge`). */
export const FAILED = {
  late: "시간이 다 됐어요. 라멘이 불어 버렸어요.",
  stray: "그릇을 들고 너무 멀리 가 버렸어요.",
  sat: "자리에 앉느라 배달을 내려놓았어요.",
  line: "줄을 서느라 배달을 내려놓았어요.",
  game: "놀이에 끼느라 배달을 내려놓았어요.",
  quit: "배달을 그만뒀어요.",
  tooFast: "서버가 본 시간과 맞지 않아 기록하지 않았어요.",
  soup: "서버가 본 걸음과 국물이 맞지 않아 기록하지 않았어요.",
};

/**
 * The result card's lines for a delivery the room counted: { title, where,
 * big, how, best, record, rank }. `best` is this browser's best score
 * tonight before this one (null for none), `board` tonight's standings.
 */
export function cardOf({ to, soup, ms, score, speed, way, rank }, { best = null, aff = null, board = null, online = true } = {}) {
  const record = best === null || score > best;
  return {
    title: "배달 완료!",
    where: addressById[to]?.name ?? "",
    big: score + "점",
    how: "시간 " + clock(ms) + " · 국물 " + soup + "% · 빠르기 ×" + (1 + (speed ?? 0)).toFixed(2) + (way ? " · 길 +" + way : ""),
    best: record ? "오늘 밤 내 최고 기록!" : "오늘 밤 내 최고 " + best + "점",
    record,
    rank: !online
      ? "혼자 있는 방이라 반 순위에는 오르지 않아요."
      : !aff
        ? "시작 카드에서 소속을 고르면 반 순위에 올라가요."
        : affiliationLabel(aff) + " 오늘 밤 " + (rank ?? (board ? rankOf(board, aff) : null) ?? "-") + "위",
  };
}

