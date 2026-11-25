// 국자와 깽판 (tests/ladle.test.js) and 골목 (tests/play-alley.test.js) in one
// cart: what the room does where a can, the bench and a 건배 meet the ladle and
// the pranks.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fullBowl } from "../shared/dishes.js";
import { places, plays } from "../shared/play.js";
import { firstPlayKinds, publicRules, sendable, toClient } from "../shared/protocol.js";
import { createRoom, defaultRules, keepsake, reduce, snapshot, stoolSpots } from "../shared/room-core.js";

const { clips } = JSON.parse(
  readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"),
);
const look = { body: "a", scarf: "#c0563f" };
const second = 1000;
const start = 1763643600000;
/** The owner tells no news, the kitchen is quick, nobody who only reads the menu is asked for the stool, and the cat stays put. */
const base = { newsMs: 6e7, mealNewsMs: 6e7, cookMs: 100, serveMs: 100, idleAskMs: 6e7, cat: "crate" };
/** For the pranks alone: the owner raps nobody for being slow. */
const noLadle = { slowMs: 6e7, slowHurriedMs: 6e7, lingerMs: 6e7 };
const rapMs = defaultRules.rapLeadMs + clips.owner.rap.duration * second;
const gap = defaultRules.ownerGapMs;
const vending = places.vending[0];
const [benchA] = places.bench;

function cart({ rules } = {}) {
  const room = createRoom({ code: "join", rules: { ...base, ...rules } });
  const log = [];
  let now = start;
  const feed = (input, wait = 0) => {
    now += wait;
    const events = reduce(room, input, now);
    log.push(...events);
    return events;
  };
  const kit = {
    room,
    log,
    feed,
    get now() {
      return now;
    },
    get view() {
      return snapshot(room);
    },
    guest: (id) => snapshot(room).guests.find((guest) => guest.id === id),
    kept: (id) => room.guests.get(id),
    wait: (ms) => feed({ type: "tick" }, ms),
    /** A tick, or this input, at this moment. */
    at: (when, input = { type: "tick" }) => feed(input, when - now),
    /** Ticks at the server's pace up to this moment; everything heard on the way. */
    runTo(when, step = 250) {
      const heard = [];
      while (now < when) heard.push(...feed({ type: "tick" }, Math.min(step, when - now)));
      return heard;
    },
    /** Comes into the cart standing at a spot: out in the alley unless one is given. */
    stand: (id, x = 0, z = 10) =>
      feed({ type: "join", id, name: id, look, at: { x, z, yaw: Math.PI } }),
    /** Standing still at a spot, however far it is from the last one. */
    put: (id, x, z) => feed({ type: "move", id, x, z, yaw: Math.PI, moving: false }),
    /** Comes in at the vending machine and takes a can. */
    canned(id) {
      kit.stand(id, vending.x, vending.z);
      assert.equal(kit.play(id, "can")[0]?.play, "can", id + ": 캔");
    },
    /** Sits a guest down: one who is in the cart walks up to the stool, anyone else comes in beside it. */
    sit(id, stool) {
      if (room.guests.has(id)) kit.put(id, stoolSpots[stool].x, 1.9);
      else kit.stand(id, stoolSpots[stool].x, 1.9);
      return feed({ type: "act", id, action: "sit", stool });
    },
    act: (id, action, extra, wait = 0) => feed({ type: "act", id, action, ...extra }, wait),
    /** Orders and waits for the bowl. Answers the moment it was set down, from which the ladle counts. */
    bowl(id) {
      kit.act(id, "order");
      for (let n = 0; n < 200 && kit.guest(id).visit.phase !== "served"; n += 1) kit.wait(100);
      return log.findLast((event) => event.kind === "served" && event.id === id).t;
    },
    /** Guests who only read the menu on every stool but those given: they fill the cart and nobody raps them. */
    fill(...free) {
      for (let stool = 0; stool < stoolSpots.length; stool += 1)
        if (!free.includes(stool)) kit.sit("f" + stool, stool);
    },
    play: (id, kind, extra, wait = 0) => feed({ type: "play", id, kind, ...extra }, wait),
    answer: (id, n, yes, wait = 0) => feed({ type: "answer", id, n, yes }, wait),
    /** As room.js `enter` does for a page that played alone while its link was down: out and in again in one breath. */
    rejoin(id, how = {}) {
      const guest = room.guests.get(id);
      const kept = keepsake(room, id);
      const carry = guest.stool === null ? null : { stool: guest.stool, visit: { ...guest.visit, ...how.visit } };
      feed({ type: "leave", id });
      return feed({
        type: "join",
        id,
        name: id,
        look,
        ...(carry ? { carry } : { at: { x: guest.x, z: guest.z, yaw: guest.yaw } }),
        kept,
      });
    },
  };
  return kit;
}

