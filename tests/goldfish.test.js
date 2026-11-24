import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { createAlley } from "../alley.js";
import { answerFestival, attachRoom } from "../room.js";
import contract from "../shared/contract.json" with { type: "json" };
import { FISH, GOLDFISH, fishOf, judge, readCatch, scoreOf } from "../shared/goldfish.js";
import { addRound, rankOf, readStandings, readTally, standings } from "../shared/leaderboard.js";
import { places, plays } from "../shared/play.js";
import { readClientMessage, toServer } from "../shared/protocol.js";
import { createRoom, defaultRules, reduce, snapshot } from "../shared/room-core.js";
import { connectRoom } from "../src/net/room-client.js";
import { PAPER, POI, REFILL, WATER, createRound, liftCost, step } from "../src/festival/goldfish-sim.js";

const second = 1000;
const minute = 60 * second;
const seoul = (text) => Date.parse(text + "+09:00");
const use = contract.world.festival.goldfish.use;
const look = { body: "a", scarf: "#c0563f" };

test("금붕어: 한 수조의 물고기와 점수. 빨강 1점, 데메킨 3점, 황금 10점이고, 빨강과 데메킨은 시간이 허락하는 만큼, 황금은 한 마리만 뜬다", () => {
  const most = 1 + Math.floor(GOLDFISH.roundMs / GOLDFISH.catchMs);
  assert.deepEqual(
    Object.fromEntries(Object.entries(FISH).map(([kind, row]) => [kind, [row.points, row.most]])),
    { red: [1, most], black: [3, most], gold: [10, 1] },
  );
  assert.deepEqual(readCatch({ red: 3, gold: 1 }), { red: 3, black: 0, gold: 1 });
  assert.deepEqual(readCatch({}), { red: 0, black: 0, gold: 0 });
  assert.deepEqual(readCatch({ red: 30, black: 6 }), { red: 30, black: 6, gold: 0 }, "주인이 채워 넣은 만큼 수조보다 많이");
  for (const bad of [null, [], "3", { red: -1 }, { red: most + 1 }, { black: most + 1 }, { gold: 2 }, { red: 1.5 }, { red: "2" }, { koi: 1 }])
    assert.equal(readCatch(bad), null, JSON.stringify(bad));
  const caught = { red: 4, black: 1, gold: 1 };
  assert.equal(fishOf(caught), 6);
  assert.equal(scoreOf(caught), 4 + 3 + 10);
});

test("금붕어 판정: 시작한 판만, 한 판의 길이 안에서, 방이 본 시간만큼, 그 시간에 뜰 수 있는 만큼만 센다", () => {
  const startedAt = 1_000_000;
  const at = (ms, caught, wait = ms + 300) => judge({ caught: readCatch(caught), ms, startedAt, now: startedAt + wait });
  assert.deepEqual(at(20 * second, { red: 3, black: 1 }), { fish: 4, score: 6 });
  assert.deepEqual(judge({ caught: readCatch({ red: 1 }), ms: 5000, startedAt: 0, now: startedAt }), { reason: "noRound" }, "시작하지 않은 판");
  assert.deepEqual(at(GOLDFISH.roundMs, { red: 1 }, GOLDFISH.roundMs + GOLDFISH.slackMs + 1), { reason: "late" }, "한 판이 끝나고도 한참 뒤");
  assert.deepEqual(at(GOLDFISH.roundMs, { red: 1 }, GOLDFISH.roundMs + GOLDFISH.slackMs), { fish: 1, score: 1 }, "링크가 늦은 만큼은 기다린다");
  assert.deepEqual(at(30 * second, { red: 1 }, 10 * second), { reason: "clock" }, "방이 본 것보다 오래 놀았다는 판");
  assert.equal(GOLDFISH.catchMs, 600);
  assert.deepEqual(at(1100, { red: 3 }), { reason: "tooMany" }, "1.1초 안에 세 마리는 못 뜬다");
  assert.deepEqual(at(1100, { red: 2, black: 1 }), { reason: "tooMany" });
  assert.deepEqual(at(1100, { red: 2 }), { fish: 2, score: 2 });
  assert.deepEqual(at(1200, { red: 3 }), { fish: 3, score: 3 });
  assert.deepEqual(at(0, { gold: 1 }), { fish: 1, score: 10 }, "첫 마리는 바로 뜰 수도 있다");
  assert.deepEqual(at(GOLDFISH.roundMs, { red: 11, black: 2, gold: 1 }), { fish: 14, score: 11 + 6 + 10 }, "60초면 수조를 다 뜰 수 있다");
  assert.deepEqual(at(GOLDFISH.roundMs, { red: 70, black: 20, gold: 1 }), { fish: 91, score: 70 + 60 + 10 }, "채워 넣은 물고기까지, 시간이 허락하는 만큼");
  assert.deepEqual(at(GOLDFISH.roundMs, { red: 81, black: 21 }), { reason: "tooMany" }, "60초에 102마리는 못 뜬다");
});

