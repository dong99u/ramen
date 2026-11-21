import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { createAlley } from "../alley.js";
import { answerFestival, attachRoom } from "../room.js";
import {
  DAILY,
  FIELD,
  PRESETS,
  SHOW,
  chipLine,
  launchSpot,
  phaseOf,
  planOf,
  presetIds,
  readShows,
  showAround,
  takesLaunch,
  tallyRows,
  winnerLine,
} from "../shared/fireworks.js";
import { readClientMessage } from "../shared/protocol.js";
import { connectRoom } from "../src/net/room-client.js";
import { eventsFor } from "../src/analytics.js";
import { cameraMode, refusal } from "../src/present/tables.js";

const minute = 60000;
const day = 24 * 60 * minute;
const seoul = (text) => Date.parse(text + "+09:00");

test("일정: 서울 시각 12:40과 18:10에 4분씩, 10분 전부터 칩이 센다", () => {
  assert.deepEqual(DAILY.times, ["12:40", "18:10"]);
  assert.equal(DAILY.ms, 4 * minute);
  const morning = showAround(seoul("2026-11-21T09:00:00"));
  assert.deepEqual(morning, { start: seoul("2026-11-21T12:40:00"), end: seoul("2026-11-21T12:44:00") });
  assert.equal(phaseOf(seoul("2026-11-21T09:00:00"), morning), "far");
  assert.equal(chipLine(seoul("2026-11-21T09:00:00"), morning), null, "10분보다 이르면 칩이 없다");
  const early = seoul("2026-11-21T12:33:00");
  assert.equal(phaseOf(early, morning), "soon");
  assert.equal(chipLine(early, morning), "불꽃놀이 12:40 · 7분 전");
  assert.equal(chipLine(seoul("2026-11-21T12:39:30"), morning), "불꽃놀이 12:40 · 곧 시작");
  const during = seoul("2026-11-21T12:41:00");
  assert.deepEqual(showAround(during), morning, "하는 동안은 그 불꽃놀이");
  assert.equal(phaseOf(during, morning), "on");
  assert.equal(chipLine(during, morning), "불꽃놀이 · 3:00 남음");
  assert.deepEqual(showAround(seoul("2026-11-21T12:44:00")).start, seoul("2026-11-21T18:10:00"), "끝나면 다음 불꽃놀이");
  assert.deepEqual(showAround(seoul("2026-11-21T23:00:00")).start, seoul("2026-11-22T12:40:00"), "밤이 지나면 다음 날 점심");
});

test("일정: FESTIVAL_SHOWS로 몇 초 뒤의 짧은 불꽃놀이를 잡고, 틀린 값은 매일의 일정으로 돌아간다", () => {
  const now = Date.now();
  const soon = readShows({ at: [now + 8000], ms: 20000 });
  assert.deepEqual(soon.times, [], "at만 주면 그 불꽃놀이뿐이다");
  assert.deepEqual(showAround(now, soon), { start: now + 8000, end: now + 28000 });
  assert.equal(showAround(now + 30000, soon), null, "다음은 없다");
  assert.deepEqual(readShows({ times: ["21:30", "25:00", "nope"] }).times, ["21:30"]);
  for (const bad of [null, "12:40", { ms: 10 }, { at: "soon" }]) {
    const read = readShows(bad);
    assert.deepEqual([read.times, read.ms], [["12:40", "18:10"], SHOW.ms], JSON.stringify(bad));
  }
  const show = { start: now, end: now + 20000 };
  assert.equal(takesLaunch(now + 1000, show), true);
  assert.equal(takesLaunch(now + 20000 - SHOW.riseMs + 1, show), false, "쏜 불꽃이 끝나기 전에 터질 때까지만 받는다");
  assert.equal(takesLaunch(now - 1, show), false);
});

