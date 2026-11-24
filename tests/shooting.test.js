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
import { places, plays } from "../shared/play.js";
import { readClientMessage, toServer } from "../shared/protocol.js";
import { clampToWalk, createRoom, defaultRules, reduce, snapshot, walkable } from "../shared/room-core.js";
import { CORK, PRIZES, PRIZE_KINDS, SHOOTING, clearedOf, corkPick, hitsOf, judge, prizeById, readCorkPick, readShots, scoreOf } from "../shared/shooting.js";
import { connectRoom } from "../src/net/room-client.js";
import { CORK_FLIGHT, corkAt, flightSeconds, topples } from "../src/festival/shooting-sim.js";
import { clampToStreet } from "../src/world/colliders.js";

import { eventsFor } from "../src/analytics.js";

const second = 1000;
const seoul = (text) => Date.parse(text + "+09:00");
const stall = contract.world.festival.shooting;
const use = stall.use;
const look = { body: "a", scarf: "#c0563f" };

test("사격 경품: 세 단 선반에 열두 개, 종류마다 점수가 있고 작거나 땅딸막할수록 점수가 크다", () => {
  assert.equal(PRIZES.length, 12);
  assert.deepEqual(
    Object.fromEntries(Object.entries(PRIZE_KINDS).map(([kind, row]) => [kind, row.points])),
    { box: 1, ramune: 2, kokeshi: 3, daruma: 4, neko: 5, gold: 10 },
  );
  assert.deepEqual(new Set(PRIZES.map((prize) => prize.shelf)), new Set([0, 1, 2]));
  for (const prize of PRIZES) {
    assert.ok(PRIZE_KINDS[prize.kind], prize.id + ": 아는 종류");
    assert.equal(prizeById[prize.id], prize);
    assert.equal(prize.node, prize.id, "모델의 노드 이름이 곧 경품의 이름");
    assert.equal(prize.at[1], stall.shelves[prize.shelf].y, prize.id + ": 선반 위에 선다");
    assert.ok(contract.nodes.festival.required.includes(prize.node), prize.id + ": 계약이 모델에 요구한다");
  }
  assert.equal(PRIZES.filter((prize) => prize.kind === "gold").length, 1, "황금 다루마는 하나");
  assert.equal(SHOOTING.corks, 6);
});

test("코르크 하나의 pick: 떨어뜨린 경품, 맞고 버틴 경품, 빗나간 칸을 64 안에 담고 그대로 읽는다", () => {
  assert.equal(CORK.picks, 64);
  assert.ok(plays.cork.picks === CORK.picks);
  const seen = new Set();
  for (const prize of PRIZES)
    for (const fell of [true, false]) {
      const pick = corkPick({ prize: prize.id, fell });
      assert.deepEqual(readCorkPick(pick), { prize: prize.id, fell, cell: null });
      seen.add(pick);
    }
  for (let cell = 0; cell < CORK.missCols * CORK.missRows; cell += 1) {
    const pick = corkPick({ cell });
    assert.deepEqual(readCorkPick(pick), { prize: null, fell: false, cell });
    seen.add(pick);
  }
  assert.ok([...seen].every((pick) => pick >= 0 && pick < CORK.picks), "모두 방이 받는 범위");
  assert.equal(seen.size, PRIZES.length * 2 + CORK.missCols * CORK.missRows, "겹치지 않는다");
  for (const bad of [-1, 64, 1.5, "3", null, PRIZES.length + 1, CORK.wobbled + PRIZES.length]) assert.equal(readCorkPick(bad), null, String(bad));
});