test("금붕어 메시지: 종류별 마릿수와 판의 길이만 받고, 나머지는 서버가 정한다", () => {
  assert.deepEqual(readClientMessage(toServer.goldfish({ red: 2, black: 1 }, 41234)).msg, {
    type: "goldfish",
    caught: { red: 2, black: 1, gold: 0 },
    ms: 41234,
  });
  const parsed = readClientMessage({ type: "goldfish", caught: { red: 1 }, ms: 1000, score: 999, rank: 1 });
  assert.deepEqual(parsed.msg, { type: "goldfish", caught: { red: 1, black: 0, gold: 0 }, ms: 1000 }, "점수와 순위는 받지 않는다");
  assert.equal(readClientMessage({ type: "goldfish", caught: { red: FISH.red.most + 1 }, ms: 1000 }).code, "caught");
  assert.equal(readClientMessage({ type: "goldfish", caught: { gold: 2 }, ms: 1000 }).code, "caught");
  assert.equal(readClientMessage({ type: "goldfish", caught: {}, ms: GOLDFISH.roundMs + GOLDFISH.slackMs + 1 }).code, "ms");
  assert.equal(readClientMessage({ type: "goldfish", caught: {}, ms: -1 }).code, "ms");
  assert.equal(readClientMessage({ type: "goldfish", caught: {}, ms: 1.5 }).code, "ms");
});

test("반 순위: 반마다 오늘의 최고 점수, 모든 판의 합, 판 수를 세고, 최고 점수로 줄을 세운다", () => {
  const tally = {};
  const s3 = { campus: "서울", cls: 3 };
  const d1 = { campus: "대전", cls: 1 };
  const s7 = { campus: "서울", cls: 7 };
  addRound(tally, s3, 5);
  addRound(tally, s3, 9);
  addRound(tally, d1, 12);
  addRound(tally, s7, 9);
  addRound(tally, s7, 0);
  addRound(tally, s7, 2);
  assert.deepEqual(tally["서울 3반"], { campus: "서울", cls: 3, best: 9, total: 14, plays: 2 });
  const now = standings(tally);
  assert.deepEqual(now.classes.map((row) => `${row.campus} ${row.cls}`), ["대전 1", "서울 3", "서울 7"], "최고 점수, 같으면 합이 큰 반");
  assert.deepEqual([rankOf(now, d1), rankOf(now, s3), rankOf(now, s7), rankOf(now, { campus: "광주", cls: 1 }), rankOf(now, null)], [1, 2, 3, null, null]);
  assert.deepEqual(now.campuses, [
    { campus: "서울", best: 9, total: 25, plays: 5 },
    { campus: "대전", best: 12, total: 12, plays: 1 },
  ], "캠퍼스는 모든 판의 합으로");
  assert.deepEqual(readStandings(JSON.parse(JSON.stringify(now))), now, "페이지가 받은 순위는 같은 모양");
  assert.deepEqual(readStandings({ classes: [{ campus: "<b>", cls: 1, best: 3, total: 3, plays: 1 }] }).classes, []);
  assert.deepEqual(readTally({ x: { campus: "서울", cls: 3, best: 9, total: 4, plays: 1 }, y: { campus: "서울", cls: 4, best: 1, total: 1, plays: 0 } }), {}, "말이 안 되는 줄은 버린다");
});

