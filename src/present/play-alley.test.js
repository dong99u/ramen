// 골목: the vending machine and the can, 건배, the bench, the cat and the photo, as the page makes them.
import assert from "node:assert/strict";
import { STANDS } from "../../shared/rally.js";
import test from "node:test";
import { CAT, catAt, perches } from "../../shared/cat.js";
import contract from "../../shared/contract.json" with { type: "json" };
import { places as stands, plays } from "../../shared/play.js";
import { helpWith, playAct, readPlayAct } from "../play/bar.js";
import { REST, VEND, canPlace } from "../play/can.js";
import { COLD } from "../play/can_cold.js";
import { EXITS, HEAD, SMALL, catLook, catPose } from "../play/cat.js";
import { TOAST } from "../play/cheers.js";
import { OPEN } from "../play/drink.js";
import { helpOffers, kinds, offers, places, playLine, requestPrompt, stage } from "../play/index.js";
import { meeting } from "../play/meet.js";
import { VIEW, sideOn } from "../play/pet.js";
import { PHOTO, photoName } from "../play/photo.js";
import { tapAction } from "../play/pick.js";
import { playRefusal } from "../play/words.js";
import { actionBar, announce } from "./tables.js";

const clips = contract.clips.guest;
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
const view = (patch = {}) => ({ now: NOW, sky: null, me: guest("me"), eating: false, asking: false, cooling: {}, rules: { cat: "bench" }, ...patch });
const names = new Map([
  ["me", "동규"],
  ["you", "하루"],
]);
const at = (spot, patch = {}) => guest("me", { x: spot.x, z: spot.z, ...patch });
const seated = (stool, phase = "served") => ({ stool, visit: { phase, dish: "shoyu", remaining: 5 } });
const can = { hold: "can" };
const petSpot = (id) => {
  const [x, , z] = perches.find((perch) => perch.id === id).pet.at;
  return { x, z };
};
/** A stroke this page put on show `ago` ms before NOW (game.js `stageOf`). */
const stroke = (id, ago) => ({ play: "pet", id, to: null, t: NOW - ago });

test("골목의 종류는 내놓는 자리가 정해져 있다: 자판기와 벤치와 고양이는 골목의 자리, 사진은 제 단추, 마시기와 건배는 캔을 든 손님에게만", () => {
  assert.deepEqual(
    Object.values(kinds)
      .slice(Object.keys(kinds).indexOf("can"), Object.keys(kinds).indexOf("goldfish_done") + 1)
      .map((kind) => [kind.kind, kind.label, kind.offer]),
    [
      ["can", "캔 뽑기", "place"],
      ["can_cold", "식은 캔", "auto"],
      ["drink", "마시기", "emote"],
      ["cheers", "건배", "guest"],
      ["bench", "벤치에 앉기", "place"],
      ["pet", "쓰다듬기", "place"],
      ["photo", "사진", "tool"],
      ["goldfish", "금붕어 뜨기", "place"],
      ["goldfish_done", "금붕어 결과", "place"],
    ],
  );
  const row = (list) => list.map((offer) => [offer.kind, offer.off?.reason ?? null]);
  assert.deepEqual(row(offers("emote", view())).at(-1), ["rub_hands", null], "캔이 없으면 마시기는 보이지 않는다");
  assert.deepEqual(row(offers("emote", view({ me: guest("me", can) }))).at(-1), ["drink", null], "캔을 들면 감정 표현 줄 끝에 마시기");
  assert.deepEqual(row(offers("guest", view(), guest("you", { x: 1, ...can }))), [["highfive", null]], "캔이 없으면 건배는 보이지 않고, 캔을 든 손님과도 하이파이브는 한다");
  assert.deepEqual(
    row(offers("guest", view({ me: guest("me", can) }), guest("you", { x: 1, ...can }))),
    [["highfive", null], ["cheers", null]],
    "둘 다 캔을 들면 하이파이브도 건배도 된다",
  );
  assert.deepEqual(
    row(offers("guest", view({ me: guest("me", can) }), guest("you", { x: 1 }))),
    [["highfive", null], ["cheers", "hold"]],
    "상대에게 캔이 없으면 건배는 흐리다",
  );
  assert.deepEqual(
    offers("tool", view()).map((offer) => [offer.kind, offer.label, offer.icon, offer.key, offer.off]),
    [["photo", "사진", "camera", "P", null]],
  );
  assert.deepEqual(
    places(view()).map((spot) => [spot.kind, spot.pick ?? null]),
    [["can", null], ["bench", 0], ["bench", 1], ["pet", null], ["takoyaki", null], ["kankeri", null], ["daruma", null], ["keidoro", null], ["beigoma", null], ...STANDS.map((stand, pick) => ["goshuin", pick]), ["demae", null], ["fest_review", null], ["fest_ema", null], ["fest_omikuji", null], ["fest_goldfish", null], ["fest_shooting", null]],
    "골목에서 누를 수 있는 것들. 축제 자리는 맨 뒤에",
  );
  for (const spot of places(view())) {
    assert.equal(spot.at.length, 3);
    assert.ok(spot.reach > 0 && spot.status.length > 0 && spot.away > 0, `${spot.kind}: 누를 곳과 행동 막대의 말`);
  }
  const vending = places(view())[0];
  assert.deepEqual([vending.stand.x, vending.stand.z], [stands.vending[0].x, stands.vending[0].z], "서는 곳은 방이 재는 곳이다");
  assert.equal(places(view({ now: NOW - 1000, rules: {} })).some((spot) => spot.kind === "pet"), false, "고양이가 자리를 옮기는 사이에는 누를 고양이가 없다");
  assert.equal(catAt(NOW - 1000).phase, "away");
});

