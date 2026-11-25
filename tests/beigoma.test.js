import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { BEIGOMA, fromDohyo, roleIn } from "../shared/beigoma.js";
import { DARUMA } from "../shared/daruma.js";
import { GAME } from "../shared/game.js";
import { KANKERI } from "../shared/kankeri.js";
import { KEIDORO } from "../shared/keidoro.js";
import { inputFor, parseClientMessage, protocolVersion, publicRules, sendable, toServer } from "../shared/protocol.js";
import { plays } from "../shared/play.js";
import { createRoom, defaultRules, reduce, snapshot } from "../shared/room-core.js";
import { onStreet } from "../shared/street.js";

const { world } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));
const look = { body: "a", scarf: "#c0563f" };
const { dohyo, stand, ground } = BEIGOMA;
const R = defaultRules;
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** A step south of the stand, clear of the west lamp, still inside the join reach. */
const step = [stand.x, stand.z - 0.95];
/** A place on the rim, `out` metres outside the chalk, facing the middle. `turns` is 0 at the east. */
const rim = (turns, out = 0.45) => {
  const x = dohyo.x + Math.cos(turns) * (dohyo.radius + out);
  const z = dohyo.z + Math.sin(turns) * (dohyo.radius + out);
  return [x, z, Math.atan2(dohyo.x - x, dohyo.z - z)];
};

function park(spots = {}, rules = {}) {
  const room = createRoom({ code: "park", rules: { gameRunSpeed: 1e6, ...rules } });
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
    join(id, [x, z]) {
      feed({ type: "join", id, name: id, look, at: { x, z, yaw: 0 } });
    },
    walk(id, [x, z, yaw = 0], wait = 50) {
      return feed({ type: "move", id, x, z, yaw, moving: false }, wait);
    },
    wait: (ms) => feed({ type: "tick" }, ms),
    begin() {
      feed({ type: "game", id: room.game.by, action: "start" });
      return kit.wait(room.rules.gameStartMs);
    },
    play(id, kind, { wait = 0, ...detail } = {}) {
      const parsed = parseClientMessage(JSON.stringify(toServer.play(kind, detail)));
      assert.equal(parsed.ok, true, parsed.code);
      return feed({ type: "play", id, ...parsed.msg }, wait);
    },
    quit(id) {
      const parsed = parseClientMessage(JSON.stringify(toServer.leaveGame()));
      assert.equal(parsed.ok, true, parsed.code);
      return feed(inputFor.game(parsed.msg, id), 0).filter((event) => event.kind === "game");
    },
    host(id, action) {
      const parsed = parseClientMessage(JSON.stringify(action === "start" ? toServer.startGame() : toServer.regatherGame()));
      assert.equal(parsed.ok, true, parsed.code);
      return feed(inputFor.game(parsed.msg, id), 0).filter((event) => event.kind === "game");
    },
    refusal: (events) => events.find((event) => event.kind === "refused")?.reason ?? null,
    /** The guests at the stand open a game and it begins throwing. */
    throwing(ids = Object.keys(spots)) {
      for (const id of ids) kit.play(id, "beigoma");
      kit.begin();
      assert.equal(kit.game.phase, "throwing");
      return ids;
    },
  };
  for (const [id, spot] of Object.entries(spots)) kit.join(id, spot);
  return kit;
}

const paceOf = (top) => (top ? Math.hypot(top.vx, top.vz) : 0);
const inside = (top) => top && !top.out && Math.hypot(top.x - dohyo.x, top.z - dohyo.z) < dohyo.radius;

test("자리: 도효는 깡통 서쪽 분필 원이고, 서는 곳은 그 서쪽이며, 놀이터는 다른 놀이들과 같은 울타리 안이다", () => {
  const { kankeri, districts } = { ...world.park, districts: world.districts };
  assert.deepEqual([dohyo.x, dohyo.z, dohyo.radius], [3.2, 49.5, 2]);
  assert.ok(dohyo.x + dohyo.radius < kankeri.circle.x - kankeri.circle.radius, "깡통 원과 겹치지 않고 그 서쪽에 있다");
  assert.ok(fromDohyo(stand) > 0 && fromDohyo(stand) <= BEIGOMA.throwReach, "서는 곳은 도효 밖이고, 던질 수 있는 거리 안이다");
  assert.deepEqual(ground, districts.find((district) => district.name === "park").walk[0]);
  assert.deepEqual(ground, kankeri.ground);
  assert.ok(far(stand, kankeri.circle) > BEIGOMA.joinReach + KANKERI.joinReach, "깡통차기 키와 겹치지 않는다");
  assert.ok(far(stand, DARUMA.stand) > BEIGOMA.joinReach + DARUMA.joinReach, "다루마상 키와 겹치지 않는다");
  assert.ok(far(stand, KEIDORO.gate) > BEIGOMA.joinReach + KEIDORO.joinReach, "케이도로 키와 겹치지 않는다");
  assert.ok(onStreet(step[0], step[1]) && far({ x: step[0], z: step[1] }, stand) < BEIGOMA.joinReach, "서쪽 가로등 바로 앞이라, 몸은 한 걸음 남쪽에서 연다");
  for (const kind of ["beigoma", "beigoma_throw"]) assert.ok(sendable(plays).includes(kind), kind);
  assert.equal(protocolVersion, 1);
  assert.equal(GAME.min, 2);
  assert.equal(GAME.max, 10);
});

