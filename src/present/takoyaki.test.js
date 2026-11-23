// 타코야키 on the page: the prompt at the stall and the help box with a tray in
// hand, what the wheel offers, and how the stall's refusals, requests and plays read.
import assert from "node:assert/strict";
import test from "node:test";
import { TAKOYAKI } from "../../shared/takoyaki.js";
import { interactables } from "../play/focus.js";
import { helpOffers, kinds, offers, playLine, requestPrompt } from "../play/index.js";
import { STALL_BAR } from "../play/takoyaki/buy.js";
import { READY } from "../play/takoyaki/ready.js";
import { playRefusal } from "../play/words.js";

const NOW = 1_763_643_600_000;
const stall = TAKOYAKI.customer;
const guest = (id, patch = {}) => ({ id, name: id, x: 0, z: 6, stool: null, visit: { phase: "street", dish: null, remaining: 0 }, ...patch });
const view = (patch = {}) => ({ now: NOW, sky: null, me: guest("me"), eating: false, asking: false, cooling: {}, rules: { cat: "crate" }, ...patch });
const names = new Map([
  ["me", "동규"],
  ["you", "하루"],
  ["her", "민지"],
]);
const tray = { hold: "tako", tako: 4 };
const atStall = { x: stall.x, z: stall.z };
const actions = (patch) => helpOffers(view(patch)).offers.map((offer) => offer.label);

test("포장마차 앞의 프롬프트: 사기와 가게의 말, 앞 손님 것을 굽는 동안과 내 것을 굽는 동안에는 프롬프트 없이 도움말 상자의 말", () => {
  const stallPrompt = (patch) => interactables({ view: view(patch) }).find((item) => item.spot?.kind === "takoyaki") ?? null;
  const here = stallPrompt({ me: guest("me", atStall) });
  assert.deepEqual([here.anchor, here.verbs, here.spot.status], [here.spot.at, [{ key: "E", label: "타코야키 사기", off: false }], STALL_BAR.here.status]);
  assert.equal(stallPrompt({ me: guest("me", { x: stall.x + 2, z: stall.z }) }), null, "가게에서 멀면 없다");
  assert.ok(stallPrompt({ me: guest("me", { x: stall.x + 1.2, z: stall.z }) }), "한두 걸음 앞에서 뜨고, E가 남은 걸음을 걷는다");
  const busy = { guests: [guest("you", { ...atStall, trayAt: NOW + 2000, hold: "tako" }), guest("me", atStall)] };
  assert.deepEqual([stallPrompt({ me: guest("me", atStall), cart: busy }), helpOffers(view({ me: guest("me", atStall), cart: busy })).text], [null, STALL_BAR.waiting], "앞 손님 것을 굽는 동안에는 기다리라고 말한다");
  const mine = { me: guest("me", { ...atStall, hold: "tako", tako: 0, trayAt: NOW + 2000 }) };
  assert.deepEqual([stallPrompt(mine), helpOffers(view(mine)).text], [null, STALL_BAR.mine], "내 것을 굽는 동안");
  assert.equal(stallPrompt({ me: guest("me", { ...atStall, waiting: true }), cart: { waiting: ["me"], held: [] } }), null, "줄에 선 손님에게는 사기가 없다");
});

test("배를 든 손님: 막대와 인사 칸에 한 알 먹기, 고른 손님의 고리에 나눠 주기", () => {
  assert.deepEqual(actions({ me: guest("me", tray) }), ["한 알 먹기"]);
  assert.deepEqual(actions({ me: guest("me", { hold: "tako", tako: 0, trayAt: NOW + 1000 }) }), [], "굽는 동안에는 먹을 것이 없다");
  const row = offers("emote", view({ me: guest("me", tray) })).map((offer) => [offer.kind, offer.off?.reason ?? null]);
  assert.deepEqual(row.at(-1), ["takoyaki_eat", null], "앉아서는 인사 칸에서 먹는다");
  assert.deepEqual(offers("emote", view()).some((offer) => offer.kind === "takoyaki_eat"), false);
  const ring = (me, target) => offers("guest", view({ me }), target).map((offer) => [offer.kind, offer.off?.reason ?? null]);
  assert.deepEqual(ring(guest("me", tray), guest("you", { x: 1 })), [["highfive", "full"], ["takoyaki_share", null]]);
  assert.deepEqual(ring(guest("me"), guest("you", { x: 1 })), [["highfive", null]], "배가 없으면 나눠 주기는 보이지 않는다");
  assert.deepEqual(ring(guest("me", tray), guest("you", { x: 1, calm: true })).at(-1), ["takoyaki_share", null], "장난 받지 않기와 상관없다");
  assert.deepEqual(ring(guest("me", tray), guest("you", { x: 3 })).at(-1), ["takoyaki_share", "far"]);
  const sitter = guest("you", { x: -1.4, z: 1.75, stool: 1 });
  assert.deepEqual(ring(guest("me", { ...tray, x: -1.4, z: 2.5 }), sitter).at(-1), ["takoyaki_share", null], "앉은 손님에게도");
});

