// 국자와 깽판 and 골목 on one page: what a guest with a can, or on the bench,
// is offered of the pranks, and how the two rounds' refusals and endings read.
import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import contract from "../../shared/contract.json" with { type: "json" };
import { places as stands, plays } from "../../shared/play.js";
import { seatOf } from "../play/bench.js";
import { VEND, canPlace } from "../play/can.js";
import { COLD } from "../play/can_cold.js";
import { allowed } from "../play/emote.js";
import { helpOffers, kinds, offers, playLine, promptFor, requestPrompt } from "../play/index.js";
import { meeting } from "../play/meet.js";
import { declinedLine, playRefusal } from "../play/words.js";
import { announce } from "./tables.js";

const W = contract.world;
const NOW = 1_763_643_600_000;
const guest = (id, patch = {}) => ({
  id,
  name: id,
  x: 0,
  z: 6,
  stool: null,
  visit: { phase: "street", dish: null, remaining: 0 },
  ...patch,
});
const view = (patch = {}) => ({ now: NOW, sky: null, me: guest("me"), eating: false, asking: false, cooling: {}, rules: { cat: "crate" }, ...patch });
const names = new Map([
  ["me", "동규"],
  ["you", "하루"],
  ["her", "민지"],
]);
const sitter = (id, stool, phase = "served", patch = {}) =>
  guest(id, { x: W.stoolX[stool], z: W.stoolZ, stool, visit: { phase, dish: "shoyu", remaining: 5 }, ...patch });
const can = { hold: "can" };
const [benchA, benchB] = stands.bench;
/** A guest on a seat of the bench as the snapshot lists them: on their feet in front of it, for the room. */
const benched = (id, seat, patch = {}) => guest(id, { ...stands.bench[seat], bench: seat, ...patch });
const lineUp = (waiting, guests = []) => ({ waiting, held: [], guests });
const ring = (patch, target) => offers("guest", view(patch), target).map((offer) => [offer.kind, offer.off?.reason ?? null]);

test("놀이마다 보이는 자리를 정하는 말은 하나다: shown이 줄과 고리와 막대에서 같은 뜻으로 쓰인다", () => {
  for (const kind of Object.values(kinds)) assert.equal("hidden" in kind, false, `${kind.kind}: 숨기는 말을 따로 두지 않는다`);
  assert.deepEqual(
    Object.values(kinds).filter((kind) => kind.shown).map((kind) => kind.kind),
    ["heckle", "tap", "shake", "steal", "drink", "cheers", "takoyaki_eat", "takoyaki_share", "kankeri_find", "keidoro_catch", "demae_bump"],
  );
  const row = (patch) => offers("emote", view(patch)).map((offer) => offer.kind);
  assert.deepEqual(row(), ["clap", "bow", "laugh", "rub_hands"], "캔이 없으면 마시기는 줄에 없다");
  assert.deepEqual(row({ me: guest("me", can) }), ["clap", "bow", "laugh", "rub_hands", "drink"]);
  assert.deepEqual(helpOffers(view({ me: guest("me", can) })).offers, [{ kind: "drink", label: "마시기" }], "캔을 든 손님의 행동 막대");
  assert.deepEqual(helpOffers(view()).offers, []);
  // A button's model is the same whichever round the kind is of: its choices, and a tool's key.
  const [camera] = offers("tool", view());
  assert.deepEqual([camera.kind, camera.key, camera.picks], ["photo", "P", null]);
  const heckle = offers("guest", view({ cart: lineUp(["me"]) }), sitter("you", 2)).find((offer) => offer.kind === "heckle");
  assert.deepEqual([heckle.kind, heckle.picks.length, "key" in heckle], ["heckle", 3, false]);
});

