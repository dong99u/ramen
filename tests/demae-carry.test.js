import test from "node:test";
import assert from "node:assert/strict";
import { DEMAE_RULES, judge, addressById, addressIndex, pickupSpot } from "../shared/demae.js";
import { JUMP, standing, tickFeet } from "../shared/jump.js";
import { FAILED, cardOf, clock, nightOf, toward } from "../src/demae/card.js";
import { KICKED, createCarrier, kickedInto } from "../src/demae/carrier.js";

const TICK = 1 / JUMP.tickHz;

/**
 * A guest's own frames over a stretch of flat ground, as src/player/locomotion.js makes them: the feet
 * run on the jump's own tick (shared/jump.js), and the pose says whether they run, are in the air, and
 * how many times they have left the ground. `plan` is a list of [seconds, { run?, jump? }]: a jump is
 * pressed at the start of its stretch and held.
 */
function trace(plan, { floorAt = () => 0 } = {}) {
  const feet = standing();
  const frames = [];
  for (const [seconds, { run = false, jump = false, still = false }] of plan) {
    for (let n = 0; n < Math.round(seconds * JUMP.tickHz); n += 1) {
      tickFeet(feet, { floorAt, pressed: jump && n === 0, held: jump, may: true });
      frames.push({ running: run && !still, moving: !still, airborne: feet.body !== null, leaps: feet.leaps });
    }
  }
  return frames;
}

function carried(frames, rules) {
  const carrier = createCarrier(rules);
  const told = [];
  for (const frame of frames) {
    const spilt = carrier.step(TICK, frame);
    if (spilt && spilt.cause !== "run") told.push(spilt.cause);
  }
  return { carrier, told };
}

test("움직임에서 국물로: 걷기만 한 길은 가득이고, 달린 만큼 흘리며, 달리다 걸으면 출렁임이 가라앉는다", () => {
  const walked = carried(trace([[30, {}]]));
  assert.equal(walked.carrier.soup, 100);
  assert.deepEqual(walked.carrier.spilt, { run: 0, jump: 0, land: 0, bump: 0 });
  const dash = carried(trace([[4, {}], [2, { run: true }], [0.5, {}]]));
  assert.equal(dash.carrier.soup < 100 && dash.carrier.soup >= 93, true, "2초 달리기: " + dash.carrier.soup);
  assert.equal(dash.carrier.slosh > 0.3 && dash.carrier.slosh < 0.5, true, "0.5초 걸으면 출렁임이 반쯤 가라앉는다: " + dash.carrier.slosh.toFixed(2));
  const calm = carried(trace([[2, { run: true }], [2, {}]]));
  assert.equal(calm.carrier.slosh, 0, "2초 걸으면 다 가라앉는다");
  const long = carried(trace([[12, { run: true }]]));
  assert.equal(long.carrier.soup < 45, true, "12초를 내리 달리면 반도 안 남는다: " + long.carrier.soup);
  assert.equal(long.carrier.spilt.run > 55 && long.carrier.spilt.jump === 0, true);
  // The same distance in dashes: about as fast, and far more soup.
  const dashes = carried(trace(Array.from({ length: 8 }, () => [[1.5, { run: true }], [0.8, {}]]).flat()));
  assert.equal(dashes.carrier.soup > long.carrier.soup + 25, true, "끊어 달리기 " + dashes.carrier.soup + " 대 내리 달리기 " + long.carrier.soup);
});

test("움직임에서 국물로: 점프는 뛸 때와 내려설 때 한 번씩 흘리고, 턱에서 걸어 내려와도 내려설 때 흘린다", () => {
  const hop = carried(trace([[1, {}], [1.2, { jump: true }], [1, {}]]));
  assert.deepEqual(hop.told, ["jump", "land"], "뛸 때 한 번, 내려설 때 한 번");
  assert.deepEqual(hop.carrier.spilt, { run: 0, jump: DEMAE_RULES.demaeJumpSpill, land: DEMAE_RULES.demaeLandSpill, bump: 0 });
  assert.equal(hop.carrier.soup, 85);
  // Off the edge of a bench: no jump, but the feet come down.
  let x = 0;
  const off = carried(trace([[1, {}], [1, {}]], { floorAt: () => ((x += 1) > JUMP.tickHz ? 0 : 0.42) }));
  assert.deepEqual(off.told, ["land"]);
  assert.equal(off.carrier.soup, 95);
  // A run after a jump is at full slosh from its first step.
  const after = carried(trace([[1.2, { jump: true }], [1, { run: true }]]));
  const plain = carried(trace([[1.2, {}], [1, { run: true }]]));
  assert.equal(after.carrier.spilt.run > plain.carrier.spilt.run + 1, true, "점프 뒤의 달리기는 한껏 출렁인 채로: " + after.carrier.spilt.run.toFixed(1) + " 대 " + plain.carrier.spilt.run.toFixed(1));
  // A bowl taken in mid-air has not jumped: only its landing counts.
  const carrier = createCarrier();
  carrier.step(TICK, { running: false, airborne: true, leaps: 3 });
  assert.equal(carrier.soup, 100);
  assert.deepEqual(carrier.step(TICK, { running: false, airborne: false, leaps: 3 }), { cause: "land", lost: 5 });
});