test("사격 결과 읽기: 빗나간 코르크는 여섯 발까지, 쏜 순서대로, 경품은 선반이 다시 찰 때까지 한 번만 떨어지고, 모르는 것은 받지 않는다", () => {
  const shots = [{ ms: 800 }, { ms: 1600, prize: "prize_02" }, { ms: 2400, prize: null }];
  assert.deepEqual(readShots(shots), [{ ms: 800, prize: null }, { ms: 1600, prize: "prize_02" }, { ms: 2400, prize: null }]);
  assert.deepEqual(readShots([]), []);
  const bad = [
    null,
    {},
    Array.from({ length: SHOOTING.corks + 1 }, (_, n) => ({ ms: n * 1000 })),
    [{ ms: 2000 }, { ms: 1000 }],
    [{ ms: 1000, prize: "prize_01" }, { ms: 2000, prize: "prize_01" }],
    [{ ms: 1000, prize: "prize_99" }],
    [{ ms: 1000, prize: 3 }],
    [{ ms: 1.5 }],
    [{ ms: -1 }],
    [{ ms: SHOOTING.roundMs + SHOOTING.slackMs + 1 }],
    [{ ms: 1000, score: 10 }],
    ["1000"],
  ];
  for (const one of bad) assert.equal(readShots(one), null, JSON.stringify(one));
  const all = readShots([{ ms: 0, prize: "prize_10" }, { ms: 700, prize: "prize_00" }, { ms: 1400 }]);
  assert.deepEqual([hitsOf(all), scoreOf(all)], [2, 10 + 1]);

  // Felled corks come back: a round fires as many as its time allows, and loses six.
  assert.equal(SHOOTING.shots, 1 + Math.floor((SHOOTING.roundMs + SHOOTING.slackMs) / SHOOTING.reloadMs));
  const at = (list) => list.map((prize, n) => ({ ms: n * SHOOTING.reloadMs, prize }));
  const wave = PRIZES.map((prize) => prize.id);
  const long = readShots(at([...wave, ...wave, null, "prize_04", null, null, null, null, null]));
  assert.ok(long, "선반을 다 비우면 다시 차고, 같은 경품을 또 떨어뜨린다");
  assert.deepEqual([hitsOf(long), scoreOf(long), clearedOf(long)], [25, 41 * 2 + 1, 2]);
  assert.equal(readShots(at([...wave.slice(0, 11), "prize_00"])), null, "선반이 다 비기 전에는 같은 경품이 두 번 떨어지지 않는다");
  assert.equal(readShots(at([null, null, null, null, null, null, "prize_00", null])), null, "빗나간 코르크는 여섯 발까지");
  assert.ok(readShots(at([null, null, null, null, null, "prize_00", null])), "여섯 번째 빗나간 코르크까지는 받는다");
  const most = Array.from({ length: SHOOTING.shots }, (_, n) => ({ ms: n * SHOOTING.reloadMs, prize: n < 5 ? null : wave[(n - 5) % 12] }));
  assert.ok(readShots(most), "한 판의 시간에 장전할 수 있는 만큼");
  assert.equal(readShots([...most, { ms: SHOOTING.roundMs + SHOOTING.slackMs, prize: null }]), null, "그보다 많이");
});

test("사격 판정: 시작한 판만, 한 판의 길이 안에서, 방이 본 시간만큼, 장전보다 빠르지 않게, 방이 본 떨어뜨린 코르크만큼만 센다", () => {
  const startedAt = 5_000_000;
  const shots = (...list) => readShots(list.map(([ms, prize = null]) => ({ ms, prize })));
  const at = (list, { felled = 6, wait } = {}) => judge({ shots: list, startedAt, felled, now: startedAt + (wait ?? (list.at(-1)?.ms ?? 0) + 500) });
  assert.deepEqual(at(shots([1000, "prize_06"], [2000], [2700, "prize_10"])), { shots: 3, hits: 2, score: 4 + 10 });
  assert.deepEqual(judge({ shots: shots([1000]), startedAt: 0, felled: 0, now: startedAt }), { reason: "noRound" }, "시작하지 않은 판");
  assert.deepEqual(at(shots([1000]), { wait: SHOOTING.roundMs + SHOOTING.slackMs + 1 }), { reason: "late" }, "한 판이 끝나고 한참 뒤");
  assert.deepEqual(at(shots([20 * second]), { wait: 10 * second }), { reason: "clock" }, "방이 본 것보다 늦게 쏜 코르크");
  assert.deepEqual(at(shots([1000], [1000 + SHOOTING.reloadMs - 1])), { reason: "fast" }, "장전보다 빠른 두 발");
  assert.deepEqual(at(shots([1000], [1000 + SHOOTING.reloadMs])), { shots: 2, hits: 0, score: 0 });
  assert.deepEqual(at(shots([1000, "prize_00"], [2000, "prize_01"]), { felled: 1 }), { reason: "unseen" }, "방이 본 떨어뜨린 코르크보다 많이 떨어짐");
  assert.deepEqual(at(shots([1000, "prize_00"], [2000, "prize_01"]), { felled: 2 }), { shots: 2, hits: 2, score: 3 });
  assert.deepEqual(at(shots(), { felled: 0, wait: 3000 }), { shots: 0, hits: 0, score: 0 }, "한 발도 안 쏘고 그만둔 판");
  const wave = PRIZES.map((prize, n) => [1000 + n * SHOOTING.reloadMs, prize.id]);
  const twice = shots(...wave, ...wave.map(([ms, id]) => [ms + 12 * SHOOTING.reloadMs, id]));
  assert.deepEqual(at(twice, { felled: 24 }), { shots: 24, hits: 24, score: 82 }, "선반을 두 번 비운 판");
});

