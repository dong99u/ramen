import assert from "node:assert/strict";
import { test } from "node:test";
import { dishIds } from "../shared/dishes.js";
import {
  CARD,
  FULL_LINE,
  REGULAR_KEY,
  ate,
  freshRegular,
  isFull,
  loadRegular,
  readRegular,
  regularLine,
  saveRegular,
  stampCard,
  visit,
} from "../src/regular.js";

const day = (d, h = 20) => new Date(2026, 10, d, h).getTime();
const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), map };
};

test("단골 도장: 깨진 기록은 처음으로 돌아가고, 읽을 수 있는 칸은 살린다", () => {
  for (const raw of [null, "", "{", "null", "[]", "42", '"x"'])
    assert.deepEqual(readRegular(raw), freshRegular(), JSON.stringify(raw));
  const kept = readRegular(
    JSON.stringify({ visits: 3, bowls: { miso: 2, pizza: 9, shoyu: -1 }, lastDish: "pizza", firstAt: "x", lastAt: 5, stamps: ["miso", "miso", "x", "tantan"] }),
  );
  assert.deepEqual(kept, { visits: 3, bowls: { miso: 2 }, lastDish: null, firstAt: null, lastAt: 5, stamps: ["miso", "tantan"], goshuin: { seals: {}, doneAt: null } });
  assert.deepEqual(readRegular({ visits: 1.5 }).visits, 0);
  const throwing = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("full"); } };
  assert.deepEqual(loadRegular(throwing), freshRegular());
  assert.equal(saveRegular(throwing, freshRegular()), false);
  assert.deepEqual(loadRegular(undefined), freshRegular());
});

test("단골 도장: 방문은 브라우저마다 하루에 한 번 센다", () => {
  let r = visit(freshRegular(), day(1)).record;
  assert.deepEqual([r.visits, r.firstAt, r.lastAt], [1, day(1), day(1)]);
  const again = visit(r, day(1, 23));
  assert.equal(again.counted, false);
  assert.equal(again.record.visits, 1);
  r = visit(again.record, day(2, 0)).record;
  assert.equal(r.visits, 2);
  assert.equal(r.firstAt, day(1), "첫 방문 시각은 그대로");
  const store = memory();
  saveRegular(store, r);
  assert.ok(store.map.has(REGULAR_KEY));
  assert.deepEqual(loadRegular(store), r);
});

test("단골 도장: 라멘 하나에 도장 하나, 다섯 가지를 다 먹으면 카드가 찬다", () => {
  let r = freshRegular();
  const first = ate(r, "miso", day(1));
  assert.deepEqual([first.stamped, first.filled], ["miso", false]);
  const twice = ate(first.record, "miso", day(1));
  assert.deepEqual([twice.stamped, twice.filled, twice.record.bowls.miso], [null, false, 2]);
  assert.equal(twice.record.lastDish, "miso");
  r = twice.record;
  const landed = [];
  for (const dish of dishIds.filter((id) => id !== "miso")) {
    const step = ate(r, dish, day(1));
    landed.push(step.filled);
    r = step.record;
  }
  assert.deepEqual(landed, [false, false, false, true], "마지막 한 가지에 카드가 찬다");
  assert.equal(r.stamps.length, CARD);
  assert.ok(isFull(r));
  assert.equal(ate(r, "miso", day(2)).filled, false, "찬 카드는 다시 차지 않는다");
  assert.equal(ate(r, "pizza", day(2)).record, r, "모르는 라멘은 아무것도 바꾸지 않는다");
});

test("단골 도장: 사장님은 두 번째 방문부터 알아보고, 지난번 라멘을 기억한다", () => {
  assert.equal(regularLine({ visits: 1, lastDish: "miso" }), null, "첫 방문에는 더 말하지 않는다");
  assert.equal(regularLine({ visits: 2 }), "또 오셨네요!");
  assert.equal(regularLine({ visits: 4, lastDish: "miso" }), "또 오셨네요! 지난번엔 미소 버터 라멘이었죠.");
  assert.equal(regularLine({ visits: 2, lastDish: "tantan" }), "또 오셨네요! 지난번엔 탄탄멘이었죠.");
  assert.equal(regularLine(), null);
  assert.ok(FULL_LINE.includes("단골"));
});

test("단골 도장: 카드는 라멘마다 칸이 있고, 막 찍힌 칸과 할 말을 안다", () => {
  const { record, stamped } = ate(freshRegular(), "kimchi", day(1));
  const card = stampCard(record, stamped);
  assert.deepEqual(card.slots.map((slot) => slot.id), dishIds);
  assert.deepEqual(card.slots.filter((slot) => slot.stamped).map((slot) => slot.id), ["kimchi"]);
  assert.deepEqual(card.slots.filter((slot) => slot.fresh).map((slot) => slot.id), ["kimchi"]);
  assert.equal(card.slots.find((slot) => slot.id === "shoyu").label, "쇼유");
  assert.equal(card.caption, `얼큰 김치 라멘 도장 쾅! 1/${CARD}`);
  const repeat = stampCard(ate(record, "kimchi", day(1)).record, null, "kimchi");
  assert.match(repeat.caption, /이미 찍혀/);
  assert.equal(repeat.slots.some((slot) => slot.fresh), false);
  let full = freshRegular();
  for (const dish of dishIds) full = ate(full, dish, day(1)).record;
  assert.match(stampCard(full, "kimchi").caption, /★/);
  assert.equal(stampCard(full).full, true);
});