test("지금 할 수 있는지: 자판기, 캔, 벤치, 고양이, 사진", () => {
  const stand = stands.vending[0];
  const seat = stands.bench;
  const table = [
    // kind, what differs, target, pick, the reason or null
    ["can", { me: at(stand) }, null, undefined, null, "자판기 앞"],
    ["can", { me: at({ x: stand.x + 0.9, z: stand.z }) }, null, undefined, "far", "0.9 m 떨어져서"],
    ["can", { me: at(stand, can) }, null, undefined, "full", "이미 하나 들고"],
    ["can", { me: at(stand, seated(2)) }, null, undefined, "pose", "앉아서는 못 뽑는다"],
    ["can", { me: at(stand), cooling: { can: NOW + 1000 } }, null, undefined, "tooSoon", "방금 뽑았다"],
    ["can", { me: at(stand), kinds: ["clap", "highfive"] }, null, undefined, "noPlay", "골목 놀이를 모르는 예전 방"],
    ["drink", {}, null, undefined, "hold", "캔 없이"],
    ["drink", { me: guest("me", can) }, null, undefined, null, "서서"],
    ["drink", { me: guest("me", { ...can, ...seated(1) }) }, null, undefined, null, "앉아서"],
    ["drink", { me: guest("me", { ...can, bench: 0 }) }, null, undefined, null, "벤치에서"],
    ["drink", { me: guest("me", { ...can, ...seated(1) }), eating: true }, null, undefined, "bite", "한입 먹는 중에는 기다린다"],
    ["cheers", { me: guest("me", can) }, guest("you", { x: 1.5, ...can }), undefined, null, "서서 1.5 m"],
    ["cheers", { me: guest("me", can) }, guest("you", { x: 1.7, ...can }), undefined, "far", "서서 1.7 m"],
    ["cheers", {}, guest("you", { x: 1, ...can }), undefined, "hold", "내게 캔이 없다"],
    ["cheers", { me: guest("me", { ...can, ...seated(2) }) }, guest("you", { ...can, ...seated(3) }), undefined, null, "옆자리"],
    ["cheers", { me: guest("me", { ...can, ...seated(2) }) }, guest("you", { ...can, ...seated(4) }), undefined, "far", "한 자리 건너"],
    ["cheers", { me: guest("me", { ...can, ...seated(2) }) }, guest("you", { x: 0.5, ...can }), undefined, "pose", "앉은 손님과 선 손님"],
    ["cheers", { me: guest("me", { ...can, bench: 0, ...seat[0] }) }, guest("you", { ...can, bench: 1, ...seat[1] }), undefined, null, "벤치에 나란히"],
    ["cheers", { me: guest("me", { ...can, ...seated(2) }), eating: true }, guest("you", { ...can, ...seated(3) }), undefined, "bite", "한입 먹는 중"],
    ["bench", { me: at(seat[0]) }, null, 0, null, "첫 자리 앞"],
    ["bench", { me: at(seat[1]) }, null, 1, null, "둘째 자리 앞"],
    ["bench", { me: at(seat[0]) }, null, undefined, "pick", "자리를 고르지 않았다"],
    ["bench", { me: at({ x: seat[0].x - 1, z: seat[0].z }) }, null, 0, "far", "1 m 앞에서"],
    ["bench", { me: at(seat[0]), cart: { guests: [guest("you", { bench: 0 })] } }, null, 0, "taken", "누가 앉아 있는 자리"],
    ["bench", { me: at(seat[0]), cart: { guests: [guest("you", { bench: 0 })] } }, null, 1, null, "옆 자리는 비었다"],
    ["bench", { me: at(seat[0], { bench: 0 }) }, null, 1, "pose", "앉은 채로 옆으로 옮기지 않는다"],
    ["bench", { me: at(seat[0], { visit: { phase: "served", dish: "shoyu", remaining: 5 } }) }, null, 0, "phase", "라멘을 두고는 못 간다"],
    ["pet", { me: at(petSpot("bench")) }, null, undefined, null, "고양이 옆"],
    ["pet", { me: at(petSpot("crate")) }, null, undefined, "far", "고양이는 다른 자리에 있다"],
    ["pet", { me: at(petSpot("crate")), rules: { cat: "crate" } }, null, undefined, null, "상자 속 고양이"],
    ["pet", { me: at(petSpot("bench")), rules: { cat: "lantern" } }, null, undefined, "target", "손이 닿지 않는 자리"],
    ["pet", { me: at(petSpot("bench"), { bench: 0 }) }, null, undefined, "pose", "벤치에 앉아서는 못 쓰다듬는다"],
    ["pet", { me: at(petSpot("bench")), staged: [stroke("you", 1000)] }, null, undefined, "taken", "다른 손님이 쓰다듬는 중"],
    ["pet", { staged: [stroke("you", 1000)] }, null, undefined, "taken", "멀리서 눌러도 걸어가기 전에 까닭을 듣는다"],
    ["pet", { me: at(petSpot("bench")), staged: [stroke("you", CAT.petMs)] }, null, undefined, null, "그 쓰다듬기가 끝난 순간"],
    ["pet", { me: at(petSpot("bench")), staged: [stroke("me", 1000)], cooling: { pet: NOW - 1000 + CAT.petMs } }, null, undefined, "tooSoon", "제 쓰다듬기는 제 쉬는 시간으로"],
    ["pet", { me: at(petSpot("bench")), staged: [{ play: "clap", id: "you", t: NOW - 100 }] }, null, undefined, null, "곁에서 박수를 쳐도 고양이는 비어 있다"],
    ["pet", { me: at(petSpot("bench"), { bench: 0 }), staged: [stroke("you", 1000)] }, null, undefined, "pose", "제 까닭이 먼저다"],
    ["photo", {}, null, undefined, null, "골목에서"],
    ["photo", { me: guest("me", seated(3, "menu")) }, null, undefined, null, "자리에서"],
    ["photo", { cooling: { photo: NOW + 9000 } }, null, undefined, "tooSoon", "방금 찍었다"],
  ];
  for (const [kind, patch, target, pick, reason, why] of table) {
    const off = kinds[kind].available(view(patch), target, pick);
    assert.equal(off?.reason ?? null, reason, why);
    if (off) assert.ok(playRefusal({ ...off, play: kind }).length > 4, `${why}: 안 되는 까닭을 말해 준다`);
  }
});