test("사격 메시지: 코르크마다 쏜 때와 떨어뜨린 경품만 받고, 점수와 순위는 서버가 정한다", () => {
  assert.deepEqual(readClientMessage(toServer.shooting([{ ms: 900, prize: "prize_05" }])).msg, { type: "shooting", shots: [{ ms: 900, prize: "prize_05" }] });
  const parsed = readClientMessage({ type: "shooting", shots: [{ ms: 900 }], score: 999, rank: 1 });
  assert.deepEqual(parsed.msg, { type: "shooting", shots: [{ ms: 900, prize: null }] }, "점수와 순위는 받지 않는다");
  for (const bad of [{ type: "shooting" }, { type: "shooting", shots: [{ ms: 1, prize: "nope" }] }, { type: "shooting", shots: "x" }])
    assert.equal(readClientMessage(bad).code, "shots", JSON.stringify(bad));
  assert.deepEqual(readClientMessage(toServer.play("cork", { pick: corkPick({ prize: "prize_03", fell: true }) })).msg, { type: "play", kind: "cork", pick: 3 });
  assert.equal(readClientMessage({ type: "play", kind: "cork", pick: 64 }).code, "pick");
  assert.equal(readClientMessage({ type: "play", kind: "shoot_done", judged: true }).msg.judged, undefined, "판정했다는 표시는 페이지가 붙일 수 없다");
});

test("사격 물리: 맞은 높이가 높을수록 잘 넘어가고, 상자는 절반쯤, 다루마는 꼭대기 가까이 맞아야 넘어간다", () => {
  const first = (kind) => {
    const prize = PRIZES.find((one) => one.kind === kind);
    for (let share = 0; share <= 1.0001; share += 0.02) if (topples(prize, share * prize.size[1])) return share;
    return null;
  };
  const at = Object.fromEntries(Object.keys(PRIZE_KINDS).map((kind) => [kind, first(kind)]));
  for (const [kind, share] of Object.entries(at)) {
    assert.ok(share !== null && share > 0.3 && share < 0.95, `${kind}: 맞힐 만한 높이에서 넘어간다 (${share})`);
    const prize = PRIZES.find((one) => one.kind === kind);
    assert.equal(topples(prize, 0.1 * prize.size[1]), false, kind + ": 밑동을 맞으면 흔들리기만 한다");
  }
  assert.ok(at.box < at.kokeshi && at.kokeshi < at.daruma, "상자, 고케시, 다루마 순으로 어렵다");
  assert.ok(at.daruma >= 0.7, "다루마는 위쪽을 맞혀야 한다");
});

