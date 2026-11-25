import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demaePublic } from "../shared/demae.js";
import { dishById, fullBowl } from "../shared/dishes.js";
import { heckleLines, plays, whyNot } from "../shared/play.js";
import { publicRules, readClientMessage, sendable, toClient, toServer } from "../shared/protocol.js";
import { createRoom, defaultRules, keepsake, reduce, snapshot, stoolSpots } from "../shared/room-core.js";

const { clips } = JSON.parse(
  readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"),
);
const look = { body: "a", scarf: "#c0563f" };
const second = 1000;
const start = 1763643600000;
/** The owner tells no news here, the kitchen is quick, and a guest who has not ordered is never asked for the stool. */
const base = { newsMs: 6e7, mealNewsMs: 6e7, cookMs: 100, serveMs: 100, idleAskMs: 6e7 };
/** For the pranks alone: the owner raps nobody for being slow. */
const noLadle = { slowMs: 6e7, slowHurriedMs: 6e7, lingerMs: 6e7 };
const rapMs = defaultRules.rapLeadMs + clips.owner.rap.duration * second;
const rapOnceMs = defaultRules.rapLeadMs + clips.owner.rap_once.duration * second;
const gap = defaultRules.ownerGapMs;

function cart({ rules } = {}) {
  const room = createRoom({ code: "ladle", rules: { ...base, ...rules } });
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
    /** A tick at this moment, however far off it is. */
    at: (when, input = { type: "tick" }) => feed(input, when - now),
    /** Ticks at the server's pace up to this moment; everything heard on the way. */
    runTo(when, step = 250) {
      const heard = [];
      while (now < when) heard.push(...feed({ type: "tick" }, Math.min(step, when - now)));
      return heard;
    },
    /** In the alley, out of the owner's hearing. */
    stand: (id, x = 0, z = 10) =>
      feed({ type: "join", id, name: id, look, at: { x, z, yaw: Math.PI } }),
    sit(id, stool) {
      kit.stand(id, stoolSpots[stool].x, 1.9);
      return feed({ type: "act", id, action: "sit", stool });
    },
    act: (id, action, extra, wait = 0) => feed({ type: "act", id, action, ...extra }, wait),
    /** Sits, orders and is served. Answers the moment the bowl was set down. */
    serve(id, stool) {
      if (!room.guests.has(id)) kit.sit(id, stool);
      kit.act(id, "order");
      kit.wait(room.rules.cookMs);
      kit.wait(room.rules.serveMs);
      assert.equal(kit.guest(id).visit.phase, "served");
      return now;
    },
    /** Eats the whole bowl. Answers the moment of the last bite. */
    finish(id) {
      for (let bite = 0; bite < fullBowl; bite += 1) kit.act(id, "eat", null, room.rules.biteMs);
      assert.equal(kit.guest(id).visit.phase, "finished");
      return now;
    },
    /** Guests who only read the menu on every stool but those given: they fill the cart and nobody raps them. */
    fill(...free) {
      for (let stool = 0; stool < stoolSpots.length; stool += 1)
        if (!free.includes(stool)) kit.sit("f" + stool, stool);
    },
    /** Joins the line from the alley. */
    queue(id, x = 0, z = 10) {
      if (!room.guests.has(id)) kit.stand(id, x, z);
      return kit.act(id, "wait");
    },
    play: (id, kind, extra, wait = 0) => feed({ type: "play", id, kind, ...extra }, wait),
    calm: (id, on = true) => feed({ type: "calm", id, on }),
  };
  return kit;
}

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
const rap = (c, id, why, hits = why === "done" ? 1 : 2) => ({
  kind: "played",
  id,
  t: c.now,
  play: "rap",
  by: "owner",
  why,
  hits,
});
const raps = (events) =>
  events.filter((event) => event.play === "rap").map(({ id, why, hits }) => [id, why, hits]);
/** What was heard, as [kind or play, who, seconds after `from`]. */
const heard = (events, from, kinds) =>
  events
    .filter((event) => kinds.includes(event.play ?? event.kind))
    .map((event) => [event.play ?? event.kind, event.id, (event.t - from) / second]);
const bytes = (value) => Buffer.byteLength(JSON.stringify(value));

test("표의 조건: 재촉하기, 의자 흔들기, 토핑 뺏어 먹기, 이르기를 누가 어디서 누구에게 할 수 있는가", () => {
  const on = (id, extra) => ({ id, x: 0, z: 10, stool: null, visit: { phase: "street" }, ...extra });
  const at = (id, stool, phase = "served", extra) => ({
    id,
    ...stoolSpots[stool],
    stool,
    visit: { phase },
    ...extra,
  });
  const behind = (id, stool, back = 0.55, extra) =>
    on(id, { x: stoolSpots[stool].x, z: stoolSpots[stool].z + back, ...extra });
  const line = { waiting: ["me"], held: [] };
  const called = { waiting: [], held: [{ stool: 4, id: "me", until: 0, accepted: false }] };
  const nobody = { waiting: ["other"], held: [{ stool: 4, id: "third", until: 0, accepted: true }] };
  const me = on("me");
  const { heckle, shake, steal, tell } = plays;
  const table = [
    ["줄에 선 손님이 앉은 손님을 재촉", heckle, { actor: me, target: at("you", 0), pick: 0, cart: line }, null],
    ["자리로 불린 손님도 재촉", heckle, { actor: me, target: at("you", 0), pick: 2, cart: called }, null],
    ["골목 끝에서도 재촉", heckle, { actor: on("me", { z: 25 }), target: at("you", 5, "menu"), pick: 1, cart: line }, null],
    ["줄에 서지 않은 손님", heckle, { actor: me, target: at("you", 0), pick: 0, cart: nobody }, { reason: "line" }],
    ["화면이 방의 상태를 건네지 않으면 줄을 모른다", heckle, { actor: me, target: at("you", 0), pick: 0 }, { reason: "line" }],
    ["앉은 손님은 재촉하지 못한다", heckle, { actor: at("me", 1), target: at("you", 0), pick: 0, cart: line }, { reason: "pose", of: "me", need: "standing" }],
    ["선 손님은 재촉받지 않는다", heckle, { actor: me, target: on("you", { x: 1 }), pick: 0, cart: line }, { reason: "pose", of: "them", need: "seated" }],
    ["말을 고르지 않음", heckle, { actor: me, target: at("you", 0), cart: line }, { reason: "pick" }],
    ["없는 말", heckle, { actor: me, target: at("you", 0), pick: heckleLines.length, cart: line }, { reason: "pick" }],
    ["자기 자신", heckle, { actor: me, target: me, pick: 0, cart: line }, { reason: "target" }],
    ["연결이 끊긴 손님", heckle, { actor: me, target: at("you", 0, "served", { gone: true }), pick: 0, cart: line }, { reason: "away" }],
    ["장난을 받지 않는 손님을 재촉", heckle, { actor: me, target: at("you", 0, "served", { calm: true }), pick: 0, cart: line }, { reason: "calm" }],

    ["의자 바로 뒤에서 흔들기", shake, { actor: behind("me", 2), target: at("you", 2) }, null],
    ["1.1m에서 흔들기", shake, { actor: behind("me", 2, 1.1), target: at("you", 2, "menu") }, null],
    ["1.1m 밖", shake, { actor: behind("me", 2, 1.11), target: at("you", 2) }, { reason: "far" }],
    ["옆 의자 뒤에서는 닿는다(0.7m 옆, 0.55m 뒤)", shake, { actor: behind("me", 3), target: at("you", 2) }, null],
    ["두 칸 옆 의자 뒤에서는 닿지 않는다", shake, { actor: behind("me", 4), target: at("you", 2) }, { reason: "far" }],
    ["앉아서는 흔들지 못한다", shake, { actor: at("me", 1), target: at("you", 2) }, { reason: "pose", of: "me", need: "standing" }],
    ["선 손님은 흔들 의자가 없다", shake, { actor: me, target: on("you", { x: 0.5 }) }, { reason: "pose", of: "them", need: "seated" }],
    ["장난을 받지 않는 손님의 의자", shake, { actor: behind("me", 2), target: at("you", 2, "served", { calm: true }) }, { reason: "calm" }],

    ["옆자리 그릇에서 토핑 하나", steal, { actor: at("me", 2, "menu"), target: at("you", 3) }, null],
    ["왼쪽 옆자리도", steal, { actor: at("me", 2, "finished"), target: at("you", 1) }, null],
    ["한 칸 건너", steal, { actor: at("me", 2), target: at("you", 4) }, { reason: "far" }],
    ["서서는 손이 닿지 않는다", steal, { actor: behind("me", 3), target: at("you", 3) }, { reason: "pose", of: "me", need: "seated" }],
    ["아직 그릇이 없는 손님", steal, { actor: at("me", 2), target: at("you", 3, "cooking") }, { reason: "phase", of: "them" }],
    ["메뉴를 보는 손님", steal, { actor: at("me", 2), target: at("you", 3, "menu") }, { reason: "phase", of: "them" }],
    ["다 먹은 그릇", steal, { actor: at("me", 2), target: at("you", 3, "finished") }, { reason: "phase", of: "them" }],
    ["이미 털린 그릇", steal, { actor: at("me", 2), target: at("you", 3, "served", { lost: 4 }) }, { reason: "robbed" }],
    ["첫 토핑(0번)을 털린 그릇도 털린 그릇", steal, { actor: at("me", 2), target: at("you", 3, "served", { lost: 0 }) }, { reason: "robbed" }],
    ["장난을 받지 않는 손님의 그릇", steal, { actor: at("me", 2), target: at("you", 3, "served", { calm: true }) }, { reason: "calm" }],

    ["앉아서 이르기", tell, { actor: at("me", 2) }, null],
    ["일어선 손님은 이를 그릇이 없다", tell, { actor: me }, { reason: "pose", of: "me", need: "seated" }],
  ];
  for (const [name, rule, facts, expected] of table)
    assert.deepEqual(whyNot(rule, { now: start, ...facts }), expected, name);

  assert.deepEqual(heckleLines, ["빨리 먹고 나와!!!", "언제까지 드실 거예요!!", "뒤에 줄 있어요!!!"]);
  assert.equal(heckle.picks, 3, "말은 세 가지 가운데 번호로 고른다");
  for (const kind of ["heckle", "tap", "shake", "steal"]) assert.equal(plays[kind].prank, true, kind);
  for (const kind of ["rap", "scold", "tell"])
    assert.equal(plays[kind].prank, undefined, kind + ": 장난이 아니어서 장난 받지 않기로 막지 못한다");
  assert.deepEqual(
    sendable(plays),
    ["clap", "bow", "laugh", "rub_hands", "highfive", "heckle", "tap", "shake", "steal", "tell", "can", "drink", "cheers", "bench", "pet", "photo", "goldfish", "goldfish_done", "shoot", "cork", "shoot_done", "takoyaki", "takoyaki_eat", "takoyaki_share", "jump", "dash", "kankeri", "kankeri_aim", "kankeri_drop", "kankeri_find", "kankeri_step", "daruma", "daruma_turn", "daruma_touch", "keidoro", "keidoro_catch", "keidoro_free", "beigoma", "beigoma_throw", "goshuin", "demae", "demae_done", "demae_quit", "demae_bump"],
    "국자와 장난 다음에 골목의 여섯, 그리고 축제의 금붕어 뜨기와 타코야키",
  );
  for (const kind of ["rap", "scold"])
    assert.deepEqual(readClientMessage({ type: "play", kind, target: "k3j2h1g0f9" }), { ok: false, code: "kind" }, kind + ": 손님은 보낼 수 없다");
  assert.deepEqual(readClientMessage(toServer.play("tell")).msg, { type: "play", kind: "tell" });
  assert.deepEqual(readClientMessage({ type: "play", kind: "heckle", pick: 1 }), { ok: false, code: "target" });
});

