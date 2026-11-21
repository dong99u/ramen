import assert from "node:assert/strict";
import test from "node:test";
import contract from "../../shared/contract.json" with { type: "json" };
import { gazeSteps } from "../../shared/room-core.js";
import {
  GAZE,
  GLANCE,
  followLook,
  gazeToSteps,
  gazeTurn,
  glances,
  bodyGoal,
  emptiesHand,
  holdsHead,
  neckTurn,
  springTo,
  steering,
  sweepTo,
} from "./gaze.js";

const { stoolX } = contract.world;

/** Seats from a counter drawn as six characters, stool 0 first: a guest's letter, or "." for an empty stool. */
const counter = (row, patch = {}) =>
  [...row].flatMap((id, stool) => (id === "." ? [] : [{ id, stool, ...patch[id] }]));
const lookers = (list) => list.map((glance) => glance.guest).sort().join("");

test("누가 고개를 돌리는지는 일어난 일과 자리로 정해진다", () => {
  const table = [
    ["said", { id: "c" }, "abcdef", "abde", "인사한 손님에게서 두 자리 안"],
    ["said", { id: "a" }, "abcdef", "bc", "끝자리에서 인사하면 한쪽 두 명만"],
    ["said", { id: "a" }, "a..d.f", "", "세 자리 넘게 떨어지면 돌아보지 않는다"],
    ["said", { id: "c" }, "a.c.e.", "ae", "빈 자리를 사이에 둔 두 번째 자리까지"],
    ["said", { id: "z" }, "abcdef", "", "서 있는 손님의 인사에는 돌아보지 않는다"],
    ["served", { id: "c", stool: 2 }, "abcdef", "bd", "그릇은 바로 옆자리만 본다"],
    ["served", { id: "c", stool: 2 }, "a.c.e.", "", "한 자리 건너의 그릇은 보지 않는다"],
    ["finished", { id: "c" }, "abcdef", "bd", "다 먹은 손님은 바로 옆자리만 본다"],
    ["entered", { id: "z", x: 2.6 }, "abcdef", "ef", "노렌을 지난 곳에서 가까운 두 명"],
    ["entered", { id: "z", x: -3 }, "abcdef", "ab", "반대쪽으로 들어오면 반대쪽 두 명"],
    ["entered", { id: "z", x: 0.1 }, "a....f", "af", "두 명뿐이면 멀어도 둘 다"],
    ["entered", { id: "z" }, "abcdef", "", "어디로 들어왔는지 모르면 아무도 돌아보지 않는다"],
    ["sat", { id: "c", stool: 2 }, "abcdef", "", "표에 없는 일에는 아무도 돌아보지 않는다"],
    ["joined", { id: "z" }, "abcdef", "", "골목 끝에 들어선 것만으로는 돌아보지 않는다"],
  ];
  for (const [kind, moment, row, expected, why] of table)
    assert.equal(lookers(glances({ kind, ...moment }, counter(row))), expected, why);
});

test("시선이 가는 곳은 인사한 손님의 머리이거나 내려놓은 그릇이다", () => {
  const seats = counter("abc...");
  const table = [
    [{ kind: "said", id: "b" }, { head: "b" }],
    [{ kind: "entered", id: "z", x: 0 }, { head: "z" }],
    [{ kind: "finished", id: "b" }, { head: "b" }],
    [{ kind: "served", id: "b", stool: 1 }, { bowl: 1 }],
    [{ kind: "served", id: "b" }, { bowl: 1 }],
  ];
  for (const [moment, target] of table)
    for (const glance of glances(moment, seats)) {
      assert.deepEqual(glance.target, target, moment.kind);
      assert.equal(glance.duration, GLANCE[moment.kind].seconds);
    }
  assert.ok(
    Object.values(GLANCE).every((rule) => rule.seconds >= 1 && rule.seconds <= 2),
    "돌아가는 시간까지 합쳐 2초쯤이어야 한다",
  );
});

