import assert from "node:assert/strict";
import test from "node:test";
import { FALL, JUMP, LAUNCH, RISE, TICK_MS, heightAt, readFloor, standing, tickFeet } from "../shared/jump.js";
import { readClientMessage, toServer } from "../shared/protocol.js";
import { createRoom, reduce, snapshot } from "../shared/room-core.js";
import { places, plays, whyNot } from "../shared/play.js";

/** A floor of `top` metres under the guest while `over()` says so, else the ground: a ledge to walk off and onto. */
const ledge = (top, over) => (y) => (over() && top <= y + JUMP.step ? top : 0);
const ground = () => 0;

/** Ticks of one jump from the ground, with the button let go at tick `release` (Infinity: held): the feet after each. */
function fly(release = Infinity, floorAt = ground) {
  const feet = standing();
  const path = [];
  tickFeet(feet, { floorAt, pressed: true, held: release > 0 });
  path.push(feet.y);
  for (let n = 1; feet.body; n += 1) {
    tickFeet(feet, { floorAt, held: n < release });
    path.push(feet.y);
  }
  return path;
}

test("점프의 숫자: 0.3초에 0.55 m, 내려올 때 1.8배, 60 Hz에서 5% 안에 맞는다", () => {
  assert.ok(Math.abs(RISE - 12.222) < 0.01 && Math.abs(FALL - 22) < 0.01 && Math.abs(LAUNCH - 3.667) < 0.01);
  const path = fly();
  const apex = Math.max(...path);
  const apexTicks = path.indexOf(apex) + 1;
  assert.ok(Math.abs(apex - JUMP.height) / JUMP.height < 0.05, `꼭대기 ${apex.toFixed(3)} m`);
  assert.ok(Math.abs((apexTicks * TICK_MS) / 1000 - JUMP.apexSeconds) / JUMP.apexSeconds < 0.05, `꼭대기까지 ${apexTicks}틱`);
  const airtime = (path.length * TICK_MS) / 1000;
  assert.ok(airtime > 0.5 && airtime < 0.56, `땅에서 땅까지 ${airtime.toFixed(3)}초`);
  assert.equal(path.at(-1), 0, "땅에 내려선다");
});

test("짧게 누르면 낮게, 길게 누르면 높게: 놓은 틱까지만 줄이고, 그 뒤로는 끝까지 뛴 것과 같다", () => {
  const tap = Math.max(...fly(0));
  const full = Math.max(...fly());
  assert.ok(tap / full > 0.2 && tap / full < 0.45, `톡 ${tap.toFixed(3)} m, 꾹 ${full.toFixed(3)} m`);
  const heights = Array.from({ length: JUMP.holdTicks + 1 }, (_, n) => Math.max(...fly(n)));
  for (let n = 1; n < heights.length; n += 1) assert.ok(heights[n] > heights[n - 1], "오래 누를수록 높다");
  assert.deepEqual(fly(JUMP.holdTicks + 5), fly(), "놓는 창이 지나면 언제 놓든 끝까지 뛴 것과 같다");
});

test("다른 화면은 같은 틱으로 그린다: heightAt은 내 화면이 뛴 높이를 틱마다 그대로 낸다", () => {
  for (const release of [0, 1, 3, JUMP.holdTicks, Infinity]) {
    const path = fly(release);
    const held = Math.min(release, JUMP.holdTicks);
    path.forEach((y, n) => {
      const drawn = heightAt((n + 1) * TICK_MS, { from: 0, to: 0, held });
      assert.ok(Math.abs(drawn.y - y) < 1e-9, `놓은 틱 ${release}, ${n + 1}틱째`);
      assert.equal(drawn.airborne, n < path.length - 1);
    });
  }
  const half = heightAt(1.5 * TICK_MS, { held: JUMP.holdTicks });
  const [one, two] = [heightAt(TICK_MS).y, heightAt(2 * TICK_MS).y];
  assert.ok(Math.abs(half.y - (one + two) / 2) < 1e-9, "틱 사이는 두 틱의 가운데");
  assert.deepEqual(heightAt(-50, { from: 0.4 }), { y: 0.4, airborne: true }, "뛰기 전에는 뛴 자리");
});

test("낮은 것 위로: 뛰어 넘어간 곳에 윗면이 있으면 그 위에 내려서고, 떨어질 때 지나친 윗면에도 선다", () => {
  let over = false;
  const feet = standing();
  const floorAt = ledge(0.42, () => over);
  tickFeet(feet, { floorAt, pressed: true, held: true });
  for (let n = 0; n < 60 && feet.y < 0.43; n += 1) tickFeet(feet, { floorAt, held: true });
  over = true;
  for (let n = 0; n < 60 && feet.body; n += 1) tickFeet(feet, { floorAt, held: true });
  assert.equal(feet.y, 0.42, "벤치 높이에 선다");
  assert.equal(feet.body, null);
  const replay = heightAt(2000, { from: 0, to: 0.42 });
  assert.deepEqual(replay, { y: 0.42, airborne: false }, "다른 화면도 그 높이에 내려놓는다");
  assert.equal(Math.max(...fly(Infinity, ledge(0.6, () => true))) < 0.6, true, "닿지 않는 높이에는 오르지 못한다");
});