test("포이: 물속에 담가 두면 한 판 동안 절반쯤 젖고, 휘저으면 금방 찢어지며, 찢어지면 판이 끝난다", () => {
  const still = createRound(7);
  let ended = null;
  for (let n = 0; n < 60 * 70 && !ended; n += 1) ended = step(still, 1 / 60, { u: 0.5, v: 0.24, down: true }).find((what) => what.type === "end");
  assert.equal(ended?.why, "time", "담가 두기만 해서는 찢어지지 않는다");
  assert.ok(still.poi.paper > 0.3 && still.poi.paper < 0.5, `60초를 담가 두면 종이가 ${still.poi.paper.toFixed(2)} 남는다`);
  const stirred = createRound(7);
  for (let n = 0; n < 60 * 40 && !stirred.over; n += 1) step(stirred, 1 / 60, { u: 0.5 + 0.3 * Math.sin(stirred.ms / 150), v: 0.24, down: true });
  assert.equal(stirred.over, "torn");
  assert.ok(stirred.ms < 3 * second, `휘저으면 ${stirred.ms}ms`);
  assert.deepEqual(step(stirred, 1 / 60, { u: 0.5, v: 0.24, down: true }), [], "끝난 판은 움직이지 않는다");
});

test("포이: 금붕어는 물속에 잠깐 둔 종이 위에서 들어 올려야 뜨이고, 무거울수록 종이가 더 상하며, 수조가 비면 주인이 채우고, 60초면 판이 끝난다", () => {
  const round = createRound(3);
  for (const one of round.fish) one.gone = true;
  const [red, black] = [round.fish.find((one) => one.kind === "red"), round.fish.find((one) => one.kind === "black")];
  Object.assign(red, { u: 0.2, v: 0.15 });
  Object.assign(black, { u: 0.8, v: 0.35, gone: false });
  const hold = (one, seconds) => {
    one.gone = false;
    const at = { u: one.u, v: one.v };
    let happened = [];
    for (let t = 0; t < seconds; t += 1 / 60) {
      Object.assign(one, at, { speed: 0 });
      happened.push(...step(round, 1 / 60, { ...at, down: true }));
    }
    Object.assign(one, at);
    // A finger that comes off the screen takes the pointer out of the water: the lift is where the scoop was.
    happened.push(...step(round, 1 / 60, { u: at.u, v: -1, down: false }));
    return happened.filter((what) => what.type !== "dip" && what.type !== "refill").map((what) => what.type);
  };
  assert.deepEqual(hold(red, 0.3), ["lift"], "바로 들면 빠져나간다");
  let before = round.poi.paper;
  assert.deepEqual(hold(red, GOLDFISH.catchMs / 1000 + 0.05), ["catch"]);
  const light = before - round.poi.paper;
  before = round.poi.paper;
  assert.deepEqual(hold(black, GOLDFISH.catchMs / 1000 + 0.05), ["catch"]);
  assert.equal(round.over, null, "물이 비어도 판은 이어진다: 주인이 금붕어를 채워 넣었다");
  assert.ok(round.fish.filter((one) => !one.gone).length > REFILL.at);
  assert.ok(before - round.poi.paper > light + 0.1, "데메킨은 더 무겁다");
  assert.deepEqual(round.caught, { red: 1, black: 1, gold: 0 });
  const timed = createRound(5);
  let why = null;
  for (let n = 0; n < 61 * 10 && !why; n += 1) why = step(timed, 0.1, { u: 0, v: -1, down: false }).find((what) => what.type === "end")?.why ?? null;
  assert.equal(why, "time");
  assert.equal(timed.ms, GOLDFISH.roundMs);
});

test("수조: 금붕어는 10마리에서 14마리, 그 가운데 데메킨 둘과 황금 하나이고, 서로 부딪히지 않고 물 밖으로 나가지 않는다", () => {
  const counts = new Set();
  for (let seed = 1; seed < 60; seed += 1) {
    const round = createRound(seed);
    counts.add(round.fish.length);
    assert.equal(round.fish.filter((one) => one.kind === "black").length, GOLDFISH.tub.black);
    assert.equal(round.fish.filter((one) => one.kind === "gold").length, GOLDFISH.tub.gold);
  }
  assert.deepEqual([...counts].sort((a, b) => a - b), [10, 11, 12, 13, 14]);
  const round = createRound(11);
  for (let n = 0; n < 60 * 20; n += 1) step(round, 1 / 60, { u: 0, v: -1, down: false });
  for (const one of round.fish) assert.ok(one.u > 0 && one.u < WATER.long && one.v > 0 && one.v < WATER.across, "물 안에");
  assert.ok(Math.abs(WATER.long - 0.98) < 1e-9 && Math.abs(WATER.across - 0.48) < 1e-9, "계약의 수조 크기");
});