test("국자의 시계: 그릇을 받고 40초, 줄이 있으면 25초, 다 먹고 줄이 있으면 30초, 그 뒤로는 30초마다", () => {
  const slow = [["ha", "slow", 2]];
  const done = [["ha", "done", 1]];
  const eat = { type: "act", id: "ha", action: "eat" };
  const joinLine = { type: "act", id: "wa", action: "wait" };
  const leaveLine = { type: "act", id: "wa", action: "unwait" };
  // name, { line: someone waits from the start, finished: the bowl is empty }, then
  // [seconds since the bowl was set down or emptied, what happens then (a tick unless given), the raps heard]
  const table = [
    ["먹지 않는 손님, 줄 없음", {}, [[39.999, null, []], [40, null, slow], [69.999, null, []], [70, null, slow], [99.999, null, []], [100, null, slow]]],
    ["먹지 않는 손님, 줄 있음", { line: true }, [[24.999, null, []], [25, null, slow], [54.999, null, []], [55, null, slow]]],
    ["한 입 먹으면 그때부터 다시 센다", {}, [[39, eat, []], [78.999, null, []], [79, null, slow]]],
    ["국자를 맞고 한 입 먹으면 다시 40초", {}, [[40, null, slow], [50, eat, []], [89.999, null, []], [90, null, slow]]],
    ["30초째에 줄이 생기면 바로", { waiter: true }, [[29.999, null, []], [30, joinLine, slow], [59.999, null, []], [60, null, slow]]],
    ["줄이 사라지면 다시 40초", { line: true }, [[20, leaveLine, []], [39.999, null, []], [40, null, slow]]],
    ["다 먹고 앉아 있는 손님, 줄 없음", { finished: true }, [[30, null, []], [60, null, []], [600, null, []]]],
    ["다 먹고 앉아 있는 손님, 줄 있음", { finished: true, line: true }, [[29.999, null, []], [30, null, done], [59.999, null, []]]],
    ["다 먹은 지 오래인데 줄이 생기면 바로", { finished: true, waiter: true, rules: { doneAskMs: 6e7 } }, [[200, joinLine, done], [229.999, null, []], [230, null, done]]],
  ];
  for (const [name, { line, waiter, finished, rules }, steps] of table) {
    const c = cart({ rules });
    c.fill(0);
    c.sit("ha", 0);
    if (line || waiter) c.stand("wa");
    if (line) c.queue("wa");
    let from = c.serve("ha", 0);
    if (finished) from = c.finish("ha");
    for (const [seconds, input, expected] of steps)
      assert.deepEqual(raps(c.at(from + seconds * second, input ?? undefined)), expected, `${name}: ${seconds}초`);
  }

  const c = cart();
  const from = c.serve("ha", 0);
  assert.deepEqual(c.at(from + 40 * second), [rap(c, "ha", "slow")], "누구를, 왜, 몇 번");
  assert.deepEqual(
    c.view.owner,
    { mode: "rap", guestId: "ha", dish: null, until: c.now + rapMs },
    "스냅숏의 사장님: 말하고 걸어가는 1.5초와 두 번 치는 동작 2.5초",
  );
  assert.deepEqual([rapMs, rapOnceMs], [4000, 3600]);
  assert.deepEqual(c.kept("ha").visit, { phase: "served", dish: "shoyu", remaining: fullBowl }, "맞아도 그릇은 그대로다");
  assert.equal(c.at(c.view.owner.until).length, 0);
  assert.equal(c.view.owner.mode, "idle", "끝나면 제자리로");
});

test("자리 부탁과 나란히: 30초에 한 대, 60초에 부탁, 90초에 한 대, 120초에 일으키고, 일으키기 직전에는 치지 않는다", () => {
  const story = (rules) => {
    const c = cart({ rules });
    c.fill(0);
    c.sit("ha", 0);
    c.queue("wa");
    c.serve("ha", 0);
    const from = c.finish("ha");
    return heard(c.runTo(from + 130 * second), from, ["rap", "asked", "stood", "called"]);
  };
  assert.deepEqual(
    story(),
    [
      ["rap", "ha", 30],
      ["asked", "ha", 60],
      ["rap", "ha", 90],
      ["stood", "ha", 120],
      ["called", "wa", 120],
    ],
    "줄의 시간은 그대로이고, 부탁을 들은 손님의 국자는 부탁에서 다시 센다",
  );
  // The second rap is due 60 s + rapAgainMs after the bowl was emptied. It takes 3.6 s and must be over 5 s before he stands the guest up at 120 s.
  const table = [
    [51000, [["rap", "ha", 30], ["asked", "ha", 60], ["rap", "ha", 111], ["stood", "ha", 120], ["called", "wa", 120]]],
    [51500, [["rap", "ha", 30], ["asked", "ha", 60], ["stood", "ha", 120], ["called", "wa", 120]]],
    [59000, [["rap", "ha", 30], ["asked", "ha", 60], ["stood", "ha", 120], ["called", "wa", 120]]],
  ];
  for (const [rapAgainMs, expected] of table)
    assert.deepEqual(story({ rapAgainMs }), expected, `다시 치기까지 ${rapAgainMs}ms`);
  assert.equal(120 - 111 >= (rapOnceMs + defaultRules.rapClearMs) / second, true);
  assert.equal(120 - 111.5 >= (rapOnceMs + defaultRules.rapClearMs) / second, false);

  // Another guest is due while he stands one up: that one waits 5 s too, and the stand-up is never late.
  // A second guest waits, so the line is still there once the first is called to the stool.
  const c = cart();
  c.fill(0, 1);
  c.sit("ha", 0);
  c.sit("sl", 1);
  c.queue("wa");
  c.queue("wb", 1, 10);
  c.serve("ha", 0);
  const from = c.finish("ha");
  c.runTo(from + 90.8 * second, 100);
  c.act("sl", "order");
  assert.deepEqual(
    heard(c.runTo(from + 130 * second, 100), from, ["served", "rap", "stood"]),
    [
      ["served", "sl", 93.8],
      ["stood", "ha", 120],
      ["rap", "sl", 125],
    ],
    "118.8초에 때가 된 옆 손님은 일으키기 전에도 맞지 않고, 일으킨 뒤 5초를 기다린다",
  );
});