test("골목의 거절과 알림은 문장이 있다", () => {
  const table = [
    [{ reason: "full", of: "me", play: "can" }, "캔은 하나씩만 들 수 있어요."],
    [{ reason: "full", of: "me", play: "highfive" }, "캔을 든 손으로는 할 수 없어요."],
    [{ reason: "full", of: "them", play: "highfive" }, "그 손님은 손에 캔을 들고 있어요."],
    [{ reason: "taken", play: "bench" }, "누가 앉아 있는 자리예요."],
    [{ reason: "taken", play: "pet" }, "다른 손님이 쓰다듬고 있어요."],
    [{ reason: "target", play: "pet" }, "고양이가 지금은 손이 닿지 않아요."],
    [{ reason: "target", play: "cheers" }, "그 손님은 여기 없어요."],
    [{ reason: "far", play: "pet" }, "조금 더 가까이 가 주세요."],
    [{ reason: "hold", of: "me", need: "can", play: "drink" }, "캔이 있어야 해요."],
    [{ reason: "hold", of: "them", need: "can", play: "cheers" }, "그 손님도 캔을 들고 있어야 해요."],
    [{ reason: "pose", of: "me", need: "standing", play: "bench" }, "서서만 할 수 있어요."],
    [{ reason: "pose", of: "them", need: "seated", play: "cheers" }, "둘 다 서 있거나 나란히 앉아 있어야 해요."],
  ];
  for (const [detail, sentence] of table) {
    assert.equal(playRefusal(detail), sentence, JSON.stringify(detail));
    const event = { kind: "refused", id: "me", only: "me", action: "play", ...detail };
    assert.equal(announce(event, { myId: "me", names }), sentence, "방의 거절도 같은 문장으로 읽어 준다");
  }
  const played = (play, more = {}) => ({ kind: "played", id: "you", play, t: NOW, ...more });
  const said = {
    can: "자판기에서 따뜻한 캔을 뽑았어요.",
    drink: "따뜻한 캔을 한 모금 마셨어요.",
    bench: "벤치에 앉았어요.",
    pet: "고양이를 쓰다듬었어요.",
    photo: "사진을 찍어요.",
  };
  for (const [kind, did] of Object.entries(said)) {
    assert.equal(announce(played(kind), { myId: "me", names }), `하루 님이 ${did}`);
    assert.equal(announce(played(kind), { myId: "you", names }), did);
  }
  assert.equal(announce(played("can_cold"), { myId: "me", names }), null, "남의 캔이 식은 것은 읽지 않는다");
  const cheers = played("cheers", { id: "me", to: "you" });
  assert.equal(playLine(cheers, { myId: "me", names }), "하루 님과 건배했어요.");
  assert.equal(playLine(cheers, { myId: "you", names }), "동규 님과 건배했어요.");
  const asked = { kind: "requested", id: "me", play: "cheers", to: "you", n: 3, t: NOW, until: NOW + 8000 };
  assert.equal(requestPrompt(asked, names).line, "동규 님이 건배를 청해요");
  assert.equal(playLine(asked, { myId: "me", names }), "하루 님께 건배를 청했어요.");
  const declined = (why) => playLine({ kind: "declined", id: "me", play: "cheers", to: "you", n: 3, why }, { myId: "me", names });
  assert.equal(declined("hold"), "그 손님도 캔을 들고 있어야 해요.", "받기 전에 캔이 식었다");
  assert.equal(declined("no"), "하루 님이 다음에 하재요.");
});

