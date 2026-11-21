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
import { dishIds } from "../shared/dishes.js";
import {
  CAMPUSES,
  FORTUNES,
  NOTE,
  affiliationLabel,
  cleanNote,
  fortuneFor,
  kstDate,
  kstDay,
  readAffiliation,
} from "../shared/festival.js";
import { readClientMessage } from "../shared/protocol.js";
import { connectRoom } from "../src/net/room-client.js";
import { stoolSpots } from "../shared/room-core.js";

const minute = 60000;
const day = 24 * 60 * minute;
const seoul = (text) => Date.parse(text + "+09:00");

function clockAt(text) {
  const clock = { t: seoul(text) };
  clock.now = () => clock.t;
  clock.add = (ms) => {
    clock.t += ms;
  };
  return clock;
}

const review = (writer, extra = {}) => ({
  board: "review",
  text: "너무 맛있어서 세 그릇 먹었어요",
  name: "밤비",
  tag: "서울 3반",
  bowls: 3,
  dish: "miso",
  writer,
  ...extra,
});

test("소속: 캠퍼스 다섯과 1반부터 30반까지만 소속이고, 그 밖은 소속 없음이다", () => {
  assert.deepEqual(CAMPUSES, ["서울", "대전", "광주", "구미", "부울경"]);
  assert.deepEqual(readAffiliation({ campus: "서울", cls: 3 }), { campus: "서울", cls: 3 });
  assert.deepEqual(readAffiliation({ campus: "부울경", cls: 30, extra: 1 }), { campus: "부울경", cls: 30 });
  for (const bad of [null, undefined, "서울 3반", { campus: "부산", cls: 1 }, { campus: "서울", cls: 0 }, { campus: "서울", cls: 31 }, { campus: "서울", cls: 2.5 }, { campus: "서울", cls: "3" }])
    assert.equal(readAffiliation(bad), null, JSON.stringify(bad));
  assert.equal(affiliationLabel({ campus: "대전", cls: 12 }), "대전 12반");
  assert.equal(affiliationLabel(null), null);
});

test("소속: 서버는 hello의 소속을 확인해 맞는 것만 받고, 틀린 소속 때문에 들어오지 못하는 일은 없다", () => {
  const hello = (aff) => readClientMessage({ type: "hello", token: "festival-token-000001", name: "밤비", aff });
  assert.deepEqual(hello({ campus: "구미", cls: 7 }).msg.aff, { campus: "구미", cls: 7 });
  for (const bad of [{ campus: "구미", cls: 99 }, "구미 7반", { campus: "<b>", cls: 1 }]) {
    const parsed = hello(bad);
    assert.equal(parsed.ok, true);
    assert.equal("aff" in parsed.msg, false, JSON.stringify(bad));
  }
});

test("오미쿠지: 같은 브라우저는 같은 날 언제 뽑아도 같은 운세이고, 메뉴와 자리는 진짜 메뉴와 의자다", () => {
  const today = kstDay(seoul("2026-11-21T00:00:00"));
  assert.equal(kstDay(seoul("2026-11-21T23:59:59")), today, "서울 날짜로 하루");
  assert.equal(kstDay(seoul("2026-11-22T00:00:00")), today + 1, "자정에 넘어간다");
  assert.equal(kstDate(today), "2026-11-21");
  const first = fortuneFor("visitor-a", today);
  assert.deepEqual(fortuneFor("visitor-a", today), first, "다시 뽑아도 같은 카드");
  assert.ok(FORTUNES.some((row) => row.grade === first.grade && row.lines.includes(first.line)));
  const grades = new Set();
  const days = new Set();
  for (let n = 0; n < 400; n += 1) {
    const card = fortuneFor("visitor-" + n, today);
    grades.add(card.grade);
    assert.ok(dishIds.includes(card.dish), card.dish);
    assert.ok(Number.isInteger(card.stool) && card.stool >= 1 && card.stool <= stoolSpots.length);
    days.add(JSON.stringify(fortuneFor("visitor-a", today + n)));
  }
  assert.deepEqual([...grades].sort(), FORTUNES.map((row) => row.grade).sort(), "여섯 등급이 다 나온다");
  assert.ok(days.size > 100, "날이 바뀌면 운세도 바뀐다");
});

