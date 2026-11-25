// 놀이터 놀이가 같이 하는 것: 방이 믿는 빠르기와 대시, 그리고 운동장을 건너는 외침 (shared/game.js PACE, CALLS).
import assert from "node:assert/strict";
import test from "node:test";
import { CALLS, PACE, brimOf, paceIn } from "../shared/game.js";
import { DARUMA } from "../shared/daruma.js";
import { KANKERI } from "../shared/kankeri.js";
import { KEIDORO, jailSpot } from "../shared/keidoro.js";
import { inputFor, parseClientMessage, protocolVersion, publicRules, sendable, toServer } from "../shared/protocol.js";
import { plays } from "../shared/play.js";
import { createRoom, defaultRules, reduce, snapshot } from "../shared/room-core.js";

const look = { body: "a", scarf: "#c0563f" };
const R = defaultRules;
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Where each game is opened, and a ring of guests round it within reach. */
const PLACES = { kankeri: KANKERI.circle, daruma: DARUMA.stand, keidoro: KEIDORO.gate };
const ringAt = ({ x, z }, n, radius = 1.1) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`player0${i}`, [x + radius * Math.cos((i / n) * 2 * Math.PI), z - Math.abs(radius * Math.sin((i / n) * 2 * Math.PI)) - (i ? 0 : 0.2)]]));

/** The park with a game of `kind` among `n` guests, and what their pages send. */
function park(kind, n = 3, rules = {}) {
  const room = createRoom({ code: "park", rules });
  const log = [];
  let now = 60_000;
  const feed = (input, wait = 0) => {
    const events = reduce(room, input, (now += wait));
    log.push(...events);
    return events;
  };
  const kit = {
    room,
    log,
    get now() {
      return now;
    },
    get game() {
      return snapshot(room).game ?? null;
    },
    guest: (id) => snapshot(room).guests.find((guest) => guest.id === id),
    join: (id, [x, z]) => feed({ type: "join", id, name: id, look, at: { x, z, yaw: 0 } }),
    /** The guest's page says where they stand, `wait` ms on. */
    walk: (id, [x, z], wait = 100) => feed({ type: "move", id, x, z, yaw: 0, moving: true, run: true }, wait),
    /** The guest runs there, a pose every tenth of a second at the run's speed: the events of the way. */
    run(id, [x, z]) {
      const told = [];
      for (let n = 0; n < 400; n += 1) {
        const at = room.guests.get(id);
        const left = Math.hypot(x - at.x, z - at.z);
        if (left < 1e-6) break;
        const k = Math.min(1, 0.34 / left);
        told.push(...feed({ type: "move", id, x: at.x + (x - at.x) * k, z: at.z + (z - at.z) * k, yaw: 0, moving: true, run: true }, 100));
      }
      return told;
    },
    /** Time goes by as it does on the server, a tick every twelfth of a second or so: the events of it. */
    wait(ms) {
      const told = [];
      for (let left = ms; left > 0; left -= 80) told.push(...feed({ type: "tick" }, Math.min(80, left)));
      return told;
    },
    play(id, name, { wait = 600, ...detail } = {}) {
      const parsed = parseClientMessage(JSON.stringify(toServer.play(name, detail)));
      assert.equal(parsed.ok, true, parsed.code);
      return feed({ type: "play", id, ...parsed.msg }, wait);
    },
    /** A shout, as the page's message would arrive `wait` ms on; the events it made. */
    call(id, what, wait = 200) {
      const parsed = parseClientMessage(JSON.stringify(toServer.callGame(what)));
      assert.equal(parsed.ok, true, parsed.code);
      return feed(inputFor.game(parsed.msg, id), wait);
    },
    refusal: (events) => events.find((event) => event.kind === "refused")?.reason ?? null,
    /** The guests open the game and it runs, past its count: { its, others }. */
    begin() {
      const ids = Object.keys(spots);
      for (const id of ids) kit.play(id, kind);
      feed({ type: "game", id: room.game.by, action: "start" });
      kit.wait(room.rules.gameStartMs);
      const its = room.game.its ? [...room.game.its] : [room.game.it];
      const others = ids.filter((id) => !its.includes(id));
      // Past the count, the wait at the line, into the phase the game is played in.
      for (let n = 0; n < 400 && ["counting", "ready"].includes(room.game.phase); n += 1) kit.wait(100);
      return { its, others };
    },
  };
  const spots = ringAt(PLACES[kind], n);
  for (const [id, spot] of Object.entries(spots)) kit.join(id, spot);
  return kit;
}