test("먹는 중이거나, 동작 중이거나, 4초 안에 이미 돌아본 손님은 돌아보지 않는다", () => {
  const said = { kind: "said", id: "c" };
  const table = [
    [{ b: { eating: true } }, "ade", "한 입 먹는 중"],
    [{ b: { busy: true } }, "ade", "앉거나 일어서는 중"],
    [{ b: { sinceGlance: 0 } }, "ade", "방금 돌아봄"],
    [{ b: { sinceGlance: GAZE.rest - 0.01 } }, "ade", "4초가 되기 직전"],
    [{ b: { sinceGlance: -0.3 } }, "ade", "돌아보려고 기다리는 중"],
    [{ b: { sinceGlance: GAZE.rest } }, "abde", "4초가 지남"],
    [{ b: { sinceGlance: Infinity, eating: false, busy: false } }, "abde", "한 번도 돌아본 적 없음"],
    [{ c: { eating: true } }, "abde", "인사한 손님이 먹는 중이어도 이웃은 본다"],
  ];
  for (const [patch, expected, why] of table)
    assert.equal(lookers(glances(said, counter("abcde.", patch))), expected, why);

  const busyNear = counter("abcdef", { f: { eating: true } });
  assert.equal(
    lookers(glances({ kind: "entered", id: "z", x: 2.6 }, busyNear)),
    "de",
    "가장 가까운 손님이 먹는 중이면 그다음 손님이 돌아본다",
  );
});

test("고개는 0.15초에서 0.4초 사이에 한 명씩 차례로 돌아간다", () => {
  const [first, last] = GAZE.stagger;
  for (const speaker of "abcdef") {
    const list = glances({ kind: "said", id: speaker }, counter("abcdef"));
    assert.ok(list.length >= 2);
    for (const [index, glance] of list.entries()) {
      assert.ok(glance.delay >= first && glance.delay <= last, `${speaker}: ${glance.delay}`);
      if (index)
        assert.ok(
          glance.delay - list[index - 1].delay >= 0.04,
          `${speaker}: 두 고개가 같이 움직이면 안 된다`,
        );
    }
  }
  const alone = glances({ kind: "said", id: "a" }, counter("ab...."));
  assert.equal(alone.length, 1);
  assert.ok(alone[0].delay >= first && alone[0].delay <= last);
});

test("같은 손님들 사이의 같은 일은 언제나 같은 순서와 같은 간격으로 돌아본다", () => {
  const moment = { kind: "said", id: "c" };
  const once = glances(moment, counter("abcdef"));
  assert.deepEqual(glances(moment, counter("abcdef")), once);
  assert.deepEqual(glances(moment, counter("abcdef").reverse()), once);
  assert.deepEqual(
    once.map((glance) => [glance.guest, Math.round(glance.delay * 1000)]),
    [
      ["a", 153],
      ["b", 236],
      ["d", 310],
      ["e", 387],
    ],
  );
  const other = glances({ kind: "said", id: "d" }, counter("abcdef"));
  assert.notDeepEqual(
    other.map((glance) => glance.delay),
    once.map((glance) => glance.delay),
    "다른 손님이 인사하면 간격이 달라진다",
  );
});

test("노렌에서 같은 거리면 낮은 번호 자리가 먼저다", () => {
  const middle = (stoolX[2] + stoolX[3]) / 2;
  const list = glances({ kind: "entered", id: "z", x: middle }, counter("abcdef"));
  assert.equal(lookers(list), "cd");
  const left = glances({ kind: "entered", id: "z", x: stoolX[1] }, counter("abc..."));
  assert.equal(lookers(left), "ab");
});