const played = (c, id, kind, detail) => ({ kind: "played", id, t: c.now, play: kind, ...detail });
const refusal = (c, id, kind, reason, detail) => ({
  kind: "refused",
  id,
  t: c.now,
  only: id,
  action: "play",
  reason,
  play: kind,
  ...detail,
});
/** The raps heard, as [who, why, hits, seconds after `from`]. */
const raps = (events, from) =>
  events
    .filter((event) => event.play === "rap")
    .map(({ id, why, hits, t }) => [id, why, hits, (t - from) / second]);
const notSeated = { of: "them", need: "seated" };

test("한 표, 한 목록: 놀이 표는 첫 회차, 국자와 장난, 골목의 차례이고, 방이 받는 종류는 인사에 한 번 실린다", () => {
  const sent = sendable(plays);
  assert.deepEqual(sent.slice(0, firstPlayKinds.length), firstPlayKinds, "첫 회차의 다섯이 맨 앞이다");
  assert.deepEqual(sent.slice(firstPlayKinds.length), ["heckle", "tap", "shake", "steal", "tell", "can", "drink", "cheers", "bench", "pet", "photo", "goldfish", "goldfish_done", "shoot", "cork", "shoot_done", "takoyaki", "takoyaki_eat", "takoyaki_share", "jump", "dash", "kankeri", "kankeri_aim", "kankeri_drop", "kankeri_find", "kankeri_step", "daruma", "daruma_turn", "daruma_touch", "keidoro", "keidoro_catch", "keidoro_free", "beigoma", "beigoma_throw", "goshuin", "demae", "demae_done", "demae_quit", "demae_bump"]);
  assert.deepEqual(
    Object.keys(plays).filter((kind) => plays[kind].auto),
    ["rap", "scold", "can_cold", "takoyaki_ready", "demae_watch"],
    "방이 시작하는 종류는 손님이 보낼 수 없다",
  );
  const room = createRoom({ code: "join" });
  const hello = { id: "abc123def4", room: room.code, resumed: false, moved: false, rules: room.rules, state: snapshot(room) };
  const welcome = JSON.parse(JSON.stringify(toClient.welcome({ ...hello, plays: sendable(room.plays) })));
  assert.deepEqual(welcome.plays, sent, "방의 표에서 나온 목록이 `plays`에 실린다");
  assert.equal("kinds" in welcome.rules, false, "규칙 안에 같은 목록을 한 번 더 싣지 않는다");
  assert.deepEqual(
    Object.keys(publicRules(defaultRules)).filter((name) => !name.startsWith("demae")).slice(-26),
    ["rapLeadMs", "tellMs", "canMs", "catMs", "cat", "goldfishRestMs", "keidoroReach", "keidoroFreeReach", "kankeriStepReach", "kankeriAimMs", "darumaTouchReach", "gameRunSpeed", "dashMs", "dashTimes", "dashRestMs", "kankeriCountMs", "kankeriRecountMs", "kankeriRoundMs", "darumaReadyMs", "darumaRoundMs", "keidoroCountMs", "keidoroSafeMs", "keidoroRoundMs", "beigomaThrowMs", "beigomaBattleMs", "beigomaThrowReach"],
    "화면이 읽는 규칙은 국자의 둘 다음에 골목의 셋, 그다음에 금붕어 판 사이의 쉬는 시간, 케이도로의 닿는 거리 둘, 몸으로 하는 판정의 셋, 달리기와 대시의 넷, 놀이 방법이 말하는 시간, 그리고 베이고마의 셋. 그 뒤로는 배달의 규칙이다",
  );
  const small = createRoom({ code: "join", plays: { clap: plays.clap, can_cold: plays.can_cold } });
  assert.deepEqual(sendable(small.plays), ["clap"], "목록은 그 방의 표에서 나온다");
});