test("빠르기: 놀이가 도는 동안 방은 낀 손님을 달리기보다 조금 빠른 만큼만 믿고, 그보다 멀리 갔다는 화면의 말은 갈 수 있었던 데까지만 받는다. 끼지 않은 손님은 평소대로다", () => {
  assert.deepEqual([R.gameRunSpeed, PACE.runSpeed, PACE.over, PACE.burstMs, Math.round(brimOf(R) * 1000) / 1000], [3.4, 3.4, 1.15, 500, 1.955], "달리기의 빠르기, 그 15%의 여유, 한꺼번에 닿는 걸음은 0.5초어치인 1.96 m");
  const p = park("keidoro");
  const { others } = p.begin();
  const [thief] = others;
  p.walk(thief, [14, 45], 2000);
  p.wait(3000);
  const from = p.guest(thief);
  // 정직한 화면: 초속 3.4 m로 0.1초마다 0.34 m씩. 그대로 받는다.
  for (let n = 1; n <= 20; n += 1) p.walk(thief, [from.x, from.z + 0.34 * n], 100);
  assert.ok(Math.abs(p.guest(thief).z - (from.z + 6.8)) < 1e-9, "달리는 손님의 걸음은 그대로 받는다");
  // 고친 화면: 0.1초마다 1 m씩 (초속 10 m). 방은 달리기의 1.15배까지만 믿는다.
  p.wait(2000);
  const start = p.guest(thief);
  for (let n = 1; n <= 20; n += 1) p.walk(thief, [start.x - n, start.z], 100);
  const gone = start.x - p.guest(thief).x;
  assert.ok(gone <= brimOf(R) + R.gameRunSpeed * PACE.over * 2 + 1e-6 && gone > 6, `2초에 20 m를 갔다는 말은 ${gone.toFixed(2)} m까지만 받는다`);
  assert.ok(Math.abs(p.guest(thief).z - start.z) < 1e-9, "간 방향으로 갈 수 있었던 데까지다");
  // 끊겼다 한꺼번에 닿는 걸음: 2 m까지는 한 번에 받는다.
  p.wait(6000);
  const still = p.guest(thief);
  p.walk(thief, [still.x, still.z + 1.9], 0);
  assert.ok(Math.abs(p.guest(thief).z - (still.z + 1.9)) < 1e-9, "한꺼번에 닿은 1.96 m 안쪽의 걸음은 받는다");
  // 화면은 같은 자리를 두 번 말하지 않는다: 덜 받아 준 걸음은 방이 시간이 가는 만큼 스스로 따라잡는다.
  p.wait(3000);
  const stood = p.guest(thief);
  p.walk(thief, [stood.x, stood.z + 6], 0);
  assert.ok(Math.abs(p.guest(thief).z - (stood.z + brimOf(R))) < 1e-2, "6 m 가운데 1.96 m만 먼저 받고");
  p.wait(500);
  assert.ok(Math.abs(p.guest(thief).z - (stood.z + 2 * brimOf(R))) < 1e-2, "0.5초 뒤에는 그만큼 더 와 있고");
  p.wait(2000);
  assert.ok(Math.abs(p.guest(thief).z - (stood.z + 6)) < 1e-2, "곧 화면이 말한 자리에 닿는다");
  p.join("watcher1", [14, 50]);
  p.walk("watcher1", [6, 46], 50);
  assert.deepEqual([p.guest("watcher1").x, p.guest("watcher1").z], [6, 46], "놀이에 끼지 않은 손님의 자리는 평소처럼 받는다");
});