test("코르크의 길: 총구에서 겨눈 곳까지 낮은 호를 그리며 날아가 겨눈 곳에 떨어진다", () => {
  const from = [3.9, 1.45, 18.2];
  const to = [6.7, 1.3, 17.4];
  assert.deepEqual(corkAt(from, to, 0), from);
  assert.deepEqual(corkAt(from, to, 1).map((v) => Math.round(v * 1e9) / 1e9), to);
  const middle = corkAt(from, to, 0.5);
  const line = (from[1] + to[1]) / 2;
  assert.ok(middle[1] > line && middle[1] - line < 0.2, "호는 낮다");
  const seconds = flightSeconds(from, to);
  assert.ok(seconds > 0.2 && seconds < 0.45, `보이는 만큼 날아간다 (${seconds.toFixed(2)}초)`);
  assert.equal(CORK_FLIGHT.speed, 9);
});

test("사격 자리: 골목 오른쪽 가게의 빈 칸으로 걸어 들어가 계산대 앞에 서고, 페이지와 방 모두 그 바닥을 걸을 수 있다", () => {
  assert.deepEqual(places.shooting[0], { x: use.at[0], z: use.at[2] });
  assert.equal(use.yaw, 1.5708, "선반 쪽(+X)을 본다");
  assert.ok(walkable.allow.includes(stall.walk), "방이 걸을 수 있는 곳에 든다");
  assert.ok(stall.walk.minX < contract.world.alleyRun.maxX - 0.54, "골목과 겹쳐 이어진다");
  assert.deepEqual(clampToWalk(use.at[0], use.at[2]), { x: use.at[0], z: use.at[2] }, "방은 그 자리를 그대로 둔다");
  const page = clampToStreet({ x: use.at[0], z: use.at[2] }, 0.27);
  assert.deepEqual(page, { x: use.at[0], z: use.at[2] }, "페이지도 그 자리를 그대로 둔다");
  assert.deepEqual(clampToStreet({ x: 5.5, z: use.at[2] }, 0.27), { x: stall.walk.maxX - 0.27, z: use.at[2] }, "계산대 너머로는 못 간다");
  assert.deepEqual(clampToStreet({ x: 3.5, z: 12 }, 0.27), { x: contract.world.alleyRun.maxX - 0.27, z: 12 }, "가게 칸 밖의 벽은 그대로 벽이다");
  assert.deepEqual(clampToStreet({ x: 0, z: 4.4 }, 0.27), { x: 0, z: 4.4 }, "골목 어귀는 그대로");
  assert.deepEqual(clampToStreet({ x: 4.9, z: 4.4 }, 0.27), { x: 4.73, z: 4.23 }, "어귀 옆 포켓의 구석은 예전처럼");
});

/** A cart on the real table, its clock in our hands. */
function cart(rules = {}) {
  const room = createRoom({ code: "shooting", rules: { newsMs: 600000, mealNewsMs: 600000, ...rules } });
  let now = seoul("2026-11-23T21:00:00");
  const feed = (input, wait = 0) => {
    now += wait;
    return reduce(room, input, now);
  };
  const join = (id, x, z) => feed({ type: "join", id, name: id, look, at: { x, z, yaw: 0 } });
  const me = (id) => snapshot(room).guests.find((guest) => guest.id === id);
  const refusal = (events) => events.find((event) => event.kind === "refused")?.reason ?? null;
  return { room, feed, join, me, refusal };
}

test("사격 시작: 계산대 앞 1 m 안에 서 있어야 하고, 한 번에 한 손님만 쏘며, 시작하면 모두의 스냅숏에 보인다", () => {
  const { feed, join, me, refusal, room } = cart();
  assert.equal(defaultRules.shootRestMs, 3 * second);
  join("far", use.at[0] - 1.5, use.at[2]);
  assert.equal(refusal(feed({ type: "play", id: "far", kind: "shoot" })), "far");
  join("near", use.at[0] - 0.5, use.at[2] + 0.4);
  const played = feed({ type: "play", id: "near", kind: "shoot" }).find((event) => event.kind === "played");
  assert.equal(room.guests.get("near").playAt.shoot, played.t + SHOOTING.roundMs + SHOOTING.slackMs, "판이 이어지는 동안은 다음 판이 열리지 않는다");
  assert.deepEqual([me("near").x, me("near").z, me("near").aim], [use.at[0], use.at[2], true], "계산대 앞에 선다");
  assert.ok(Math.abs(me("near").yaw - use.yaw) < 0.001, "선반을 본다");
  assert.equal(room.guests.get("near").aimAt, played.t, "방은 판이 시작한 때를 안다");
  assert.equal("aimAt" in me("near") || "fired" in me("near"), false, "시작한 때와 쏜 수는 스냅숏에 없다");
  join("next", use.at[0] - 0.3, use.at[2] - 0.5);
  assert.equal(refusal(feed({ type: "play", id: "next", kind: "shoot" })), "taken", "다른 손님이 쏘는 동안은 기다린다");
  join("sit", 0, 1.9);
  feed({ type: "act", id: "sit", action: "sit", stool: 0 });
  assert.equal(refusal(feed({ type: "play", id: "sit", kind: "shoot" })), "pose");
});