test("목은 양옆으로 63도, 위아래로 30도 가까이까지만 돌아간다", () => {
  const { yaw, up, down } = GAZE.neck;
  assert.ok(yaw < Math.PI / 2, "어깨를 넘어가면 안 된다");
  const table = [
    [{ yaw: 0.4, pitch: 0.1 }, 0, { yaw: 0.4, pitch: 0.1, side: 1 }, "닿는 곳은 그대로 본다"],
    [{ yaw: -0.4, pitch: -0.2 }, 0, { yaw: -0.4, pitch: -0.2, side: -1 }, "왼쪽도 같다"],
    [{ yaw: Math.PI / 2, pitch: 0 }, 0, { yaw, pitch: 0, side: 1 }, "바로 옆자리는 목이 닿는 데까지만"],
    [{ yaw: -Math.PI / 2, pitch: 0 }, 0, { yaw: -yaw, pitch: 0, side: -1 }, "왼쪽 옆자리"],
    [{ yaw: 0.2, pitch: 2 }, 0, { yaw: 0.2, pitch: down, side: 1 }, "너무 아래"],
    [{ yaw: 0.2, pitch: -2 }, 0, { yaw: 0.2, pitch: -up, side: 1 }, "너무 위"],
    [{ yaw: 2.9, pitch: 0 }, 0, { yaw, pitch: 0, side: 1 }, "오른쪽 뒤는 오른쪽 어깨 너머로"],
    [{ yaw: -2.9, pitch: 0 }, 1, { yaw, pitch: 0, side: 1 }, "뒤를 지나가도 돌아본 어깨를 바꾸지 않는다"],
    [{ yaw: 2.9, pitch: 0 }, -1, { yaw: -yaw, pitch: 0, side: -1 }, "왼쪽 어깨도 마찬가지"],
    [{ yaw: -1.2, pitch: 0 }, 1, { yaw: -yaw, pitch: 0, side: -1 }, "앞쪽으로 넘어오면 그쪽을 본다"],
    [{ yaw: 0, pitch: 0 }, 0, { yaw: 0, pitch: 0, side: 1 }, "정면"],
  ];
  for (const [bearing, side, expected, why] of table)
    assert.deepEqual(neckTurn(bearing, side), expected, why);

  for (let angle = -Math.PI; angle <= Math.PI; angle += 0.05)
    for (const side of [-1, 0, 1])
      assert.ok(Math.abs(neckTurn({ yaw: angle, pitch: 0 }, side).yaw) <= yaw);
});

/** Plays a head turn at `fps`: toward `goal` for `hold` seconds, then back to 0 for `after` seconds. */
function play({ goal = GAZE.neck.yaw, hold = 1.6, after = 1.5, fps = 60 } = {}) {
  const state = { value: 0, speed: 0 };
  const dt = 1 / fps;
  const frames = [];
  for (let time = 0; time < hold + after; time += dt) {
    const before = state.value;
    springTo(state, time < hold ? goal : 0, dt);
    frames.push({ time: time + dt, value: state.value, step: Math.abs(state.value - before) / dt });
  }
  return frames;
}

test("고개는 천천히 출발해서 넘치지 않게 닿고, 끝나면 제자리로 돌아온다", () => {
  const goal = GAZE.neck.yaw;
  for (const fps of [144, 60, 30, 12]) {
    const frames = play({ fps });
    const at = (time) => frames.findLast((frame) => frame.time <= time + 1e-9);
    const why = `${fps}fps`;
    assert.ok(frames.every((frame) => frame.value <= goal + 1e-9 && frame.value >= -1e-9), why);
    assert.ok(at(0.6).value > goal * 0.9, `${why}: 0.6초면 거의 다 돌아가 있다`);
    assert.ok(at(1.6).value > goal * 0.99, why);
    assert.ok(at(2.2).value < goal * 0.1, `${why}: 돌아오는 데 0.6초`);
    assert.ok(frames.at(-1).value < 1e-3, `${why}: 돌아간 채로 남지 않는다`);
    assert.ok(
      Math.max(...frames.map((frame) => frame.step)) < 4,
      `${why}: 초당 230도보다 빨리 돌면 꺾이는 것처럼 보인다`,
    );
  }
  const first = play({ fps: 60 })[0];
  assert.ok(first.value < goal * 0.02, "첫 프레임에 튀어 나가지 않는다");
});

test("도는 중에 한 입 먹기 시작해도 속도가 끊기지 않고, 고개를 숙이기 전에 거의 돌아와 있다", () => {
  const frames = play({ hold: 0.2, after: 1 });
  for (let i = 1; i < frames.length; i++)
    assert.ok(
      Math.abs(frames[i].step - frames[i - 1].step) < 2,
      `${frames[i].time}초: 한 프레임 사이에 속도가 초당 2라디안 넘게 바뀌면 꺾여 보인다`,
    );
  const dip = 0.5;
  const left = frames.findLast((frame) => frame.time <= 0.2 + dip).value;
  assert.ok(left < 0.1, `고개를 숙일 때 남은 각도 ${left}`);
});