test("대시: 0.35초 동안 달리기의 1.8배. 방의 규칙이라서 대시한 만큼만 더 믿고, 4초에 한 번이며, 너무 자주 누른 화면은 거절되고 더 간 만큼 끌려온다", () => {
  const pace = paceIn(R);
  assert.deepEqual([R.dashMs, R.dashTimes, R.dashRestMs, Math.round(pace.gain * 100) / 100], [350, 1.8, 4000, 0.95], "대시가 달리기보다 더 가는 거리는 0.95 m");
  assert.equal(plays.dash.cooldownMs, PACE.dashRestMs);
  assert.ok(sendable(plays).includes("dash"), "방이 받는 놀이로 인사에 실린다");
  const seen = publicRules(R);
  assert.deepEqual([seen.gameRunSpeed, seen.dashMs, seen.dashTimes, seen.dashRestMs], [3.4, 350, 1.8, 4000], "화면은 같은 값을 인사에서 읽는다");
  assert.equal(protocolVersion, 1);

  const p = park("keidoro");
  const { its, others } = p.begin();
  const [thief] = others;
  p.walk(thief, [14, 45], 2000);
  p.wait(4000);
  // 쓸 수 있는 걸음을 다 쓴 손님: 그 뒤로는 달리기만큼만 믿는다.
  const drain = () => {
    p.wait(PACE.burstMs + 100);
    const at = p.room.guests.get(thief);
    p.walk(thief, [at.x - brimOf(R), at.z], 0);
    return p.guest(thief);
  };
  const dashOf = (wait) => {
    p.wait(wait);
    const from = drain();
    const told = p.play(thief, "dash", { wait: 0 });
    // 대시하는 0.35초: 초속 6.12 m로 2.14 m를 갔다고 말한다.
    p.walk(thief, [from.x, from.z + pace.runSpeed * pace.dashTimes * (pace.dashMs / 1000)], pace.dashMs);
    return { told, went: p.guest(thief).z - from.z };
  };
  const first = dashOf(0);
  assert.deepEqual(first.told.map((event) => [event.kind, event.play, event.id]), [["played", "dash", thief]], "대시는 방의 모두가 본다");
  assert.ok(Math.abs(first.went - 2.142) < 1e-6, `대시한 손님의 2.14 m는 그대로 받는다: ${first.went}`);
  // 4초가 되기 전에 다시: 거절되고, 그만큼 갔다는 말은 달린 만큼만 받는다.
  const again = dashOf(1000);
  assert.equal(p.refusal(again.told), "tooSoon", "쉬는 시간 안의 대시는 거절된다");
  assert.ok(again.told[0].wait > 0 && again.told[0].wait <= R.dashRestMs, "남은 시간과 함께");
  const ran = pace.runSpeed * PACE.over * (pace.dashMs / 1000);
  assert.ok(Math.abs(again.went - ran) < 1e-2, `대시하지 않은 손님은 달린 만큼(${ran.toFixed(2)} m)까지만 끌려와 있다: ${again.went}`);
  // 고친 화면이 대시를 열 번 내리 보내도 한 번도 받지 않는다.
  const spam = Array.from({ length: 10 }, () => p.refusal(p.play(thief, "dash", { wait: 100 })));
  assert.deepEqual(spam, Array(10).fill("tooSoon"));
  const third = dashOf(R.dashRestMs);
  assert.equal(third.told[0].kind, "played", "4초가 지나면 다시 된다");
  assert.ok(Math.abs(third.went - 2.142) < 1e-6);
  // 경찰도 같은 대시를 한다. 놀이 밖의 손님과 세는 동안의 판에는 없다.
  assert.equal(p.play(its[0], "dash", { wait: 0 })[0].kind, "played");
  p.join("watcher1", [14, 50]);
  assert.equal(p.refusal(p.play("watcher1", "dash")), "noGame", "놀이에 끼지 않은 손님은 대시하지 못한다");
  const idle = park("keidoro");
  assert.equal(idle.refusal(idle.play("player00", "dash")), "noGame", "놀이가 없으면 대시도 없다");

  const quick = park("keidoro", 3, { dashRestMs: 1000, dashTimes: 3 });
  const round = quick.begin();
  quick.play(round.others[0], "dash", { wait: 0 });
  assert.equal(quick.refusal(quick.play(round.others[0], "dash", { wait: 900 })), "tooSoon");
  assert.equal(quick.play(round.others[0], "dash", { wait: 200 })[0].kind, "played", "방이 바꾼 쉬는 시간을 따른다");
  assert.ok(Math.abs(paceIn(quick.room.rules).gain - 2 * 3.4 * 0.35) < 1e-9);
});

test("다루마상의 대시: 술래가 보는 동안 대시하면 움직인 것이고, 외치는 동안에는 괜찮다", () => {
  const p = park("daruma");
  const { its, others } = p.begin();
  assert.equal(p.game.phase, "chant");
  assert.deepEqual(p.play(others[0], "dash", { wait: 100 }).map((event) => event.kind), ["played"], "외치는 동안의 대시는 잡히지 않는다");
  p.wait(p.game.until - p.now);
  p.wait(R.darumaGraceMs + 50);
  assert.equal(p.game.phase, "look");
  const told = p.play(others[1], "dash", { wait: 100 });
  assert.deepEqual(told.map((event) => [event.kind, event.what ?? event.play, event.how ?? null]), [["played", "dash", null], ["game", "moved", "dash"]], "보는 동안의 대시는 그 자리에서 잡힌다");
  assert.deepEqual(p.game.caught, [others[1]]);
  assert.ok(its.length === 1);
});