test("코르크: 판을 시작한 손님만 쏘고, 방은 떨어뜨린 코르크와 잃은 코르크를 따로 세며, 여섯 발을 잃으면 끝이고, 포장마차 모두에게 보인다", () => {
  const { feed, join, refusal, room } = cart();
  join("me", use.at[0], use.at[2]);
  join("you", 0, 15);
  assert.equal(refusal(feed({ type: "play", id: "me", kind: "cork", pick: 40 })), "noRound");
  feed({ type: "play", id: "me", kind: "shoot" });
  const rev = room.rev;
  assert.equal(refusal(feed({ type: "play", id: "me", kind: "cork", pick: 33 })), null);
  assert.equal(refusal(feed({ type: "play", id: "me", kind: "cork", pick: 33 }, 1)), "tooSoon", "방의 코르크 사이 간격");
  // Five more, every other one knocking its prize down; then misses until six are lost.
  for (let n = 1; n < 12; n += 1) {
    const pick = n < 6 ? corkPick({ prize: PRIZES[n].id, fell: n % 2 === 0 }) : 33;
    const events = feed({ type: "play", id: "me", kind: "cork", pick }, SHOOTING.reloadMs);
    const played = events.find((event) => event.kind === "played");
    if (!played) break;
    assert.deepEqual([played.play, played.pick, played.only], ["cork", pick, undefined], "모두가 본다");
  }
  const me = room.guests.get("me");
  assert.deepEqual([me.fired, me.felled, me.missed], [8, 2, SHOOTING.corks], "맞고 버틴 코르크도 잃은 것");
  assert.equal(room.rev, rev, "코르크는 스냅숏을 다시 보내지 않는다");
  assert.equal(refusal(feed({ type: "play", id: "me", kind: "cork", pick: corkPick({ prize: PRIZES[0].id, fell: true }) }, second)), "empty", "여섯 발을 잃은 판은 끝났다");
  assert.ok(SHOOTING.corkGapMs < SHOOTING.reloadMs, "장전을 지키는 페이지는 거절당하지 않는다");
});

test("코르크: 떨어뜨린 코르크는 돌아오니 여섯 발이 넘게 쏘지만, 한 판의 시간에 장전할 수 있는 만큼까지다", () => {
  const { feed, join, refusal, room } = cart();
  join("me", use.at[0], use.at[2]);
  feed({ type: "play", id: "me", kind: "shoot" });
  const felled = (n) => corkPick({ prize: PRIZES[n % PRIZES.length].id, fell: true });
  for (let n = 0; n < SHOOTING.shots; n += 1) assert.equal(refusal(feed({ type: "play", id: "me", kind: "cork", pick: felled(n) }, SHOOTING.corkGapMs)), null, `${n + 1}번째`);
  assert.deepEqual([room.guests.get("me").felled, room.guests.get("me").missed], [SHOOTING.shots, 0]);
  assert.equal(refusal(feed({ type: "play", id: "me", kind: "cork", pick: felled(0) }, SHOOTING.corkGapMs)), "empty");
  feed({ type: "move", id: "me", x: use.at[0] - 1.5, z: use.at[2], yaw: 0, moving: true });
  const after = room.guests.get("me");
  assert.deepEqual([after.fired, after.felled, after.missed], [0, 0, 0], "걸어가면 센 것도 지운다");
});