test("불꽃 계획: 같은 불꽃놀이는 어느 페이지에서나 같은 불꽃이고, 쇼 안에서 터지며 마지막이 가장 빽빽하다", () => {
  const show = showAround(seoul("2026-11-21T18:00:00"));
  const plan = planOf(show);
  assert.deepEqual(planOf({ ...show }), plan, "다시 세어도 같다");
  assert.notDeepEqual(planOf(showAround(seoul("2026-11-21T12:00:00"))), plan, "다른 불꽃놀이는 다르다");
  assert.ok(plan.length >= 120 && plan.length <= 260, `4분에 ${plan.length}발`);
  const ms = show.end - show.start;
  for (const burst of plan) {
    assert.ok(burst.t >= SHOW.riseMs && burst.t <= ms - 3000, "로켓이 쇼 안에서 떠서 끝나기 3초 전까지 터진다");
    assert.ok(presetIds.includes(burst.preset));
    const f = FIELD.show;
    assert.ok(burst.x >= f.x[0] && burst.x <= f.x[1] && burst.y >= f.y[0] && burst.y <= f.y[1] && burst.z >= f.z[0] && burst.z <= f.z[1]);
  }
  assert.deepEqual(plan.map((burst) => burst.t), [...plan.map((burst) => burst.t)].sort((a, b) => a - b));
  const count = (from, to) => plan.filter((burst) => burst.t >= from && burst.t < to).length;
  assert.ok(count(ms - 23000, ms - 3000) > 2 * count(ms / 2 - 10000, ms / 2 + 10000), "마지막 20초가 가운데 20초보다 두 배 넘게 빽빽하다");
  const short = planOf({ start: show.start, end: show.start + 20000 });
  assert.ok(short.length >= 8, `테스트용 20초 불꽃놀이에도 ${short.length}발`);
  assert.deepEqual(launchSpot(show, 3), launchSpot(show, 3), "손님 불꽃의 자리도 어디서나 같다");
  assert.notDeepEqual(launchSpot(show, 3), launchSpot(show, 4));
});

test("집계: 소속별로 많이 쏜 순서, 1등은 공동까지 말하고 소속 없는 불꽃은 세지 않는다", () => {
  assert.deepEqual(tallyRows({ "대전 2반": 3, "서울 3반": 7, "광주 1반": 3 }), [
    { tag: "서울 3반", n: 7 },
    { tag: "광주 1반", n: 3 },
    { tag: "대전 2반", n: 3 },
  ]);
  assert.equal(tallyRows(Object.fromEntries(Array.from({ length: 9 }, (_, n) => ["서울 " + (n + 1) + "반", 1]))).length, SHOW.top);
  assert.equal(winnerLine([{ tag: "서울 3반", n: 7 }, { tag: "광주 1반", n: 3 }]), "이번 불꽃 1등: 서울 3반 (7발)");
  assert.equal(winnerLine([{ tag: "광주 1반", n: 3 }, { tag: "대전 2반", n: 3 }]), "이번 불꽃 1등: 광주 1반, 대전 2반 (3발)");
  assert.equal(winnerLine([]), null);
});

test("프로토콜: 불꽃은 여섯 가지 가운데 하나만 보낼 수 있다", () => {
  assert.equal(PRESETS.length, 6);
  for (const id of presetIds) assert.deepEqual(readClientMessage({ type: "firework", preset: id }).msg, { type: "firework", preset: id });
  for (const bad of [undefined, "nuke", 3, { id: "kiku" }]) assert.equal(readClientMessage({ type: "firework", preset: bad }).code, "preset");
});