test("국자는 거절되지 않는다: 캔을 들고, 마시고, 건배를 청해 둔 손님도 같은 때에 맞고, 캔은 손에 남고, 청은 그대로 기다린다", () => {
  const slow = (can) => {
    const c = cart();
    for (const id of ["me", "you"]) {
      if (can) c.canned(id);
      else c.stand(id, vending.x, vending.z);
    }
    const until = c.kept("me").holdUntil;
    c.sit("me", 2);
    c.sit("you", 3);
    const from = c.bowl("me");
    const sip = c.at(from + 39 * second, { type: "play", id: "me", kind: "drink" });
    const ask = c.at(from + 39.5 * second, { type: "play", id: "me", kind: "cheers", target: "you" });
    const heard = c.runTo(from + 41 * second);
    return { c, from, sip, ask, heard, until };
  };
  const plain = slow(false);
  const { c, from, sip, ask, heard, until } = slow(true);
  assert.deepEqual(sip.map((event) => event.play), ["drink"]);
  assert.deepEqual(ask.map((event) => [event.kind, event.only]), [["requested", "you"], ["requested", "me"]]);
  const [rap] = raps(heard, from);
  assert.deepEqual(rap.slice(0, 3), ["me", "slow", 2]);
  assert.ok(rap[3] >= 40 && rap[3] <= 40.25, `그릇이 놓이고 40초 뒤 (${rap[3]}초)`);
  assert.deepEqual(raps(plain.heard, plain.from), raps(heard, from), "캔도, 한 모금도, 청도 국자의 시계를 건드리지 않는다");
  assert.deepEqual(heard.filter((event) => event.kind === "declined"), [], "국자는 기다리는 청을 끝내지 않는다");
  assert.deepEqual([c.view.owner.mode, c.view.owner.guestId], ["rap", "me"]);
  assert.deepEqual([c.guest("me").hold, c.guest("you").hold], ["can", "can"]);
  assert.equal(c.room.asks.length, 1);

  // The yes comes while the ladle is still on its way down: the two clink all the same.
  assert.deepEqual(c.answer("you", ask[0].n, true), [played(c, "me", "cheers", { to: "you" })]);
  assert.equal(c.view.owner.mode, "rap", "사장님은 치던 국자를 끝까지 친다");
  c.runTo(from + 40 * second + rapMs + 500);
  assert.deepEqual([c.view.owner.mode, c.guest("me").hold, c.guest("you").hold], ["idle", "can", "can"], "맞고 나서도 캔은 손에 있다");
  assert.equal(c.kept("me").holdUntil, until, "식는 때도 그대로다");
});