test("수조 채우기: 몇 마리만 남으면 주인이 빨강을 한 줌, 가끔 데메킨도 벽에서 들여보내고, 황금은 더 넣지 않는다", () => {
  let blacks = 0;
  for (let seed = 1; seed < 40; seed += 1) {
    const round = createRound(seed);
    const keep = REFILL.at + 1;
    round.fish.forEach((one, n) => (one.gone = n >= keep));
    assert.equal(step(round, 1 / 60, { u: 0, v: -1, down: false }).some((what) => what.type === "refill"), false, "아직 넉넉하면 그대로");
    round.fish[0].gone = true;
    const before = round.fish.length;
    const refill = step(round, 1 / 60, { u: 0, v: -1, down: false }).find((what) => what.type === "refill");
    assert.ok(refill, "한 마리 더 뜨이면 채운다");
    const fresh = refill.fish.map((id) => round.fish[id]);
    assert.deepEqual(refill.fish, fresh.map((_, n) => before + n), "새 물고기의 번호는 이어 붙는다");
    assert.ok(fresh.length >= REFILL.least && fresh.length <= REFILL.most);
    assert.ok(fresh.every((one) => one.kind === "red" || one.kind === "black"), "황금은 한 판에 하나뿐");
    assert.ok(fresh.filter((one) => one.kind === "black").length <= 1);
    assert.ok(fresh.every((one) => one.v > 0.1 || one.u < 0.05 || one.u > WATER.long - 0.05), "손님 쪽이 아닌 벽에서 들어온다");
    blacks += fresh.filter((one) => one.kind === "black").length;
  }
  assert.ok(blacks > 5 && blacks < 35, `데메킨은 가끔 (${blacks}/39)`);
});

test("포이의 테두리: 금붕어를 테두리 가까이에 올려 들면 그 무게가 종이에 덜 실린다", () => {
  const poi = { u: 0.5, v: 0.2 };
  const edge = POI.radius * POI.hold;
  const at = (gap, kind = "red") => liftCost(poi, { kind, u: poi.u + gap, v: poi.v });
  assert.equal(liftCost(poi, null), PAPER.lift, "빈 포이는 들어 올리는 값만");
  for (const kind of ["red", "black", "gold"]) {
    assert.ok(Math.abs(at(0, kind) - (PAPER.lift + PAPER.weight[kind])) < 1e-9, kind + ": 한가운데면 무게가 다 실린다");
    assert.ok(Math.abs(at(edge, kind) - (PAPER.lift + PAPER.weight[kind] * POI.rim)) < 1e-9, kind + ": 테두리면 rim만큼");
  }
  assert.ok(at(edge / 2) < at(0) && at(edge) < at(edge / 2), "테두리로 갈수록 덜 상한다");
  assert.equal(POI.rim, 0.35);

  // The same black on the paper's middle and by its rim, in a round of its own.
  const lift = (gap) => {
    const round = createRound(9);
    const black = round.fish.find((one) => one.kind === "black");
    for (const one of round.fish) one.gone = one !== black;
    const spot = { u: 0.5, v: 0.24 };
    for (let t = 0; t < GOLDFISH.catchMs / 1000 + 0.05; t += 1 / 60) {
      Object.assign(black, { u: spot.u + gap, v: spot.v, speed: 0 });
      step(round, 1 / 60, { ...spot, down: true });
    }
    const before = round.poi.paper;
    step(round, 1 / 60, { u: spot.u, v: -1, down: false });
    assert.equal(round.caught.black, 1);
    return before - round.poi.paper;
  };
  assert.ok(lift(edge * 0.95) < lift(0) * 0.45, "가장자리에 올린 데메킨은 절반도 안 상한다");
});

function clockAt(text) {
  const clock = { t: seoul(text) };
  clock.now = () => clock.t;
  clock.add = (ms) => {
    clock.t += ms;
  };
  return clock;
}