test("규칙: 던지는 시간, 도는 시간, 던지는 거리는 방의 규칙이고 화면 인사에 실린다", () => {
  assert.deepEqual([R.beigomaThrowMs, R.beigomaBattleMs, R.beigomaThrowReach], [BEIGOMA.throwMs, BEIGOMA.battleMs, BEIGOMA.throwReach]);
  assert.deepEqual([R.beigomaThrowMs, R.beigomaBattleMs, R.beigomaThrowReach], [45000, 90000, 1.2]);
  const seen = publicRules({ ...R, beigomaThrowMs: 12000, beigomaBattleMs: 30000, beigomaThrowReach: 0.8 });
  assert.deepEqual([seen.beigomaThrowMs, seen.beigomaBattleMs, seen.beigomaThrowReach], [12000, 30000, 0.8]);
});

test("모으기와 시작: 술래는 없고, 던지는 동안 팽이는 아직 없다", () => {
  const p = park({ a: step, b: [step[0] - 0.3, step[1] + 0.2] });
  p.play("a", "beigoma");
  p.play("b", "beigoma");
  assert.equal(p.game.phase, "gathering");
  assert.equal(p.game.by, "a");
  p.begin();
  assert.equal(p.game.phase, "throwing");
  assert.equal(p.game.it, undefined);
  assert.equal(p.game.its, undefined);
  assert.deepEqual(p.game.tops, { a: null, b: null });
  assert.equal(p.game.players.length, 2);
  assert.equal(roleIn(p.room.game, "a"), "pitcher");
  assert.equal(p.room.game.tops.a, null);
});

test("던지기: 한 번만 되고, 도효를 바라봐야 하며, 가장자리에서만 된다", () => {
  const p = park({ a: step, b: [step[0] - 0.3, step[1] + 0.2] }, { beigomaThrowMs: 20000 });
  p.throwing();
  const [x, z, yaw] = rim(0);
  p.walk("a", [x, z, yaw]);
  const thrown = p.play("a", "beigoma_throw");
  assert.equal(thrown.find((event) => event.kind === "game")?.what, "throw");
  const top = p.game.tops.a;
  assert.ok(inside(top), "금 바로 안에 생긴다");
  assert.ok(top.vx < -0.5 && Math.abs(top.vz) < 0.2, "바라본 쪽, 가운데를 향해 나간다");
  assert.ok(top.spin > BEIGOMA.spin * 0.8, "가운데를 보면 세게 돈다");
  assert.equal(p.refusal(p.play("a", "beigoma_throw")), "thrown");
  p.walk("b", [x + 0.4, z, 0]);
  assert.equal(p.refusal(p.play("b", "beigoma_throw")), "miss", "뒤를 보면 도효를 빗나간다");
  p.walk("b", [dohyo.x, dohyo.z, yaw]);
  assert.equal(p.refusal(p.play("b", "beigoma_throw")), "inside");
  p.walk("b", [dohyo.x + dohyo.radius + BEIGOMA.throwReach + 0.4, dohyo.z, yaw]);
  assert.equal(p.refusal(p.play("b", "beigoma_throw")), "far");
});

test("시간이 지나면 안 던진 팽이는 약하게 나가고, 그다음 도효 안에서 돈다", () => {
  const p = park({ a: step, b: [step[0] - 0.3, step[1] + 0.2] }, { beigomaThrowMs: 1500, beigomaBattleMs: 5000 });
  p.throwing();
  const [x, z, yaw] = rim(0);
  p.walk("a", [x, z, yaw]);
  p.play("a", "beigoma_throw");
  const hand = paceOf(p.game.tops.a);
  p.wait(p.game.until - p.now);
  assert.equal(p.game.phase, "battle");
  assert.ok(p.game.endsAt > p.now - 5);
  assert.ok(paceOf(p.game.tops.b) < hand * 0.5, "안 던진 팽이는 손으로 던진 것보다 약하다");
  assert.ok(inside(p.game.tops.a) && inside(p.game.tops.b));
  assert.equal(p.game.it, undefined);
});