test("국자의 시계는 벤치를 모른다: 벤치에 앉은 채 줄을 선 손님도 기다리는 손님이고, 벤치의 손님은 맞지 않는다", () => {
  const c = cart();
  c.fill(2);
  c.sit("me", 2);
  const from = c.bowl("me");
  c.stand("wa", benchA.x, benchA.z);
  assert.deepEqual(c.play("wa", "bench", { pick: 0 }), [played(c, "wa", "bench", { seat: 0 })]);
  c.act("wa", "wait");
  const waited = c.now - from;
  const [rap, ...more] = raps(c.runTo(from + 50 * second), from);
  assert.deepEqual(rap.slice(0, 3), ["me", "slow", 2]);
  assert.ok(rap[3] >= 25 && rap[3] <= 25.25 + waited / second, `기다리는 손님이 있어 25초 만에 (${rap[3]}초)`);
  assert.deepEqual(more, [], "다시 치려면 30초가 더 지나야 하고, 벤치의 손님은 맞을 일이 없다");
  assert.deepEqual([c.guest("wa").bench, c.guest("wa").stool, c.view.waiting], [0, null, ["wa"]], "벤치에 앉은 채 줄의 자리를 지킨다");
});

test("벤치에서 재촉하기: 줄에 자리가 있는 손님은 벤치에 앉은 채 재촉하고 꾸중도 거기서 듣는다. 벤치의 손님은 재촉도, 흔들기도, 뺏기도 당하지 않는다", () => {
  const c = cart({ rules: noLadle });
  c.fill(2);
  c.sit("me", 2);
  c.bowl("me");
  c.wait(gap);
  c.stand("he", benchA.x, benchA.z);
  assert.deepEqual(c.play("he", "bench", { pick: 0 }).map((event) => event.play), ["bench"]);
  assert.deepEqual(
    c.play("he", "heckle", { target: "me", pick: 1 }),
    [refusal(c, "he", "heckle", "line")],
    "벤치에 앉았어도 줄을 서지 않은 손님은 재촉하지 못한다",
  );
  c.act("he", "wait");
  assert.deepEqual([c.guest("he").bench, c.view.waiting], [0, ["he"]], "벤치에 앉은 채 줄을 선다");
  assert.deepEqual(c.play("he", "heckle", { target: "me", pick: 1 }), [played(c, "he", "heckle", { to: "me", line: 1 })]);
  c.play("he", "heckle", { target: "me", pick: 0 }, 3 * second);
  const third = c.play("he", "heckle", { target: "me", pick: 2 }, 3 * second);
  assert.deepEqual(
    third,
    [played(c, "he", "heckle", { to: "me", line: 2 }), played(c, "he", "scold", { by: "owner" })],
    "세 번째에는 사장님이 벤치의 손님을 꾸짖는다",
  );
  assert.deepEqual([c.guest("he").bench, c.view.waiting, c.view.owner.guestId], [0, ["he"], "he"], "재촉해도, 꾸중을 들어도 벤치에 앉아 있다");

  c.stand("li");
  c.act("li", "wait");
  c.stand("sh", benchA.x - 0.5, benchA.z);
  c.wait(4 * second);
  const table = [
    ["li", "heckle", { target: "he", pick: 0 }, "줄 선 손님이 벤치의 손님을 재촉"],
    ["sh", "shake", { target: "he" }, "곁에 선 손님이 벤치를 흔들기"],
    ["me", "steal", { target: "he" }, "앉은 손님이 벤치의 손님에게서 뺏기"],
  ];
  for (const [id, kind, extra, why] of table)
    assert.deepEqual(c.play(id, kind, extra), [refusal(c, id, kind, "pose", notSeated)], why + ": 의자에 앉은 손님에게만 한다");
  assert.deepEqual(c.kept("he").pranks, [], "거절된 장난은 세지 않는다");
});