test("벤치의 손님과 장난: 줄을 선 채 벤치에 앉은 손님의 고리에는 재촉하기가 있고, 벤치에 앉은 손님을 고른 고리에는 장난이 없다", () => {
  const seat = sitter("you", 2);
  const onBench = benched("me", 0);
  assert.deepEqual(
    ring({ me: onBench, cart: lineUp(["me"]) }, seat),
    [
      ["highfive", "pose"],
      ["heckle", null],
      ["shake", "far"],
    ],
    "벤치에서도 줄에 자리가 있으면 재촉한다. 의자는 멀어서 흔들지 못한다",
  );
  assert.deepEqual(kinds.heckle.available(view({ me: onBench, cart: lineUp(["me"]) }), seat, 2), null);
  assert.equal(kinds.heckle.available(view({ me: onBench, cart: lineUp([]) }), seat, 0).reason, "line", "줄을 서지 않았으면 벤치에서도 못 한다");

  // Whoever picks a guest on the bench: on their feet in the line, on their feet beside the bench, or from a stool.
  const target = benched("you", 0);
  const beside = guest("me", { x: benchA.x - 0.5, z: benchA.z });
  assert.deepEqual(ring({ me: guest("me"), cart: lineUp(["me"]) }, target), [["highfive", "far"]], "줄 선 손님에게 재촉하기가 뜨지 않는다");
  assert.deepEqual(ring({ me: beside }, target), [["highfive", null]], "곁에 서도 흔들 의자가 없다");
  assert.deepEqual(ring({ me: sitter("me", 3) }, target), [["highfive", "pose"]], "앉은 손님에게 뺏을 그릇이 없다");
  for (const [kind, me, cart] of [
    ["heckle", guest("me"), lineUp(["me"])],
    ["shake", beside, null],
    ["steal", sitter("me", 3), null],
  ])
    assert.deepEqual(
      allowed(kind, view({ me, cart }), target, { pick: 0 }),
      { reason: "pose", of: "them", need: "seated" },
      `${kind}: 방도 같은 까닭으로 거절한다`,
    );
  // Two on the bench may still clink: a 건배 asks, and is no prank.
  assert.deepEqual(
    ring({ me: benched("me", 1, can) }, benched("you", 0, can)),
    [
      ["highfive", null],
      ["cheers", null],
    ],
  );
  assert.ok(Math.hypot(benchA.x - benchB.x, benchA.z - benchB.z) <= plays.cheers.target.metres);
});

test("캔을 든 손님과 장난: 캔을 들고도 뺏고 흔들고 재촉하며, 뺏는 팔이 음식을 드는 동안 캔은 카운터에 선다", () => {
  const me = sitter("me", 3, "menu", can);
  const you = sitter("you", 2, "served", can);
  assert.deepEqual(
    ring({ me }, you),
    [
      ["highfive", null],
      ["steal", null],
      ["cheers", null],
    ],
    "캔을 든 손으로 하이파이브도 하고 토핑도 뺏는다",
  );
  const behind = guest("me", { x: W.stoolX[2], z: W.stoolZ + 0.55, ...can });
  assert.equal(kinds.shake.available(view({ me: behind }), you), null);
  assert.equal(kinds.heckle.available(view({ me: guest("me", can), cart: lineUp(["me"]) }), you, 0), null);
  // The thief plays `eat`: the can is parked for that clip as for a mouthful, and is back in the hand after it.
  const drawn = { since: Infinity, seated: true, own: false, busy: false };
  assert.deepEqual(
    [canPlace({ ...drawn, eating: true }), canPlace({ ...drawn, eating: false })],
    ["counter", "hand"],
  );
  assert.equal(canPlace({ ...drawn, eating: false, own: true }), "counter", "제 눈으로 보는 자리에서는 늘 카운터에 있다");
  // A slap of 하이파이브 needs the right hand empty: the can stands on the counter for it, and is back in the hand after it.
  assert.deepEqual([canPlace({ ...drawn, busy: true }), canPlace({ ...drawn, busy: false })], ["counter", "hand"]);
  assert.deepEqual(kinds.steal.clips, { guest: ["eat"] });
  // A flinch under the ladle and a wobble on a shaken stool are clips of the whole body: the can goes where the hand goes.
  for (const clip of ["flinch_seated", "wobble"]) assert.equal(contract.clips.guest[clip].layer, undefined, clip);
  assert.equal(canPlace({ ...drawn, eating: false }), "hand", "맞는 동안에도, 흔들리는 동안에도 손에 있다");
});

test("벤치에 앉은 몸은 돌아앉지 않는다: 재촉하는 주먹은 덧입히는 동작이고, 몸은 제자리에서 그대로 앞을 본다", () => {
  assert.ok(contract.clips.guest.fist_shake.layer, "주먹은 앉은 자세 위에 덧입힌다");
  assert.equal(contract.clips.guest.sit_bench.loop, true);
  // game.js `turn` asks the meeting of a settled body as of a seated one, with no swivel.
  const yaw = W.play.bench.seats[0].yaw;
  const body = { x: W.play.bench.seats[0].at[0], z: W.play.bench.seats[0].at[2], yaw, seated: true };
  const seat = { x: W.stoolX[2], z: W.stoolZ, yaw: Math.PI, seated: true };
  const [place] = meeting(body, seat, { gap: Math.hypot(seat.x - body.x, seat.z - body.z), swivel: 0 });
  assert.deepEqual(place, { yaw, x: 0, z: 0 });
});

