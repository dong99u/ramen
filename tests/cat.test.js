import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CAT, catAt, meowAt, perches } from "../shared/cat.js";
import { defaultRules } from "../shared/room-core.js";

const { world, clips, nodes } = JSON.parse(
  readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"),
);
const night = 1763643600000;
const slot = CAT.slotMs;
/** The start of the slot `night` falls in. */
const start = Math.floor(night / slot) * slot;
const ids = perches.map((perch) => perch.id);

test("고양이의 자리: 계약의 네 곳이고, 한 곳에 2분 반씩 머문다", () => {
  assert.deepEqual(perches, world.play.catPerches);
  assert.deepEqual(ids, ["bench", "crate", "bucket", "lantern"]);
  assert.deepEqual(
    perches.map((perch) => Boolean(perch.pet)),
    [true, true, true, false],
    "등불 뒤 실외기 위는 손이 닿지 않는다",
  );
  assert.deepEqual(CAT, {
    slotMs: 150000,
    minSlotMs: 15000,
    arriveMs: 1200,
    stretchMs: nodes.props.clips.stretch.duration * 1000,
    hopMs: 600,
    awayMs: 3000,
    petMs: Math.round(
      (clips.guest.crouch_down.duration + clips.guest.crouch_idle.duration + clips.guest.crouch_up.duration) * 1000,
    ),
    meow: 0.3,
  });
  assert.deepEqual([CAT.stretchMs, CAT.petMs], [3600, 3900]);
  assert.equal(defaultRules.catMs, CAT.slotMs);
  assert.equal(defaultRules.cat, null);
  assert.ok(perches.length >= 3, "자리를 옮길 때마다 다른 곳으로 가려면 셋은 있어야 한다");
});

test("고양이의 시계: 같은 시각에는 누가 물어도 같은 자리이고, 방이 지닌 것은 없다", () => {
  for (let n = 0; n < 500; n += 1) {
    const ms = night + n * 7919;
    assert.deepEqual(catAt(ms), catAt(ms), String(ms));
    assert.deepEqual(catAt(ms, { ...defaultRules }), catAt(ms), "규칙을 손대지 않은 방과 화면은 같은 고양이를 본다");
    assert.deepEqual(catAt(ms, null), catAt(ms));
  }
  assert.deepEqual(catAt(start + 5000).perch, perches[catAt(start + 5000).index]);
});

test("고양이의 한 자리: 올라오고, 앉아 있고, 기지개를 켜고 뛰어내리고, 잠깐 보이지 않는다", () => {
  const sits = start + CAT.arriveMs;
  const gone = start + slot - CAT.awayMs;
  const leaves = gone - CAT.hopMs - CAT.stretchMs;
  const end = start + slot;
  const { index, next } = catAt(start);
  const table = [
    ["자리의 첫 순간", start, "arriving", start, sits],
    ["다 올라오기 1ms 전", sits - 1, "arriving", start, sits],
    ["앉음", sits, "sitting", sits, leaves],
    ["앉아 있는 한가운데", start + slot / 2, "sitting", sits, leaves],
    ["기지개 1ms 전", leaves - 1, "sitting", sits, leaves],
    ["기지개", leaves, "leaving", leaves, gone],
    ["뛰어내리는 중", gone - 1, "leaving", leaves, gone],
    ["보이지 않음", gone, "away", gone, end],
    ["자리의 마지막 순간", end - 1, "away", gone, end],
  ];
  for (const [name, ms, phase, since, until] of table) {
    const cat = catAt(ms);
    assert.deepEqual(
      [cat.index, cat.next, cat.phase, cat.since, cat.until],
      [index, next, phase, since, until],
      name,
    );
  }
  const after = catAt(end);
  assert.deepEqual([after.index, after.phase, after.since], [next, "arriving", end], "다음 자리에 나타난다");
  assert.notEqual(next, index, "떠난 자리에 다시 나타나지 않는다");
  assert.equal(gone - leaves, CAT.stretchMs + CAT.hopMs, "기지개 동작이 끝나고 뛰어내릴 틈이 있다");
});

test("쓰다듬을 수 있는 때: 앉아 있는 동안, 일어나기 전에 손을 뗄 수 있을 때까지, 손이 닿는 자리에서만", () => {
  const first = Math.floor(night / slot);
  const seenAt = new Map();
  for (let n = first; n < first + perches.length * 2; n += 1) seenAt.set(catAt(n * slot).index, n * slot);
  assert.equal(seenAt.size, perches.length);
  for (const [index, from] of seenAt) {
    const perch = perches[index];
    const sits = from + CAT.arriveMs;
    const leaves = from + slot - CAT.awayMs - CAT.hopMs - CAT.stretchMs;
    const spot = perch.pet && { x: perch.pet.at[0], z: perch.pet.at[2], yaw: perch.pet.yaw };
    const table = [
      ["올라오는 중", sits - 1, null],
      ["막 앉음", sits, spot],
      ["한가운데", from + slot / 2, spot],
      ["손을 뗄 수 있는 마지막 순간", leaves - CAT.petMs, spot],
      ["그 1ms 뒤", leaves - CAT.petMs + 1, null],
      ["기지개", leaves, null],
      ["보이지 않음", from + slot - 1, null],
    ];
    for (const [name, ms, expected] of table)
      assert.deepEqual(catAt(ms).pet, expected, `${perch.id}: ${name}`);
  }
  assert.equal(perches.find((perch) => perch.id === "lantern").pet, null);
});