test("캔을 든 채 뺏고, 흔들리고, 이르고, 맞는다: 캔은 누구 손에서도 떠나지 않고 식는 때도 그대로다", () => {
  const c = cart({ rules: noLadle });
  c.canned("th");
  c.canned("vi");
  c.sit("th", 1);
  c.sit("vi", 2);
  c.bowl("vi");
  c.wait(gap);
  const cans = () => ["th", "vi"].map((id) => [c.guest(id).hold, c.kept(id).holdUntil]);
  const before = cans();
  assert.deepEqual(before.map(([hold]) => hold), ["can", "can"]);

  const [stolen] = c.play("th", "steal", { target: "vi" });
  assert.deepEqual(stolen, played(c, "th", "steal", { to: "vi", topping: stolen.topping }), "캔을 든 손님도 뺏어 먹는다");
  assert.equal(c.guest("vi").lost, stolen.topping);
  assert.deepEqual(cans(), before);

  c.stand("sh", stoolSpots[2].x, stoolSpots[2].z + 0.55);
  assert.deepEqual(c.play("sh", "shake", { target: "vi" }, 3 * second), [played(c, "sh", "shake", { to: "vi" })]);
  assert.deepEqual(cans(), before, "의자가 흔들려도 캔은 그대로다");

  assert.deepEqual(c.play("vi", "tell").map((event) => [event.play, event.id]), [["tell", "vi"], ["rap", "th"]]);
  c.runTo(c.now + rapMs + 500);
  assert.deepEqual([c.view.owner.mode, c.kept("th").told], ["idle", false]);
  assert.deepEqual(cans(), before, "도둑이 국자를 맞아도 캔은 손에 있다");
  assert.deepEqual(c.guest("vi").visit.remaining, fullBowl);
});

test("혼자 놀다 돌아온 손님의 캔: 남은 시간과 함께 손에 그대로 있고, 벤치의 자리는 돌아오지 않는다", () => {
  const { canMs } = defaultRules;
  // On their feet, from the bench.
  const c = cart({ rules: noLadle });
  c.canned("me");
  const got = c.now;
  c.put("me", benchA.x, benchA.z);
  c.play("me", "bench", { pick: 0 });
  assert.deepEqual([c.guest("me").hold, c.guest("me").bench], ["can", 0]);
  // A keepsake taken while the guest still sits there names the seat, and the join does not take it up.
  assert.equal(keepsake(c.room, "me").fields.bench, 0);
  c.wait(60 * second);
  c.rejoin("me");
  assert.deepEqual(
    [c.guest("me").hold, "bench" in c.guest("me"), c.kept("me").holdUntil - got],
    ["can", false, canMs],
    "캔은 그대로, 식는 때도 그대로, 벤치에서는 일어선 채다",
  );
  assert.deepEqual(c.play("me", "can"), [refusal(c, "me", "can", "far")], "돌아온 손님은 벤치 앞에 서 있다");
  const cold = c.runTo(got + canMs + 250).filter((event) => event.play === "can_cold");
  assert.deepEqual(cold.map((event) => [event.id, event.t - got]), [["me", canMs]], "돌아온 뒤에도 뽑은 지 3분 만에 식는다");
  assert.equal("hold" in c.guest("me"), false);

  // On a stool with a bowl, a bite taken alone.
  const seated = cart({ rules: noLadle });
  seated.canned("me");
  const taken = seated.now;
  seated.sit("me", 2);
  seated.bowl("me");
  seated.rejoin("me", { visit: { remaining: fullBowl - 1 } });
  assert.deepEqual(
    [seated.guest("me").stool, seated.guest("me").visit.remaining, seated.guest("me").hold, seated.kept("me").holdUntil - taken],
    [2, fullBowl - 1, "can", canMs],
    "한 입 더 먹고 돌아온 손님도 캔을 들고 있다",
  );

  // Its time ran out while the page played alone: it goes cold when the guest is back, where they see it.
  const late = cart({ rules: noLadle });
  late.canned("me");
  late.feed({ type: "drop", id: "me" }, canMs - 5 * second);
  assert.deepEqual(late.runTo(late.now + 10 * second).filter((event) => event.play === "can_cold"), [], "연결이 끊긴 동안에는 식는 것을 미룬다");
  assert.deepEqual(
    late.rejoin("me").map((event) => [event.play ?? event.kind, event.id]),
    [["joined", "me"], ["can_cold", "me"]],
    "돌아온 그 순간에, 들어온 다음에 식는다",
  );
  assert.equal("hold" in late.guest("me"), false);

  // A guest who simply leaves and comes in again is a new guest: no can.
  const plain = cart({ rules: noLadle });
  plain.canned("me");
  plain.feed({ type: "leave", id: "me" });
  plain.stand("me", vending.x, vending.z);
  assert.equal("hold" in plain.guest("me"), false);
});