test("반 순위 보관: 골목의 기억에 오늘 밤 것만 두고, 새벽 6시에 새로 시작하며, alley.json에 이름 없이 적는다", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "ramen-goldfish-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "alley.json");
  const clock = clockAt("2026-11-21T22:00:00");
  const alley = createAlley({ now: clock.now, file });
  assert.deepEqual(alley.leaderboards(), {}, "아무도 놀지 않은 놀이는 순위가 없다");
  assert.equal(alley.score("goldfish", { campus: "구미", cls: 2 }, 7).rank, 1);
  const second = alley.score("goldfish", { campus: "광주", cls: 5 }, 3);
  assert.equal(second.rank, 2);
  assert.deepEqual(second.standings.classes.map((row) => row.cls), [2, 5]);
  alley.save();
  const saved = readFileSync(file, "utf8");
  assert.deepEqual(JSON.parse(saved).games.goldfish["구미 2반"], { campus: "구미", cls: 2, best: 7, total: 7, plays: 1 });
  const again = createAlley({ now: clock.now, file });
  assert.deepEqual(again.leaderboards(), alley.leaderboards(), "다시 뜬 서버가 이어받는다");
  clock.t = seoul("2026-11-22T05:59:00");
  assert.equal(again.leaderboards().goldfish.classes.length, 2, "새벽 6시 전까지는 오늘 밤");
  clock.t = seoul("2026-11-22T06:00:00");
  assert.deepEqual(again.leaderboards(), {}, "밤이 바뀌면 새로 센다");
  again.save();
});

/** A cart on the real table, its clock in our hands. */
function cart(rules = {}) {
  const room = createRoom({ code: "goldfish", rules: { newsMs: 600000, mealNewsMs: 600000, ...rules } });
  let now = seoul("2026-11-21T21:00:00");
  const log = [];
  const feed = (input, wait = 0) => {
    now += wait;
    const events = reduce(room, input, now);
    log.push(...events);
    return events;
  };
  const join = (id, x, z, extra = {}) => feed({ type: "join", id, name: id, look, at: { x, z, yaw: 0 }, ...extra });
  const me = (id) => snapshot(room).guests.find((guest) => guest.id === id);
  const refusal = (events) => events.find((event) => event.kind === "refused")?.reason ?? null;
  return { room, feed, join, me, refusal, log, now: () => now };
}

test("금붕어 시작: 수조 앞 1 m 안에 서 있어야 하고, 시작하면 그 자리에 쪼그려 앉아 모두의 스냅숏에 보이며, 판이 끝나고 3초 뒤에 다음 판이다", () => {
  const { feed, join, me, refusal, room } = cart();
  assert.equal(defaultRules.goldfishRestMs, 3 * second);
  assert.deepEqual(places.goldfish[0], { x: use.at[0], z: use.at[2] });
  join("far", use.at[0] + 1.5, use.at[2]);
  assert.equal(refusal(feed({ type: "play", id: "far", kind: "goldfish" })), "far");
  join("near", use.at[0] + 0.6, use.at[2] + 0.3);
  const played = feed({ type: "play", id: "near", kind: "goldfish" }).find((event) => event.kind === "played");
  assert.equal(played.play, "goldfish");
  assert.equal(room.guests.get("near").playAt.goldfish, played.t + GOLDFISH.roundMs + GOLDFISH.slackMs, "판이 이어지는 동안은 다음 판이 열리지 않는다");
  assert.deepEqual([me("near").x, me("near").z, me("near").scoop], [use.at[0], use.at[2], true], "수조 앞 그 자리에 쪼그려 앉는다");
  assert.equal(room.guests.get("near").scoopAt, played.t, "방은 판이 시작한 때를 안다");
  assert.equal("scoopAt" in me("near"), false, "시작한 때는 스냅숏에 없다");
  assert.equal(refusal(feed({ type: "play", id: "near", kind: "goldfish" }, 10 * second)), "tooSoon");
  feed({ type: "move", id: "near", x: use.at[0] + 2, z: use.at[2], yaw: 0, moving: true });
  assert.equal(me("near").scoop, undefined, "걸어가면 일어선다");
  assert.equal(room.guests.get("near").scoopAt, 0);
  feed({ type: "move", id: "near", x: use.at[0], z: use.at[2], yaw: 0, moving: false });
  const soon = feed({ type: "play", id: "near", kind: "goldfish" }, defaultRules.goldfishRestMs - 1).find((event) => event.kind === "refused");
  assert.deepEqual([soon.reason, soon.wait], ["tooSoon", 1], "걸어가 끝난 판은 그때부터 3초를 쉰다");
  assert.equal(refusal(feed({ type: "play", id: "near", kind: "goldfish" }, 1)), null, "3초가 지나면 다시");
});