test("프레임이 길게 끊겨도 목표를 지나치지 않는다", () => {
  const state = { value: 0, speed: 0 };
  springTo(state, 1, 0.016);
  springTo(state, 1, 2.5);
  assert.ok(state.value <= 1 && state.value > 0.99);
  springTo(state, 0, 30);
  assert.ok(Math.abs(state.value) < 1e-6 && Math.abs(state.speed) < 1e-6);
  const still = springTo({ value: 0.3, speed: 0 }, 0.3, 0);
  assert.deepEqual(still, { value: 0.3, speed: 0 });
});

const rad = (degrees) => (degrees * Math.PI) / 180;
const deg = (radians) => (radians * 180) / Math.PI;

test("보는 곳은 5도 걸음으로 끊어 보내고, 받은 걸음은 목이 닿는 각도로 돌아온다", () => {
  const table = [
    [0, 0, { yaw: 0, pitch: 0 }, "정면"],
    [2.4, -2.4, { yaw: 0, pitch: 0 }, "반 걸음이 안 되는 흔들림은 정면이다"],
    [2.6, 0, { yaw: 1, pitch: 0 }, "반 걸음을 넘으면 한 걸음"],
    [-42, 9, { yaw: -8, pitch: 2 }, "오른쪽으로 40도, 아래로 10도"],
    [37.4, -12.6, { yaw: 7, pitch: -3 }, "가까운 걸음으로"],
    [-69, 0, { yaw: -12, pitch: 0 }, "앉은 시점에서 끝까지 끌어도 60도"],
    [86, 16, { yaw: 12, pitch: 3 }, "옆자리 보기: 바로 옆자리는 목이 닿는 데까지"],
    [0, 43, { yaw: 0, pitch: 5 }, "아래로는 25도"],
    [0, -43, { yaw: 0, pitch: -5 }, "위로도 25도"],
  ];
  for (const [yaw, pitch, expected, why] of table)
    assert.deepEqual(gazeToSteps({ yaw: rad(yaw), pitch: rad(pitch) }), expected, why);

  const { neck } = GAZE;
  for (let yaw = -gazeSteps.yaw; yaw <= gazeSteps.yaw; yaw += 1)
    for (let pitch = -gazeSteps.up; pitch <= gazeSteps.down; pitch += 1) {
      const turn = gazeTurn([yaw, pitch]);
      assert.deepEqual(gazeToSteps(turn), { yaw, pitch }, "보낸 걸음과 받은 걸음은 같다");
      assert.ok(
        Math.abs(turn.yaw) <= neck.yaw && turn.pitch <= neck.down && turn.pitch >= -neck.up,
        `${yaw},${pitch}: 받은 시선은 목을 더 줄일 필요가 없다`,
      );
    }
  assert.ok(Math.abs(deg(gazeTurn([-12, 5]).yaw) + 60) < 1e-9);
  assert.ok(Math.abs(deg(gazeTurn([-12, 5]).pitch) - 25) < 1e-9);
  assert.deepEqual(gazeTurn(undefined), { yaw: 0, pitch: 0 }, "시선이 실리지 않은 손님은 정면을 본다");
});

test("고개는 한 입, 내 시선, 저절로 돌아보기, 듣는 상대의 차례로 따른다", () => {
  const look = { yaw: -1, pitch: 0.1 };
  const glance = { yaw: 0.9, pitch: 0 };
  const listen = { yaw: 0.3, pitch: -0.2 };
  const ahead = { yaw: 0, pitch: 0 };
  const table = [
    [false, look, glance, listen, ahead, "한 입 먹는 동안에는 시선도 돌아보기도 진다"],
    [false, null, glance, null, ahead, "동작 중에는 돌아보지 않는다"],
    [true, look, glance, listen, look, "옆을 보는 시선은 저절로 돌아보기를 이긴다"],
    [true, look, null, listen, look, "주인의 말을 듣는 중에도 내 시선이 먼저다"],
    [true, look, null, null, look, "시선만 있을 때"],
    [true, null, glance, listen, glance, "정면을 보면 돌아보기는 예전 그대로다"],
    [true, null, null, listen, listen, "돌아볼 일이 없으면 말하는 주인을 본다"],
    [true, null, null, null, ahead, "아무 일도 없으면 정면"],
  ];
  for (const [free, own, toward, heard, expected, why] of table)
    assert.deepEqual(bodyGoal({ full: !free, look: own, glance: toward, listen: heard }).head, expected, why);
});