test("거절과 깨진 청의 말: 받은 장난의 쉬는 시간과 청의 쉬는 시간은 다른 문장이고, 깨진 청은 두 손님에게 각자의 말로 읽힌다", () => {
  const rest = (play) => playRefusal({ reason: "rest", wait: 2000, play });
  for (const prank of ["heckle", "shake", "steal"])
    assert.equal(rest(prank), "그 손님은 방금도 장난을 받았어요. 조금 있다가 해 주세요.", prank);
  for (const ask of ["highfive", "cheers"])
    assert.equal(rest(ask), "그 손님은 잠깐 쉬고 싶대요. 조금 뒤에 청해 주세요.", ask);

  const table = [
    // play, why, of (as the asker is told), read by the asker, read by the asked
    ["cheers", "hold", "me", "캔이 있어야 해요.", "그 손님도 캔을 들고 있어야 해요."],
    ["cheers", "hold", "them", "그 손님도 캔을 들고 있어야 해요.", "캔이 있어야 해요."],
    ["highfive", "full", "them", "그 손님은 손에 캔을 들고 있어요.", "캔을 든 손으로는 할 수 없어요."],
    ["highfive", "full", "me", "캔을 든 손으로는 할 수 없어요.", "그 손님은 손에 캔을 들고 있어요."],
    ["cheers", "pose", "them", "둘 다 서 있거나 나란히 앉아 있어야 해요.", "둘 다 서 있거나 나란히 앉아 있어야 해요."],
    ["cheers", "far", undefined, "조금 더 가까이 가 주세요.", "조금 더 가까이 가 주세요."],
    ["cheers", "no", undefined, "하루 님이 다음에 하재요.", null],
    ["cheers", "expired", undefined, "하루 님의 답이 없었어요.", null],
  ];
  for (const [play, why, of, asker, asked] of table) {
    const event = { kind: "declined", id: "me", to: "you", n: 1, t: NOW, play, why, ...(of ? { of } : null) };
    assert.deepEqual(
      ["me", "you", "her"].map((myId) => declinedLine(event, { myId, names })),
      [asker, asked, null],
      `${play} ${why} ${of ?? ""}`,
    );
    assert.equal(playLine(event, { myId: "me", names }), asker);
  }
});

test("건배의 청은 하이파이브의 청과 같은 알림 칸을 쓴다: 남은 시간은 방의 askMs로 세고, 이르기처럼 제 시간을 싣지 않는다", () => {
  const asked = { kind: "requested", id: "you", to: "me", n: 7, t: NOW, until: NOW + 8000, play: "cheers" };
  assert.deepEqual(requestPrompt(asked, names), { n: 7, id: "you", play: "cheers", line: "하루 님이 건배를 청해요", until: NOW + 8000 });
  assert.deepEqual(
    Object.keys(requestPrompt({ ...asked, play: "highfive" }, names)),
    Object.keys(requestPrompt(asked, names)),
    "game.js는 `ms`가 없는 청의 남은 시간을 client.rules.askMs에 맞춘다",
  );
  const told = promptFor({ kind: "played", play: "steal", id: "you", to: "me", t: NOW, topping: 1 }, { myId: "me", names, rules: { tellMs: 10000 } });
  assert.deepEqual([told.kind, told.ms, told.until], ["tell", 10000, NOW + 10000]);
  for (const play of ["can", "can_cold", "drink", "cheers", "bench", "pet", "photo"])
    assert.equal(promptFor({ kind: "played", play, id: "you", to: "me", t: NOW }, { myId: "me", names, rules: {} }), null, `${play}: 골목의 일은 알림 칸을 열지 않는다`);
});