test("금붕어 시작: 줄에 선 손님, 벤치에 앉은 손님, 의자에 앉은 손님은 시작하지 못한다", () => {
  const { feed, join, refusal, room } = cart({ goldfishRestMs: 1000 });
  join("sit", 0, 1.9);
  feed({ type: "act", id: "sit", action: "sit", stool: 0 });
  assert.equal(room.guests.get("sit").stool, 0);
  assert.equal(refusal(feed({ type: "play", id: "sit", kind: "goldfish" })), "pose");
  join("queue", use.at[0], use.at[2]);
  room.guests.get("queue").linePlace = 0;
  room.waiting.push("queue");
  assert.equal(refusal(feed({ type: "play", id: "queue", kind: "goldfish" })), "queued");
});

test("금붕어 결과: 페이지가 보낸 결과는 받지 않는다. 방이 판정한 결과만 손님을 일으키고, 마릿수는 모두에게, 순위는 그 손님에게만 간다", () => {
  const { feed, join, me, refusal } = cart();
  join("me", use.at[0], use.at[2]);
  feed({ type: "play", id: "me", kind: "goldfish" });
  assert.equal(refusal(feed({ type: "play", id: "me", kind: "goldfish_done", pick: 9 })), "judge");
  assert.equal(me("me").scoop, true);
  const events = feed({ type: "play", id: "me", kind: "goldfish_done", judged: true, fish: 5, score: 9, caught: { red: 4, black: 0, gold: 1 }, rank: 2 }, 30 * second);
  const played = events.find((event) => event.kind === "played");
  const scooped = events.find((event) => event.kind === "scooped");
  assert.deepEqual([played.play, played.fish, played.score, played.only], ["goldfish_done", 5, 9, undefined]);
  assert.deepEqual([scooped.only, scooped.rank, scooped.caught.gold], ["me", 2, 1]);
  assert.equal(me("me").scoop, undefined, "결과가 들어오면 일어선다");
  const again = feed({ type: "play", id: "me", kind: "goldfish" }, defaultRules.goldfishRestMs - 1).find((event) => event.kind === "refused");
  assert.deepEqual([again.reason, again.wait], ["tooSoon", 1], "결과가 들어온 때부터 3초");
  feed({ type: "play", id: "me", kind: "goldfish" }, 1);
  const quiet = feed({ type: "play", id: "me", kind: "goldfish_done", judged: true });
  assert.deepEqual(quiet.filter((event) => event.kind !== "refused"), [], "받지 않은 결과는 아무에게도 들리지 않는다");
  assert.equal(me("me").scoop, undefined);
  const after = feed({ type: "play", id: "me", kind: "goldfish" }, defaultRules.goldfishRestMs - 1).find((event) => event.kind === "refused");
  assert.deepEqual([after.reason, after.wait], ["tooSoon", 1], "세지 않은 판도 끝난 때부터 3초");
  assert.equal(plays.goldfish_done.auto, undefined);
});

const quick = { cookMs: 60, serveMs: 20, biteMs: 20, greetMs: 20, choreMs: 20, newsMs: 600000, mealNewsMs: 600000, idleAskMs: 600000, doneAskMs: 600000 };
let serial = 0;