test("몸은 한 입과 온몸 동작, 덧입힌 동작, 내 시선, 저절로 돌아보기의 차례로 따른다", () => {
  const look = { yaw: -1, pitch: 0.1 };
  const glance = { yaw: 0.9, pitch: 0 };
  const listen = { yaw: 0.3, pitch: -0.2 };
  const ahead = { yaw: 0, pitch: 0 };
  const { clap, bow, laugh, rub_hands: rub, wave, highfive, drink } = contract.clips.guest;
  const table = [
    // full, layer, look, glance, listen -> may the layered clip play, where the head goes
    [true, clap.layer, look, glance, listen, false, ahead, "한 입이나 온몸 동작 중에는 박수가 나오지 않고 고개도 동작을 따른다"],
    [true, wave.layer, null, glance, null, false, ahead, "온몸 동작은 팔만 쓰는 동작도 이긴다"],
    [true, null, look, null, null, false, ahead, "온몸 동작 중에는 덧입힌 동작이 없어도 고개는 동작의 것"],
    [false, clap.layer, look, glance, listen, true, ahead, "박수는 몸통째라 시선과 돌아보기를 이긴다"],
    [false, bow.layer, look, null, null, true, ahead, "꾸벅 인사 중에는 옆을 보던 고개도 정면으로"],
    [false, laugh.layer, null, glance, null, true, ahead, "웃는 중에는 돌아보지 않는다"],
    [false, rub.layer, null, null, listen, true, ahead, "손을 비비는 중에는 주인도 쳐다보지 않는다"],
    [false, drink.layer, look, glance, null, true, ahead, "고개까지 쓰는 한 팔 동작도 고개를 잡는다"],
    [false, wave.layer, look, glance, listen, true, look, "손 인사는 팔만 쓰니 고개는 내 시선을 따른다"],
    [false, highfive.layer, null, glance, listen, true, glance, "하이파이브하는 팔 위로 고개는 상대를 돌아본다"],
    [false, highfive.layer, null, null, listen, true, listen, "돌아볼 일이 없으면 말하는 주인을 본다"],
    [false, null, look, glance, listen, false, look, "덧입힌 동작이 없으면 내 시선이 돌아보기를 이긴다"],
    [false, null, null, glance, listen, false, glance, "시선이 정면이면 돌아보기"],
    [false, null, null, null, null, false, ahead, "아무 일도 없으면 정면"],
  ];
  for (const [full, layer, own, toward, heard, plays, head, why] of table)
    assert.deepEqual(
      bodyGoal({ full, layer, look: own, glance: toward, listen: heard }),
      { layer: plays, whole: true, head },
      why,
    );

  const whole = [
    // full, bite -> may a whole-body clip that is done to the guest take the body
    [false, false, true, "가만히 앉은 손님은 국자에 움찔한다"],
    [true, false, true, "앉거나 일어서는 온몸 동작은 움찔이 가져간다"],
    [true, true, false, "한 입 먹는 중에는 움찔도 흔들림도 시작하지 않는다"],
  ];
  for (const [full, bite, may, why] of whole) assert.equal(bodyGoal({ full, bite }).whole, may, why);
  for (const name of ["flinch_seated", "wobble", "eat"])
    assert.equal(contract.clips.guest[name].layer, undefined, `${name}: 온몸 동작이다`);

  for (const [name, clip] of Object.entries(contract.clips.guest)) {
    if (!clip.layer) continue;
    const parts = clip.layer.split("+");
    assert.ok(
      parts.every((part) => ["spine", "head", "arm_L", "arm_R"].includes(part)),
      `${name}: 계약의 layer는 아는 부위로만 이루어진다 (${clip.layer})`,
    );
    assert.equal(holdsHead(clip.layer), parts.includes("spine") || parts.includes("head"), name);
  }
  assert.equal(holdsHead(null), false);
  assert.equal(holdsHead(undefined), false);
});