test("코요테 타임: 턱에서 걸어 나간 뒤 6틱까지는 뛰고, 7틱째는 떨어진다", () => {
  for (const [late, jumps] of [
    [JUMP.coyoteTicks, 1],
    [JUMP.coyoteTicks + 1, 0],
  ]) {
    let over = true;
    const feet = standing(0.42);
    const floorAt = ledge(0.42, () => over);
    for (let n = 0; n < 5; n += 1) tickFeet(feet, { floorAt });
    const last = feet.groundTick;
    over = false;
    while (feet.tick < last + late - 1) tickFeet(feet, { floorAt });
    assert.ok(feet.body && feet.body.vy <= 0, "턱을 떠나 떨어지는 중");
    tickFeet(feet, { floorAt, pressed: true, held: true });
    assert.equal(feet.tick - last, late);
    assert.equal(feet.leaps, jumps, `턱을 떠나고 ${late}틱`);
  }
});

test("점프 버퍼: 내려서기 7틱 전까지 누른 것은 땅에 닿자마자 뛰고, 8틱 전은 잊는다", () => {
  for (const [early, jumps] of [
    [1, 1],
    [JUMP.bufferTicks - 1, 1],
    [JUMP.bufferTicks, 1],
    [JUMP.bufferTicks + 1, 0],
  ]) {
    const landing = fly().length;
    const feet = standing();
    tickFeet(feet, { floorAt: ground, pressed: true, held: true });
    for (let n = 1; feet.body; n += 1) tickFeet(feet, { floorAt: ground, held: true, pressed: n === landing - early });
    tickFeet(feet, { floorAt: ground, held: true });
    assert.equal(feet.leaps, 1 + jumps, `내려서기 ${early}틱 전에 누름`);
  }
});

test("한 번 누르면 한 번: 공중에서 다시 누르거나 코요테 시간 안에 또 눌러도 두 번 뛰지 않는다, 뛸 수 없을 때 누른 것은 남지 않는다", () => {
  const feet = standing();
  tickFeet(feet, { floorAt: ground, pressed: true, held: true });
  for (let n = 0; n < 4; n += 1) tickFeet(feet, { floorAt: ground, pressed: true, held: true });
  assert.equal(feet.leaps, 1, "공중에서 누른 것은 땅에 닿을 때까지 기다린다");
  const still = standing();
  tickFeet(still, { floorAt: ground, pressed: true, held: true, may: false });
  for (let n = 0; n < 10; n += 1) tickFeet(still, { floorAt: ground, held: true });
  assert.equal(still.leaps, 0);
});

test("방이 듣는 때: 놓았거나 놓는 창이 끝난 틱에 한 번, 놓은 틱 수와 뛴 높이와 함께", () => {
  const told = (release) => {
    const feet = standing(0.42);
    const heard = [];
    tickFeet(feet, { floorAt: () => 0.42, pressed: true, held: release > 0 });
    for (let n = 0; n < 40; n += 1) {
      const { told } = tickFeet(feet, { floorAt: () => 0.42, held: n + 1 < release });
      if (told) heard.push({ tick: feet.tick, ...told });
    }
    return heard;
  };
  assert.deepEqual(told(3), [{ tick: 4, held: 3, from: 0.42 }]);
  assert.deepEqual(told(Infinity), [{ tick: JUMP.holdTicks + 1, held: JUMP.holdTicks, from: 0.42 }]);
});

test("바닥 높이: 0부터 닿을 수 있는 높이까지, 밀리미터로", () => {
  assert.equal(readFloor(0.4234), 0.423);
  assert.equal(readFloor(0), 0);
  for (const bad of [-0.01, JUMP.reach + 0.01, NaN, Infinity, "0.4", null]) assert.equal(readFloor(bad), null, String(bad));
});

test("움직임 메시지의 floor: 있으면 받고, 없으면 땅이며, 엉뚱한 높이는 거절한다", () => {
  const move = { type: "move", x: 1, z: 2, yaw: 0, moving: false };
  assert.deepEqual(readClientMessage(move), { ok: true, msg: { type: "move", x: 1, z: 2, yaw: 0, moving: false, t: null } }, "예전 화면");
  assert.equal(readClientMessage({ ...move, floor: 0.42 }).msg.floor, 0.42);
  assert.equal("floor" in readClientMessage({ ...move, floor: 0 }).msg, false, "땅은 싣지 않는다");
  for (const floor of [-1, 3, "0.4", null]) assert.deepEqual(readClientMessage({ ...move, floor }), { ok: false, code: "floor" }, String(floor));
  assert.deepEqual(toServer.move({ x: 1, z: 2, yaw: 0, moving: false, floor: 0.42, t: 5 }).floor, 0.42);
  assert.equal("floor" in toServer.move({ x: 1, z: 2, yaw: 0, moving: false, floor: 0, t: 5 }), false);
});