test("사격 결과: 페이지가 보낸 결과 놀이는 받지 않고, 방이 판정한 결과만 손님을 물러서게 한다. 걸어가도 판이 끝난다", () => {
  const { feed, join, me, refusal, room } = cart();
  join("me", use.at[0], use.at[2]);
  feed({ type: "play", id: "me", kind: "shoot" });
  assert.equal(refusal(feed({ type: "play", id: "me", kind: "shoot_done" })), "judge");
  const events = feed({ type: "play", id: "me", kind: "shoot_done", judged: true, shots: 6, hits: 2, score: 9, rank: 3 }, 10 * second);
  const played = events.find((event) => event.kind === "played");
  const scored = events.find((event) => event.kind === "shot_scored");
  assert.deepEqual([played.play, played.hits, played.score, played.rank, played.only], ["shoot_done", 2, 9, undefined, undefined], "모두는 떨어뜨린 수와 점수만");
  assert.deepEqual([scored.only, scored.shots, scored.hits, scored.score, scored.rank], ["me", 6, 2, 9, 3]);
  assert.equal(me("me").aim, undefined);
  assert.deepEqual([room.guests.get("me").aimAt, room.guests.get("me").fired], [0, 0]);
  feed({ type: "play", id: "me", kind: "shoot" }, 20 * second);
  feed({ type: "play", id: "me", kind: "cork", pick: 40 }, second);
  feed({ type: "move", id: "me", x: use.at[0] - 1.5, z: use.at[2], yaw: 0, moving: true });
  assert.deepEqual([me("me").aim, room.guests.get("me").aimAt, room.guests.get("me").fired], [undefined, 0, 0], "걸어가면 판이 끝난다");
});