test("외침의 표: 누구의 것인지, 얼마나 쉬는지, 놀이마다 무엇이 있는지", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(CALLS).map(([what, row]) => [what, [row.who, row.restMs, row.showMs]])), { taunt: ["run", 6000, 2000], help: ["out", 5000, 2500], spot: ["out", 10000, 3000], cheer: ["watch", 3000, 1500] });
  for (const what of Object.keys(CALLS)) assert.deepEqual(parseClientMessage(JSON.stringify(toServer.callGame(what))), { ok: true, msg: { type: "game", action: "call", what } });
  for (const bad of [{ type: "game", action: "call" }, { type: "game", action: "call", what: "boo" }, { type: "game", action: "call", what: 3 }]) assert.equal(parseClientMessage(JSON.stringify(bad)).ok, false, JSON.stringify(bad));
  assert.equal(protocolVersion, 1, "새 말은 예전 화면이 보내지 않을 뿐이다");
});

test("외침: 달아나는 손님의 메롱은 방의 모두가 듣고 어디서 났는지가 실리며, 6초에 한 번이다. 술래와 잡힌 손님, 세는 동안에는 못 한다", () => {
  const p = park("keidoro");
  assert.equal(p.refusal(p.call("player00", "taunt")), "noGame", "놀이가 없으면 외칠 것도 없다");
  for (const id of ["player00", "player01", "player02"]) p.play(id, "keidoro");
  assert.equal(p.refusal(p.call("player00", "taunt")), "notNow", "모으는 동안");
  p.room.game = null;
  const q = park("keidoro");
  for (const id of ["player00", "player01", "player02"]) q.play(id, "keidoro");
  q.log.length = 0;
  reduce(q.room, { type: "game", id: q.room.game.by, action: "start" }, q.now);
  q.wait(R.gameStartMs);
  assert.equal(q.game.phase, "counting");
  const thieves = q.game.players.filter((id) => !q.game.its.includes(id));
  assert.equal(q.refusal(q.call(thieves[0], "taunt")), "notNow", "경찰이 세는 동안에는 외침이 없다");
  q.wait(R.keidoroCountMs);
  assert.equal(q.game.phase, "chase");
  q.run(thieves[0], [14, 45]);
  const told = q.call(thieves[0], "taunt");
  assert.deepEqual(told, [{ kind: "game", id: thieves[0], t: q.now, game: "keidoro", what: "call", call: "taunt", at: { x: q.room.guests.get(thieves[0]).x, z: q.room.guests.get(thieves[0]).z }, until: q.now + CALLS.taunt.showMs }], "어디서 났는지와 언제까지 보이는지가 실려 모두에게 간다");
  const soon = q.call(thieves[0], "taunt", 1000);
  assert.deepEqual([q.refusal(soon), soon[0].call, soon[0].wait, soon[0].only], ["tooSoon", "taunt", CALLS.taunt.restMs - 1000, thieves[0]], "쉬는 시간 안에는 그 손님만 남은 시간을 듣는다");
  assert.equal(q.call(thieves[0], "taunt", CALLS.taunt.restMs)[0].what, "call", "6초 뒤에는 다시 된다");
  assert.equal(q.call(thieves[1], "taunt")[0].what, "call", "쉬는 시간은 손님마다 따로다");
  assert.equal(q.refusal(q.call(q.game.its[0], "taunt")), "notYours", "경찰은 메롱을 하지 않는다");
  for (const what of ["help", "spot"]) assert.equal(q.refusal(q.call(thieves[0], what)), "notYours", `${what}: 잡히지 않은 손님의 것이 아니다`);
  assert.equal(q.refusal(q.call(thieves[0], "cheer")), "notYours", "낀 손님은 응원하지 않는다");
});