test("사장님의 말 사이: 그가 무슨 말을 하든 4초 안에는 국자를 들지 않고, 국자 뒤 4초는 부탁도 소식도 없다", () => {
  // Each line of his, and how long after it he starts nothing of his own.
  const said = (c, kind, by) => c.log.filter((event) => event.kind === kind && (!by || event.by === by)).at(-1);
  const lines = [
    ["greeted", gap, (c) => c.feed({ type: "move", id: "new", x: 0, z: 3, yaw: Math.PI, moving: true })],
    ["ordered", gap, (c) => c.act("f1", "order")],
    ["served", gap, (c) => c.serve("f1", 1)],
    ["cleared", gap, (c) => (c.serve("f1", 1), c.act("f1", "stand"), c.act("f1", "sit", { stool: 1 }))],
    ["called", gap, (c) => (c.queue("new"), c.act("f1", "stand"))],
    ["asked", gap, (c) => (c.queue("new"), c.wait(6e7))],
    ["stood", defaultRules.rapClearMs, (c) => (c.queue("new"), c.wait(6e7), c.wait(defaultRules.idleStandMs))],
  ];
  for (const [kind, quiet, make] of lines) {
    const c = cart({ rules: noLadle });
    c.fill();
    c.stand("new");
    make(c);
    const line = said(c, kind);
    assert.ok(line, kind + " 이벤트가 있다");
    assert.ok(c.room.quietAt >= line.t + quiet, `${kind} 뒤 ${quiet}ms`);
    assert.equal(
      c.room.quietAt,
      Math.max(...c.log.map((event) => (event.kind === kind ? event.t + quiet : -Infinity)), c.room.quietAt),
    );
  }
  const news = cart({ rules: { ...noLadle, newsMs: 1000 } });
  news.sit("ha", 0);
  news.feed({ type: "alley", alley: { cart: 1, chain: [], capacity: 6, places: 12, bowls: 3, open: 1, yesterday: 0, top: null, night: 1 } });
  news.wait(1000);
  assert.equal(news.room.quietAt, said(news, "news").t + gap, "소식 뒤에도");

  // A slow eater is due just after the owner serves somebody else.
  const c = cart();
  const from = c.serve("ha", 0);
  c.sit("na", 1);
  c.at(from + 40 * second - 300, { type: "act", id: "na", action: "order" });
  assert.deepEqual(
    heard(c.runTo(from + 50 * second, 100), from, ["served", "rap"]),
    [
      ["served", "na", 39.9],
      ["rap", "ha", 43.9],
    ],
    "옆 손님에게 그릇을 내며 한 말에서 4초 뒤",
  );

  // After a rap the line's own ask waits out his line.
  const asks = cart({ rules: { doneAskMs: 31 * second } });
  asks.fill(0);
  asks.sit("ha", 0);
  asks.queue("wa");
  asks.serve("ha", 0);
  const emptied = asks.finish("ha");
  assert.deepEqual(
    heard(asks.runTo(emptied + 40 * second), emptied, ["rap", "asked"]),
    [
      ["rap", "ha", 30],
      ["asked", "ha", 34],
    ],
    "31초에 할 부탁이 국자의 말에서 4초 뒤로 밀린다",
  );
});

test("사장님 손: 주문을 든 동안에는 치지 않고, 시작한 국자는 주문이 기다리며, 두 국자는 겹치지 않는다", () => {
  const kitchen = { cookMs: 7000, serveMs: 2000 };
  // An order in hand: cooking and serving both hold the ladle back.
  const busy = cart({ rules: kitchen });
  busy.sit("na", 1);
  const from = busy.serve("ha", 0);
  busy.at(from + 39 * second, { type: "act", id: "na", action: "order" });
  assert.deepEqual(
    heard(busy.runTo(from + 60 * second), from, ["serving", "served", "rap"]),
    [
      ["serving", "na", 46],
      ["served", "na", 48],
      ["rap", "ha", 52],
    ],
    "40초에 때가 됐어도 그릇을 내고 한숨 돌린 뒤에",
  );

  // A rap already begun: the order waits for it, never the other way round.
  const begun = cart({ rules: kitchen });
  begun.sit("na", 1);
  const served = begun.serve("ha", 0);
  begun.at(served + 40 * second);
  assert.equal(begun.view.owner.mode, "rap");
  const ordered = begun.act("na", "order", null, 1000);
  assert.deepEqual(ordered.map((event) => [event.kind, event.ahead]), [["ordered", 0]], "주문은 받되 아직 요리하지 않는다");
  assert.deepEqual(begun.view.owner, { mode: "rap", guestId: "ha", dish: null, until: served + 40 * second + rapMs });
  assert.deepEqual(begun.view.queue, ["na"]);
  assert.deepEqual(
    heard(begun.at(served + 46 * second), served, ["cooking"]),
    [["cooking", "na", 44]],
    "틱이 늦어도 국자가 끝난 그 시각부터 요리한다",
  );

  // Three slow eaters due at the same moment.
  const three = cart();
  for (const [stool, id] of ["a", "b", "c"].entries()) three.sit(id, stool);
  for (const id of ["a", "b", "c"]) three.act(id, "order");
  three.runTo(three.now + second);
  const last = three.log.filter((event) => event.kind === "served").at(-1).t;
  const all = three.runTo(last + 60 * second).filter((event) => event.play === "rap");
  assert.deepEqual(all.map((event) => event.id), ["a", "b", "c"], "오래 기다리게 한 손님부터");
  for (const [n, event] of all.entries())
    if (n > 0) assert.ok(event.t >= all[n - 1].t + rapMs, "앞의 국자가 끝난 뒤에 다음 국자");

  // He sees a rap through: a newcomer is greeted in words only, and the guest standing up does not free him.
  const through = cart({ rules: kitchen });
  through.sit("na", 1);
  const t0 = through.serve("ha", 0);
  through.at(t0 + 40 * second);
  through.stand("new");
  const greeted = through.feed({ type: "move", id: "new", x: 0, z: 3, yaw: Math.PI, moving: true }, 500);
  assert.deepEqual(greeted.map((event) => event.kind), ["greeted"]);
  assert.equal(through.view.owner.mode, "rap", "인사가 국자를 끊지 않는다");
  through.act("ha", "stand", null, 500);
  assert.deepEqual(through.view.owner, { mode: "rap", guestId: "ha", dish: null, until: t0 + 40 * second + rapMs }, "맞던 손님이 일어서도 하던 동작은 끝낸다");
  through.act("na", "order");
  assert.equal(through.view.owner.mode, "rap", "그 사이 들어온 주문도 기다린다");
  through.feed({ type: "leave", id: "ha" });
  assert.equal(through.view.owner.mode, "cooking", "손님이 포장마차를 떠나면 그만둔다");

  // Clearing a bowl left behind is a step of his too.
  const chore = cart();
  chore.serve("go", 1);
  const left = chore.act("go", "stand").at(-1).t;
  chore.at(left + defaultRules.clearMs - 39 * second - 200);
  const due = chore.serve("ha", 0) + 40 * second;
  assert.equal(due, left + defaultRules.clearMs + second, "치우기 시작하고 1초 뒤에 때가 된다");
  assert.deepEqual(
    heard(chore.runTo(left + defaultRules.clearMs + 10 * second), left, ["cleared", "rap"]),
    [
      ["cleared", null, 90],
      ["rap", "ha", 92.5],
    ],
    "그릇을 치우는 2.5초 동안에도 치지 않는다",
  );
});

