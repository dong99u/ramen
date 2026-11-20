import assert from "node:assert/strict";
import test from "node:test";
import contract from "../../shared/contract.json" with { type: "json" };
import { GAZE, GLANCE, glances, neckTurn, springTo } from "./gaze.js";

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