test("타코야키의 말: 거절, 청, 일어난 일이 손님마다 각자의 말로 읽힌다", () => {
  const table = [
    [{ play: "takoyaki", reason: "taken" }, "앞 손님 타코야키를 굽는 중이에요. 잠깐만요."],
    [{ play: "takoyaki", reason: "tray" }, "타코야키는 한 배씩만 들 수 있어요."],
    [{ play: "takoyaki", reason: "queued" }, "줄에 선 동안은 사러 갈 수 없어요. 줄 밖의 친구가 나눠 줄 수 있어요."],
    [{ play: "takoyaki", reason: "far" }, "타코야키 포장마차 앞으로 가 주세요."],
    [{ play: "takoyaki", reason: "full", of: "me" }, "캔을 든 손으로는 할 수 없어요."],
    [{ play: "takoyaki_eat", reason: "cooking" }, "아직 굽고 있어요. 조금만 기다려 주세요."],
    [{ play: "takoyaki_share", reason: "hold", of: "me", need: "tako" }, "타코야키를 들고 있어야 나눠 줄 수 있어요."],
    [{ play: "highfive", reason: "full", of: "me", held: "tako" }, "타코야키를 든 손으로는 할 수 없어요."],
    [{ play: "highfive", reason: "full", of: "them", held: "tako" }, "그 손님은 손에 타코야키를 들고 있어요."],
    [{ play: "can", reason: "full", of: "me", held: "tako" }, "타코야키를 든 손으로는 할 수 없어요."],
    [{ play: "can", reason: "full", of: "me" }, "캔은 하나씩만 들 수 있어요."],
  ];
  for (const [event, line] of table) assert.equal(playRefusal(event), line, JSON.stringify(event));

  const ask = { kind: "requested", play: "takoyaki_share", id: "you", to: "me", n: 3, until: NOW + 8000 };
  assert.equal(requestPrompt(ask, names).line, "하루 님이 타코야키를 하나 먹여 준대요");
  assert.equal(playLine({ ...ask, id: "me", to: "you" }, { myId: "me", names }), "하루 님께 타코야키를 하나 내밀었어요.");
  const shared = { kind: "played", play: "takoyaki_share", id: "you", to: "me", left: 3, hot: true };
  assert.deepEqual(
    ["you", "me", "her"].map((myId) => playLine(shared, { myId, names })),
    ["동규 님께 타코야키를 하나 먹여 줬어요.", "하루 님이 타코야키를 하나 먹여 줬어요. 앗 뜨거!", "하루 님이 동규 님께 타코야키를 먹여 줬어요."],
  );
  const eaten = { kind: "played", play: "takoyaki_eat", id: "you", left: 2, hot: false };
  assert.deepEqual(
    ["you", "me"].map((myId) => playLine(eaten, { myId, names })),
    ["타코야키를 한 알 먹었어요.", "하루 님이 타코야키를 한 알 먹었어요."],
  );
  assert.equal(playLine({ ...eaten, id: "me", hot: true }, { myId: "me", names }), "타코야키를 한 알 먹었어요. 앗 뜨거!");
  const ready = { kind: "played", play: "takoyaki_ready", id: "me", balls: 6 };
  assert.deepEqual([playLine(ready, { myId: "me", names }), playLine(ready, { myId: "her", names })], [READY, "동규 님이 타코야키를 받았어요."]);
  assert.equal(playLine({ kind: "played", play: "takoyaki", id: "you", until: NOW }, { myId: "me", names }), "하루 님이 타코야키를 주문했어요.");
  assert.equal(kinds.takoyaki_ready.offer, "auto", "건네받기는 방이 한다");
});