async function openServer(t, rules = {}) {
  const clock = { skew: 0 };
  clock.now = () => Date.now() + clock.skew;
  let rooms;
  const server = createServer((request, response) => {
    const path = request.url.split("?")[0];
    if (path === "/festival") return answerFestival(rooms, request, response, { path });
    response.writeHead(404).end();
  });
  rooms = attachRoom(server, { rules: { ...quick, ...rules }, graceMs: 0, joinBurst: 100, now: clock.now });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `127.0.0.1:${server.address().port}`;
  const sockets = [];
  t.after(() => {
    for (const ws of sockets) ws.terminate();
    rooms.shutdown();
    server.close();
  });
  function guest(room, hello = {}) {
    const ws = new WebSocket(`ws://${base}/room?room=${room}`);
    sockets.push(ws);
    const seen = { messages: [], state: null, welcome: null };
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw);
      seen.messages.push(msg);
      if (msg.type === "state" || msg.type === "welcome") seen.state = msg.state;
      if (msg.type === "welcome") seen.welcome = msg;
    });
    ws.on("open", () =>
      ws.send(JSON.stringify({ type: "hello", token: "goldfish-token-" + String(++serial).padStart(6, "0"), name: "손님", ...hello })),
    );
    seen.send = (msg) => ws.send(JSON.stringify(msg));
    seen.until = async (pick, what = "message") => {
      for (let n = 0; n < 400; n += 1) {
        const found = seen.messages.find(pick);
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw Error(what + " 이(가) 오지 않음");
    };
    seen.me = () => seen.state?.guests.find((one) => one.id === seen.welcome?.id);
    seen.ready = () => seen.until((msg) => msg.type === "welcome", "welcome");
    /** Walks to the tub and begins a round; resolves with the room's `played`. */
    seen.begin = async () => {
      const from = seen.messages.length;
      seen.send({ type: "move", x: use.at[0], z: use.at[2], yaw: use.yaw, moving: false });
      seen.send({ type: "play", kind: "goldfish" });
      return seen.until((msg, n) => n >= from && msg.type === "event" && ["played", "refused"].includes(msg.event.kind) && (msg.event.play === "goldfish"), "시작");
    };
    seen.after = (from, pick) => seen.until((msg) => seen.messages.indexOf(msg) >= from && pick(msg));
    return seen;
  }
  const http = (path) => fetch(`http://${base}${path}`);
  const client = (room, options = {}) => {
    const made = connectRoom({ url: `ws://${base}/room`, room, name: "하루", WebSocket, ...options });
    t.after(() => made.close());
    return made;
  };
  return { guest, http, clock, client };
}

const event = (kind, extra = () => true) => (msg) => msg.type === "event" && msg.event.kind === kind && extra(msg.event);

test("서버: 판정한 결과는 소속의 오늘 밤 기록이 되고, 모든 포장마차가 새 순위를 듣고, GET /festival에 나온다", async (t) => {
  const { guest, http } = await openServer(t);
  const player = guest("gold-a", { name: "하루", aff: { campus: "서울", cls: 3 } });
  const neighbour = guest("gold-a", { name: "옆 손님" });
  const elsewhere = guest("gold-b", { name: "다른 포장마차" });
  await Promise.all([player.ready(), neighbour.ready(), elsewhere.ready()]);
  assert.equal((await (await http("/festival")).json()).leaderboards.goldfish, undefined);

  const start = await player.begin();
  assert.equal(start.event.kind, "played");
  await neighbour.until(() => neighbour.state.guests.find((one) => one.id === player.welcome.id)?.scoop === true, "옆 손님이 쪼그린 모습을 봄");
  await new Promise((resolve) => setTimeout(resolve, 1600));
  const from = player.messages.length;
  player.send({ type: "goldfish", caught: { red: 1, gold: 1 }, ms: 1500 });
  const scooped = await player.after(from, event("scooped"));
  assert.deepEqual([scooped.event.fish, scooped.event.score, scooped.event.rank], [2, 11, 1]);
  const bubble = await neighbour.until(event("played", (e) => e.play === "goldfish_done"));
  assert.deepEqual([bubble.event.fish, bubble.event.score, bubble.event.rank, bubble.event.caught], [2, 11, undefined, undefined], "옆 손님은 마릿수와 점수만 듣는다");
  assert.equal(neighbour.messages.some(event("scooped")), false);
  const heard = await elsewhere.until((msg) => msg.type === "board");
  assert.equal(heard.game, "goldfish");
  assert.deepEqual(heard.standings.classes, [{ campus: "서울", cls: 3, best: 11, total: 11, plays: 1 }]);
  assert.ok(!JSON.stringify(heard).includes("하루") && !JSON.stringify(heard).includes("gold-a"), "이름과 방 코드는 건너가지 않는다");
  await player.until(() => player.me()?.scoop === undefined, "결과 뒤에 일어섬");

  const listed = await (await http("/festival")).json();
  assert.deepEqual(listed.leaderboards.goldfish.classes.map((row) => [row.campus, row.cls, row.best]), [["서울", 3, 11]]);
  assert.deepEqual(listed.leaderboards.goldfish.campuses, [{ campus: "서울", best: 11, total: 11, plays: 1 }]);

  const twice = player.messages.length;
  player.send({ type: "goldfish", caught: { red: 1 }, ms: 1500 });
  assert.equal((await player.after(twice, event("refused"))).event.reason, "noRound", "한 판에 결과는 한 번");
});