test("자리 옮기기: 네 자리에 한 번씩 돌고, 같은 자리에 잇달아 앉지 않으며, 어느 10분에도 모든 자리가 나온다", () => {
  const first = Math.floor(night / slot);
  const count = perches.length;
  const run = Array.from({ length: 4000 }, (_, n) => catAt((first + n) * slot + 1).index);
  for (let n = 1; n < run.length; n += 1)
    assert.notEqual(run[n], run[n - 1], "자리 " + (first + n));
  for (let n = 0; n < run.length; n += 1) {
    assert.equal(catAt((first + n) * slot + 1).next, catAt((first + n + 1) * slot + 1).index);
  }
  const lead = (count - (first % count)) % count;
  for (let n = lead; n + count <= run.length; n += count)
    assert.deepEqual([...run.slice(n, n + count)].sort(), [0, 1, 2, 3], "한 바퀴 " + n);
  const share = perches.map((perch, index) => run.filter((at) => at === index).length / run.length);
  assert.deepEqual(share, [0.25, 0.25, 0.25, 0.25]);
  const orders = new Set();
  for (let n = lead; n + count <= run.length; n += count) orders.add(run.slice(n, n + count).join(""));
  assert.ok(orders.size >= 12, "도는 순서는 바퀴마다 섞인다: " + orders.size);
  assert.equal(catAt(-1).perch, perches[catAt(-1).index], "0보다 앞선 시각도 답한다");
  assert.notEqual(catAt(-1).index, catAt(0).index);
});

test("규칙으로 정하는 것: 자리의 길이, 그리고 날씨처럼 한 자리에 붙잡아 두기", () => {
  const quick = { catMs: 20000 };
  const from = Math.floor(night / 20000) * 20000;
  assert.deepEqual(
    [catAt(from, quick).phase, catAt(from, quick).until, catAt(from + 19999, quick).phase, catAt(from + 19999, quick).until],
    ["arriving", from + CAT.arriveMs, "away", from + 20000],
  );
  assert.notEqual(catAt(from, quick).index, catAt(from + 20000, quick).index);
  const seen = new Set(Array.from({ length: 4 }, (_, n) => catAt(Math.floor(from / 80000) * 80000 + n * 20000, quick).index));
  assert.equal(seen.size, 4, "짧은 자리로도 한 바퀴에 네 곳을 돈다");

  const short = Math.floor(night / CAT.minSlotMs) * CAT.minSlotMs;
  for (const catMs of [1, 5000, CAT.minSlotMs])
    assert.deepEqual(catAt(short + 9000, { catMs }), catAt(short + 9000, { catMs: CAT.minSlotMs }), "가장 짧은 자리는 15초");
  const window = catAt(short + CAT.arriveMs, { catMs: 1 });
  assert.ok(window.until - CAT.petMs > window.since, "그 안에도 쓰다듬을 틈이 있다");
  for (const catMs of [0, -5, NaN, undefined, null, "20000"])
    assert.deepEqual(catAt(night, { catMs }), catAt(night), "수가 아니면 제 길이로: " + catMs);

  for (const [index, perch] of perches.entries())
    for (const pin of [perch.id, index + 1])
      for (const ms of [night, start, start + slot - 1, 0]) {
        const cat = catAt(ms, { cat: pin, catMs: 20000 });
        assert.deepEqual(
          [cat.index, cat.next, cat.phase, cat.since, cat.until],
          [index, index, "sitting", -Infinity, Infinity],
          `${pin} @ ${ms}`,
        );
        assert.deepEqual(cat.pet, perch.pet && { x: perch.pet.at[0], z: perch.pet.at[2], yaw: perch.pet.yaw });
      }
  for (const pin of ["roof", 0, 5, -1, 1.5, true, {}])
    assert.deepEqual(catAt(night, { cat: pin }), catAt(night), "없는 자리로는 붙잡지 못한다: " + JSON.stringify(pin));
});

test("야옹: 쓰다듬은 시각으로 정해져 모두가 같이 듣고, 열 번에 세 번쯤이다", () => {
  const heard = Array.from({ length: 20000 }, (_, n) => meowAt(night + n * 4001));
  const share = heard.filter(Boolean).length / heard.length;
  assert.ok(Math.abs(share - CAT.meow) < 0.02, String(share));
  assert.equal(meowAt(night + 250), meowAt(night + 900), "같은 초에는 같은 답");
  assert.equal(typeof meowAt(night), "boolean");
});