test("쪽지 글: 말과 같은 규칙으로 다듬고 가리며 40자에서 자른다", () => {
  assert.equal(cleanNote("  너무   맛있어요 \u200b "), "너무 맛있어요");
  assert.equal(cleanNote("씨발 맛있다"), "** 맛있다");
  assert.equal([...cleanNote("가".repeat(80))].length, NOTE.length);
  assert.equal(cleanNote("   "), "");
  assert.equal(cleanNote(42), "");
  const parsed = readClientMessage({ type: "note", board: "ema", text: "합격하게 해 주세요", tint: 2 });
  assert.deepEqual(parsed.msg, { type: "note", board: "ema", text: "합격하게 해 주세요", tint: 2 });
  assert.equal(readClientMessage({ type: "note", board: "wall", text: "x" }).code, "board");
  assert.equal(readClientMessage({ type: "note", board: "ema", text: "  " }).code, "empty");
  assert.equal(readClientMessage({ type: "note", board: "ema", text: "x", tint: 9 }).code, "tint");
});

test("쪽지 보관: 판마다 새 쪽지 80장까지, 21일이 지나면 내려간다", () => {
  const clock = clockAt("2026-11-01T21:00:00");
  const alley = createAlley({ now: clock.now });
  for (let n = 0; n < NOTE.keep + 5; n += 1) {
    assert.ok(alley.write({ board: "ema", text: "소원 " + n, name: "손님", writer: "w" + n }).note);
    clock.add(1000);
  }
  const { ema, review: none } = alley.boards();
  assert.equal(ema.length, NOTE.keep);
  assert.equal(ema[0].text, "소원 84", "새 쪽지가 먼저");
  assert.equal(ema.at(-1).text, "소원 5", "오래된 쪽지부터 내려간다");
  assert.deepEqual(none, []);
  clock.add(20 * day);
  assert.equal(alley.boards().ema.length, NOTE.keep);
  clock.add(day);
  assert.equal(alley.boards().ema.length, 0, "21일이 지나면 판에서 내려간다");
});

test("쪽지 한도: 한 손님은 판마다 3분에 한 장, 하룻밤에 여섯 장까지 쓴다", () => {
  const clock = clockAt("2026-11-20T21:00:00");
  const alley = createAlley({ now: clock.now });
  assert.ok(alley.write(review("me")).note);
  const again = alley.write(review("me"));
  assert.equal(again.reason, "tooSoon");
  assert.equal(again.wait, NOTE.gapMs);
  assert.ok(alley.write({ board: "ema", text: "소원", name: "밤비", writer: "me" }).note, "다른 판은 따로 센다");
  assert.ok(alley.write(review("you")).note, "다른 손님은 따로 센다");
  for (let n = 0; n < 4; n += 1) {
    clock.add(NOTE.gapMs);
    assert.ok(alley.write(review("me")).note, "3분 뒤에는 다시 쓴다");
  }
  clock.add(NOTE.gapMs);
  assert.equal(alley.write(review("me")).reason, "tooMany", "여섯 장이 한밤의 끝");
  clock.t = seoul("2026-11-21T06:00:00");
  assert.ok(alley.write(review("me")).note, "밤이 바뀌면 다시 쓴다");
});

test("후기: 서버가 센 그릇이 없으면 후기를 받지 않고, 받은 후기에는 그릇 수와 메뉴가 붙는다", () => {
  const alley = createAlley({ now: clockAt("2026-11-20T21:00:00").now });
  assert.equal(alley.write(review("me", { bowls: 0, dish: null })).reason, "noBowl");
  assert.equal(alley.write(review("me", { bowls: 1, dish: null })).reason, "noBowl");
  const { note } = alley.write(review("me", { bowls: 2, dish: "tantan", tint: 4 }));
  assert.deepEqual(
    { board: note.board, bowls: note.bowls, dish: note.dish, tag: note.tag, name: note.name, tint: note.tint },
    { board: "review", bowls: 2, dish: "tantan", tag: "서울 3반", name: "밤비", tint: 4 },
  );
  const wish = alley.write({ board: "ema", text: "소원", name: "밤비", bowls: 3, dish: "miso", writer: "me" }).note;
  assert.equal("bowls" in wish || "dish" in wish, false, "소원에는 그릇이 붙지 않는다");
});

test("사장님의 전언: 하루 안에 남은 짧은 후기를 옮기고, 오래되거나 긴 후기는 옮기지 않는다", () => {
  const clock = clockAt("2026-11-20T21:00:00");
  const alley = createAlley({ now: clock.now });
  assert.equal(alley.quote(), null);
  alley.write(review("a"));
  alley.write(review("b", { text: "가".repeat(30) }));
  assert.deepEqual(alley.quote(), { text: "너무 맛있어서 세 그릇 먹었어요", bowls: 3 }, "긴 후기는 건너뛴다");
  clock.add(day + 1);
  assert.equal(alley.quote(), null, "하루가 지나면 옮기지 않는다");
});

