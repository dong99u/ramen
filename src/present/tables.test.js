import assert from "node:assert/strict";
import test from "node:test";
import { fullBowl } from "../../shared/dishes.js";
import {
  BITE_TIMING,
  GUEST_EVENT_CLIP,
  OWNER_CLIPS,
  OWNER_LINE,
  actionBar,
  ambience,
  announce,
  bowlFor,
  cameraMode,
  guestBaseClip,
  ownerRestX,
  ownerStage,
} from "./tables.js";

const guest = (patch = {}, visit = {}) => ({
  id: "me",
  name: "동규",
  look: { body: "a", scarf: "#c0563f" },
  x: 0,
  z: 20,
  yaw: Math.PI,
  moving: false,
  stool: null,
  ...patch,
  visit: { phase: "street", dish: "shoyu", remaining: fullBowl, ...visit },
});
const seated = (phase, visit = {}) => guest({ stool: 2 }, { phase, ...visit });
const idle = { mode: "idle", guestId: null, dish: null, until: 0 };

test("골목에 선 손님은 비를 맞으면 떨고, 걸으면 걷고, 처마 밑에서는 편히 선다", () => {
  assert.equal(guestBaseClip(guest(), { moving: false }, 0), "shiver");
  assert.equal(guestBaseClip(guest(), { moving: true }, 0), "walk");
  assert.equal(guestBaseClip(guest(), { moving: false }, 1), "idle");
  assert.equal(guestBaseClip(seated("served"), { moving: true }, 1), "sit_idle");
});

test("이벤트마다 정해진 한 번짜리 동작이 나온다", () => {
  assert.deepEqual(GUEST_EVENT_CLIP.sat({}), { clip: "sit_down" });
  assert.equal(GUEST_EVENT_CLIP.bite({ sip: false }).clip, "eat");
  assert.equal(GUEST_EVENT_CLIP.bite({ sip: true }).clip, "sip");
  assert.equal(GUEST_EVENT_CLIP.finished({}).queue, true);
  assert.equal(GUEST_EVENT_CLIP.said({}).layer, true);
  assert.ok(BITE_TIMING.eat.bowlChanges < BITE_TIMING.eat.mouth);
});

test("카메라는 방문 단계를 따라 바뀐다", () => {
  assert.equal(cameraMode({ started: false, me: null }), "portrait");
  assert.equal(cameraMode({ started: true, me: guest() }), "follow");
  assert.equal(cameraMode({ started: true, me: seated("menu") }), "seat");
  assert.equal(cameraMode({ started: true, me: seated("cooking") }), "seat");
  assert.equal(cameraMode({ started: true, me: seated("served") }), "bowl");
  assert.equal(cameraMode({ started: true, me: seated("finished") }), "seat");
  assert.equal(cameraMode({ started: true, me: seated("served"), glance: true }), "glance");
  assert.equal(cameraMode({ started: true, me: guest(), glance: true }), "follow");
});

test("마지막 국물을 마시는 동안은 그릇 화면에 머문다", () => {
  const me = seated("finished");
  assert.equal(cameraMode({ started: true, me, eating: true }), "bowl");
  assert.equal(cameraMode({ started: true, me, eating: false }), "seat");
  const bar = actionBar({ me, eating: true });
  assert.deepEqual(bar.actions, []);
  assert.match(bar.detail, /마시는 중/);
  assert.ok(actionBar({ me, eating: false }).actions.some((action) => action.id === "again"));
});

test("주인은 조리 끝에 맞춰 담고, 들고 가서, 내려놓는다", () => {
  const cooking = { mode: "cooking", guestId: "me", dish: "shoyu", until: 0 };
  const serving = { ...cooking, mode: "serving" };
  const walk = 1.5;
  assert.equal(ownerStage(cooking, 6, walk), "cook");
  assert.equal(ownerStage(cooking, OWNER_CLIPS.plate + walk - 0.1, walk), "plate");
  assert.equal(ownerStage(cooking, walk - 0.1, walk), "carry");
  assert.equal(ownerStage(serving, OWNER_CLIPS.serve + 0.5, walk), "carry");
  assert.equal(ownerStage(serving, 1.5, walk), "serve");
  assert.equal(ownerStage(serving, 0.5, walk), "set");
  assert.equal(ownerStage(idle, 0, walk), null);
});

test("그릇은 고르는 동안엔 내 앞에만, 나올 땐 주인 손에, 나온 뒤엔 모두에게 보인다", () => {
  assert.equal(bowlFor(guest(), idle, true), null);
  assert.deepEqual(bowlFor(seated("menu"), idle, true), {
    dish: "shoyu",
    remaining: fullBowl,
    place: "sample",
  });
  assert.equal(bowlFor(seated("menu"), idle, false), null);
  const cooking = { mode: "cooking", guestId: "me", dish: "shoyu", until: 0 };
  assert.equal(bowlFor(seated("cooking"), cooking, true, "cook"), null);
  assert.equal(bowlFor(seated("cooking"), cooking, true, "carry").place, "owner");
  assert.equal(bowlFor(seated("cooking"), cooking, true, "set").place, "counter");
  assert.equal(
    bowlFor(seated("cooking"), { ...cooking, guestId: "other" }, true, "carry"),
    null,
  );
  assert.deepEqual(bowlFor(seated("served", { remaining: 3 }), idle, false), {
    dish: "shoyu",
    remaining: 3,
    place: "counter",
  });
  assert.equal(bowlFor(seated("finished", { remaining: 0 }), idle, false).remaining, 0);
});