test("국자의 시계와 손님: 끊긴 손님, 불려 간 손님, 한 그릇 더 시킨 손님, 일어난 손님", () => {
  // A guest whose socket dropped is passed over, and their clock runs on: they are due the moment they are back.
  const away = cart();
  const from = away.serve("ha", 0);
  away.at(from + 10 * second, { type: "drop", id: "ha" });
  assert.deepEqual(raps(away.runTo(from + 60 * second)), [], "끊긴 동안에는 치지 않는다");
  assert.deepEqual(raps(away.feed({ type: "back", id: "ha" })), [["ha", "slow", 2]], "40초가 이미 지났으면 돌아온 그 순간에 맞는다");
  assert.deepEqual(heard(away.runTo(from + 125 * second), from, ["rap"]), [["rap", "ha", 90], ["rap", "ha", 120]], "그 뒤로 30초마다");
  away.at(from + 130 * second, { type: "drop", id: "ha" });
  assert.deepEqual(raps(away.at(from + 170 * second, { type: "back", id: "ha" })), [["ha", "slow", 2]], "이미 맞은 손님도 끊긴 사이에 지난 30초로");
  assert.deepEqual(heard(away.runTo(from + 205 * second), from, ["rap"]), [["rap", "ha", 200]]);
  // A link that blips does not start the clock over: a guest who never eats is rapped as if it had held.
  const blips = cart();
  const bowl = blips.serve("ha", 0);
  for (let at = 20; at < 200; at += 35) {
    blips.runTo(bowl + at * second);
    blips.feed({ type: "drop", id: "ha" });
    blips.feed({ type: "back", id: "ha" }, second);
  }
  assert.deepEqual(
    heard(blips.runTo(bowl + 200 * second) && blips.log, bowl, ["rap"]).map(([, , at]) => at),
    [40, 70, 100, 130, 160, 190],
    "35초마다 1초씩 끊겨도 40초 뒤, 그 뒤로 30초마다 맞는다",
  );
  const twice = cart();
  twice.serve("ha", 0);
  twice.feed({ type: "back", id: "ha" });
  assert.equal(twice.kept("ha").backAt, -Infinity, "끊긴 적 없는 손님의 돌아옴은 시계를 건드리지 않는다");

  // Two slow eaters, one of them away: the other is not kept waiting behind them.
  const pair = cart();
  pair.sit("b", 1);
  const first = pair.serve("a", 0);
  pair.serve("b", 1);
  pair.feed({ type: "drop", id: "a" });
  assert.deepEqual(heard(pair.runTo(first + 45 * second), first, ["rap"]), [["rap", "b", 40.2]]);

  // The waiter is called away to a stool, or their socket drops: nobody waits any more.
  const called = cart();
  called.fill(0, 1);
  called.sit("ha", 0);
  called.sit("up", 1);
  called.queue("wa");
  called.serve("ha", 0);
  const emptied = called.finish("ha");
  called.at(emptied + 10 * second, { type: "act", id: "up", action: "stand" });
  assert.deepEqual(called.view.held.map((hold) => hold.id), ["wa"]);
  assert.deepEqual(raps(called.runTo(emptied + 40 * second)), [], "기다리던 손님이 자리로 불려 가면 다 먹은 손님을 치지 않는다");
  const dropped = cart();
  dropped.fill(0);
  dropped.sit("ha", 0);
  dropped.queue("wa");
  const served = dropped.serve("ha", 0);
  dropped.feed({ type: "drop", id: "wa" });
  assert.deepEqual(heard(dropped.runTo(served + 41 * second), served, ["rap"]), [["rap", "ha", 40]], "줄 선 손님이 끊겨 있으면 25초가 아니라 40초");

  // Another bowl: nothing while they choose and wait, then the first rap of the new bowl after the full 40 s.
  const again = cart();
  const one = again.serve("ha", 0);
  again.at(one + 40 * second);
  again.wait(rapMs);
  const done = again.finish("ha");
  assert.deepEqual(raps(again.runTo(done + 100 * second)), [], "다 먹고 줄이 없으면 그대로 둔다");
  again.act("ha", "again");
  assert.deepEqual(raps(again.runTo(again.now + 100 * second)), [], "메뉴를 보는 손님도");
  const two = again.serve("ha", 0);
  assert.deepEqual(heard(again.runTo(two + 41 * second), two, ["rap"]), [["rap", "ha", 40]], "새 그릇은 처음부터 40초");

  // Standing up ends it; sitting down again is a new visit.
  const up = cart();
  const sat = up.serve("ha", 0);
  up.at(sat + 39 * second, { type: "act", id: "ha", action: "stand" });
  up.act("ha", "sit", { stool: 0 });
  assert.deepEqual(raps(up.runTo(sat + 200 * second)), [], "그릇 없이 앉아 있는 손님은 치지 않는다");
});

test("재촉하기: 줄에서 고른 말로, 1분에 세 번이면 사장님이 돌아보고 30초 동안 못 한다", () => {
  const scene = (rules) => {
    const c = cart({ rules: { ...noLadle, ...rules } });
    c.fill(0);
    c.serve("ha", 0);
    c.wait(gap);
    c.queue("he");
    c.stand("by", 1, 10);
    return c;
  };
  const scold = (c) => ({ kind: "played", id: "he", t: c.now, play: "scold", by: "owner" });
  const c = scene();
  assert.deepEqual(c.play("by", "heckle", { target: "ha", pick: 0 }), [refusal(c, "by", "heckle", "line")], "줄에 서지 않은 손님");
  const rev = c.room.rev;
  assert.deepEqual(
    c.play("he", "heckle", { target: "ha", pick: 1 }, 10 * second),
    [{ kind: "played", id: "he", t: c.now, play: "heckle", to: "ha", line: 1 }],
    "누가, 누구에게, 몇 번째 말로",
  );
  assert.equal(c.room.rev, rev, "스냅숏을 다시 보낼 일이 없다");
  assert.deepEqual(c.kept("ha").visit.remaining, fullBowl, "재촉받은 손님이 잃는 것은 없다");
  assert.deepEqual(
    c.play("he", "heckle", { target: "ha", pick: 1 }, 2999),
    [refusal(c, "he", "heckle", "tooSoon", { wait: 1 })],
    "한 번 외치고 3초",
  );
  assert.deepEqual(c.play("he", "heckle", { target: "f3", pick: 0 }, 1).map((event) => event.play), ["heckle"], "메뉴를 보는 손님에게도");
  assert.deepEqual(
    c.play("he", "heckle", { target: "ha", pick: 2 }, 3000),
    [{ kind: "played", id: "he", t: c.now, play: "heckle", to: "ha", line: 2 }, scold(c)],
    "세 번째는 들리고, 사장님이 그 손님을 돌아본다",
  );
  const loudAt = c.now;
  assert.deepEqual(
    c.view.owner,
    { mode: "scold", guestId: "he", dish: null, until: loudAt + clips.owner.glare.duration * second },
    "노려보는 동작 2.6초가 그의 걸음이다",
  );
  assert.deepEqual(Object.keys(c.guest("he")).filter((key) => ["scold", "loudAt"].includes(key)), [], "방만 아는 일이다");
  const table = [
    [3000, [refusal, "tooSoon", { wait: 27000 }]],
    [29999, [refusal, "tooSoon", { wait: 1 }]],
    [30000, ["heckle"]],
    [33000, ["heckle"]],
    [36000, ["heckle", "scold"]],
    [39000, [refusal, "tooSoon", { wait: 27000 }]],
  ];
  for (const [after, [first, ...rest]] of table) {
    const events = c.at(loudAt + after, { type: "play", id: "he", kind: "heckle", target: "ha", pick: 0 });
    if (first === refusal) assert.deepEqual(events, [refusal(c, "he", "heckle", ...rest)], `${after}ms 뒤`);
    else assert.deepEqual(events.map((event) => event.play), [first, ...rest], `${after}ms 뒤: 꾸중 뒤에는 처음부터 다시 센다`);
  }

  // Three heckles spread over more than a minute are not loud.
  const spread = scene();
  for (const wait of [0, 30 * second, 30 * second + 1])
    assert.deepEqual(spread.play("he", "heckle", { target: "ha", pick: 0 }, wait).map((event) => event.play), ["heckle"], "1분 안의 세 번이 아니다");

  // Called to a stool, the guest may still heckle. On a stool, no more.
  const turn = scene();
  turn.act("f5", "stand");
  assert.deepEqual(turn.view.held.map((hold) => hold.id), ["he"]);
  assert.deepEqual(turn.play("he", "heckle", { target: "ha", pick: 0 }).map((event) => event.play), ["heckle"]);
  turn.feed({ type: "move", id: "he", x: stoolSpots[5].x, z: 1.9, yaw: Math.PI, moving: false });
  turn.act("he", "sit");
  assert.deepEqual(
    turn.play("he", "heckle", { target: "ha", pick: 0 }, 3000),
    [refusal(turn, "he", "heckle", "pose", { of: "me", need: "standing" })],
  );

  // The owner scolds when his hands are free, and not at all once the hush is over.
  const kitchen = { cookMs: 7000, serveMs: 2000 };
  for (const [name, heldFor, expected] of [
    ["요리하는 동안 세 번째", 0, [["served", "f1", 9], ["scold", "he", 13]]],
    ["30초가 지나도록 손이 비지 않으면 꾸중은 없다", 30 * second, [["served", "f2", 18], ["served", "f3", 27], ["served", "f4", 36]]],
  ]) {
    const s = scene(kitchen);
    for (const wait of [0, 3000]) s.play("he", "heckle", { target: "ha", pick: 0 }, wait);
    s.act("f1", "order", null, 3000);
    if (heldFor) for (const id of ["f2", "f3", "f4"]) s.act(id, "order");
    const from = s.now;
    assert.deepEqual(s.play("he", "heckle", { target: "ha", pick: 0 }).map((event) => event.play), ["heckle"], name);
    assert.deepEqual(
      heard(s.runTo(from + 40 * second), from, ["served", "scold"]).filter(([, id]) => id !== "f1" || !heldFor),
      expected,
      name,
    );
  }

  // The scolding is a step of his own: a rap that is due waits for it.
  const both = cart();
  both.fill(0);
  const served = both.serve("ha", 0);
  both.queue("he");
  for (const after of [18000, 21000, 24900])
    both.at(served + after, { type: "play", id: "he", kind: "heckle", target: "ha", pick: 0 });
  both.runTo(served + 40 * second, 100);
  assert.deepEqual(
    heard(both.log, served, ["scold", "rap"]),
    [
      ["scold", "he", 24.9],
      ["rap", "ha", 28.9],
    ],
    "꾸중 뒤 4초가 지나야 국자를 든다",
  );
});