test("받겠다고 했는데 되지 않은 청: 캔 때문이면 두 손님이 각자 누구의 캔인지 바르게 듣는다", () => {
  const mine = "캔이 있어야 해요.";
  const theirs = "그 손님도 캔을 들고 있어야 해요.";
  const myHand = "캔을 든 손으로는 할 수 없어요.";
  const theirHand = "그 손님은 손에 캔을 들고 있어요.";
  const both = "둘 다 서 있거나 나란히 앉아 있어야 해요.";
  const table = [
    // play, why, of (as the guest who asked would be told), what the asker reads, what the asked guest reads
    ["cheers", "hold", "me", mine, theirs, "청한 손님의 캔이 식었다"],
    ["cheers", "hold", "them", theirs, mine, "청받은 손님의 캔이 식었다"],
    ["highfive", "full", "me", myHand, theirHand, "든 것을 말하지 않는 예전 방: 청한 손님이 그사이 캔을 뽑았다"],
    ["highfive", "full", "them", theirHand, myHand, "든 것을 말하지 않는 예전 방: 청받은 손님이 그사이 캔을 뽑았다"],
    ["cheers", "pose", "them", both, both, "한 사람이 앉았다: 누가 앉았든 둘의 일이다"],
    ["highfive", "pose", "them", both, both, "하이파이브도 같다"],
    ["cheers", "far", undefined, "조금 더 가까이 가 주세요.", "조금 더 가까이 가 주세요.", "누구의 것도 아닌 까닭"],
    ["cheers", "hold", undefined, theirs, theirs, "누구의 캔인지 말하지 않는 예전 방"],
  ];
  for (const [play, why, of, asker, asked, name] of table) {
    const event = { kind: "declined", id: "me", play, to: "you", n: 3, why, ...(of ? { of } : {}) };
    assert.equal(playLine(event, { myId: "me", names }), asker, `${name}: 청한 손님에게`);
    assert.equal(playLine(event, { myId: "you", names }), asked, `${name}: 청받은 손님에게`);
    assert.equal(announce(event, { myId: "you", names }), asked, `${name}: 읽어 주는 말도 같다`);
  }
});

test("벤치 앞의 막대는 벤치가 비었는지, 한 자리만 남았는지 본 대로 말한다", () => {
  const status = (cart) => places(view({ cart })).filter((spot) => spot.kind === "bench").map((spot) => spot.status);
  assert.deepEqual(status(null), ["벤치가 비어 있어요.", "벤치가 비어 있어요."]);
  assert.deepEqual(status({ guests: [guest("me"), guest("you")] }), ["벤치가 비어 있어요.", "벤치가 비어 있어요."]);
  assert.deepEqual(
    status({ guests: [guest("me"), guest("you", { bench: 0 })] }),
    ["벤치에 한 자리가 비어 있어요.", "벤치에 한 자리가 비어 있어요."],
    "누가 앉아 있으면 비어 있다고 하지 않는다",
  );
});

test("도움말 상자: 골목의 자리는 제 프롬프트로 하고, 상자는 손에 든 것을 R로 받고, 줄과 호출은 제 말을 지킨다", () => {
  const street = (patch = {}) =>
    actionBar({ me: guest("me"), nearStool: null, cartDistance: 9, autoWalking: false, touch: false, line: null, ...patch });
  const line = (patch) => ({ call: null, place: 0, mayWait: false, count: 0, waiting: 0, stools: [], ...patch });
  const vend = { kind: "can", label: "캔 뽑기", status: "자판기 앞이에요.", detail: "따뜻한 캔 하나, 그냥 드려요." };
  const seat = { kind: "bench", label: "벤치에 앉기", pick: 1, status: "벤치가 비어 있어요.", detail: "" };
  const sip = { kind: "drink", label: "마시기" };
  const tray = { kind: "takoyaki_eat", label: "한 알 먹기" };
  const resting = { status: "벤치에 앉아 쉬는 중이에요.", detail: "걸어가면 일어나요." };
  const read = (bar) => [bar.status, bar.actions.map((action) => [action.id, action.hint, Boolean(action.primary)])];
  const table = [
    [street(), {}, ["저 앞 불빛이 라멘 포장마차예요.", [["walk", "F", true]]], "아무것도 없으면 그대로"],
    [street({ place: "park", cartDistance: 50 }), {}, ["밤비 어린이공원이에요.", [["walk", "F", true]]], "공원에서는 포장마차의 불빛이 보이지 않는다: 어디인지를 말한다"],
    [street({ place: "lane", cartDistance: 30 }), {}, ["이 길 끝이 어린이공원이에요.", [["walk", "F", true]]], "옆길과 샛길에서도"],
    [street({ place: "park", cartDistance: 50 }), { text: { status: vend.status, detail: vend.detail } }, ["자판기 앞이에요.", [["walk", "F", true]]], "공원에서도 초점이 간 자리가 먼저다"],
    [street(), { text: { status: vend.status, detail: vend.detail } }, ["자판기 앞이에요.", [["walk", "F", true]]], "초점이 간 자리는 상자의 말이 되고, 단추는 자리 위의 프롬프트다"],
    [street(), { offers: [sip] }, ["저 앞 불빛이 라멘 포장마차예요.", [["walk", "F", true], ["play:drink", "R", false]]], "손에 든 캔은 R: E는 프롬프트의 것이다"],
    [street(), { offers: [sip, tray] }, ["저 앞 불빛이 라멘 포장마차예요.", [["walk", "F", true], ["play:drink", "R", false], ["play:takoyaki_eat", "G", false]]], "둘이면 R과 G"],
    [street(), { offers: [sip], text: resting }, ["벤치에 앉아 쉬는 중이에요.", [["walk", "F", true], ["play:drink", "R", false]]], "벤치에 앉아서"],
    [street({ line: line({ place: 1, count: 1 }) }), { offers: [sip], text: resting }, ["대기 1번째", [["unwait", "X", false], ["play:drink", "R", false]]], "줄을 선 손님: 순서가 먼저 보이고, 걷기 단추는 없다"],
    [street({ line: line({ mayWait: true }), cartDistance: 3 }), { text: resting }, ["자리가 모두 찼어요.", [["walk", "F", true]]], "자리가 다 찼다는 말은 다른 말에 밀리지 않는다"],
    [street({ line: line({ call: { stool: 2, until: 0, accepted: false } }), callSeconds: 9 }), { offers: [sip], text: resting }, ["자리가 났어요! 3번 자리", [["accept", "E", true], ["unwait", "X", false]]], "호출이 오면 호출만 보인다"],
  ];
  for (const [bar, extra, expected, why] of table) assert.deepEqual(read(helpWith(bar, extra)), expected, why);
  assert.equal(helpWith(street(), { text: { status: vend.status, detail: vend.detail } }).detail, vend.detail);

  assert.deepEqual([playAct(seat), playAct(vend)], ["play:bench:1", "play:can"]);
  assert.deepEqual(readPlayAct("play:bench:1"), { kind: "bench", pick: 1 });
  assert.deepEqual(readPlayAct("play:can"), { kind: "can", pick: undefined });
  for (const id of ["walk", "sit", "eat", "accept", "play"]) assert.equal(readPlayAct(id), null, `${id}: 놀이 단추가 아니다`);

  // What the registry hands the help box: what is handy, and the words of a kind's own state. The places are prompts.
  const bench = stands.bench[0];
  assert.deepEqual(helpOffers(view({ me: at(bench, can) })), { offers: [{ kind: "drink", label: "마시기" }], text: null }, "벤치 앞에서 캔을 들고: 마시기만");
  assert.deepEqual(helpOffers(view({ me: at(bench, { bench: 0 }) })), { offers: [], text: resting }, "벤치에 앉은 손님");
  assert.deepEqual(helpOffers(view()).offers, [], "골목 한가운데에는 아무 단추도 없다");
});