test("외침: 잡힌 손님의 살려 줘와 저기 있어. 저기 있어는 가장 가까운 술래를 가리키고 10초에 한 번이며, 다루마상에는 없다", () => {
  const p = park("keidoro", 5);
  const { its, others } = p.begin();
  assert.equal(its.length, 2);
  others.forEach((id, n) => p.run(id, [14, 44 + n]));
  const [cop, mate] = its;
  const [first] = others;
  const at = p.guest(first);
  p.run(cop, [at.x + 0.5, at.z]);
  p.play(cop, "keidoro_catch", { target: first, wait: 100 });
  assert.deepEqual(p.game.jailed, [first]);
  p.run(mate, [5, 46]);
  p.run(cop, [KEIDORO.jail.maxX + 1, KEIDORO.jail.minZ]);
  const help = p.call(first, "help");
  assert.deepEqual(help.map((event) => [event.what, event.call, event.id, event.until - p.now]), [["call", "help", first, CALLS.help.showMs]]);
  assert.equal(p.refusal(p.call(first, "help", 1000)), "tooSoon");
  const spot = p.call(first, "spot");
  assert.deepEqual([spot[0].call, spot[0].mark, spot[0].until - p.now], ["spot", cop, CALLS.spot.showMs], "감옥에서 가장 가까운 경찰을 가리킨다");
  assert.ok(far(spot[0].markAt, p.guest(cop)) < 1e-9, "그 경찰이 선 자리도 실린다");
  assert.equal(p.refusal(p.call(first, "spot", CALLS.spot.restMs - 100)), "tooSoon", "10초에 한 번");
  p.run(cop, [4, 44]);
  p.run(mate, [KEIDORO.jail.minX - 1, KEIDORO.jail.minZ]);
  assert.equal(p.call(first, "spot", 200)[0].mark, mate, "그사이 더 가까워진 경찰");
  assert.equal(p.refusal(p.call(first, "taunt")), "notYours", "잡힌 손님은 메롱을 하지 않는다");
  assert.equal(p.refusal(p.call(cop, "help")), "notYours");
  assert.ok(far(p.guest(first), jailSpot(0)) < 1, "외쳐도 감옥에 그대로 있다");

  const d = park("daruma");
  const round = d.begin();
  assert.equal(d.game.phase, "chant");
  assert.equal(d.call(round.others[0], "taunt")[0].call, "taunt", "다루마상의 달리는 손님도 메롱을 한다");
  d.wait(d.game.until - d.now);
  d.wait(R.darumaGraceMs + 50);
  assert.equal(d.call(round.others[1], "taunt")[0].call, "taunt", "외침은 발을 움직이지 않는다: 술래가 보는 동안에도 된다");
  assert.deepEqual(d.game.caught, [], "외쳤다고 잡히지 않는다");
  d.walk(round.others[0], [d.guest(round.others[0]).x + 1, d.guest(round.others[0]).z], 100);
  assert.deepEqual(d.game.caught, [round.others[0]]);
  assert.equal(d.call(round.others[0], "help")[0].call, "help");
  assert.equal(d.refusal(d.call(round.others[0], "spot")), "notYours", "술래가 한곳에 서 있는 다루마상에는 저기 있어가 없다");

  const k = park("kankeri");
  const hunt = k.begin();
  assert.equal(k.game.phase, "hunting");
  assert.equal(k.call(hunt.others[0], "taunt")[0].call, "taunt", "깡통차기의 숨은 손님");
  assert.equal(k.refusal(k.call(hunt.its[0], "spot")), "notYours");
});

test("응원: 놀이터에 서서 구경하는 손님의 것이고 3초에 한 번이며, 판에는 아무 일도 일으키지 않는다", () => {
  const p = park("keidoro");
  p.join("watcher1", [14, 50]);
  assert.equal(p.refusal(p.call("watcher1", "cheer")), "noGame");
  const { others } = p.begin();
  const before = JSON.stringify(p.game);
  const told = p.call("watcher1", "cheer");
  assert.deepEqual(told.map((event) => [event.kind, event.what, event.call, event.id, event.at]), [["game", "call", "cheer", "watcher1", { x: 14, z: 50 }]], "어디서 났는지와 함께 모두에게 간다");
  assert.equal(JSON.stringify(p.game), before, "판은 그대로다");
  assert.equal(p.refusal(p.call("watcher1", "cheer", 1000)), "tooSoon");
  assert.equal(p.call("watcher1", "cheer", CALLS.cheer.restMs)[0].call, "cheer");
  assert.equal(p.refusal(p.call("watcher1", "taunt")), "notYours", "구경하는 손님의 것은 응원뿐이다");
  assert.equal(p.refusal(p.call(others[0], "cheer")), "notYours");
  p.join("faraway", [0, 6]);
  assert.equal(p.refusal(p.call("faraway", "cheer")), "notYours", "골목에 있는 손님은 응원하지 못한다");
});