test("움직임에서 국물로: 부딪히면 많이 흘리고, 방의 규칙이 바뀌면 그 값으로 흘리며, 방은 그 결과를 받아 준다", () => {
  const carrier = createCarrier();
  assert.deepEqual(carrier.bump(), { cause: "bump", lost: DEMAE_RULES.demaeBumpSpill });
  assert.equal(carrier.slosh, 1);
  for (let n = 0; n < 12; n += 1) carrier.bump();
  assert.deepEqual([carrier.soup, carrier.bump()], [0, null], "빈 그릇은 더 흘릴 것이 없다");
  const gentle = carried(trace([[0.2, {}], [1, { jump: true }], [5, { run: true }]]), { demaeJumpSpill: 2, demaeLandSpill: 1, demaeRunSpill: 1, demaeStartSpill: 0 });
  assert.equal(gentle.carrier.spilt.jump, 2);
  assert.equal(gentle.carrier.soup >= 92, true, String(gentle.carrier.soup));
  // What an honest page carries passes the room's judgement: a run the whole way with one jump in it.
  const address = addressById.cafe;
  const seconds = address.metres / DEMAE_RULES.demaeRunSpeed + 0.4;
  const honest = carried(trace([[0.4, {}], [1, { run: true, jump: true }], [seconds - 1.4, { run: true }]]));
  const judged = judge({
    soup: honest.carrier.soup,
    carried: { to: addressIndex("cafe"), at: 0, x: pickupSpot.x, z: pickupSpot.z, jumps: 1, bumps: 0 },
    pose: { x: address.at[0], z: address.at[2] },
    now: seconds * 1000,
  });
  assert.equal(judged.reason, undefined, "정직한 페이지의 결과: " + JSON.stringify(judged));
  assert.equal(judged.soup, honest.carrier.soup);
  assert.equal(judged.speed > 0.9, true);
});

test("결과 카드: 시간과 국물과 점수, 이 브라우저의 오늘 밤 최고 기록, 우리 반의 순위를 말한다", () => {
  const result = { to: "cafe", soup: 87, ms: 14200, score: 173, speed: 0.83, way: 14, rank: 2 };
  const aff = { campus: "서울", cls: 3 };
  assert.deepEqual(cardOf(result, { best: null, aff }), {
    title: "배달 완료!",
    where: "달빛다방",
    big: "173점",
    how: "시간 0:14 · 국물 87% · 빠르기 ×1.83 · 길 +14",
    best: "오늘 밤 내 최고 기록!",
    record: true,
    rank: "서울 3반 오늘 밤 2위",
  });
  assert.deepEqual([cardOf(result, { best: 181, aff }).best, cardOf(result, { best: 181, aff }).record], ["오늘 밤 내 최고 181점", false]);
  assert.equal(cardOf(result, { best: 173 }).record, false, "같은 점수는 새 기록이 아니다");
  assert.equal(cardOf({ ...result, rank: null }, { aff: null }).rank, "시작 카드에서 소속을 고르면 반 순위에 올라가요.");
  assert.equal(cardOf({ ...result, rank: null }, { aff, online: false }).rank, "혼자 있는 방이라 반 순위에는 오르지 않아요.");
  const board = { classes: [{ campus: "대전", cls: 1, best: 190 }, { campus: "서울", cls: 3, best: 173 }] };
  assert.equal(cardOf({ ...result, rank: null }, { aff, board }).rank, "서울 3반 오늘 밤 2위", "순위가 아직 안 왔으면 판에서 읽는다");
  assert.equal(cardOf({ ...result, way: 0, speed: 0 }, {}).how, "시간 0:14 · 국물 87% · 빠르기 ×1.00");
  assert.deepEqual([clock(0), clock(59999), clock(61000), clock(-5)], ["0:00", "0:59", "1:01", "0:00"]);
  for (const why of ["late", "stray", "sat", "line", "game", "quit", "tooFast", "soup"]) assert.equal(FAILED[why].length > 0, true, why);
  // Tonight turns over at 06:00 in Seoul, as the alley's board does.
  const at = (text) => nightOf(Date.parse(text + "+09:00"));
  assert.equal(at("2026-11-25T23:00:00"), at("2026-11-26T05:59:00"));
  assert.equal(at("2026-11-26T06:00:00"), at("2026-11-25T23:00:00") + 1);
});

test("가는 곳의 말: 받침에 따라 로와 으로가 붙는다", () => {
  assert.deepEqual(
    ["달빛다방", "장미빌라", "선술집", "정글짐", "공원 화장실 옆", "골목 끝 집", "시계탑 옆 벤치"].map(toward),
    ["달빛다방으로", "장미빌라로", "선술집으로", "정글짐으로", "공원 화장실 옆으로", "골목 끝 집으로", "시계탑 옆 벤치로"],
  );
  assert.equal(toward("B동"), "B동으로");
  assert.equal(toward("7-11"), "7-11(으)로");
});

test("차인 깡통: 다른 손님이 굴리는 것이 발밑에 닿을 때만 부딪힌 것이고, 누워 있는 것과 내가 찬 것은 아니다", () => {
  const pose = { x: 1, z: 10 };
  const can = (state, dx, y = 0.03) => ({ id: "can_0", at: [pose.x + dx, y, pose.z], state });
  assert.equal(kickedInto([can("theirs", KICKED.metres - 0.05)], pose), true);
  assert.equal(kickedInto([can("theirs", KICKED.metres + 0.05)], pose), false, "멀리 지나간 것");
  assert.equal(kickedInto([can("free", 0.1), can("mine", 0.1)], pose), false, "누워 있는 것과 내가 찬 것");
  assert.equal(kickedInto([can("theirs", 0.1, 0.9)], pose), false, "머리 위로 날아가는 것");
  assert.equal(kickedInto([], pose), false);
});