test("화면을 누르면: 골목의 물건은 손님과 의자 다음, 걷기보다 먼저다", () => {
  const body = { depth: 3, tag: false, off: 0.2 };
  const stool = (direct) => ({ depth: 5, direct, off: direct ? 0.2 : 1 });
  const table = [
    ["follow", { place: true, ground: true }, "place", "자판기를 누르면 자판기로"],
    ["follow", { place: true }, "place", "바닥이 아니어도"],
    ["follow", { place: true, guest: body, ground: true }, "pick", "그 앞에 선 손님이 먼저"],
    ["follow", { place: true, stool: stool(true), ground: true }, "sit", "의자 한가운데를 눌렀으면 앉기"],
    ["follow", { place: true, stool: stool(false), ground: true }, "place", "포장마차 몸통 너머로 보이는 것"],
    ["seat", { place: true }, "none", "자리에 앉아서는 골목의 물건을 누르지 않는다"],
    ["bowl", { place: true }, "eat", "클로즈업에서는 한 입"],
  ];
  for (const [mode, under, action, why] of table)
    assert.equal(tapAction({ mode, phase: mode === "follow" ? "street" : "served", ...under }), action, why);
});

test("캔은 손에, 먹는 동안과 제 눈에는 카운터에, 자판기에서 막 나왔을 때는 받침에 있다", () => {
  const table = [
    [{ since: 0.1 }, "away", "덜컹 소리가 나기 전"],
    [{ since: VEND.lands + 0.1 }, "tray", "받침에 떨어졌다"],
    [{ since: VEND.leaves + 0.1 }, "air", "손으로 가는 중"],
    [{ since: VEND.held }, "hand", "손에 쥐었다"],
    [{ since: Infinity }, "hand", "먼저 들고 있던 캔"],
    [{ since: Infinity, seated: true }, "hand", "앉아서도 손에"],
    [{ since: Infinity, seated: true, eating: true }, "counter", "한입 먹는 동안에는 그릇 옆에"],
    [{ since: Infinity, seated: true, own: true }, "counter", "내 자리에서는 팔이 안 보이니 그릇 옆에"],
    [{ since: Infinity, busy: true }, "away", "고양이를 쓰다듬는 손에도, 서서 하이파이브를 치는 손에도 없다"],
    [{ since: Infinity, seated: true, busy: true }, "counter", "앉아서 하이파이브를 치는 동안에는 그릇 옆에"],
    [{ since: Infinity, seated: true, own: true, using: true }, "hand", "내 자리에서 마시거나 건배할 때는 캔이 올라온다"],
    [{ since: Infinity, seated: true, eating: true, using: true }, "counter", "한입이 먼저다"],
  ];
  for (const [how, where, why] of table)
    assert.equal(canPlace({ seated: false, eating: false, own: false, busy: false, ...how }), where, why);
  assert.ok(VEND.lands < VEND.leaves && VEND.leaves < VEND.held && VEND.held < plays.can.cooldownMs / 1000);
  // Beside the bowl, on the counter, clear of the neighbour's place.
  assert.ok(REST.x > 0.15 && REST.x < (W.stoolX[1] - W.stoolX[0]) / 2);
  assert.ok(W.bowlZ + REST.z > W.counter.minZ && W.bowlZ + REST.z < W.counter.maxZ);
});