test("부딪히면 하나가 도효 밖으로 나가고, 마지막으로 도는 팽이가 이긴다", () => {
  const p = park({ a: step, b: [step[0] - 0.3, step[1] + 0.2] }, { beigomaThrowMs: 2000, beigomaBattleMs: 20000, beigomaDecay: 0.001 });
  p.throwing();
  p.walk("a", rim(Math.PI / 2));
  p.walk("b", rim(-Math.PI / 2));
  p.play("a", "beigoma_throw");
  p.play("b", "beigoma_throw");
  p.wait(p.game.until - p.now);
  assert.equal(p.game.phase, "battle");
  let seen = null;
  for (let n = 0; n < 40 && p.game.phase === "battle"; n += 1) {
    p.wait(100);
    const out = ["a", "b"].filter((id) => p.game.tops[id]?.out);
    if (out.length) seen = out;
  }
  assert.ok(seen?.length >= 1, `부딪혀 나간 팽이가 있다 ${JSON.stringify(p.game.tops)}`);
  assert.equal(p.game.phase, "over");
  assert.equal(p.game.result.winner, "last");
  assert.ok(p.game.result.id === "a" || p.game.result.id === "b" || p.game.result.id === undefined);
  const spinning = ["a", "b"].filter((id) => p.game.tops[id] && !p.game.tops[id].out && p.game.tops[id].spin > 0);
  assert.ok(spinning.length <= 1);
  if (spinning.length === 1) assert.equal(p.game.result.id, spinning[0]);
});

test("시간이 끝나면 더 세게 도는 팽이가 이기고, 같으면 이름 순이다", () => {
  const p = park({ a: step, b: [step[0] - 0.3, step[1] + 0.2] }, { beigomaThrowMs: 2000, beigomaBattleMs: 600, beigomaDecay: 0.001 });
  p.throwing();
  p.walk("a", rim(0));
  const glance = rim(0.5);
  glance[2] = Math.atan2(dohyo.x - glance[0], dohyo.z - glance[1]) + 0.9;
  p.walk("b", glance);
  p.play("a", "beigoma_throw");
  p.play("b", "beigoma_throw");
  const [hard, soft] = [p.room.game.tops.a.spin, p.room.game.tops.b.spin];
  assert.ok(hard > soft, `가운데를 본 쪽이 더 세다 ${hard} ${soft}`);
  p.wait(p.game.until - p.now);
  p.wait(p.room.rules.beigomaBattleMs);
  assert.equal(p.game.phase, "over");
  assert.deepEqual([p.game.result.winner, p.game.result.id], ["time", "a"]);

  const tied = park({ a: step, b: [step[0] - 0.3, step[1] + 0.2] }, { beigomaThrowMs: 800, beigomaBattleMs: 300, beigomaDecay: 0 });
  tied.throwing();
  tied.walk("a", rim(0));
  tied.walk("b", rim(Math.PI));
  tied.wait(tied.game.until - tied.now);
  assert.equal(tied.room.game.tops.a.spin, tied.room.game.tops.b.spin);
  tied.wait(tied.room.rules.beigomaBattleMs);
  assert.deepEqual([tied.game.result.winner, tied.game.result.id], ["time", "a"], "같은 회전이면 이름 순이다");
});

test("도는 중에 나가면 그 팽이는 없어지고, 둘만 남았을 때 나가면 남은 팽이가 이긴다", () => {
  const three = { a: step, b: [step[0] - 0.3, step[1] + 0.2], c: [step[0] + 0.25, step[1] - 0.15] };
  const p = park(three, { beigomaThrowMs: 3000, beigomaBattleMs: 20000, beigomaDecay: 0.001 });
  p.throwing();
  p.walk("a", rim(0));
  p.walk("b", rim(1));
  p.walk("c", rim(2));
  for (const id of ["a", "b", "c"]) p.play(id, "beigoma_throw");
  p.wait(p.game.until - p.now);
  assert.equal(p.game.phase, "battle");
  const left = p.quit("c");
  assert.equal(left.find((event) => event.what === "leave")?.id, "c");
  assert.equal(p.game.phase, "battle");
  assert.equal(p.game.tops.c, undefined);
  assert.ok(p.game.tops.a && p.game.tops.b);
  p.quit("b");
  assert.equal(p.game.phase, "over");
  assert.deepEqual([p.game.result.winner, p.game.result.id, p.game.result.why], ["last", "a", "left"]);
});

test("다시 모으면 팽이가 남지 않고, 낀 손님은 공원 안에 머문다", () => {
  const p = park({ a: step, b: [step[0] - 0.3, step[1] + 0.2] }, { beigomaThrowMs: 2000 });
  p.throwing();
  p.walk("a", rim(0));
  p.play("a", "beigoma_throw");
  p.host("a", "regather");
  assert.equal(p.game.phase, "gathering");
  assert.equal(p.game.tops, undefined);
  assert.equal(p.game.it, undefined);
  p.begin();
  const alley = [8.8, 30.8];
  p.walk("a", alley);
  assert.deepEqual([p.guest("a").x, p.guest("a").z], [alley[0], ground.minZ], "낀 손님은 공원 문턱에서 멈춘다");
  p.join("w", [stand.x + 4, stand.z]);
  p.walk("w", alley);
  assert.deepEqual([p.guest("w").x, p.guest("w").z], alley, "구경하는 손님은 골목으로 나간다");
});