test("골목 기록: 손님은 한 불꽃놀이에 한 발, 소속별로 세고, 서울 하루 동안 저장했다 다음 날 비운다", () => {
  const clock = { t: seoul("2026-11-21T12:41:00") };
  const dir = mkdtempSync(join(tmpdir(), "fireworks-"));
  const file = join(dir, "alley.json");
  try {
    const alley = createAlley({ now: () => clock.t, file, saveMs: 1 });
    const show = seoul("2026-11-21T12:40:00");
    assert.deepEqual(alley.launch({ show, tag: "서울 3반", launcher: "token-a" }), { n: 1, rows: [{ tag: "서울 3반", n: 1 }] });
    assert.deepEqual(alley.launch({ show, tag: "서울 3반", launcher: "token-a" }), { reason: "again" }, "같은 손님은 한 번");
    assert.equal(alley.launch({ show, tag: "서울 3반", launcher: "token-b" }).n, 2, "같은 반의 다른 손님은 따로");
    assert.equal(alley.launch({ show, tag: null, launcher: "token-c" }).n, 3, "소속 없는 손님도 쏜다");
    const evening = seoul("2026-11-21T18:10:00");
    assert.deepEqual(alley.launch({ show: evening, tag: "대전 1반", launcher: "token-a" }).rows, [{ tag: "대전 1반", n: 1 }], "다음 불꽃놀이에는 다시 쏜다");
    assert.deepEqual(alley.fireworks(), {
      date: "2026-11-21",
      shows: [
        { start: show, at: "12:40", launches: 3, rows: [{ tag: "서울 3반", n: 2 }] },
        { start: evening, at: "18:10", launches: 1, rows: [{ tag: "대전 1반", n: 1 }] },
      ],
    });
    alley.save();
    const again = createAlley({ now: () => clock.t, file });
    assert.deepEqual(again.fireworks(), alley.fireworks(), "서버가 다시 떠도 오늘의 집계는 남는다");
    assert.equal(again.launch({ show, tag: "서울 3반", launcher: "token-z" }).rows[0].n, 3);
    clock.t += day;
    assert.deepEqual(again.fireworks(), { date: "2026-11-22", shows: [] }, "다음 날에는 비운다");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("화면: 거절은 까닭대로 말하고, 쏜 불꽃은 프리셋만 센다. 하늘 보기는 서서도 앉아서도 하늘이고 한입 먹는 동안은 그릇이다", () => {
  const refused = (reason) => refusal({ kind: "refused", action: "firework", reason });
  assert.match(refused("again"), /이미 한 발/);
  assert.match(refused("noShow"), /하는 동안에만/);
  assert.match(refused("offline"), /혼자 있는 방/);
  assert.equal(refused("mystery"), null);
  const launched = { kind: "launched", id: "me", preset: "heart", tagged: true, action: "firework" };
  assert.deepEqual(eventsFor(launched, "me", { guests: 1 }), [["firework_launched", { preset: "heart", tagged: true }]]);
  assert.deepEqual(eventsFor(launched, "someone-else", { guests: 1 }), [], "다른 손님의 불꽃은 보내지 않는다");
  const seated = { stool: 2, visit: { phase: "served" } };
  const standing = { stool: null, visit: { phase: "street" } };
  assert.equal(cameraMode({ started: true, me: seated, glance: null, sky: true }), "sky");
  assert.equal(cameraMode({ started: true, me: seated, glance: null, eating: true, sky: true }), "bowl", "한입 먹는 동안은 그릇");
  assert.equal(cameraMode({ started: true, me: seated, glance: "left", sky: true }), "glance");
  assert.equal(cameraMode({ started: true, me: standing, glance: null, sky: true }), "sky");
  assert.equal(cameraMode({ started: true, me: standing, glance: null, sky: false }), "follow");
});

let serial = 0;
async function openServer(t, shows) {
  let rooms;
  const server = createServer((request, response) => {
    const path = request.url.split("?")[0];
    if (path === "/festival") return answerFestival(rooms, request, response, { path });
    response.writeHead(404).end();
  });
  rooms = attachRoom(server, { graceMs: 5000, joinBurst: 100, shows });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `127.0.0.1:${server.address().port}`;
  const sockets = [];
  t.after(() => {
    for (const ws of sockets) ws.terminate();
    rooms.shutdown();
    server.close();
  });
  function guest(room, hello = {}, token = "fireworks-token-" + String(++serial).padStart(6, "0")) {
    const ws = new WebSocket(`ws://${base}/room?room=${room}`);
    sockets.push(ws);
    const seen = { messages: [], token, ws };
    ws.on("message", (raw) => seen.messages.push(JSON.parse(raw)));
    ws.on("open", () => ws.send(JSON.stringify({ type: "hello", token, name: "손님", ...hello })));
    seen.send = (msg) => ws.send(JSON.stringify(msg));
    seen.until = async (pick, what = "message") => {
      for (let n = 0; n < 300; n += 1) {
        const found = seen.messages.find(pick);
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw Error(what + " 이(가) 오지 않음");
    };
    return seen;
  }
  return { guest, base, http: (path) => fetch(`http://${base}${path}`).then((answer) => answer.json()) };
}

const event = (kind, action = "firework") => (msg) => msg.type === "event" && msg.event.kind === kind && msg.event.action === action;

test("서버: 불꽃놀이 중에만, 손님마다 한 발을 받고, 소속만 실어 모든 포장마차에 알리며 GET /festival에 센다", async (t) => {
  const start = Date.now() - 1000;
  const { guest, http } = await openServer(t, { at: [start], ms: 60000 });
  const launcher = guest("fw-a", { name: "밤비", aff: { campus: "서울", cls: 3 } });
  const watcher = guest("fw-b", { name: "다른 손님" });
  const plain = guest("fw-b", { name: "소속 없음" });
  for (const one of [launcher, watcher, plain]) await one.until((msg) => msg.type === "welcome");

  launcher.send({ type: "firework", preset: "heart" });
  const launched = await launcher.until(event("launched"));
  assert.deepEqual([launched.event.preset, launched.event.tagged], ["heart", true]);
  const heard = await watcher.until((msg) => msg.type === "firework");
  assert.deepEqual(heard.launch, { show: start, n: 1, preset: "heart", tag: "서울 3반", at: heard.launch.at });
  assert.deepEqual(heard.rows, [{ tag: "서울 3반", n: 1 }]);
  const text = JSON.stringify(heard);
  assert.ok(!text.includes("밤비") && !text.includes("fw-a"), "이름과 방 코드는 건너가지 않는다");
  assert.ok(Math.abs(heard.launch.at - Date.now()) < 2000, "터지는 시각은 서버 시계");

  launcher.send({ type: "firework", preset: "kiku" });
  assert.equal((await launcher.until(event("refused"))).event.reason, "again", "한 불꽃놀이에 한 발");

  // Everyone here comes from one address, as a campus does: each guest still has a launch of their own.
  plain.send({ type: "firework", preset: "ring" });
  const second = await watcher.until((msg) => msg.type === "firework" && msg.launch.n === 2);
  assert.deepEqual([second.launch.tag, second.rows], [null, [{ tag: "서울 3반", n: 1 }]], "소속 없는 불꽃은 세지 않는다");

  // Coming back on the same token does not give a second launch.
  launcher.ws.terminate();
  const back = guest("fw-a", { name: "밤비", aff: { campus: "서울", cls: 3 } }, launcher.token);
  await back.until((msg) => msg.type === "welcome");
  back.send({ type: "firework", preset: "kiku" });
  assert.equal((await back.until(event("refused"))).event.reason, "again", "다시 붙어도 같은 손님");

  const board = (await http("/festival")).leaderboards.fireworks;
  assert.deepEqual(board.show, { start, end: start + 60000 });
  assert.deepEqual(board.shows.map(({ start: at, launches, rows }) => [at, launches, rows]), [[start, 2, [{ tag: "서울 3반", n: 1 }]]]);
});

test("서버: 불꽃놀이가 아닐 때와 끝나기 직전에는 받지 않는다", async (t) => {
  const later = await openServer(t, { at: [Date.now() + 10 * minute], ms: 60000 });
  const early = later.guest("fw-c");
  await early.until((msg) => msg.type === "welcome");
  early.send({ type: "firework", preset: "kiku" });
  assert.equal((await early.until(event("refused"))).event.reason, "noShow");
  assert.equal((await later.http("/festival")).leaderboards.fireworks.show.start > Date.now(), true, "다음 불꽃놀이를 알려 준다");

  const ending = await openServer(t, { at: [Date.now() - 59000], ms: 60000 });
  const late = ending.guest("fw-d");
  await late.until((msg) => msg.type === "welcome");
  late.send({ type: "firework", preset: "kiku" });
  assert.equal((await late.until(event("refused"))).event.reason, "noShow", "끝나기 전에 터지지 못할 불꽃");
});

test("방 연결: firework로 보내고 firework로 듣고, 혼자 있는 방에서는 거절한다", async (t) => {
  const { base } = await openServer(t, { at: [Date.now() - 1000], ms: 60000 });
  const a = connectRoom({ url: `ws://${base}/room`, room: "fw-rc", name: "하루", WebSocket, aff: { campus: "구미", cls: 1 } });
  t.after(() => a.close());
  await new Promise((resolve) => (a.status === "online" ? resolve() : a.on("status", (status) => status === "online" && resolve())));
  const heard = [];
  a.on("firework", (message) => heard.push(message));
  a.firework("hoshi");
  for (let n = 0; n < 100 && !heard.length; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual([heard[0]?.launch.preset, heard[0]?.launch.tag, heard[0]?.rows], ["hoshi", "구미 1반", [{ tag: "구미 1반", n: 1 }]]);

  const alone = connectRoom({ name: "혼자", room: "solo", WebSocket: undefined });
  t.after(() => alone.close());
  const refused = [];
  alone.on("event", (event) => event.kind === "refused" && refused.push(event));
  await new Promise((resolve) => (alone.status === "offline" ? resolve() : alone.on("status", (status) => status === "offline" && resolve())));
  alone.firework("kiku");
  assert.deepEqual(refused.map(({ action, reason }) => [action, reason]), [["firework", "offline"]]);
});