test("고양이는 가까운 손님 쪽으로 목이 허락하는 만큼 고개를 돌린다", () => {
  const perch = { at: [0, 0, 0], yaw: 0 };
  const deg = (radians) => Math.round((radians * 180) / Math.PI);
  const table = [
    // guests, yaw in degrees (positive: its left, +X), why
    [[{ x: 0, z: 2 }], 0, "바로 앞"],
    [[{ x: 2, z: 2 }], 45, "왼쪽 앞"],
    [[{ x: -2, z: 2 }], -45, "오른쪽 앞"],
    [[{ x: 2, z: 0 }], 60, "옆은 목이 닿는 데까지만"],
    [[{ x: 0, z: -2 }], 60, "뒤에 선 손님도 끝까지만"],
    [[{ x: 3, z: 0 }, { x: -1, z: 1 }], -45, "더 가까운 손님"],
  ];
  for (const [guests, yaw, why] of table) assert.equal(deg(catLook(perch, guests).yaw), yaw, why);
  assert.equal(catLook(perch, [{ x: 0, z: 3.6 }]), null, "3.5 m 밖은 보지 않는다");
  assert.equal(catLook(perch, []), null);
  assert.equal(deg(catLook({ at: [0, 0, 0], yaw: Math.PI / 2 }, [{ x: 2, z: 0 }]).yaw), 0, "앉은 방향에서 잰다");
  assert.equal(catLook(perch, [{ x: 0, z: 0.5 }]).pitch, -HEAD.up, "바로 앞에 선 손님은 올려다본다");
  assert.ok(catLook(perch, [{ x: 0, z: 1.5, low: true }]).pitch > catLook(perch, [{ x: 0, z: 1.5 }]).pitch, "쪼그려 앉은 손님은 덜 올려다본다");
  assert.ok(catLook({ at: [0, 0.72, 0], yaw: 0 }, [{ x: 0, z: 3 }]).pitch > catLook(perch, [{ x: 0, z: 3 }]).pitch, "높은 자리에서는 덜 올려다본다");
  assert.ok(HEAD.yaw <= (60 * Math.PI) / 180 + 1e-9 && HEAD.up <= (25 * Math.PI) / 180 + 1e-9 && HEAD.down <= (20 * Math.PI) / 180 + 1e-9, "모델이 버티는 범위");
});

test("고양이는 자리를 옮길 때 걷지 않는다: 기지개를 켜고, 곁의 물건 뒤로 뛰어 사라졌다가, 다음 자리 곁에서 뛰어나온다", () => {
  const rules = { catMs: 20000 };
  const slot = Math.floor(NOW / 20000) * 20000;
  const pose = (ms) => catPose(catAt(ms, rules), ms);
  const sitting = pose(slot + 5000);
  const perch = catAt(slot + 5000, rules).perch;
  assert.deepEqual([sitting.shown, sitting.hop, sitting.clip, sitting.at, sitting.yaw], [true, 0, "sit_idle", perch.at, perch.yaw]);
  const leaves = catAt(slot + 5000, rules).until;
  const stretching = pose(leaves + 1000);
  assert.deepEqual([stretching.clip, stretching.hop, stretching.at], ["stretch", 0, perch.at], "기지개는 제자리에서");
  assert.ok(Math.abs(stretching.since - 1) < 1e-9, "기지개는 방의 시계에 맞춰 흐른다");
  const hopping = pose(leaves + CAT.stretchMs + CAT.hopMs / 2);
  assert.ok(hopping.shown && hopping.hop > 0.4 && hopping.hop < 0.6, "뛰는 동안에도 보인다");
  // Every way out starts and ends on the perch, and the two that are a jump lift the cat on the way.
  for (const id of ["bench", "lantern", "bucket"]) {
    const from = perches.find((item) => item.id === id);
    const mid = catPose({ perch: from, phase: "leaving", since: 0 }, CAT.stretchMs + CAT.hopMs * 0.4);
    assert.ok(mid.at[1] > from.at[1] + 0.05, `${id}: 뛰어오른다`);
  }
  const box = perches.find((item) => item.id === "crate");
  const ducked = catPose({ perch: box, phase: "leaving", since: 0 }, CAT.stretchMs + CAT.hopMs * 0.9);
  assert.deepEqual([ducked.at, ducked.yaw, ducked.tip], [box.at, box.yaw, 0], "상자에서는 제자리에서 몸을 낮춘다");
  assert.ok(0.36 * ducked.squash < 0.28 - 0.1, `상자 벽(0.28 m) 아래로 납작 엎드린다 (${(0.36 * ducked.squash).toFixed(2)} m)`);
  // Over the bucket's rim (0.3 m high, its staves 0.28 m off) with room to spare, then down inside it:
  // going and coming, the cat is above the rim whenever it is over the staves, and is not drawn once it is under the rim.
  const bucket = perches.find((item) => item.id === "bucket");
  for (const phase of ["leaving", "arriving"])
    for (let n = 0; n <= 50; n += 1) {
      const hop = n / 50;
      const ms = phase === "leaving" ? CAT.stretchMs + CAT.hopMs * hop : CAT.hopMs * (1 - hop);
      const jump = catPose({ perch: bucket, phase, since: 0 }, ms);
      const off = Math.hypot(jump.at[0] - bucket.at[0], jump.at[2] - bucket.at[2]);
      if (Math.abs(off - 0.28) < 0.1) assert.ok(jump.at[1] > 0.36, `양동이 테두리를 넘는다 (${phase}, ${off.toFixed(2)} m에서 ${jump.at[1].toFixed(2)} m)`);
      if (jump.at[1] + 0.36 * jump.squash < 0.25 && off > 0.28)
        assert.equal(jump.shown, false, `테두리 아래로 내려가면 그리지 않는다 (${phase}, 뜀 ${hop.toFixed(2)})`);
    }
  // Nothing by a perch hides a whole cat, so it is small by the time a wall, the slats or the bucket's rim cut it.
  assert.deepEqual([sitting.size, stretching.size], [1, 1], "앉아 있을 때와 기지개를 켤 때는 제 크기");
  for (const perch of perches)
    for (const phase of ["leaving", "arriving"]) {
      const at = (hop) => catPose({ perch, phase, since: 0 }, phase === "leaving" ? CAT.stretchMs + CAT.hopMs * hop : CAT.hopMs * (1 - hop));
      assert.equal(at(SMALL.from).size, 1, `${perch.id} ${phase}: 뛰어오르는 동안은 제 크기`);
      assert.ok(at(0.9).size < 0.4, `${perch.id} ${phase}: 가려지지 않는 끝자락에는 작다 (${at(0.9).size.toFixed(2)})`);
      for (let n = 0; n < 20; n += 1) assert.ok(at((n + 1) / 20).size <= at(n / 20).size, `${perch.id} ${phase}: 튀지 않고 줄어든다`);
    }
  assert.equal(pose(leaves + CAT.stretchMs + CAT.hopMs).shown, false, "뛴 끝에는 보이지 않는다");
  assert.equal(pose(slot + 20000 - 1).shown, false, "자리를 비운 동안");
  const arriving = pose(slot + 20000 + 250);
  const next = catAt(slot + 20000 + 250, rules).perch;
  assert.notEqual(next.id, perch.id, "다음 자리는 다른 자리");
  assert.ok(arriving.shown && arriving.hop > 0.5, "다음 자리 곁에서 뛰어 들어온다");
  assert.deepEqual(pose(slot + 20000 + CAT.hopMs).at, next.at, "뛰어 들어와 앉는다");
  assert.ok(CAT.hopMs < CAT.arriveMs);
  // The cat held on a perch for the pictures and the tests sits there for ever.
  assert.deepEqual(catPose(catAt(NOW, { cat: "crate" }), NOW).at, perches[1].at);
  for (const perch of perches) {
    const exit = EXITS[perch.id];
    assert.ok(exit, `${perch.id}: 사라질 곳이 정해져 있다`);
    const out = Math.hypot(...exit.by);
    assert.ok(out < 1 && (out >= 0.48 || exit.squash <= 0.3), `${perch.id}: 한 번 뛰어 닿는 곳이거나 제자리에서 숨는다 (${out.toFixed(2)} m)`);
    for (const hop of [0, 0.3, 0.6, 0.9, 1]) {
      const low = catPose({ perch, phase: "leaving", since: 0 }, CAT.stretchMs + CAT.hopMs * hop).at[1];
      assert.ok(low >= Math.min(0, perch.at[1] - 0.06), `${perch.id}: 땅 밑으로는 가지 않는다 (${low.toFixed(2)} m)`);
    }
  }
});