test("의자 흔들기: 포장마차 모두가 보고, 흔들린 손님은 아무것도 잃지 않는다", () => {
  const c = cart();
  const served = c.serve("ha", 2);
  c.act("ha", "eat", null, 10 * second);
  c.stand("sh", stoolSpots[2].x, stoolSpots[2].z + 0.55);
  const before = JSON.stringify([c.guest("ha"), { ...c.kept("ha"), plays: null, pranks: null }]);
  const rev = c.room.rev;
  assert.deepEqual(
    c.play("sh", "shake", { target: "ha" }, 20 * second),
    [{ kind: "played", id: "sh", t: c.now, play: "shake", to: "ha" }],
  );
  assert.equal(JSON.stringify([c.guest("ha"), { ...c.kept("ha"), plays: null, pranks: null }]), before, "남은 그릇도, 한 입의 시각도, 국자의 시계도 그대로다");
  assert.deepEqual(c.kept("ha").pranks, [c.now], "방이 세는 것은 받은 장난의 시각뿐이다");
  assert.equal(c.room.rev, rev, "스냅숏을 다시 보낼 일이 없다");
  assert.deepEqual(c.play("sh", "shake", { target: "ha" }, 4999), [refusal(c, "sh", "shake", "tooSoon", { wait: 1 })], "5초에 한 번");
  assert.deepEqual(raps(c.at(served + 50 * second - 1)), []);
  assert.deepEqual(c.at(served + 50 * second), [rap(c, "ha", "slow")], "한 입 먹은 지 40초인 국자는 제때 온다");

  const many = cart({ rules: noLadle });
  many.serve("ha", 2);
  many.stand("sh", stoolSpots[2].x, stoolSpots[2].z + 0.55);
  const shakes = [0, 5000, 5000, 5000, 5000].map((wait) => many.play("sh", "shake", { target: "ha" }, wait)[0]);
  assert.deepEqual(shakes.map((event) => event.reason ?? event.play), ["shake", "shake", "shake", "shake", "tooMany"], "1분에 네 번");
  assert.equal(shakes[4].wait, 40 * second);
});

test("토핑 뺏어 먹기와 이르기: 한 그릇에 한 번, 10초 안에 이르면 사장님이 도둑을 두 번 친다", () => {
  const scene = (rules) => {
    const c = cart({ rules: { ...noLadle, ...rules } });
    c.sit("ot", 0);
    c.sit("th", 1);
    c.sit("vi", 2);
    c.act("vi", "choose", { dish: "miso" });
    for (const [stool, id] of ["ot", "th", "vi"].entries()) c.serve(id, stool);
    c.wait(gap);
    return c;
  };
  const toppings = dishById.miso.toppings.length;
  const c = scene();
  c.act("vi", "eat");
  const bitten = c.kept("vi").biteAt;
  const count = c.room.rev;
  assert.deepEqual(
    c.play("th", "steal", { target: "vi" }, second),
    [{ kind: "played", id: "th", t: c.now, play: "steal", to: "vi", topping: count % toppings }],
    "누가, 누구의 그릇에서, 몇 번째 토핑을",
  );
  const stolen = c.now;
  assert.equal(c.guest("vi").lost, count % toppings, "털린 토핑은 그 그릇이 있는 동안 스냅숏에 실린다");
  assert.deepEqual(c.guest("vi").visit, { phase: "served", dish: "miso", remaining: fullBowl - 1 }, "한 입도 잃지 않는다");
  assert.equal(c.kept("vi").biteAt, bitten);
  assert.deepEqual(Object.keys(c.guest("vi")).filter((key) => ["robber", "robbedAt", "told"].includes(key)), [], "누가 언제 털었는지는 방만 안다");
  assert.deepEqual(c.play("th", "steal", { target: "ot" }, 10 * second - 1), [refusal(c, "th", "steal", "tooSoon", { wait: 1 })], "10초에 한 번");
  assert.deepEqual(c.play("th", "steal", { target: "vi" }, 1), [refusal(c, "th", "steal", "robbed")], "한 그릇에 한 번");
  assert.deepEqual(whyNot(plays.steal, { now: c.now, actor: c.guest("th"), target: c.guest("vi"), cart: c.view }), { reason: "robbed" }, "화면도 스냅숏만으로 안다");
  assert.deepEqual(c.play("vi", "steal", { target: "th" }).map((event) => event.play), ["steal"], "털린 손님이 되갚는 것은 다른 그릇의 일이다");

  // Telling, at the edges of its ten seconds.
  const told = (c, n = 1) => c.kept("th").told && n;
  const table = [
    ["바로", 0, ["tell", "rap"]],
    ["10초째", 10 * second, ["tell", "rap"]],
    ["10초가 지나면", 10 * second + 1, "late"],
  ];
  for (const [name, after, expected] of table) {
    const s = scene();
    s.play("th", "steal", { target: "vi" });
    const events = s.play("vi", "tell", null, after);
    if (typeof expected === "string") {
      assert.deepEqual(events, [refusal(s, "vi", "tell", expected)], name);
      assert.equal(told(s), false);
      continue;
    }
    assert.deepEqual(
      events,
      [{ kind: "played", id: "vi", t: s.now, play: "tell", to: "th" }, rap(s, "th", "thief")],
      name + ": 이른 것을 모두가 듣고, 손이 빈 사장님이 곧장 도둑에게 간다",
    );
    assert.deepEqual(s.view.owner, { mode: "rap", guestId: "th", dish: null, until: s.now + rapMs });
    assert.deepEqual(s.play("vi", "tell", null, 1000), [refusal(s, "vi", "tell", "none")], "한 번 이른 일을 또 이를 수 없다");
    assert.deepEqual(raps(s.runTo(s.now + 100 * second)), [], "도둑은 한 번만 맞는다");
  }
  assert.equal(stolen > 0 && defaultRules.tellMs, 10 * second);

  const nothing = scene();
  assert.deepEqual(nothing.play("vi", "tell"), [refusal(nothing, "vi", "tell", "none")], "털리지 않은 손님");
  nothing.stand("by");
  assert.deepEqual(nothing.play("by", "tell"), [refusal(nothing, "by", "tell", "pose", { of: "me", need: "seated" })]);

  // The thief who stands up before the owner is free is remembered, on the guest.
  const kitchen = { cookMs: 7000, serveMs: 2000 };
  const runner = scene(kitchen);
  runner.sit("na", 4);
  runner.play("th", "steal", { target: "vi" });
  runner.act("na", "order");
  assert.deepEqual(runner.play("vi", "tell", null, second).map((event) => event.play), ["tell"], "요리하는 사장님은 바로 오지 못한다");
  runner.act("th", "stand", null, second);
  assert.equal(told(runner), 1, "일어나도 잊히지 않는다");
  assert.deepEqual(raps(runner.runTo(runner.now + 60 * second)), [], "서 있는 손님은 치지 않는다");
  const back = runner.act("th", "sit", { stool: 1 });
  assert.deepEqual(back.map((event) => event.kind), ["sat", "cleared"]);
  assert.deepEqual(
    heard(runner.runTo(runner.now + 10 * second), back[0].t, ["rap"]),
    [["rap", "th", gap / second]],
    "이 포장마차에 다시 앉으면 그때 맞는다",
  );
  assert.deepEqual(runner.log.filter((event) => event.play === "rap").map(({ why, hits }) => [why, hits]), [["thief", 2]]);

  // Nor has the thief paid who stands up while he walks over: the ladle lands 2.5 s after his line.
  const firstHit = defaultRules.rapLeadMs + clips.owner.rap.marks.hits[0] * second;
  for (const [name, after, owes] of [
    ["사장님이 걸어오는 사이에 일어난 도둑", second, true],
    ["국자가 떨어지기 바로 앞", firstHit - 1, true],
    ["첫 대를 맞은 뒤에 일어난 도둑", firstHit, false],
  ]) {
    const s = scene();
    s.play("th", "steal", { target: "vi" });
    assert.deepEqual(s.play("vi", "tell").map((event) => event.play), ["tell", "rap"]);
    const line = s.now;
    s.act("th", "stand", null, after);
    assert.equal(s.kept("th").told, owes, name);
    assert.deepEqual(raps(s.runTo(line + 10 * second)), [], "서 있는 손님은 치지 않는다");
    const again = s.act("th", "sit", { stool: 1 });
    assert.deepEqual(
      heard(s.runTo(s.now + 60 * second), again[0].t, ["rap"]),
      owes ? [["rap", "th", gap / second]] : [],
      name + (owes ? ": 다시 앉으면 그때 맞는다" : ": 값을 치렀다"),
    );
  }

  // Leaving the cart forgets it.
  const gone = scene(kitchen);
  gone.sit("na", 4);
  gone.play("th", "steal", { target: "vi" });
  gone.act("na", "order");
  gone.play("vi", "tell");
  gone.feed({ type: "leave", id: "th" });
  gone.sit("th", 1);
  assert.equal(told(gone), false);
  assert.deepEqual(raps(gone.runTo(gone.now + 60 * second)), [], "나갔다 들어온 손님은 새 손님이다");
  const left = scene();
  left.play("th", "steal", { target: "vi" });
  left.feed({ type: "leave", id: "th" });
  assert.deepEqual(left.play("vi", "tell"), [refusal(left, "vi", "tell", "target")], "도둑이 이미 떠났다");

  // The next bowl is a new bowl.
  const next = scene({ biteMs: 100 });
  next.play("th", "steal", { target: "vi" });
  next.finish("vi");
  assert.equal("lost" in next.guest("vi"), true, "비운 그릇에도 남는다");
  next.act("vi", "again");
  next.serve("vi", 2);
  assert.equal("lost" in next.guest("vi"), false, "새 그릇이 놓이면 사라진다");
  assert.deepEqual(next.play("vi", "tell"), [refusal(next, "vi", "tell", "none")], "앞 그릇의 일은 이를 수 없다");
  assert.deepEqual(next.play("th", "steal", { target: "vi" }, 10 * second).map((event) => event.play), ["steal"]);

  // The piece is chosen by a count of the room, and it is always one the dish has.
  const seen = new Set();
  for (let n = 0; n < 40; n += 1) {
    const s = scene();
    for (let k = 0; k < n; k += 1) s.calm("th", k % 2 === 0);
    const [event] = s.play("th", "steal", { target: "vi" });
    assert.ok(Number.isInteger(event.topping) && event.topping >= 0 && event.topping < toppings);
    seen.add(event.topping);
  }
  assert.equal(seen.size, toppings, "어느 토핑이든 털릴 수 있다");
});