test("행동 막대는 지금 할 수 있는 일만 보여 준다", () => {
  const ids = (view) => actionBar(view).actions.map((action) => action.id);
  assert.deepEqual(ids({ me: null }), []);
  assert.deepEqual(ids({ me: guest(), nearStool: null, cartDistance: 12 }), ["walk"]);
  assert.deepEqual(ids({ me: guest(), nearStool: 3, cartDistance: 1 }), ["sit"]);
  assert.deepEqual(ids({ me: seated("menu") }), ["prev", "next", "order", "stand"]);
  assert.deepEqual(ids({ me: seated("menu"), neighbours: true }), [
    "prev",
    "next",
    "order",
    "glance",
    "stand",
  ]);
  assert.deepEqual(ids({ me: seated("cooking") }), []);
  assert.deepEqual(ids({ me: seated("served", { remaining: 4 }) }), ["eat"]);
  assert.deepEqual(ids({ me: seated("finished", { remaining: 0 }) }), ["again", "stand"]);

  const eating = actionBar({ me: seated("served", { remaining: 4 }), eating: true });
  assert.equal(eating.actions[0].disabled, true);
  assert.equal(eating.remaining, 4);
  const last = actionBar({ me: seated("served", { remaining: 1 }) });
  assert.equal(last.actions[0].label, "국물까지 마시기");
  const waiting = actionBar({ me: seated("cooking"), queueAhead: 2 });
  assert.match(waiting.status, /앞 손님 2명/);
});

test("처마 밑으로 들어가면 빗소리가 지붕 소리로 바뀐다", () => {
  const out = ambience({ cover: 0, cooking: 0, stoveDistance: 20, kettleDistance: 20, walking: true });
  const under = ambience({ cover: 1, cooking: 1, stoveDistance: 1, kettleDistance: 1, walking: false });
  assert.ok(out.rain > under.rain);
  assert.equal(out.roof, 0);
  assert.ok(under.roof > 0.3);
  assert.ok(under.boil > out.boil * 5);
  assert.ok(out.steps > 0);
  assert.equal(under.steps, 0);
});

test("이벤트는 읽어 줄 문장으로 바뀐다", () => {
  const names = new Map([
    ["me", "동규"],
    ["you", "하루"],
  ]);
  const say = (event) => announce(event, { myId: "me", names });
  assert.equal(say({ kind: "sat", id: "you", stool: 3 }), "하루 님이 4번 자리에 앉았어요.");
  assert.equal(say({ kind: "ordered", id: "me", dish: "miso" }), "내가 미소 버터 라멘을 주문했어요.");
  assert.equal(say({ kind: "said", id: "you", text: "안녕하세요!" }), "하루: 안녕하세요!");
  assert.equal(say({ kind: "bite", id: "you", remaining: 2 }), null);
  assert.equal(say({ kind: "bite", id: "me", remaining: 2 }), "남은 2입");
  assert.equal(say({ kind: "refused", id: "me", reason: "full" }), "지금은 빈 자리가 없어요.");
  assert.equal(say({ kind: "unknown", id: "me" }), null);
  assert.match(OWNER_LINE.ordered({ dish: "kimchi" }), /얼큰 김치 라멘/);
});

test("주인은 메뉴를 보는 손님 옆으로 비켜서고 먹는 손님 앞은 비워 둔다", () => {
  const stoolX = [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75];
  assert.equal(ownerRestX([], stoolX, 0.9), 0, "손님이 없으면 가운데");
  assert.equal(ownerRestX([guest()], stoolX, 0.9), 0, "서 있는 손님은 세지 않는다");

  const reading = ownerRestX([seated("menu")], stoolX, 0);
  assert.ok(Math.abs(reading - stoolX[2]) > 0.4, "메뉴판을 가리지 않게 옆으로 선다");
  assert.ok(Math.abs(reading - stoolX[2]) < 0.8, "그래도 그 손님 가까이에 선다");

  const eating = ownerRestX([seated("served")], stoolX, reading);
  assert.ok(Math.abs(eating - stoolX[2]) >= 1, "먹는 손님의 그릇에서 한 자리만큼 떨어진다");
  assert.equal(ownerRestX([seated("served")], stoolX, eating), eating, "한번 자리를 잡으면 움직이지 않는다");

  const full = stoolX.map((_, stool) => guest({ id: "g" + stool, stool }, { phase: "served" }));
  assert.ok(Number.isFinite(ownerRestX(full, stoolX, 0)), "자리가 꽉 차도 설 곳이 있다");

  const both = [guest({ id: "a", stool: 0 }, { phase: "menu" }), guest({ id: "b", stool: 5 }, { phase: "menu" })];
  assert.ok(ownerRestX(both, stoolX, 1.2) > 0, "메뉴를 보는 손님이 여럿이면 가까운 쪽에 머문다");
  assert.ok(ownerRestX(both, stoolX, -1.2) < 0);
});