test("사격의 쉬는 시간: 다음 판은 이 판이 끝나고 shootRestMs 뒤에 열린다. 세어진 결과든, 세지 않은 결과든, 걸어가 끝난 판이든", () => {
  const { feed, join, room } = cart();
  const rest = defaultRules.shootRestMs;
  join("me", use.at[0], use.at[2]);
  const shoot = (wait = 0) => {
    const told = feed({ type: "play", id: "me", kind: "shoot" }, wait).find((event) => ["played", "refused"].includes(event.kind));
    return told.kind === "played" ? "played" : [told.reason, told.wait];
  };
  assert.equal(shoot(), "played");
  assert.deepEqual(shoot(30 * second), ["tooSoon", SHOOTING.roundMs + SHOOTING.slackMs - 30 * second], "판 중에는 다시 시작하지 않는다");
  feed({ type: "play", id: "me", kind: "shoot_done", judged: true, shots: 6, hits: 1, score: 2, rank: null }, 5 * second);
  assert.deepEqual(shoot(rest - 1), ["tooSoon", 1], "세어진 판이 끝나고 3초");
  assert.equal(shoot(1), "played");
  feed({ type: "play", id: "me", kind: "shoot_done", judged: true }, 10 * second);
  assert.deepEqual(shoot(rest - 1), ["tooSoon", 1], "세지 않은 판도 끝난 때부터");
  assert.equal(shoot(1), "played");
  feed({ type: "move", id: "me", x: use.at[0] - 1.5, z: use.at[2], yaw: 0, moving: true }, 2 * second);
  assert.equal(room.guests.get("me").aim, false, "걸어가면 판이 끝난다");
  feed({ type: "move", id: "me", x: use.at[0], z: use.at[2], yaw: 0, moving: false });
  assert.deepEqual(shoot(rest - 1), ["tooSoon", 1], "걸어가 끝난 판도 그때부터 3초, 45초가 아니다");
  assert.equal(shoot(1), "played");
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
    ws.on("open", () => ws.send(JSON.stringify({ type: "hello", token: "shooting-token-" + String(++serial).padStart(6, "0"), name: "손님", ...hello })));
    seen.send = (msg) => ws.send(JSON.stringify(msg));
    seen.until = async (pick, what = "message") => {
      for (let n = 0; n < 400; n += 1) {
        const found = seen.messages.find(pick);
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw Error(what + " 이(가) 오지 않음");
    };
    seen.after = (from, pick) => seen.until((msg) => seen.messages.indexOf(msg) >= from && pick(msg));
    seen.me = () => seen.state?.guests.find((one) => one.id === seen.welcome?.id);
    seen.ready = () => seen.until((msg) => msg.type === "welcome", "welcome");
    /** Walks to the counter and begins a round; resolves with the room's `played` or `refused`. */
    seen.begin = async () => {
      const from = seen.messages.length;
      seen.send({ type: "move", x: use.at[0], z: use.at[2], yaw: use.yaw, moving: false });
      seen.send({ type: "play", kind: "shoot" });
      return seen.after(from, (msg) => msg.type === "event" && ["played", "refused"].includes(msg.event.kind) && msg.event.play === "shoot");
    };
    /** Fires one cork the cart sees, the felled prize in its pick. */
    seen.cork = (prize = null) => seen.send({ type: "play", kind: "cork", pick: corkPick({ prize, fell: Boolean(prize), cell: 9 }) });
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
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("서버: 판정한 사격은 소속의 오늘 밤 기록이 되고, 금붕어 기록과 따로 세며, 모든 포장마차가 새 순위를 듣는다", async (t) => {
  const { guest, http } = await openServer(t);
  const player = guest("shoot-a", { name: "하루", aff: { campus: "부울경", cls: 2 } });
  const neighbour = guest("shoot-a", { name: "옆 손님" });
  const elsewhere = guest("shoot-b", { name: "다른 포장마차" });
  await Promise.all([player.ready(), neighbour.ready(), elsewhere.ready()]);

  assert.equal((await player.begin()).event.kind, "played");
  await neighbour.until(() => neighbour.state.guests.find((one) => one.id === player.welcome.id)?.aim === true, "옆 손님이 계산대 앞의 손님을 봄");
  player.cork("prize_10");
  const seen = await neighbour.until(event("played", (e) => e.play === "cork"), "옆 손님이 코르크를 봄");
  assert.deepEqual(readCorkPick(seen.event.pick), { prize: "prize_10", fell: true, cell: null });
  await pause(SHOOTING.reloadMs + 50);
  player.cork();
  await pause(300);
  const from = player.messages.length;
  player.send({ type: "shooting", shots: [{ ms: 100, prize: "prize_10" }, { ms: 100 + SHOOTING.reloadMs }] });
  const scored = await player.after(from, event("shot_scored"));
  assert.deepEqual([scored.event.shots, scored.event.hits, scored.event.score, scored.event.rank], [2, 1, 10, 1]);
  const bubble = await neighbour.until(event("played", (e) => e.play === "shoot_done"));
  assert.deepEqual([bubble.event.hits, bubble.event.score, bubble.event.rank], [1, 10, undefined], "옆 손님은 떨어뜨린 수와 점수만");
  const heard = await elsewhere.until((msg) => msg.type === "board" && msg.game === "shooting");
  assert.deepEqual(heard.standings.classes, [{ campus: "부울경", cls: 2, best: 10, total: 10, plays: 1 }]);
  assert.ok(!JSON.stringify(heard).includes("하루") && !JSON.stringify(heard).includes("shoot-a"), "이름과 방 코드는 건너가지 않는다");
  await player.until(() => player.me()?.aim === undefined, "결과 뒤에 물러섬");

  const listed = await (await http("/festival")).json();
  assert.deepEqual(listed.leaderboards.shooting.classes.map((row) => [row.campus, row.cls, row.best]), [["부울경", 2, 10]]);
  assert.equal(listed.leaderboards.goldfish, undefined, "금붕어 순위와 섞이지 않는다");
  const twice = player.messages.length;
  player.send({ type: "shooting", shots: [] });
  assert.equal((await player.after(twice, event("refused"))).event.reason, "noRound", "한 판에 결과는 한 번");
});

test("서버: 방이 본 코르크보다 많이 떨어졌다는 판은 거절하고 물러서게 하며 기록하지 않는다", async (t) => {
  const { guest, http } = await openServer(t);
  const cheat = guest("shoot-c", { aff: { campus: "서울", cls: 1 } });
  await cheat.ready();
  await cheat.begin();
  cheat.cork("prize_00");
  await pause(200);
  const from = cheat.messages.length;
  cheat.send({ type: "shooting", shots: [{ ms: 0, prize: "prize_00" }, { ms: 0 + SHOOTING.reloadMs, prize: "prize_10" }] });
  const refused = await cheat.after(from, event("refused"));
  assert.deepEqual([refused.event.action, refused.event.reason], ["shooting", "unseen"]);
  await cheat.until(() => cheat.me()?.aim === undefined, "거절 뒤에도 물러섬");
  assert.equal((await (await http("/festival")).json()).leaderboards.shooting, undefined);
});

test("방 연결: shooting으로 결과를 보내고, 혼자 있는 방에서는 결과를 거절한다", async (t) => {
  const { client } = await openServer(t);
  const a = client("shoot-rc", { aff: { campus: "광주", cls: 7 } });
  await new Promise((resolve) => (a.status === "online" ? resolve() : a.on("status", (status) => status === "online" && resolve())));
  const answers = [];
  a.on("event", (event) => ["played", "shot_scored", "refused"].includes(event.kind) && answers.push(event));
  a.move({ x: use.at[0], z: use.at[2], yaw: use.yaw, moving: false });
  a.play("shoot");
  for (let n = 0; n < 100 && !answers.some((event) => event.play === "shoot"); n += 1) await pause(10);
  a.shooting([]);
  for (let n = 0; n < 100 && !answers.some((event) => event.kind === "shot_scored"); n += 1) await pause(10);
  assert.deepEqual(answers.map((event) => event.kind), ["played", "played", "shot_scored"]);

  const alone = connectRoom({ name: "혼자", room: "solo", WebSocket: undefined });
  t.after(() => alone.close());
  const refused = [];
  alone.on("event", (event) => event.kind === "refused" && refused.push(event));
  await new Promise((resolve) => (alone.status === "offline" ? resolve() : alone.on("status", (status) => status === "offline" && resolve())));
  alone.shooting([]);
  assert.deepEqual(refused.map(({ action, reason }) => [action, reason]), [["shooting", "offline"]]);
});

test("반 순위 보관: 사격과 금붕어는 같은 alley.json의 games에 놀이마다 따로 적힌다", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "ramen-shooting-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "alley.json");
  const now = () => seoul("2026-11-23T22:00:00");
  const alley = createAlley({ now, file });
  alley.score("goldfish", { campus: "구미", cls: 2 }, 7);
  alley.score("shooting", { campus: "구미", cls: 2 }, 15);
  alley.save();
  const games = JSON.parse(readFileSync(file, "utf8")).games;
  assert.deepEqual(Object.keys(games).sort(), ["goldfish", "shooting"]);
  assert.equal(games.shooting["구미 2반"].best, 15);
  assert.equal(games.goldfish["구미 2반"].best, 7);
  assert.deepEqual(createAlley({ now, file }).leaderboards(), alley.leaderboards(), "다시 뜬 서버가 둘 다 이어받는다");
});

test("분석: 판정한 사격은 shooting_scored 하나로 세고, 코르크 한 발 한 발은 세지 않으며, 반은 적지 않는다", () => {
  const view = { guests: 2, regulars: new Set() };
  assert.deepEqual(eventsFor({ kind: "shot_scored", id: "me", only: "me", shots: 6, hits: 3, score: 12, rank: 2 }, "me", view), [
    ["shooting_scored", { shots: 6, hits: 3, score: 12, ranked: true }],
  ]);
  assert.deepEqual(eventsFor({ kind: "shot_scored", id: "me", only: "me", shots: 2, hits: 0, score: 0, rank: null }, "me", view)[0][1].ranked, false);
  assert.deepEqual(eventsFor({ kind: "played", id: "me", play: "cork", pick: 3 }, "me", view), []);
});