test("받는 장난의 수와 청의 쉬는 시간은 따로 센다: 방금 흔들린 손님에게도 건배를 청하고, 거절한 손님도 장난은 받는다", () => {
  const c = cart({ rules: noLadle });
  c.canned("a");
  c.canned("b");
  c.sit("a", 2);
  c.sit("b", 3);
  c.bowl("b");
  c.wait(gap);
  for (const id of ["s1", "s2"]) c.stand(id, stoolSpots[3].x, stoolSpots[3].z + 0.55);
  assert.deepEqual(c.play("s1", "shake", { target: "b" }), [played(c, "s1", "shake", { to: "b" })]);
  assert.deepEqual(
    c.play("s2", "shake", { target: "b" }, second),
    [refusal(c, "s2", "shake", "rest", { wait: defaultRules.prankRestMs - second })],
    "방금 장난을 받은 손님",
  );
  const asked = c.play("a", "cheers", { target: "b" });
  assert.deepEqual(asked.map((event) => event.kind), ["requested", "requested"], "받은 장난은 청을 막지 않는다");
  const no = c.answer("b", asked[0].n, false);
  assert.deepEqual(no.map(({ kind, why, of }) => [kind, why, of]), [["declined", "no", undefined], ["declined", "no", undefined]]);
  assert.deepEqual(
    c.play("a", "cheers", { target: "b" }, 3 * second),
    [refusal(c, "a", "cheers", "rest", { wait: defaultRules.askRestMs - 3 * second })],
    "거절한 손님은 잠깐 청을 받지 않는다",
  );
  assert.deepEqual(c.play("s2", "shake", { target: "b" }), [played(c, "s2", "shake", { to: "b" })], "그동안에도 장난은 받는다");
  assert.deepEqual([c.kept("b").pranks.length, c.kept("b").misses.length], [2, 1]);

  // 장난 받지 않기 has nothing to refuse in a 건배: it asks first.
  c.feed({ type: "calm", id: "b", on: true });
  assert.deepEqual(c.play("s1", "shake", { target: "b" }, 5 * second), [refusal(c, "s1", "shake", "calm")]);
  assert.deepEqual(c.play("a", "cheers", { target: "b" }).map((event) => event.kind), ["requested", "requested"]);
});

test("청이 깨진 까닭은 누구 탓인지와 함께 온다: 하이파이브를 청받은 손님이 그사이 캔을 뽑아도 되지만, 타코야키 배를 받으면 그 손님의 손이 찼다고 알린다", () => {
  const c = cart({ rules: noLadle });
  c.stand("a", vending.x, vending.z);
  c.stand("b", vending.x, vending.z);
  const first = c.play("a", "highfive", { target: "b" });
  c.play("b", "can");
  assert.deepEqual(
    c.answer("b", first[0].n, true, second).map(({ kind, play, to }) => [kind, play, to]),
    [["played", "highfive", "b"]],
    "캔은 손뼉을 치는 동안 내려놓으니 막지 않는다",
  );
  const asked = c.play("a", "highfive", { target: "b" }, 3 * second);
  assert.deepEqual(asked.map((event) => event.kind), ["requested", "requested"]);
  // A tray of takoyaki in hand, as a share would leave it (shared/takoyaki.js).
  Object.assign(c.room.guests.get("b"), { hold: "tako", tako: 1 });
  const ended = c.answer("b", asked[0].n, true, second);
  assert.deepEqual(
    ended.map(({ kind, only, why, of }) => [kind, only, why, of]),
    [
      ["declined", "b", "full", "them"],
      ["declined", "a", "full", "them"],
    ],
  );
  assert.equal(c.kept("b").misses.length, 1, "이루어지지 않은 청은 청받은 손님에게 센다");
});