test("골목의 일은 방이 알린 순간에 맞춰 무대에 올린다", () => {
  function record(patch = {}) {
    const calls = [];
    const note = (name) => (...args) => (calls.push([name, ...args]), true);
    const ctx = {
      late: 0,
      me: "me",
      rules: { cat: "bench" },
      parts: {
        can: { vend: note("vend"), open: (id) => (calls.push(["open", id]), !ctx.opened) },
        pet: { purr: note("purr") },
      },
      perform: (id, clip, face) => (calls.push(["perform", id, clip, face ?? null]), !ctx.absent?.includes(id)),
      meet: note("meet"),
      glance: note("glance"),
      face: note("face"),
      settle: note("settle"),
      seated: (id) => Boolean(ctx.sitting?.includes(id)),
      nameOf: (id) => names.get(id) ?? "손님",
      apart: () => ctx.metres ?? 2,
      toast: note("toast"),
      mark(second, name, run) {
        calls.push(["mark", second, name]);
        run();
      },
      sound: note("sound"),
      soundAt: note("soundAt"),
      screen: { touch: false, curtain: note("curtain"), count: note("count"), flash: note("flash"), capture: note("capture"), picture: note("picture") },
      ...patch,
    };
    return { ctx, calls };
  }
  const played = (play, more = {}) => ({ kind: "played", id: "you", play, t: NOW, ...more });
  const run = (event, patch) => {
    const { ctx, calls } = record(patch);
    stage(ctx, event);
    return calls;
  };
  const { vending, bench } = W.play;

  assert.deepEqual(run(played("can", { until: NOW + 180000 })), [
    ["vend", "you", NOW],
    ["face", "you", vending.stand.yaw, VEND.held],
    ["soundAt", "vendingClunk", vending.port, { by: "you", volume: 0.7 }],
  ]);

  assert.deepEqual(run(played("drink")), [
    ["perform", "you", "drink", { mouth: 0.3 }],
    ["open", "you"],
    ["mark", OPEN, "open"],
    ["sound", "canOpen", { among: ["you"], volume: 0.6 }],
    ["mark", clips.drink.marks.sip[0], "sip"],
    ["sound", "sip", { among: ["you"], volume: 0.3 }],
  ]);
  const second = run(played("drink"), { opened: true, sitting: ["you"] });
  assert.deepEqual(second[0], ["perform", "you", "drink_seated", { mouth: 0.3 }], "앉아서는 앉은 클립");
  assert.ok(!second.some(([call, key]) => call === "sound" && key === "canOpen"), "딴 캔은 다시 따지 않는다");
  assert.deepEqual(run(played("drink"), { absent: ["you"] }).map(([call]) => call), ["perform"], "몸이 바쁘면 소리도 없다");

  assert.deepEqual(run(played("cheers", { id: "me", to: "you" }), { sitting: ["you"] }), [
    ["meet", "me", "you", { ...TOAST, seconds: clips.cheers.duration }],
    ["perform", "me", "cheers", { smile: 1 }],
    ["perform", "you", "cheers_seated", { smile: 1 }],
    ["glance", "me", "you", clips.cheers.duration],
    ["glance", "you", "me", clips.cheers.duration],
    ["mark", clips.cheers.marks.contact, "contact"],
    ["sound", "canClink", { among: ["me", "you"], volume: 0.7 }],
  ]);
  assert.ok(!run(played("cheers", { id: "me", to: "you" }), { absent: ["you"] }).some(([call]) => call === "sound"), "혼자 든 캔은 부딪히지 않는다");

  const [sat] = run(played("bench", { seat: 1 }));
  assert.deepEqual(sat.slice(0, 3), ["soundAt", "stool", [bench.seats[1].at[0], bench.seatHeight, bench.seats[1].at[2]]]);

  const spot = perches[0].pet;
  assert.deepEqual(run(played("pet")), [
    ["settle", "you", { x: spot.at[0], z: spot.at[2], yaw: spot.yaw, view: { yaw: spot.yaw + VIEW.turn, height: VIEW.height, seconds: CAT.petMs / 1000 }, enter: "crouch_down", clip: "crouch_idle", leave: "crouch_up", seconds: clips.crouch_idle.duration, hands: true }],
    ["purr", NOW + clips.crouch_down.duration * 1000, clips.crouch_idle.duration, { by: "you", meow: false }],
  ]);
  assert.deepEqual(run(played("pet"), { rules: { cat: "lantern" } }), [], "손이 닿지 않는 자리에서는 아무 일도 없다");
  // The guest's own camera comes round for the stroke, on the open side of the pocket park (+Z, the alley mouth).
  for (const perch of perches.filter((item) => item.pet)) {
    const view = sideOn(perch.pet.yaw);
    assert.ok(Math.abs(Math.abs(view - perch.pet.yaw) - VIEW.turn) < 1e-9, `${perch.id}: 쓰다듬는 손님을 어깨 너머 옆에서 본다`);
    assert.ok(VIEW.turn > 1 && VIEW.turn < Math.PI / 2, "등 뒤도 아니고 완전히 옆도 아니다");
    assert.ok(Math.cos(view) < -0.9, `${perch.id}: 골목 어귀 쪽에서 포장마차 쪽을 본다 (${view.toFixed(2)})`);
  }

  assert.deepEqual(run(played("can_cold", { id: "me" })), [["toast", COLD]]);
  assert.deepEqual(run(played("can_cold")), [], "남의 캔이 식은 것은 말하지 않는다");

  assert.deepEqual(run(played("photo")), [["toast", "하루 님이 사진을 찍어요. 찰칵!"]], "가까운 손님에게 알린다");
  assert.deepEqual(run(played("photo"), { metres: PHOTO.near + 1 }), [], "먼 손님에게는 알리지 않는다");
  // The camera's own page: the controls go, the seconds count down, the shutter starts a little before the frame.
  const { ctx, calls } = record({ mark: (second, name) => calls.push(["mark", second, name]) });
  stage(ctx, played("photo", { id: "me" }));
  assert.deepEqual(calls, [
    ["curtain", true],
    ["count", "3"],
    ["mark", 1, "count"],
    ["mark", 2, "count"],
    ["mark", PHOTO.seconds - PHOTO.lead, "shutter"],
    ["mark", PHOTO.seconds, "shot"],
  ]);
  assert.equal(PHOTO.seconds, 3);
  assert.ok(PHOTO.seconds * 1000 < plays.photo.cooldownMs, "다음 사진은 앞 사진이 찍힌 뒤에");
  assert.deepEqual(run(played("photo", { id: "me" }), { late: 3.2 }), [], "한참 늦게 온 제 소식으로는 찍지 않는다");
  assert.equal(photoName(new Date(2026, 10, 20, 21, 30, 45)), "bambi-ramen-20261120-213045.jpg");
});

test("건배: 선 손님은 마주 보고 다가서고, 옆자리 손님은 의자에서 캔이 만나는 만큼 돈다", () => {
  const [a, b] = meeting({ x: 0, z: 0, yaw: 0 }, { x: 1.6, z: 0, yaw: 0 }, TOAST);
  assert.ok(Math.abs(Math.hypot(1.6 + b.x - a.x, b.z - a.z) - TOAST.gap) < 1e-9);
  // The seated clip reaches 0.7 m ahead: the two cans share an x when each has turned asin(half the stool gap / 0.7).
  const half = (W.stoolX[3] - W.stoolX[2]) / 2;
  assert.ok(Math.abs(Math.sin(TOAST.swivel) * 0.7 - half) < 0.02, "나란한 두 의자 사이 한가운데");
});