test("서버: 말이 안 되는 결과는 거절하고 손님을 일으키며 기록하지 않는다. 소속이 없는 손님은 놀되 순위에 오르지 않는다", async (t) => {
  const { guest, http } = await openServer(t);
  const cheat = guest("gold-c", { aff: { campus: "대전", cls: 9 } });
  const plain = guest("gold-c");
  await Promise.all([cheat.ready(), plain.ready()]);
  await cheat.begin();
  const from = cheat.messages.length;
  cheat.send({ type: "goldfish", caught: { red: 11, black: 2, gold: 1 }, ms: 4000 });
  const refused = await cheat.after(from, event("refused"));
  assert.deepEqual([refused.event.action, refused.event.reason], ["goldfish", "clock"]);
  await cheat.until(() => cheat.me()?.scoop === undefined, "거절 뒤에도 일어섬");
  assert.equal((await (await http("/festival")).json()).leaderboards.goldfish, undefined);

  await plain.begin();
  await new Promise((resolve) => setTimeout(resolve, 200));
  const mark = plain.messages.length;
  plain.send({ type: "goldfish", caught: { black: 1 }, ms: 100 });
  const scooped = await plain.after(mark, event("scooped"));
  assert.deepEqual([scooped.event.fish, scooped.event.rank], [1, null]);
  assert.equal((await (await http("/festival")).json()).leaderboards.goldfish, undefined, "소속이 없으면 순위에 없다");
});

test("서버: 한 판이 끝나면 3초 뒤에 다음 판이고, 그 한도는 주소가 아니라 손님마다 따로다", async (t) => {
  const { guest, clock } = await openServer(t);
  const a = guest("gold-d");
  const b = guest("gold-d");
  await Promise.all([a.ready(), b.ready()]);
  assert.equal((await a.begin()).event.kind, "played");
  assert.equal((await b.begin()).event.kind, "played", "같은 주소의 다른 손님은 바로 논다");
  const from = a.messages.length;
  a.send({ type: "goldfish", caught: {}, ms: 0 });
  await a.after(from, event("scooped"));
  const soon = await a.begin();
  assert.deepEqual([soon.event.kind, soon.event.reason], ["refused", "tooSoon"]);
  assert.ok(soon.event.wait > 0 && soon.event.wait <= defaultRules.goldfishRestMs, String(soon.event.wait));
  clock.skew += defaultRules.goldfishRestMs;
  assert.equal((await a.begin()).event.kind, "played", "3초 뒤에는 다시");
  clock.skew += GOLDFISH.roundMs + GOLDFISH.slackMs + 1;
  const late = a.messages.length;
  a.send({ type: "goldfish", caught: { red: 1 }, ms: 30 * second });
  assert.equal((await a.after(late, event("refused"))).event.reason, "late", "한 판이 끝나고 한참 뒤의 결과");
});

test("방 연결: goldfish로 결과를 보내고, 다른 포장마차의 순위를 board로 듣고, 혼자 있는 방에서는 결과를 거절한다", async (t) => {
  const { client } = await openServer(t);
  const a = client("gold-rc", { aff: { campus: "구미", cls: 4 } });
  const b = client("gold-rc-2");
  const boards = [];
  b.on("board", (message) => boards.push(message));
  for (const one of [a, b])
    await new Promise((resolve) => (one.status === "online" ? resolve() : one.on("status", (status) => status === "online" && resolve())));
  const answers = [];
  a.on("event", (event) => ["played", "scooped", "refused"].includes(event.kind) && answers.push(event));
  a.move({ x: use.at[0], z: use.at[2], yaw: use.yaw, moving: false });
  a.play("goldfish");
  for (let n = 0; n < 100 && !answers.some((event) => event.play === "goldfish"); n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  a.goldfish({ red: 1 }, 0);
  for (let n = 0; n < 100 && !boards.length; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(answers.map((event) => event.kind), ["played", "played", "scooped"]);
  assert.deepEqual([boards[0]?.game, boards[0]?.standings.classes[0]?.cls], ["goldfish", 4]);

  const alone = connectRoom({ name: "혼자", room: "solo", WebSocket: undefined });
  t.after(() => alone.close());
  const refused = [];
  alone.on("event", (event) => event.kind === "refused" && refused.push(event));
  await new Promise((resolve) => (alone.status === "offline" ? resolve() : alone.on("status", (status) => status === "offline" && resolve())));
  alone.goldfish({ red: 1 }, 1000);
  assert.deepEqual(refused.map(({ action, reason }) => [action, reason]), [["goldfish", "offline"]]);
});