test("점프 메시지: 놓은 틱 수는 0부터 놓는 창까지만", () => {
  for (let pick = 0; pick <= JUMP.holdTicks; pick += 1)
    assert.deepEqual(readClientMessage({ type: "play", kind: "jump", pick }), { ok: true, msg: { type: "play", kind: "jump", pick } });
  for (const pick of [-1, 1.5, "3"]) assert.equal(readClientMessage({ type: "play", kind: "jump", pick }).ok, false, String(pick));
  assert.equal(plays.jump.picks, JUMP.holdTicks + 1);
});

const look = { body: "a", scarf: "#c0563f" };

/** A cart with guests standing in the alley, fed inputs at its own clock. */
function cart() {
  const room = createRoom({ code: "jump", rules: { newsMs: 600000, mealNewsMs: 600000 } });
  let now = 1_000_000;
  const feed = (input, wait = 0) => reduce(room, input, (now += wait));
  return {
    room,
    feed,
    stand: (id, x = 0, z = 10) => feed({ type: "join", id, name: id, look, at: { x, z, yaw: Math.PI } }),
    jump: (id, pick = JUMP.holdTicks, wait = 0) => feed({ type: "play", id, kind: "jump", pick }, wait),
    guest: (id) => snapshot(room).guests.find((guest) => guest.id === id),
  };
}
const kindsOf = (events) => events.map((event) => [event.kind, event.play ?? event.reason ?? null, event.reason ?? null]);

test("방의 점프: 모두가 듣고, 선 높이와 놓은 틱을 싣고, 다른 놀이의 1분 한도를 쓰지 않는다", () => {
  const c = cart();
  c.stand("ha");
  c.stand("na", 1);
  c.feed({ type: "move", id: "ha", x: 0, z: 10, yaw: 0, moving: false, floor: 0.42 });
  assert.equal(c.guest("ha").floor, 0.42, "높이는 스냅숏에 실린다");
  assert.equal("floor" in c.guest("na"), false, "땅에 선 손님은 아무것도 싣지 않는다");
  const rev = c.room.rev;
  const [played] = c.jump("ha", 3);
  assert.deepEqual([played.kind, played.play, played.held, played.from, played.only], ["played", "jump", 3, 0.42, undefined], "포장마차 모두가 듣는다");
  assert.equal(c.room.rev, rev, "방의 상태는 바뀌지 않아 스냅숏이 나가지 않는다");
  assert.deepEqual(kindsOf(c.jump("ha")), [["refused", "jump", "tooSoon"]], "착지보다 짧은 쉼");
  for (let n = 0; n < 40; n += 1) assert.equal(c.jump("ha", JUMP.holdTicks, JUMP.restMs)[0].kind, "played", `${n + 2}번째 점프`);
  assert.equal(c.feed({ type: "play", id: "ha", kind: "clap" })[0].kind, "played", "점프를 많이 해도 박수는 친다");
  c.feed({ type: "move", id: "ha", x: 0, z: 10, yaw: 0, moving: false });
  assert.equal("floor" in c.guest("ha"), false, "높이를 말하지 않는 움직임은 땅이다");
});

test("방의 점프: 앉은 손님, 벤치의 손님, 줄 선 손님은 뛰지 않는다", () => {
  const c = cart();
  c.stand("ha", 0, 1.9);
  c.feed({ type: "act", id: "ha", action: "sit", stool: 2 });
  assert.deepEqual(kindsOf(c.jump("ha")), [["refused", "jump", "pose"]], "의자");
  const [seat] = places.bench;
  c.stand("na", seat.x, seat.z);
  c.feed({ type: "move", id: "na", x: seat.x, z: seat.z, yaw: 0, moving: false, floor: 0.42 });
  assert.equal(c.feed({ type: "play", id: "na", kind: "bench", pick: 0 })[0].kind, "played");
  assert.equal("floor" in c.guest("na"), false, "벤치에 앉히면 땅에 내려놓는다");
  assert.deepEqual(kindsOf(c.jump("na")), [["refused", "jump", "pose"]], "벤치");
  const view = (cart) => whyNot(plays.jump, { now: 0, actor: { id: "da", stool: null, visit: { phase: "street" } }, pick: 0, cart });
  assert.deepEqual(view({ waiting: ["da"] }), { reason: "line" }, "줄");
  assert.deepEqual(view({ held: [{ stool: 1, id: "da" }] }), { reason: "line" }, "불려 간 손님");
  assert.equal(view({ waiting: [] }), null);
});