test("쪽지 저장: alley.json에 함께 적어 다시 뜬 서버가 이어받고, 지운 쪽지는 돌아오지 않는다", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "ramen-festival-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "alley.json");
  const clock = clockAt("2026-11-20T21:00:00");
  const first = createAlley({ now: clock.now, file });
  const kept = first.write(review("writer-token-xyz")).note;
  const gone = first.write({ board: "ema", text: "지울 소원", name: "밤비", writer: "writer-token-xyz" }).note;
  assert.equal(first.unnote(gone.id), true);
  assert.equal(first.unnote(gone.id), false);
  first.save();
  const saved = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(saved.notes.review[0].text, kept.text);
  assert.ok(!readFileSync(file, "utf8").includes("writer-token-xyz"), "쓴 손님의 토큰은 남기지 않는다");
  const second = createAlley({ now: clock.now, file });
  assert.deepEqual(second.boards(), { review: [kept], ema: [] });
});

const quick = { cookMs: 60, serveMs: 20, biteMs: 20, greetMs: 20, choreMs: 20, newsMs: 600000, mealNewsMs: 600000, idleAskMs: 600000, doneAskMs: 600000 };
let serial = 0;

async function openServer(t, { adminToken = null } = {}) {
  let rooms;
  const server = createServer((request, response) => {
    const path = request.url.split("?")[0];
    if (path === "/festival" || path.startsWith("/festival/"))
      return answerFestival(rooms, request, response, { path, adminToken });
    response.writeHead(404).end();
  });
  rooms = attachRoom(server, { rules: quick, graceMs: 0, joinBurst: 100 });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `127.0.0.1:${server.address().port}`;
  const sockets = [];
  t.after(() => {
    for (const ws of sockets) ws.terminate();
    rooms.shutdown();
    server.close();
  });
  const client = (room, options = {}) => {
    const made = connectRoom({ url: `ws://${base}/room`, room, name: "하루", WebSocket, ...options });
    t.after(() => made.close());
    return made;
  };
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
      ws.send(JSON.stringify({ type: "hello", token: "festival-token-" + String(++serial).padStart(6, "0"), name: "손님", ...hello })),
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
    return seen;
  }
  const http = (path, init) => fetch(`http://${base}${path}`, init);
  return { guest, http, client };
}

/** Sits on stool `stool`, orders the first dish and eats it to the bottom. */
async function eatBowl(guest, stool) {
  guest.send({ type: "move", x: stoolSpots[stool].x, z: 1.9, yaw: Math.PI, moving: false });
  guest.send({ type: "act", action: "sit", stool });
  await guest.until(() => guest.me()?.visit.phase === "menu", "앉기");
  guest.send({ type: "act", action: "order" });
  await guest.until(() => guest.me()?.visit.phase === "served", "라멘");
  for (let n = 0; n < 5; n += 1) {
    guest.send({ type: "act", action: "eat" });
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  await guest.until(() => guest.me()?.visit.phase === "finished", "다 먹기");
}

const event = (kind) => (msg) => msg.type === "event" && msg.event.kind === kind;

test("서버: 다 비운 그릇이 있어야 후기를 받고, 후기는 서버가 센 그릇 수와 소속을 달고 모든 포장마차에 간다", async (t) => {
  const { guest, http } = await openServer(t);
  const writer = guest("fest-a", { name: "밤비", aff: { campus: "광주", cls: 2 } });
  const reader = guest("fest-b", { name: "다른 손님" });
  await writer.until((msg) => msg.type === "welcome");
  await reader.until((msg) => msg.type === "welcome");
  assert.deepEqual(writer.me().aff, { campus: "광주", cls: 2 }, "같은 포장마차의 모두가 소속을 본다");

  writer.send({ type: "note", board: "review", text: "너무 맛있어서 세 그릇 먹었어요" });
  const early = await writer.until(event("refused"));
  assert.deepEqual([early.event.action, early.event.reason], ["note", "noBowl"]);

  await eatBowl(writer, 2);
  assert.equal(writer.me().bowls, 1, "스냅숏이 비운 그릇을 센다");
  writer.send({ type: "note", board: "review", text: "  너무 맛있어서 세 그릇 먹었어요  ", tint: 3, bowls: 9, name: "가짜" });
  const noted = await writer.until(event("noted"));
  assert.equal(noted.event.bowls, 1);
  const heard = await reader.until((msg) => msg.type === "note");
  assert.deepEqual(
    { text: heard.note.text, bowls: heard.note.bowls, dish: heard.note.dish, name: heard.note.name, tag: heard.note.tag, tint: heard.note.tint },
    { text: "너무 맛있어서 세 그릇 먹었어요", bowls: 1, dish: dishIds[0], name: "밤비", tag: "광주 2반", tint: 3 },
    "다른 포장마차의 손님에게도 바로 간다. 이름과 그릇은 서버가 아는 대로",
  );
  assert.ok(!JSON.stringify(heard).includes("fest-a"), "방 코드는 건너가지 않는다");

  const answer = await http("/festival");
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("access-control-allow-origin"), "*");
  const { boards, leaderboards } = await answer.json();
  assert.deepEqual(boards.review.map((note) => note.id), [heard.note.id]);
  assert.deepEqual(boards.ema, []);
  assert.deepEqual(Object.keys(leaderboards), ["fireworks"]);

  writer.send({ type: "note", board: "review", text: "한 장 더" });
  const soon = await writer.until((msg) => event("refused")(msg) && msg.event.reason === "tooSoon");
  assert.ok(soon.event.wait > 0 && soon.event.wait <= NOTE.gapMs);
  writer.send({ type: "note", board: "ema", text: "합격하게 해 주세요" });
  const wish = await reader.until((msg) => msg.type === "note" && msg.note.board === "ema");
  assert.equal(wish.note.text, "합격하게 해 주세요");
});