test("장난 받지 않기: 재촉과 의자 흔들기와 토핑 뺏기는 막고, 사장님의 국자와 꾸중은 막지 않는다", () => {
  const c = cart({ rules: { ...noLadle, slowMs: 40 * second } });
  c.fill(0, 1);
  c.serve("qu", 0);
  c.serve("ne", 1);
  c.wait(gap);
  c.queue("he");
  c.stand("sh", stoolSpots[0].x, stoolSpots[0].z + 0.55);
  c.calm("qu");
  const table = [
    ["he", "heckle", { target: "qu", pick: 0 }],
    ["sh", "shake", { target: "qu" }],
    ["ne", "steal", { target: "qu" }],
  ];
  for (const [id, kind, extra] of table) {
    assert.deepEqual(c.play(id, kind, extra), [refusal(c, id, kind, "calm")], kind + ": 장난친 손님만 듣는 거절");
    assert.deepEqual(c.kept(id).plays, [], kind + ": 막힌 장난은 세지 않는다");
  }
  assert.equal("lost" in c.guest("qu"), false);
  c.calm("ne");
  c.calm("he");
  assert.deepEqual(c.play("qu", "steal", { target: "ne" }), [refusal(c, "qu", "steal", "calm")]);
  c.calm("ne", false);
  assert.deepEqual(c.play("qu", "steal", { target: "ne" }).map((event) => event.play), ["steal"], "조용한 손님이 치는 장난은 막지 않는다");
  assert.deepEqual(
    c.play("ne", "tell").map((event) => [event.play, event.id]),
    [["tell", "ne"], ["rap", "qu"]],
    "조용한 도둑도 이르면 맞는다",
  );
  for (const wait of [3000, 3000, 3000]) c.play("he", "heckle", { target: "ne", pick: 0 }, wait);
  assert.deepEqual(
    c.log.filter((event) => event.play === "scold").map((event) => event.id),
    ["he"],
    "조용한 손님도 줄에서 떠들면 꾸중을 듣는다",
  );
  const slow = cart();
  const served = slow.serve("qu", 0);
  slow.calm("qu");
  assert.deepEqual(slow.at(served + 40 * second), [rap(slow, "qu", "slow")], "국자는 장난이 아니다");
});

test("장난을 받는 손님: 누가 치든 3초에 한 번, 1분에 여섯 번까지만 받는다", () => {
  const scene = () => {
    const c = cart({ rules: noLadle });
    c.fill(0);
    c.serve("ha", 0);
    c.wait(gap);
    return c;
  };
  assert.deepEqual([defaultRules.prankRestMs, defaultRules.pranksPerMinute], [3000, 6]);
  const c = scene();
  c.queue("h1");
  c.queue("h2");
  c.stand("sh", stoolSpots[0].x, stoolSpots[0].z + 0.55);
  const heckle = (id, target = "ha", wait = 0) => c.play(id, "heckle", { target, pick: 0 }, wait);
  assert.deepEqual(heckle("h1").map((event) => event.play), ["heckle"]);
  assert.deepEqual(heckle("h2"), [refusal(c, "h2", "heckle", "rest", { wait: 3000 })], "다른 손님이 곧바로 이어서 재촉하지 못한다");
  assert.deepEqual([c.kept("h2").plays, c.kept("h2").playAt], [[], {}], "막힌 장난은 친 손님에게 세지 않는다");
  assert.deepEqual(c.play("sh", "shake", { target: "ha" }, second), [refusal(c, "sh", "shake", "rest", { wait: 2000 })], "어떤 장난이든 같은 손님에게는");
  assert.deepEqual(heckle("h2", "f3").map((event) => event.play), ["heckle"], "다른 손님은 그대로 재촉받는다");
  assert.deepEqual(c.play("sh", "shake", { target: "ha" }, 1999), [refusal(c, "sh", "shake", "rest", { wait: 1 })]);
  assert.deepEqual(c.play("sh", "shake", { target: "ha" }, 1).map((event) => event.play), ["shake"], "3초가 지나면");
  assert.deepEqual(Object.keys(c.guest("ha")).filter((key) => key === "pranks"), [], "방만 세는 일이다");
  c.play("h1", "heckle", { target: "ha", pick: 0 }, 3000);
  assert.deepEqual(heckle("h1", "ha", second), [refusal(c, "h1", "heckle", "tooSoon", { wait: 2000 })], "제 쉬는 시간이 남은 손님은 그 까닭을 먼저 듣는다");

  // Whoever plays them: a heckler who leaves and comes back as a new guest every three seconds is
  // counted on the guest they heckle, where their own pause, their three a minute and the owner never catch up.
  const s = scene();
  const first = s.now;
  const landed = [];
  for (let n = 0; n < 21; n += 1) {
    const id = "re" + n;
    s.queue(id);
    landed.push(...s.play(id, "heckle", { target: "ha", pick: n % 3 }).map((event) => event.reason ?? event.play));
    if (n === 6) assert.equal(s.log.at(-1).wait, 60 * second - 18 * second, "가장 오래된 장난이 1분이 될 때까지");
    s.feed({ type: "leave", id }, 3000);
  }
  assert.deepEqual(landed, [...Array(6).fill("heckle"), ...Array(14).fill("rest"), "heckle"], "스물한 손님이 3초마다 와도 1분에 여섯 번");
  assert.equal(s.now - first, 63 * second);
  assert.deepEqual(s.log.filter((event) => event.play === "scold"), [], "한 번씩만 외친 손님을 사장님이 꾸짖을 일은 없다");

  // Three in the line and one behind the stool, each as fast as the room lets them, for a minute.
  const crowd = scene();
  for (const id of ["a", "b", "d"]) crowd.queue(id);
  crowd.stand("sh", stoolSpots[0].x, stoolSpots[0].z + 0.55);
  const from = crowd.now;
  while (crowd.now < from + 60 * second) {
    crowd.wait(50);
    for (const id of ["a", "b", "d"]) crowd.play(id, "heckle", { target: "ha", pick: 0 });
    crowd.play("sh", "shake", { target: "ha" });
  }
  const onHer = crowd.log.filter((event) => event.kind === "played" && event.to === "ha");
  assert.equal(onHer.length, 6, "넷이 한 손님에게 몰려도 1분에 여섯 번");
  assert.ok(onHer.every((event, n) => n === 0 || event.t - onHer[n - 1].t >= 3000));
  assert.deepEqual(crowd.kept("ha").visit.remaining, fullBowl);
});