test("젓가락: 오른손을 쓰는 덧입히는 동작 동안에는 내려놓고, 인사하며 흔드는 손에는 그대로 든다", () => {
  const { guest } = contract.clips;
  const table = [
    ["clap", true, "손뼉 사이에 젓가락이 끼지 않는다"],
    ["rub_hands", true, "비비는 손"],
    ["bow", true, "모은 손"],
    ["laugh", true, "배에 얹은 손"],
    ["highfive", true, "마주치는 손바닥"],
    ["hold_can_seated", true, "캔을 든 손"],
    ["wave", false, "인사는 젓가락을 든 채로 한다"],
  ];
  for (const [clip, down, why] of table) assert.equal(emptiesHand(clip, guest[clip].layer), down, why);
  assert.equal(emptiesHand(null, null), false, "덧입힌 동작이 없으면 든 채로 있다");
  assert.equal(emptiesHand("nod", "spine+head"), false, "오른팔을 쓰지 않는 동작");
});

test("시선은 정면을 벗어난 순간부터 고개가 정면에 돌아올 때까지만 고개를 잡는다", () => {
  const dt = 1 / 60;
  const still = { yaw: 0, pitch: 0 };
  const steer = steering();
  assert.equal(followLook(steer, gazeTurn(null), still, dt), null, "정면을 보는 손님");
  assert.equal(followLook(steer, gazeTurn([0, 0]), still, dt), null);

  const first = followLook(steer, gazeTurn([-12, 0]), still, dt);
  assert.equal(first, steer);
  assert.ok(Math.abs(first.yaw + GAZE.sweep * dt) < 1e-9, "고개가 있던 곳에서 정해진 빠르기로 떠난다");
  for (let frame = 0; frame < 60; frame += 1) followLook(steer, gazeTurn([-12, 0]), still, dt);
  assert.ok(Math.abs(steer.yaw - rad(-60)) < 1e-9, "본 곳에 닿으면 멈춘다");

  assert.equal(followLook(steer, gazeTurn(null), still, dt), steer, "정면을 봐도 고개가 돌아올 때까지는 놓지 않는다");
  let frames = 1;
  while (followLook(steer, gazeTurn(null), still, dt)) frames += 1;
  assert.ok(Math.abs(frames * dt - rad(60) / GAZE.sweep) < 2 * dt, `놓기까지 ${frames}프레임`);
  assert.deepEqual([steer.yaw, steer.pitch, steer.on], [0, 0, false]);

  const fromGlance = steering();
  followLook(fromGlance, gazeTurn([-12, 0]), { yaw: 1.1, pitch: 0.2 }, dt);
  assert.ok(
    Math.abs(fromGlance.yaw - (1.1 - GAZE.sweep * dt)) < 1e-9 && fromGlance.pitch < 0.2 && fromGlance.pitch > 0.1,
    "돌아보던 고개를 넘겨받으면 그 자리에서 이어 간다",
  );

  assert.equal(sweepTo(0, 1, 0.25, 2), 0.5);
  assert.equal(sweepTo(0.75, 1, 0.25, 2), 1, "지나치지 않는다");
  assert.equal(sweepTo(0.25, -1, 0.25, 2), -0.25);
  assert.equal(sweepTo(0.5, 0.5, 0.25, 2), 0.5);
});

/**
 * The head of a guest as another browser draws it. `script` is that guest's
 * look as the snapshots report it: [[second it arrived, [yaw, pitch] steps or
 * null], ...]. `glance` is a Turn an automatic glance wants over [from, until).
 */
