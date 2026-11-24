// 초점: the things a guest walks up to and the one they are turned to (play/focus.js).
import assert from "node:assert/strict";
import test from "node:test";
import { PLACES } from "../festival/places.js";
import { CONE, HOLD, REACH, interactables, pickFocus } from "../play/focus.js";

const NOW = 1_763_643_600_000;
const guest = (id, patch = {}) => ({ id, name: id, x: 0, z: 6, stool: null, visit: { phase: "street", dish: null, remaining: 0 }, ...patch });
const view = (patch = {}) => ({ now: NOW, sky: null, me: guest("me"), eating: false, asking: false, cooling: {}, rules: { cat: "bench" }, ...patch });
/** A guest standing at (x, z) facing `yaw`, the camera looking the same way unless told. */
const pose = (x, z, yaw = Math.PI) => ({ x, z, yaw });
const ids = (items) => items.map((item) => item.id);

test("자리마다 프롬프트: 축제 자리는 표의 줄 하나만으로 제 앞에서 E와 제 이름을 띄운다", () => {
  for (const row of PLACES) {
    const me = guest("me", { x: row.stand.x, z: row.stand.z });
    const items = interactables({ view: view({ me }) });
    const item = items.find((entry) => entry.id === `place:fest_${row.id}`);
    assert.ok(item, `${row.id}: 서는 자리에 서면 프롬프트가 있다`);
    assert.deepEqual([item.type, item.anchor, item.verbs], ["place", row.at, [{ key: "E", label: row.label, off: false }]], row.id);
    assert.equal(pickFocus(pose(row.stand.x, row.stand.z, row.stand.yaw), row.stand.yaw, items)?.id, item.id, `${row.id}: 바라보면 초점이 간다`);
  }
  const far = PLACES[0].stand;
  const away = interactables({ view: view({ me: guest("me", { x: far.x + REACH.place + 0.3, z: far.z }) }) });
  assert.equal(ids(away).includes(`place:fest_${PLACES[0].id}`), false, "멀면 프롬프트가 없다");
  const seated = interactables({ view: view({ me: guest("me", { x: far.x, z: far.z, stool: 2, visit: { phase: "menu", dish: null, remaining: 0 } }) }) });
  assert.equal(seated.some((item) => item.type === "place"), false, "앉은 손님에게 골목의 자리는 없다");
});

test("의자와 줄: 빈 의자는 그 위에 앉기, 자리가 다 차면 줄 끝에 줄 서기", () => {
  const stools = [
    { index: 2, at: [-0.35, 0.62, 1.75] },
    { index: 3, at: [0.35, 0.62, 1.75] },
  ];
  const items = interactables({ view: view(), stools });
  assert.deepEqual(
    items.map((item) => [item.id, item.anchor[1] > 1, item.verbs[0].label]),
    [
      ["stool:2", true, "앉기"],
      ["stool:3", true, "앉기"],
    ],
    "프롬프트는 의자 위에 뜬다",
  );
  assert.equal(pickFocus(pose(-0.3, 2.6), Math.PI, items).id, "stool:2", "가까운 의자");
  assert.equal(pickFocus(pose(0, 2.6, Math.PI - 0.4), Math.PI - 0.4, items).id, "stool:3", "가운데에서는 바라보는 쪽 의자");
  assert.equal(pickFocus(pose(0, 2.6, Math.PI + 0.4), Math.PI + 0.4, items).id, "stool:2");
  assert.equal(pickFocus(pose(0, 1.75 + REACH.stool + 0.3), Math.PI, items), null, "멀면 초점이 없다");
  const line = interactables({ view: view(), wait: { at: [2.4, 0, 3.1] } });
  assert.deepEqual(line.map((item) => [item.id, item.verbs[0].label]), [["wait", "줄 서기"]]);
  // F walks the guest to the back of the line, where they stand on its prompt facing the stools.
  const crowd = interactables({ view: view(), wait: { at: [2.05, 0, 2.75] }, guests: [{ guest: guest("you", { stool: 5 }), at: [1.75, 1, 1.75] }] });
  assert.equal(pickFocus(pose(2.05, 2.7, -2.6), -2.6, crowd).id, "wait", "줄 끝에 선 손님에게는 옆의 앉은 손님보다 줄 서기가 먼저다");
  const together = interactables({ view: view(), wait: { at: [2.05, 0, 2.75] }, guests: [{ guest: guest("you"), at: [1.95, 1.2, 2.73] }] });
  assert.equal(pickFocus(pose(1.94, 2.73, 3.9), 3.9, together).id, "wait", "함께 줄 끝에 온 두 손님은 서로가 아니라 줄 서기를 본다");
  assert.equal(pickFocus(pose(1.94, 2.73, 3.9), 3.9, together, "guest:you").id, "wait", "오는 길에 서로에게 초점이 있었어도");
  // One guest joined first: the back of the line is a step behind, and the other still stands beside the line.
  const behind = interactables({ view: view(), wait: { at: [2.05, 0, 3.45], front: [2.05, 0, 2.75] }, guests: [{ guest: guest("you"), at: [2.05, 1.2, 2.75] }] });
  assert.equal(pickFocus(pose(1.97, 2.7, -2.4), -2.4, behind, "wait").id, "wait", "줄 옆 어디에 서 있어도 줄 서기다");
});