test("혼자 놀다 돌아온 손님: 서버가 내보냈다 곧바로 다시 들인 손님은 털린 그릇도, 이른 일도, 받고 친 장난의 수도 그대로다", () => {
  const scene = (rules) => {
    const c = cart({ rules: { ...noLadle, ...rules } });
    c.serve("th", 1);
    c.serve("vi", 2);
    c.wait(gap);
    return c;
  };
  /** As room.js `enter` does for a page that played alone while its link was down: out and in again in one breath. */
  const rejoin = (c, id, { stool = c.kept(id).stool, ...visit } = {}) => {
    const kept = keepsake(c.room, id);
    const carry = { stool, visit: { ...c.kept(id).visit, ...visit } };
    c.feed({ type: "leave", id });
    return c.feed({ type: "join", id, name: id, look, carry, kept });
  };
  const robbed = (rules) => {
    const c = scene(rules);
    const [{ topping }] = c.play("th", "steal", { target: "vi" });
    return [c, topping];
  };

  const [same, topping] = robbed();
  rejoin(same, "vi", { remaining: fullBowl - 1 });
  assert.deepEqual(
    [same.guest("vi").stool, same.guest("vi").visit, same.guest("vi").lost],
    [2, { phase: "served", dish: "shoyu", remaining: fullBowl - 1 }, topping],
    "한 입 더 먹고 돌아온 그릇은 같은 그릇이다: 빈 토핑은 그대로 비어 있다",
  );
  assert.deepEqual(same.play("th", "steal", { target: "vi" }, 11 * second), [refusal(same, "th", "steal", "robbed")], "한 그릇에 한 번");

  const [telling] = robbed();
  rejoin(telling, "vi");
  assert.deepEqual(telling.play("vi", "tell", null, 5 * second).map((event) => event.play), ["tell", "rap"], "돌아와서도 10초 안에는 이를 수 있다");

  const table = [
    ["다 먹고 새로 받은 그릇", { remaining: fullBowl }, (c) => c.act("vi", "eat"), 2],
    ["다른 자리에 앉아 돌아온 손님", { stool: 4 }, null, 4],
    ["일어선 채 돌아온 손님", { phase: "street", dish: null }, null, null],
  ];
  for (const [name, change, before, stool] of table) {
    const [c] = robbed();
    before?.(c);
    rejoin(c, "vi", change);
    assert.deepEqual([c.guest("vi").stool, "lost" in c.guest("vi")], [stool, false], name + ": 그 그릇의 일은 끝났다");
    assert.deepEqual(c.play("vi", "tell"), [refusal(c, "vi", "tell", stool === null ? "pose" : "none", stool === null ? { of: "me", need: "seated" } : undefined)]);
  }

  // A thief who was told on while the owner cooks is still owed the ladle after a blip of their own.
  const told = scene({ cookMs: 7000, serveMs: 2000 });
  told.sit("na", 4);
  told.play("th", "steal", { target: "vi" });
  told.act("na", "order");
  told.play("vi", "tell");
  const blip = told.now;
  rejoin(told, "th");
  assert.deepEqual(heard(told.runTo(blip + 20 * second), blip, ["served", "rap"]), [["served", "na", 9], ["rap", "th", 13]], "도둑이 나갔다 들어와도 이른 일은 남는다");
  assert.deepEqual(told.play("th", "steal", { target: "vi" }), [refusal(told, "th", "steal", "robbed")]);

  // What the room counts on a guest stays with them too.
  const counted = scene();
  counted.sit("ne", 3);
  counted.act("ne", "order");
  counted.wait(300);
  counted.play("th", "steal", { target: "vi" });
  rejoin(counted, "th");
  assert.deepEqual(
    counted.play("th", "steal", { target: "vi" }, second).concat(counted.play("ne", "steal", { target: "vi" })).map((event) => event.reason),
    ["robbed", "robbed"],
  );
  rejoin(counted, "vi");
  counted.stand("sh", stoolSpots[2].x, stoolSpots[2].z + 0.55);
  assert.deepEqual(counted.play("sh", "shake", { target: "vi" }, second), [refusal(counted, "sh", "shake", "rest", { wait: 1000 })], "받은 장난의 수");
  const cool = scene();
  cool.stand("sh", stoolSpots[2].x, stoolSpots[2].z + 0.55);
  cool.play("sh", "shake", { target: "vi" });
  const at = cool.kept("sh");
  const kept = keepsake(cool.room, "sh");
  cool.feed({ type: "leave", id: "sh" });
  cool.feed({ type: "join", id: "sh", name: "sh", look, at: { x: at.x, z: at.z, yaw: 0 }, kept });
  assert.deepEqual(cool.play("sh", "shake", { target: "vi" }, 4999), [refusal(cool, "sh", "shake", "tooSoon", { wait: 1 })], "친 장난의 쉬는 시간");
  assert.equal(keepsake(cool.room, "nobody"), null);
  const plain = scene();
  plain.feed({ type: "leave", id: "vi" });
  plain.feed({ type: "join", id: "vi", name: "vi", look });
  assert.deepEqual([plain.kept("vi").pranks, plain.kept("vi").told, plain.kept("vi").lost], [[], false, null], "그냥 나갔다 들어온 손님은 새 손님이다");
});