function watch(script, { fps = 60, seconds, glance = null, bite = null } = {}) {
  const steer = steering();
  const turn = { yaw: { value: 0, speed: 0 }, pitch: { value: 0, speed: 0 } };
  const head = { yaw: 0, pitch: 0 };
  const dt = 1 / fps;
  const frames = [];
  for (let time = 0; time < seconds - 1e-9; time += dt) {
    const steps = script.findLast(([at]) => at <= time)?.[1] ?? null;
    const own = followLook(steer, gazeTurn(steps), head, dt);
    const goal = bodyGoal({
      full: Boolean(bite && time >= bite[0] && time < bite[1]),
      look: own,
      glance: glance && time >= glance.from && time < glance.until ? glance : null,
      listen: null,
    }).head;
    const before = head.yaw;
    head.yaw = springTo(turn.yaw, goal.yaw, dt).value;
    head.pitch = springTo(turn.pitch, goal.pitch, dt).value;
    frames.push({ time: time + dt, yaw: head.yaw, speed: (head.yaw - before) / dt });
  }
  frames.when = (time) => frames.findLast((frame) => frame.time <= time + 1e-9);
  frames.jolt = Math.max(...frames.slice(1).map((frame, n) => Math.abs(frame.speed - frames[n].speed)));
  frames.fastest = Math.max(...frames.map((frame) => Math.abs(frame.speed)));
  return frames;
}

test("1초에 네 번 5도씩 계단으로 오는 시선도 고개는 멈칫하지 않고 따라간다", () => {
  const stairs = Array.from({ length: 12 }, (_, n) => [n * 0.25, [-(n + 1), 0]]);
  for (const fps of [144, 60, 30, 12]) {
    const frames = watch(stairs, { fps, seconds: 4.5 });
    const why = `${fps}fps`;
    const turning = frames.filter((frame) => frame.time > 0.3 && frame.time < 2.9);
    assert.ok(
      turning.every((frame) => frame.speed < -0.15 && frame.speed > -0.6),
      `${why}: 계단 사이에서 서지도 튀지도 않는다`,
    );
    assert.ok(frames.every((frame) => frame.speed <= 1e-9), `${why}: 되돌아가지 않는다`);
    assert.ok(frames.jolt < 0.2, `${why}: 한 프레임 사이 속도 변화 ${frames.jolt}`);
    assert.ok(Math.abs(deg(frames.at(-1).yaw) + 60) < 0.1, `${why}: 끝내 본 곳에 닿는다`);
  }
});

test("천천히 돌리는 시선은 5도씩 띄엄띄엄 와도 고개는 걸음마다 끄덕이지 않고 이어서 돈다", () => {
  for (const pan of [4, 5, 8, 12, 20]) {
    const every = 5 / pan;
    const steps = Array.from({ length: 12 }, (_, n) => [(n + 1) * every, [n + 1, 0]]);
    for (const fps of [144, 60, 30, 12]) {
      const frames = watch(steps, { fps, seconds: 13 * every + 2 });
      const why = `1초에 ${pan}도, ${fps}fps`;
      const turning = frames.filter((frame) => frame.time > 3 * every && frame.time < 12 * every);
      const slowest = Math.min(...turning.map((frame) => deg(frame.speed)));
      const fastest = Math.max(...turning.map((frame) => deg(frame.speed)));
      assert.ok(slowest > pan / 2, `${why}: 걸음 사이에 서지 않는다 (가장 느릴 때 초당 ${slowest}도)`);
      assert.ok(fastest < pan * 1.5, `${why}: 걸음마다 튀지 않는다 (가장 빠를 때 초당 ${fastest}도)`);
      assert.ok(Math.abs(deg(frames.at(-1).yaw) - 60) < 0.1, `${why}: 끝내 본 곳에 닿는다`);
    }
  }
});