test("방 연결: 소속을 hello에 싣고, 쪽지를 보내면 모든 손님에게 note로 오며, 혼자 있는 방에서는 쪽지를 거절한다", async (t) => {
  const { client } = await openServer(t);
  const a = client("fest-rc", { aff: { campus: "구미", cls: 1 } });
  const b = client("fest-rc-2");
  const notes = [];
  b.on("note", (note) => notes.push(note));
  for (const one of [a, b])
    await new Promise((resolve) => (one.status === "online" ? resolve() : one.on("status", (status) => status === "online" && resolve())));
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(a.state.guests.find((guest) => guest.id === a.id).aff, { campus: "구미", cls: 1 });
  const answers = [];
  a.on("event", (event) => ["noted", "refused"].includes(event.kind) && answers.push(event));
  a.note("ema", "합격 기원", 1);
  for (let n = 0; n < 100 && !notes.length; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual([notes[0]?.text, notes[0]?.tag, answers[0]?.kind], ["합격 기원", "구미 1반", "noted"]);

  const alone = connectRoom({ name: "혼자", room: "solo", WebSocket: undefined });
  t.after(() => alone.close());
  const refused = [];
  alone.on("event", (event) => event.kind === "refused" && refused.push(event));
  await new Promise((resolve) => (alone.status === "offline" ? resolve() : alone.on("status", (status) => status === "offline" && resolve())));
  alone.note("review", "혼자 먹어도 맛있다");
  assert.deepEqual(refused.map(({ action, reason }) => [action, reason]), [["note", "offline"]]);
});

test("서버: ADMIN_TOKEN이 있을 때만 그 토큰으로 쪽지를 지우고, 모든 손님의 판에서도 내려간다", async (t) => {
  const closed = await openServer(t);
  assert.equal((await closed.http("/festival/notes/abcdefgh", { method: "DELETE" })).status, 404, "토큰이 없는 서버는 지우는 길이 없다");

  const { guest, http } = await openServer(t, { adminToken: "owner-secret-1234" });
  const writer = guest("fest-c");
  await writer.until((msg) => msg.type === "welcome");
  writer.send({ type: "note", board: "ema", text: "지울 소원" });
  const { note } = await writer.until((msg) => msg.type === "note");
  const remove = (token) =>
    http("/festival/notes/" + note.id, { method: "DELETE", headers: token ? { Authorization: "Bearer " + token } : {} });
  assert.equal((await remove(null)).status, 403);
  assert.equal((await remove("owner-secret-123")).status, 403);
  assert.equal((await remove("owner-secret-1234")).status, 200);
  assert.equal((await writer.until((msg) => msg.type === "unnote")).id, note.id);
  assert.equal((await remove("owner-secret-1234")).status, 404, "없는 쪽지");
  assert.deepEqual((await (await http("/festival")).json()).boards.ema, []);
});