test("초점은 깜박이지 않는다: 지난 프레임의 것이 조금 더 가깝게 치고, 닿는 거리를 조금 넘어서도 붙든다", () => {
  const stools = [
    { index: 2, at: [-0.35, 0.62, 1.75] },
    { index: 3, at: [0.35, 0.62, 1.75] },
  ];
  const items = interactables({ view: view(), stools });
  const between = pose(0.05, 2.6);
  assert.equal(pickFocus(between, Math.PI, items).id, "stool:3", "붙든 것이 없으면 조금이라도 가까운 쪽");
  assert.equal(pickFocus(between, Math.PI, items, "stool:2").id, "stool:2", "지난 프레임의 것을 붙든다");
  assert.equal(pickFocus(pose(0.6, 2.6), Math.PI, items, "stool:2").id, "stool:3", "확실히 다른 쪽에 서면 넘어간다");
  const edge = pose(-0.35, 1.75 + REACH.stool * (1 + (HOLD.stretch - 1) / 2));
  assert.equal(pickFocus(edge, Math.PI, items), null, "처음 다가갈 때는 닿는 거리 안에서만");
  assert.equal(pickFocus(edge, Math.PI, items, "stool:2").id, "stool:2", "붙든 것은 조금 넘어서도");
});

test("손님의 프롬프트: 지금 할 수 있는 첫 놀이를 E로, 더 있으면 Tab으로 휠을 열고, 멀리 있는 손님은 바라볼 때만", () => {
  const you = guest("you", { x: 1, z: 6 });
  const [item] = interactables({ view: view(), guests: [{ guest: you, at: [1, 1.2, 6] }] });
  assert.deepEqual([item.id, item.type, item.verbs, item.more], ["guest:you", "guest", [{ key: "E", label: "하이파이브", kind: "highfive", off: false, picks: null }], false]);
  const can = { hold: "can" };
  const [both] = interactables({ view: view({ me: guest("me", can) }), guests: [{ guest: { ...you, ...can }, at: [1, 1.2, 6] }] });
  assert.deepEqual([both.verbs[0].kind, both.verbs[0].off, both.more], ["cheers", false, true], "캔을 든 두 손님 사이에는 건배가 먼저, 휠에는 하이파이브도");
  const [one] = interactables({ view: view({ me: guest("me", can) }), guests: [{ guest: you, at: [1, 1.2, 6] }] });
  assert.deepEqual([one.verbs[0].kind, one.verbs[0].off, one.more], ["highfive", false, true], "한 사람만 캔을 들면 하이파이브가 먼저, 흐린 건배는 휠에");
  const [offed] = interactables({ view: view({ asking: true }), guests: [{ guest: you, at: [1, 1.2, 6] }] });
  assert.deepEqual([offed.verbs[0].label, offed.verbs[0].off], ["하이파이브", true], "할 수 없으면 흐리게 띄우고, 누르면 까닭을 말한다");

  const at = (x, z) => interactables({ view: view(), guests: [{ guest: guest("you", { x, z }), at: [x, 1.2, z] }] });
  assert.equal(pickFocus(pose(0, 6, Math.PI), Math.PI, at(0, 6 + CONE.near + 0.5)), null, "등 뒤 두 걸음의 손님은 바라보지 않으면 초점이 아니다");
  assert.equal(pickFocus(pose(0, 6, Math.PI), 0, at(0, 6 + CONE.near + 0.5))?.id, "guest:you", "카메라를 돌려 바라보면 초점이 간다");
  assert.equal(pickFocus(pose(0, 6, Math.PI), Math.PI, at(0, 6 + CONE.near - 0.3))?.id, "guest:you", "바로 옆 손님은 어느 쪽을 보든");
  assert.equal(pickFocus(pose(0, 6, Math.PI), Math.PI, at(0, 6 - REACH.guest - 0.2)), null, "닿는 거리 밖");
  const stool = { ...pose(0, 1.75, Math.PI), seated: true };
  const neighbour = at(0.7, 1.75);
  assert.equal(pickFocus(stool, Math.PI, neighbour), null, "의자에서 카운터를 보는 동안에는 옆자리 손님도 초점이 아니다");
  assert.equal(pickFocus(stool, Math.PI / 2, neighbour)?.id, "guest:you", "옆자리를 보면(Q) 초점이 간다");
});