test("방이 시작하는 일의 말: 국자는 맞은 뒤에, 식은 캔은 제 손님에게만 읽어 주고, 사장님은 골목의 일에 말을 얹지 않는다", () => {
  const cold = { kind: "played", play: "can_cold", id: "me", t: NOW };
  assert.deepEqual(
    ["me", "you"].map((myId) => announce(cold, { myId, names })),
    [COLD, null],
  );
  assert.equal(kinds.can_cold.available, undefined, "방이 시작하는 종류는 손님이 누를 수 없다");
  assert.deepEqual(
    Object.values(kinds).filter((kind) => kind.later).map((kind) => kind.kind),
    ["rap"],
  );
  assert.deepEqual(
    Object.values(kinds).filter((kind) => kind.clips?.owner).map((kind) => kind.kind),
    ["rap", "scold"],
    "사장님이 몸을 쓰는 종류는 국자와 꾸중뿐이다",
  );
  for (const kind of ["can", "can_cold", "drink", "cheers", "bench", "pet", "photo"]) assert.equal(plays[kind].owner, undefined, kind);
});

test("보지 않던 화면이 돌아왔을 때: 캔과 벤치는 무대에 올린 일이 없어도 스냅숏대로 그려지고, 그사이 식은 캔은 손에 없다", async () => {
  // A body as the parts of the scene ask it (actors/guest.js): what it carries, where it is settled, what it plays.
  const body = (patch = {}) => {
    const actor = {
      seatBlend: 0,
      eating: false,
      handsBusy: false,
      rig: { model: { visible: true } },
      animator: { state: { layer: null, shot: null } },
      grip: new THREE.Object3D(),
      carried: undefined,
      settled: undefined,
      carry: (clips) => (actor.carried = clips),
      settle: (spot) => (actor.settled = spot),
      ...patch,
    };
    actor.grip.position.set(1, 1.1, 2);
    actor.grip.updateMatrixWorld();
    return actor;
  };
  const actors = new Map([
    ["you", body()],
    ["her", body({ seatBlend: 1 })],
  ]);
  const ctx = {
    scene: new THREE.Scene(),
    props: { take: async () => new THREE.Object3D() },
    steam: { emitter: () => ({ setActive() {}, dispose() {} }) },
    world: { seats: W.stoolX.map((x) => ({ position: new THREE.Vector3(x, 0, W.stoolZ) })) },
    actorOf: (id) => actors.get(id) ?? null,
  };
  const cans = kinds.can.mount(ctx);
  const seats = kinds.bench.mount(ctx);
  const frame = (guests) => {
    cans.update({ guests, now: NOW, dt: 0.5 });
    seats.update({ guests });
    return cans.describe();
  };
  // No `played` was staged for any of this: the page was not looked at when it happened.
  const snapshot = [benched("you", 1, can), sitter("her", 2, "served", can)];
  frame(snapshot);
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(
    Object.entries(frame(snapshot)).map(([id, drawn]) => [id, drawn.where, drawn.open]),
    [
      ["you", "hand", false],
      ["her", "hand", false],
    ],
    "기계에서 나오는 장면 없이 곧바로 손에 있다",
  );
  assert.deepEqual(frame(snapshot).you.at, [1, 1.1, 2], "손에 쥔 자리에 그린다");
  assert.deepEqual(actors.get("you").carried, { standing: "hold_can", seated: "hold_can_seated" });
  assert.deepEqual(actors.get("you").settled, { ...seatOf(1), clip: "sit_bench" }, "벤치의 자리도 스냅숏이 말한 대로다");
  assert.equal(actors.get("her").settled, undefined);

  // A can this page did see come out lies in the tray first.
  cans.vend("her", NOW - (VEND.lands + 0.1) * 1000);
  assert.equal(frame(snapshot).her.where, "tray");
  cans.vend("her", NOW - 60000);

  // The thief's reach is `eat` played as a clip of the whole body, with no bite: the can stands on the counter for it.
  actors.get("her").animator.state.shot = "eat";
  assert.equal(frame(snapshot).her.where, "counter");
  actors.get("her").animator.state.shot = "flinch_seated";
  assert.equal(frame(snapshot).her.where, "hand", "국자에 움찔하는 동안에는 손에 있다");
  actors.get("her").animator.state.shot = null;

  // Meanwhile her can went cold and the other guest got up: the next snapshot says so, and that is all it takes.
  const later = [guest("you", { ...benchB, ...can }), sitter("her", 2, "served")];
  assert.deepEqual(Object.keys(frame(later)), ["you"], "식은 캔은 손에 없다");
  assert.deepEqual([actors.get("her").carried, actors.get("you").settled], [null, null], "팔은 캔을 놓고, 일어선 손님은 벤치에서 나온다");
  cans.dispose();
  seats.dispose();
});