test("옆자리 보기를 누르면 0.8초 안에 고개가 돌아가고, 반대쪽으로 넘겨도 꺾이지 않고, 돌아오면 제자리다", () => {
  const press = [
    [0, [-12, 0]],
    [2, [12, 0]],
    [4, null],
  ];
  for (const fps of [144, 60, 30, 12]) {
    const frames = watch(press, { fps, seconds: 6 });
    const why = `${fps}fps`;
    assert.ok(deg(frames.when(0.8).yaw) < -55, `${why}: 0.8초면 오른쪽 옆자리를 본다`);
    assert.ok(deg(frames.when(3.2).yaw) > 55, `${why}: 반대쪽까지 120도는 1.2초`);
    assert.ok(frames.every((frame) => Math.abs(deg(frame.yaw)) <= 60 + 1e-6), `${why}: 본 곳을 지나치지 않는다`);
    assert.ok(Math.abs(deg(frames.when(5).yaw)) < 1, `${why}: 정면을 보면 1초 안에 돌아온다`);
    assert.ok(Math.abs(frames.at(-1).yaw) < 1e-3, `${why}: 돌아간 채로 남지 않는다`);
    assert.ok(frames.fastest < 4, `${why}: 초당 230도보다 빨리 돌면 꺾이는 것처럼 보인다 (${frames.fastest})`);
    assert.ok(frames.jolt < 2, `${why}: 한 프레임 사이 속도 변화 ${frames.jolt}`);
  }
  assert.ok(deg(watch(press, { seconds: 1 })[0].yaw) > -0.1, "첫 프레임에 튀어 나가지 않는다");
});

test("돌아보던 고개를 시선이 넘겨받거나 한 입이 끊어도 속도는 이어진다", () => {
  const glance = { yaw: GAZE.neck.yaw, pitch: 0, from: 0, until: 1.6 };
  const taken = watch([[0.8, [-12, 0]]], { seconds: 3, glance });
  assert.ok(taken.when(0.8).yaw > 1, "넘겨받기 전에는 돌아보는 쪽을 본다");
  assert.ok(deg(taken.when(2).yaw) < -55, "넘겨받은 뒤에는 시선을 따른다");
  assert.ok(taken.fastest < 4 && taken.jolt < 2, `빠르기 ${taken.fastest}, 변화 ${taken.jolt}`);

  const ahead = watch([], { seconds: 3, glance });
  assert.ok(ahead.when(0.8).yaw > 1 && ahead.when(2.4).yaw < 0.1, "정면을 보는 손님의 돌아보기는 그대로다");

  const bitten = watch([[0, [-12, 0]]], { seconds: 4, bite: [1, 2.4] });
  assert.ok(Math.abs(bitten.when(1.5).yaw) < 0.1, "한 입 먹는 동안 고개는 그릇으로 돌아와 있다");
  assert.ok(deg(bitten.when(3.4).yaw) < -55, "다 먹으면 보던 곳을 다시 본다");
  assert.ok(bitten.fastest < 4 && bitten.jolt < 2);
});

test("보던 시선을 놓는 사이에 반대쪽을 돌아볼 일이 생겨도 고개는 정면을 거쳐서 간다", () => {
  const greeted = { yaw: -GAZE.neck.yaw, pitch: 0, from: 1.8, until: 3.4 };
  const table = [
    [2, "돌아보기가 막 시작됐을 때 놓는다"],
    [2.6, "돌아보기가 반쯤 지났을 때 놓는다"],
    [1.6, "놓고 돌아오는 길에 돌아볼 일이 생긴다"],
  ];
  for (const [released, when] of table)
    for (const fps of [144, 60, 30, 12]) {
      const frames = watch([[0, [12, 0]], [released, null]], { fps, seconds: 6, glance: greeted });
      const why = `${when}, ${fps}fps`;
      assert.ok(deg(frames.when(released).yaw) > 55, `${why}: 놓기 전에는 왼쪽 옆자리를 본다`);
      assert.ok(frames.fastest < 4, `${why}: 한 번에 반대쪽까지 휘두르지 않는다 (${frames.fastest})`);
      assert.ok(Math.abs(frames.at(-1).yaw) < 1e-3, `${why}: 돌아간 채로 남지 않는다`);
    }
  const frames = watch([[0, [12, 0]], [2, null]], { seconds: 6, glance: greeted });
  assert.ok(Math.min(...frames.map((frame) => frame.yaw)) < -0.8, "정면에 돌아온 뒤 남은 시간만큼은 돌아본다");
});