test("열두 손님: 줄 선 여섯이 재촉하고 앉은 여섯이 맞아도 국자는 한 번에 하나이고, 상태 메시지는 그대로다", (t) => {
  const room = createRoom({ code: "bambi", rules: { newsMs: 6e7, mealNewsMs: 6e7 } });
  const face = { body: "c", scarf: "#d3a441" };
  const ids = Array.from({ length: 12 }, (_, n) => "k3j2h1g0f" + n.toString(36));
  let now = start;
  const log = [];
  const feed = (input, wait = 83) => {
    const events = reduce(room, input, (now += wait));
    log.push(...events);
    return events;
  };
  const state = () => bytes(toClient.state(snapshot(room)));
  for (const [n, id] of ids.entries()) {
    feed({ type: "join", id, name: "열두글자이름의손님" + String(n).padStart(3, "0"), look: face });
    feed({ type: "move", id, x: 0.137 * n - 0.9, z: 2.6 + 0.123 * n, yaw: 2.957, moving: true, at: now });
  }
  const walking = state();
  const sitters = ids.slice(0, 6);
  const liners = ids.slice(6);
  for (const [stool, id] of sitters.entries()) {
    feed({ type: "move", id, x: stoolSpots[stool].x, z: 1.9, yaw: 3.1, moving: false });
    feed({ type: "act", id, action: "sit", stool });
  }
  for (const id of liners) feed({ type: "act", id, action: "wait" });
  const waiting = state();
  assert.deepEqual([walking, waiting], [3032, 3122], "국자와 장난이 들어오기 전과 한 바이트도 다르지 않다");

  for (const id of sitters) feed({ type: "act", id, action: "order" });
  while (snapshot(room).guests.some((guest) => guest.visit.phase === "cooking")) feed({ type: "tick" }, 250);
  const lastServed = log.filter((event) => event.kind === "served").at(-1).t;
  const eating = state();

  // Everyone in the line heckles their own sitter at once, three times each.
  const rev = room.rev;
  for (const round of [0, 1, 2]) {
    const said = liners.flatMap((id, n) =>
      feed({ type: "play", id, kind: "heckle", target: sitters[n], pick: (n + round) % 3 }, n === 0 ? 3000 : 0),
    );
    assert.deepEqual(
      said.filter((event) => event.play === "heckle").map(({ id, to, line }) => [id, to, line]),
      liners.map((id, n) => [id, sitters[n], (n + round) % 3]),
      "여섯이 한꺼번에 외쳐도 하나씩 모두 들린다",
    );
  }
  assert.ok(room.rev - rev <= 2, "열여덟 번의 재촉이 보내게 하는 상태 메시지는 사장님이 돌아보는 한 번뿐이다");
  const until = lastServed + 120 * second;
  while (now < until) feed({ type: "tick" }, 250);
  const owner = log.filter((event) => event.by === "owner" && event.kind === "played");
  for (const [n, event] of owner.entries()) {
    if (n === 0) continue;
    const before = owner[n - 1];
    const took = before.play === "scold" ? clips.owner.glare.duration * second : rapMs;
    assert.ok(event.t >= before.t + Math.max(took, gap), `${before.play} 다음 ${event.play}: 겹치지 않고 4초는 떨어진다`);
  }
  const scolded = owner.filter((event) => event.play === "scold").map((event) => event.id);
  assert.equal(new Set(scolded).size, scolded.length, "한 손님이 꾸중을 두 번 듣지 않는다");
  assert.ok(scolded.length >= 1 && scolded.every((id) => liners.includes(id)));
  assert.deepEqual(
    [...new Set(owner.filter((event) => event.play === "rap").map((event) => event.id))].sort(),
    sitters,
    "먹지 않는 여섯 손님 모두가 차례로 맞는다",
  );
  assert.ok(owner.filter((event) => event.play === "rap").every((event) => event.why === "slow" && event.hits === 2));

  // What the ladle and the pranks add to the state message.
  const rapping = snapshot(room).owner.mode === "rap" ? state() : null;
  while (snapshot(room).owner.mode !== "idle") feed({ type: "tick" }, 250);
  const idle = state();
  for (const n of [0, 2, 4]) {
    feed({ type: "play", id: sitters[n], kind: "steal", target: sitters[n + 1] }, 250);
    feed({ type: "play", id: sitters[n + 1], kind: "steal", target: sitters[n] });
  }
  const robbed = state();
  assert.equal(snapshot(room).guests.filter((guest) => "lost" in guest).length, 6);
  assert.equal(robbed - idle, 6 * 9, '털린 그릇 하나에 ,"lost":3 9바이트');
  while (snapshot(room).owner.mode !== "rap") feed({ type: "tick" }, 250);
  const during = state();
  assert.equal(during - robbed, bytes("k3j2h1g0f0") - bytes(null) + bytes("rap") - bytes("idle") + 13 - 1, "국자를 든 동안: 손님 아이디와 끝나는 시각");
  t.diagnostic(
    `state bytes, twelve guests: walking ${walking} (before 3032), six seated and a line of six ${waiting} (before 3122), ` +
      `all six served ${eating}, six bowls robbed +${robbed - idle}, while the owner raps +${during - robbed}` +
      (rapping ? ` (${rapping})` : ""),
  );
  assert.ok(during < 3300, String(during));

  const a = "k3j2h1g0f9abcdef";
  const b = "a8b7c6d5e4abcdef";
  const event = (detail) => toClient.event({ kind: "played", id: a, t: now, ...detail });
  const refused = (play, reason, detail) =>
    toClient.event({ kind: "refused", id: a, t: now, only: a, action: "play", reason, play, ...detail });
  const sizes = {
    "play heckle": toServer.play("heckle", { target: b, pick: 2 }),
    "play shake": toServer.play("shake", { target: b }),
    "play steal": toServer.play("steal", { target: b }),
    "play tell": toServer.play("tell"),
    "event rap (slow)": event({ play: "rap", by: "owner", why: "slow", hits: 2 }),
    "event rap (thief)": event({ play: "rap", by: "owner", why: "thief", hits: 2 }),
    "event scold": event({ play: "scold", by: "owner" }),
    "event heckle": event({ play: "heckle", to: b, line: 2 }),
    "event shake": event({ play: "shake", to: b }),
    "event steal": event({ play: "steal", to: b, topping: 6 }),
    "event tell": event({ play: "tell", to: b }),
    "refused calm": refused("heckle", "calm"),
    "refused line": refused("heckle", "line"),
    "refused robbed": refused("steal", "robbed"),
    "refused late": refused("tell", "late"),
    "refused tooSoon": refused("heckle", "tooSoon", { wait: 30000 }),
    "refused rest": refused("heckle", "rest", { wait: 42000 }),
  };
  const sized = Object.entries(sizes).map(([name, message]) => [name, bytes(message)]);
  t.diagnostic("message bytes (16-letter ids): " + sized.map(([name, size]) => `${name} ${size}`).join(", "));
  for (const [name, size] of sized) assert.ok(size <= 180, `${name}: ${size}`);
  const welcome = (plays) =>
    bytes(toClient.welcome({ id: a, room: "bambi", resumed: false, moved: false, rules: room.rules, plays, state: snapshot(room) }));
  t.diagnostic(`welcome: the list of kinds adds ${welcome(sendable(room.plays)) - welcome()} bytes, once`);
});

test("혼자 도는 방: 국자는 혼자 먹는 손님에게도 오고, 장난은 겨눌 손님이 없다", () => {
  const c = cart();
  const from = c.serve("me", 2);
  assert.deepEqual(c.view.waiting, []);
  assert.deepEqual(heard(c.runTo(from + 75 * second), from, ["rap"]), [["rap", "me", 40], ["rap", "me", 70]]);
  c.finish("me");
  assert.deepEqual(raps(c.runTo(c.now + 300 * second)), [], "혼자서는 다 먹고 앉아 있어도 그대로 둔다");
  assert.deepEqual(c.play("me", "steal", { target: "k3j2h1g0f9" }), [refusal(c, "me", "steal", "target")]);
  assert.deepEqual(c.play("me", "tell"), [refusal(c, "me", "tell", "none")]);
  c.act("me", "stand");
  assert.deepEqual(c.play("me", "shake", { target: "k3j2h1g0f9" }), [refusal(c, "me", "shake", "target")]);
  assert.deepEqual(c.play("me", "heckle", { target: "k3j2h1g0f9", pick: 0 }), [refusal(c, "me", "heckle", "target")]);
  assert.deepEqual(c.act("me", "wait"), [{ kind: "refused", id: "me", t: c.now, only: "me", action: "wait", reason: "free" }], "혼자서는 줄도 없다");
});

test("국자의 시간은 규칙이다: ROOM_RULES로 줄일 수 있고, 화면이 알아야 할 둘은 인사에 실린다", () => {
  const quick = { slowMs: 2000, slowHurriedMs: 1500, lingerMs: 1000, rapAgainMs: 1200, rapLeadMs: 300, ownerGapMs: 400, rapClearMs: 500, tellMs: 800, heckleHushMs: 900 };
  for (const [name, value] of Object.entries(quick)) {
    assert.ok(Number.isFinite(defaultRules[name]) && defaultRules[name] > 0, name + ": 서버가 ROOM_RULES에서 받아들이는 양수 규칙");
    assert.notEqual(defaultRules[name], value);
  }
  assert.deepEqual(
    Object.fromEntries(Object.keys(quick).map((name) => [name, defaultRules[name]])),
    { slowMs: 40000, slowHurriedMs: 25000, lingerMs: 30000, rapAgainMs: 30000, rapLeadMs: 1500, ownerGapMs: 4000, rapClearMs: 5000, tellMs: 10000, heckleHushMs: 30000 },
  );
  const c = cart({ rules: quick });
  const from = c.serve("me", 0);
  assert.deepEqual(heard(c.runTo(from + 2100, 50), from, ["rap"]), [["rap", "me", 2]]);
  assert.equal(c.view.owner.until, from + 2000 + 300 + 2500, "걸어가는 시간도 규칙이다");
  c.act("me", "eat");
  assert.deepEqual(heard(c.runTo(from + 6000, 50), from, ["rap"]), [["rap", "me", 4.8]], "한 입 먹고 2초 뒤는 아직 치는 중이라, 그것이 끝나는 대로");
  const { rapLeadMs, tellMs } = publicRules(c.room.rules);
  assert.deepEqual({ rapLeadMs, tellMs }, { rapLeadMs: 300, tellMs: 800 });
  assert.deepEqual(
    Object.keys(publicRules(defaultRules)),
    ["cookMs", "serveMs", "greetMs", "biteMs", "sayMs", "capacity", "lineMax", "callMs", "holdMs", "askMs", "pickMs", "rapLeadMs", "tellMs", "canMs", "catMs", "cat", "goldfishRestMs", "keidoroReach", "keidoroFreeReach", "kankeriStepReach", "kankeriAimMs", "darumaTouchReach", "gameRunSpeed", "dashMs", "dashTimes", "dashRestMs", "kankeriCountMs", "kankeriRecountMs", "kankeriRoundMs", "darumaReadyMs", "darumaRoundMs", "keidoroCountMs", "keidoroSafeMs", "keidoroRoundMs", "beigomaThrowMs", "beigomaBattleMs", "beigomaThrowReach", ...demaePublic],
  );
});
