import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { WebSocket } from "ws";
import { answerFestival, attachRoom } from "../room.js";
import { ADDRESSES, ALLEY, DEMAE, DEMAE_RULES, addressById, addressDistricts, addressIndex, carriedBy, carry, demaePublic, freshBowl, jolt, judge, mostSoup, paceOf, pickAddress, pickupSpot, scoreOf, soupLeft } from "../shared/demae.js";
import { LINE, calledSpot, lineSlot } from "../shared/line.js";
import { places, plays } from "../shared/play.js";
import { protocolVersion, publicRules, readClientMessage, sendable, toServer } from "../shared/protocol.js";
import { STANDS, useSpot } from "../shared/rally.js";
import { createRoom, defaultRules, reduce, snapshot, spawnSpots, stoolSpots } from "../shared/room-core.js";
import { DISTRICTS, districtAt, onStreet } from "../shared/street.js";
import { AVATAR } from "../src/config.js";
import { connectRoom } from "../src/net/room-client.js";
import { RADIUS, gapTo, mapWalls, walkGrid } from "./map.js";

const { world } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));
const second = 1000;
const look = { body: "a", scarf: "#c0563f" };
const pickup = pickupSpot;
const spotOf = (id) => ({ x: addressById[id].at[0], z: addressById[id].at[2] });
/** An address as a test's room names the one every delivery goes to (`demaeTo`): its number in the table, from 1. */
const numberOf = (id) => addressIndex(id) + 1;

/** A cart on the real table, its clock in our hands. */
function cart(rules = {}) {
  const room = createRoom({ code: "demae", rules: { newsMs: 600000, mealNewsMs: 600000, ...rules } });
  let now = Date.parse("2026-11-25T21:00:00+09:00");
  const log = [];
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
    now: () => now,
    join: (id, at = pickup, extra = {}) => feed({ type: "join", id, name: id, look, at: { x: at.x, z: at.z, yaw: 0 }, ...extra }),
    me: (id) => snapshot(room).guests.find((guest) => guest.id === id),
    refusal: (events) => events.find((event) => event.kind === "refused")?.reason ?? null,
    walk: (id, at, wait = 0) => feed({ type: "move", id, x: at.x, z: at.z, yaw: 0, moving: false }, wait),
    /** Takes a delivery at the cart: the room's \`played\`, or its refusal. */
    take: (id, wait = 0) => feed({ type: "play", id, kind: "demae" }, wait),
    /** Hands the bowl over as room.js does: judged by what the room kept, then told to the reducer. */
    hand(id, soup, wait = 0) {
      now += wait;
      const guest = room.guests.get(id);
      const judged = judge({ soup, carried: carriedBy(guest), pose: guest, now, rules: room.rules });
      if (judged.reason && (guest.demae == null || judged.reason === "far")) return { judged, events: [] };
      const done = { type: "play", id, kind: "demae_done", judged: true };
      return { judged, events: feed(judged.reason ? { ...done, why: judged.reason } : { ...done, ...judged, rank: null }) };
    },
  };
  return kit;
}

const kindOf = (events, kind) => events.find((event) => event.kind === kind);

// ------------------------------------------------------------------ the table
test("데마에 표: 주소는 여섯에서 여덟 곳이고 골목과 공원에 나뉘어 있으며, 저마다 이름과 사장님의 말이 있다", () => {
  assert.equal(ADDRESSES.length >= 6 && ADDRESSES.length <= 8, true);
  assert.equal(new Set(ADDRESSES.map((address) => address.id)).size, ADDRESSES.length, "id는 하나씩");
  assert.equal(new Set(ADDRESSES.map((address) => address.name)).size, ADDRESSES.length, "이름은 하나씩");
  assert.equal(ADDRESSES.filter((address) => address.district === ALLEY).length >= 2, true);
  assert.equal(ADDRESSES.filter((address) => address.district === "park").length >= 2, true);
  for (const address of ADDRESSES) {
    assert.match(address.id, /^[a-z][a-z0-9_]{1,23}$/, address.id);
    assert.equal(addressDistricts.includes(address.district), true, address.id + "의 구역");
    assert.equal(address.name.length > 0 && address.to.endsWith("에"), true, address.id + "의 이름");
    assert.equal(Number.isFinite(address.facing) && address.metres > 0, true, address.id);
    assert.equal(addressIndex(address.id), ADDRESSES.indexOf(address));
  }
  assert.deepEqual(places.demae, [pickup]);
  assert.equal(addressIndex("nowhere"), -1);
});

const walls = await mapWalls();
const rack = { name: "demae_rack", ...DEMAE.pickup.box };
const grid = walkGrid([...walls, rack]);
const xz = ([x, , z]) => ({ x, z });
const inRect = (rect, x, z) => x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
const grown = (rect, by) => ({ minX: rect.minX - by, maxX: rect.maxX + by, minZ: rect.minZ - by, maxZ: rect.maxZ + by });

/** The spots of the map a guest stands at for something else, by name: an address keeps off them. */
function otherSpots() {
  const { play, festival, park } = world;
  return {
    vending: xz(play.vending.stand.at),
    ...Object.fromEntries(play.bench.seats.map((seat, n) => ["bench" + n, xz(seat.approach)])),
    takoyaki: xz(festival.takoyaki.customer.at),
    goldfish: xz(festival.goldfish.use.at),
    pray: xz(festival.shrine.pray.at),
    ema: xz(festival.ema.use.at),
    review: xz(festival.reviewBoard.use.at),
    shooting: xz(festival.shooting.use.at),
    kankeriCan: { x: park.kankeri.circle.x, z: park.kankeri.circle.z + 1 },
    keidoroGate: { x: park.keidoro.gate.x, z: park.keidoro.gate.z + 0.6 },
    darumaStand: park.daruma.stand,
    ...Object.fromEntries(STANDS.map((stand) => ["goshuin_" + stand.id, useSpot(stand)])),
    ...Object.fromEntries(stoolSpots.map((spot, n) => ["stool" + n, { x: spot.x, z: spot.z + 0.75 }])),
    ...Object.fromEntries(Array.from({ length: LINE.places }, (_, n) => ["line" + n, xz(lineSlot(n).at)])),
    ...Object.fromEntries(stoolSpots.map((spot, n) => ["called" + n, xz(calledSpot(n).at)])),
  };
}

test("데마에 표: 주소와 받는 자리는 제 구역의 걸을 수 있는 땅 위에 있고, 벽과 물건에서 한 걸음 떨어져 있다", () => {
  const spots = [["받는 자리", pickup, ALLEY], ...ADDRESSES.map((address) => [address.id, spotOf(address.id), address.district])];
  for (const [name, spot, district] of spots) {
    assert.equal(onStreet(spot.x, spot.z), true, name + ": 걸을 수 있는 땅 밖");
    assert.equal(districtAt(spot.x, spot.z), district === ALLEY ? null : DISTRICTS.find((entry) => entry.name === district), name + ": 표가 말한 구역의 땅이 아니다");
    for (const wall of [...walls, rack])
      if ((wall.minY ?? 0) < 0.3) assert.equal(gapTo(wall, spot.x, spot.z) >= RADIUS + 0.1, true, name + "가 " + wall.name + "에 닿는다");
    assert.equal(grid.open(spot), true, name);
  }
  for (const wall of walls) {
    const { minX, maxX, minZ, maxZ } = DEMAE.pickup.box;
    const apart = wall.minX >= maxX || wall.maxX <= minX || wall.minZ >= maxZ || wall.maxZ <= minZ;
    assert.equal(apart || wall.name === "col_cart", true, "오카모치 자리가 " + wall.name + "와 겹친다");
  }
  assert.equal(gapTo(DEMAE.pickup.box, pickup.x, pickup.z) < DEMAE.reach, true, "받는 자리에서 오카모치에 손이 닿는다");
});

test("데마에 표: 주소는 놀이 자리, 줄, 의자, 스탬프대, 다른 자리를 비켜 있고 서로 떨어져 지도에 퍼져 있다", () => {
  const { park, festival } = world;
  const fields = {
    마당: grown(park.field, 0.3),
    우리: grown(park.kankeri.pen, 1),
    "다루마상 칸": grown(park.daruma.box, 1),
    "사격 칸": festival.shooting.walk,
    "공원 문": { minX: park.gate.minX - 0.3, maxX: park.gate.maxX + 0.3, minZ: park.gate.z - 1, maxZ: park.gate.z + 2.5 },
    포렴: { minX: world.stoolX[0] - 0.8, maxX: world.stoolX.at(-1) + 0.8, minZ: world.stoolZ - 0.4, maxZ: LINE.calledZ + 0.5 },
    줄: { minX: LINE.x - 0.7, maxX: LINE.x + 0.7, minZ: LINE.z - 0.7, maxZ: LINE.z + LINE.places * LINE.step },
  };
  const others = otherSpots();
  for (const [name, spot] of [["받는 자리", pickup], ...ADDRESSES.map((address) => [address.id, spotOf(address.id)])]) {
    for (const [field, rect] of Object.entries(fields)) assert.equal(inRect(rect, spot.x, spot.z), false, name + "가 " + field + " 안에 있다");
    assert.equal(Math.hypot(spot.x - park.kankeri.circle.x, spot.z - park.kankeri.circle.z) > park.kankeri.circle.radius + 2, true, name + "가 깡통차기 원에 가깝다");
    for (const [other, at] of Object.entries(others)) assert.equal(Math.hypot(spot.x - at.x, spot.z - at.z) >= 0.8, true, name + "가 " + other + " 자리와 겹친다");
  }
  for (const [n, a] of ADDRESSES.entries())
    for (const b of ADDRESSES.slice(n + 1)) assert.equal(Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]) >= 4, true, a.id + "와 " + b.id + "가 가깝다");
  for (const address of ADDRESSES) assert.equal(Math.hypot(address.at[0] - pickup.x, address.at[2] - pickup.z) > 2 * DEMAE.reach + 2, true, address.id + "가 포장마차 바로 곁이다");
  const zs = ADDRESSES.map((address) => address.at[2]);
  assert.equal(Math.max(...zs) - Math.min(...zs) > 50, true, "포장마차 앞에서 공원 북쪽까지");
  const middle = { x: (park.field.minX + park.field.maxX) / 2, z: (park.field.minZ + park.field.maxZ) / 2 };
  const sides = new Set(
    ADDRESSES.filter((address) => address.district === "park").map(({ at: [x, , z] }) => (Math.abs(x - middle.x) > Math.abs(z - middle.z) ? (x > middle.x ? "east" : "west") : z > middle.z ? "north" : "south")),
  );
  assert.equal(sides.size >= 3, true, "공원의 세 변 이상: " + [...sides].join(", "));
});

test("데마에 표: 처음 서는 곳에서 받는 자리까지, 받는 자리에서 주소마다 걸어갈 수 있고, 표의 거리는 그 길의 길이다", () => {
  assert.equal(Number.isFinite(grid.metresFrom(spawnSpots[0])(pickup)), true, "처음 서는 곳에서 받는 자리까지");
  const from = grid.metresFrom(pickup);
  for (const address of ADDRESSES) {
    const metres = from(spotOf(address.id));
    assert.equal(Number.isFinite(metres), true, address.id + "까지 걸어갈 수 없다");
    assert.equal(Math.abs(metres - address.metres) <= 1, true, address.id + "의 metres는 " + metres.toFixed(1) + "이어야 한다 (표: " + address.metres + ")");
    assert.equal(metres >= Math.hypot(address.at[0] - pickup.x, address.at[2] - pickup.z) - 0.2, true, address.id);
  }
  // The okamochi that waits at the cart blocks nobody's way: every other spot is reached as before.
  const open = walkGrid(walls).metresFrom(spawnSpots[0]);
  const shut = grid.metresFrom(spawnSpots[0]);
  for (const [name, spot] of Object.entries(otherSpots())) if (Number.isFinite(open(spot))) assert.equal(Number.isFinite(shut(spot)), true, name + "로 가는 길이 막혔다");
});

// ------------------------------------------------------------------ the rules
test("데마에 규칙: 시간, 빠르기, 흘리는 양은 모두 방의 규칙이고, 페이지는 인사에서 같은 값을 읽는다", () => {
  for (const [name, value] of Object.entries(DEMAE_RULES)) assert.equal(defaultRules[name], value, name);
  assert.equal(DEMAE_RULES.demaeWalkSpeed, AVATAR.walkSpeed, "걷는 빠르기는 페이지의 것");
  assert.equal(DEMAE_RULES.demaeRunSpeed, AVATAR.runSpeed, "달리는 빠르기는 페이지의 것");
  const told = publicRules({ ...defaultRules, demaeRunSpill: 9 });
  for (const name of demaePublic) assert.equal(told[name], name === "demaeRunSpill" ? 9 : DEMAE_RULES[name], name);
  assert.equal("demaeTo" in told, false, "테스트의 주소는 페이지에 알리지 않는다");
  assert.equal(Object.keys(publicRules({ cookMs: 1 })).some((name) => name.startsWith("demae")), false, "배달을 모르는 방은 말하지 않는다");
  assert.equal(protocolVersion, 1);
  for (const kind of ["demae", "demae_done", "demae_quit", "demae_bump"]) assert.equal(sendable(plays).includes(kind), true, kind);
  assert.equal(sendable(plays).includes("demae_watch"), false, "방이 스스로 하는 종류");
});

test("데마에 메시지: 페이지는 남은 국물만 말하고, 시간과 거리와 점수는 방이 정한다", () => {
  assert.deepEqual(readClientMessage(toServer.demae(87)).msg, { type: "demae", soup: 87 });
  assert.deepEqual(readClientMessage({ type: "demae", soup: 40, ms: 10, score: 999, rank: 1 }).msg, { type: "demae", soup: 40 });
  for (const soup of [-1, 101, 55.5, "80", null, undefined]) assert.equal(readClientMessage({ type: "demae", soup }).code, "soup", String(soup));
  assert.equal(readClientMessage({ type: "play", kind: "demae_watch" }).code, "kind", "방이 스스로 하는 종류는 보낼 수 없다");
});

// ------------------------------------------------------------------- starting
test("배달 가기: 포장마차 옆에 빈손으로 서 있는 손님이 받고, 오카모치를 든 모습과 가는 곳이 모두의 스냅숏에 보인다", () => {
  const { feed, join, me, refusal, take, room } = cart();
  join("far", { x: pickup.x + 2, z: pickup.z + 1 });
  assert.equal(refusal(take("far")), "far");
  join("near", { x: pickup.x + 0.5, z: pickup.z + 0.4 });
  const played = kindOf(take("near"), "played");
  assert.equal(played.play, "demae");
  assert.equal(addressIndex(played.to) >= 0, true, "방이 주소를 골라 모두에게 말한다");
  assert.equal(played.until, played.t + defaultRules.demaeLimitMs);
  assert.deepEqual([me("near").hold, me("near").demae], ["okamochi", addressIndex(played.to)]);
  assert.equal("demaeAt" in me("near") || "demaeJumps" in me("near"), false, "방이 지켜보는 것은 스냅숏에 없다");
  assert.equal(room.guests.get("near").demaeAt, played.t);
  assert.equal(refusal(take("near", 2000)), "carrying", "한 손님은 한 번에 하나");
  join("other", pickup);
  assert.equal(kindOf(take("other"), "played").play, "demae", "다른 손님은 저마다 배달한다");
  assert.equal(refusal(feed({ type: "play", id: "near", kind: "demae_done" })), "judge", "페이지가 보낸 결과는 받지 않는다");
  assert.equal(me("near").hold, "okamochi");
});

test("배달 가기: 의자에 앉은 손님, 줄에 선 손님, 벤치에 앉은 손님, 놀이에 낀 손님, 손에 캔을 든 손님은 받지 못한다", () => {
  const { feed, join, me, refusal, take, walk, room } = cart();
  join("seated", { x: stoolSpots[5].x, z: stoolSpots[5].z + 0.6 });
  feed({ type: "act", id: "seated", action: "sit", stool: 5 });
  assert.equal(me("seated").stool, 5);
  assert.equal(refusal(take("seated")), "pose");
  // The stools fill, and the next guest waits in the line.
  for (let n = 0; n < 5; n += 1) {
    join("s" + n, { x: stoolSpots[n].x, z: stoolSpots[n].z + 0.6 });
    feed({ type: "act", id: "s" + n, action: "sit", stool: n });
  }
  join("queued", { x: LINE.x, z: LINE.z });
  feed({ type: "act", id: "queued", action: "wait" });
  assert.deepEqual(snapshot(room).waiting, ["queued"]);
  assert.equal(refusal(take("queued")), "queued");
  const bench = world.play.bench.seats[0];
  join("benched", { x: bench.approach[0], z: bench.approach[2] });
  feed({ type: "play", id: "benched", kind: "bench", pick: 0 });
  assert.equal(me("benched").bench, 0);
  assert.equal(["pose", "far"].includes(refusal(take("benched"))), true);
  const vending = world.play.vending.stand.at;
  join("can", { x: vending[0], z: vending[2] });
  feed({ type: "play", id: "can", kind: "can" });
  walk("can", pickup);
  const full = kindOf(take("can"), "refused");
  assert.deepEqual([full.reason, full.held], ["full", "can"]);
  const circle = world.park.kankeri.circle;
  join("player", { x: circle.x, z: circle.z + 1 });
  assert.equal(kindOf(feed({ type: "play", id: "player", kind: "kankeri" }), "game").what, "gather");
  walk("player", pickup);
  assert.equal(refusal(take("player")), "playing", "모으는 동안에도");
  assert.equal(me("player").hold, undefined);
});

test("주소 고르기: 방이 고르고, 같은 손님에게 같은 곳을 두 번 잇달아 주지 않으며, 가까운 곳만 주지도 않는다", () => {
  const { join, take, feed, room } = cart({ demaeRestMs: 0 });
  join("a");
  const went = [];
  for (let n = 0; n < 120; n += 1) {
    const played = kindOf(take("a", 1300 + n * 7), "played");
    went.push(played.to);
    feed({ type: "play", id: "a", kind: "demae_quit" }, 600);
  }
  for (let n = 1; n < went.length; n += 1) assert.notEqual(went[n], went[n - 1], n + "번째 배달이 앞과 같은 곳");
  assert.deepEqual([...new Set(went)].sort(), ADDRESSES.map((address) => address.id).sort(), "모든 주소가 나온다");
  const far = went.filter((id) => addressById[id].metres > 40).length;
  assert.equal(far > 30 && far < 90, true, "먼 곳과 가까운 곳이 섞인다: " + far);
  for (let turn = 0; turn < 500; turn += 1) for (const last of [null, 0, 3, 7]) assert.notEqual(pickAddress(turn, last), last);
  assert.equal(room.guests.get("a").demaeLast, addressIndex(went.at(-1)));
  const fixed = cart({ demaeTo: numberOf("cafe"), demaeRestMs: 0 });
  fixed.join("b");
  for (let n = 0; n < 3; n += 1) {
    assert.equal(kindOf(fixed.take("b", 1500), "played").to, "cafe", "테스트의 방은 주소를 정해 둘 수 있다");
    fixed.feed({ type: "play", id: "b", kind: "demae_quit" }, 600);
  }
});

// ------------------------------------------------------------------- the soup
test("국물: 걸으면 그대로이고, 달리면 출렁임이 차오르며 흘리고, 짧게 끊어 달리면 덜 흘린다", () => {
  const tick = 1 / 60;
  const walked = freshBowl();
  for (let n = 0; n < 60 * 30; n += 1) carry(walked, tick, false);
  assert.equal(soupLeft(walked), 100, "걸어서는 한 방울도 흘리지 않는다");
  const ran = freshBowl();
  for (let n = 0; n < 60 * 10; n += 1) carry(ran, tick, true);
  assert.equal(ran.slosh, 1);
  assert.equal(soupLeft(ran) > 40 && soupLeft(ran) < 55, true, "10초를 내리 달리면 절반쯤: " + soupLeft(ran));
  const dash = freshBowl();
  for (let n = 0; n < 60; n += 1) carry(dash, tick, true);
  assert.equal(100 - dash.soup < 3, true, "1초 달리기는 조금만: " + (100 - dash.soup).toFixed(2));
  // The same ten seconds of running, cut into dashes with a walk between: the soup calms and less is lost.
  const paced = freshBowl();
  for (let dashes = 0; dashes < 8; dashes += 1) {
    for (let n = 0; n < 75; n += 1) carry(paced, tick, true);
    for (let n = 0; n < 45; n += 1) carry(paced, tick, false);
  }
  assert.equal(paced.soup > ran.soup + 20, true, "끊어 달리면 덜 흘린다: " + soupLeft(paced) + " 대 " + soupLeft(ran));
  // Flickering the run key is no trick: every start of a run lurches the bowl.
  const flicker = freshBowl();
  for (let n = 0; n < 60 * 10; n += 1) carry(flicker, tick, Math.floor(n / 6) % 2 === 0);
  assert.equal(flicker.spilt.run > 40, true, "깜빡이며 달리면 더 흘린다: " + flicker.spilt.run.toFixed(1));
  // One long step spills what many short ones do: the page's frame rate does not change the soup.
  const coarse = freshBowl();
  for (let n = 0; n < 20; n += 1) carry(coarse, 0.5, true);
  assert.equal(Math.abs(coarse.soup - ran.soup) < 0.01, true, "프레임 길이와 무관하다");
});

test("국물: 점프와 착지, 부딪힘은 한꺼번에 많이 흘리고, 국물은 0 아래로 내려가지 않는다", () => {
  const bowl = freshBowl();
  assert.equal(jolt(bowl, "jump"), DEMAE_RULES.demaeJumpSpill);
  assert.equal(bowl.slosh, 1, "그 뒤로는 한껏 출렁인다");
  assert.equal(jolt(bowl, "land"), DEMAE_RULES.demaeLandSpill);
  assert.equal(jolt(bowl, "bump"), DEMAE_RULES.demaeBumpSpill);
  assert.equal(jolt(bowl, "nothing"), 0);
  assert.equal(soupLeft(bowl), 100 - 10 - 5 - 12);
  assert.deepEqual(bowl.spilt, { run: 0, jump: 10, land: 5, bump: 12 });
  for (let n = 0; n < 20; n += 1) jolt(bowl, "bump");
  assert.equal(soupLeft(bowl), 0);
  assert.equal(carry(bowl, 5, true), 0, "빈 그릇은 더 흘리지 않는다");
  assert.equal(DEMAE_RULES.demaeJumpSpill + DEMAE_RULES.demaeLandSpill > 10 * DEMAE_RULES.demaeRunSpill * DEMAE_RULES.demaeSpillFloor, true, "점프 한 번이 조심스러운 달리기 10초보다 비싸다");
  const gentle = freshBowl();
  carry(gentle, 1, true, { demaeRunSpill: 0, demaeStartSpill: 0 });
  assert.equal(gentle.soup, 100, "규칙이 바뀌면 그대로 따른다");
});

test("점수: 남은 국물에 빠르기를 곱하고 길의 수당을 더한다. 걸어가면 국물만큼, 달리기만큼 빠르면 두 배다", () => {
  const { walk, run } = paceOf(38);
  assert.deepEqual([walk, Math.round(run * 100) / 100], [20, 11.18]);
  assert.deepEqual(scoreOf({ soup: 100, ms: 20 * second, metres: 38 }), { score: 100 + 23, speed: 0, way: 23 });
  assert.deepEqual(scoreOf({ soup: 100, ms: 60 * second, metres: 38 }), { score: 123, speed: 0, way: 23 }, "늦어도 국물 점수는 남는다");
  assert.deepEqual(scoreOf({ soup: 60, ms: run * second, metres: 38 }), { score: 120 + 23, speed: 1, way: 23 });
  assert.equal(scoreOf({ soup: 80, ms: ((walk + run) / 2) * second, metres: 38 }).score, 120 + 23);
  assert.deepEqual(scoreOf({ soup: 0, ms: run * second, metres: 38 }), { score: 0, speed: 1, way: 0 }, "빈 그릇은 0점");
  // A far door is not worth less than a near one: the same pace and the same soup score more for the longer way.
  const near = scoreOf({ soup: 80, ms: paceOf(24).walk * 0.8 * second, metres: 24 });
  const far = scoreOf({ soup: 80, ms: paceOf(72).walk * 0.8 * second, metres: 72 });
  assert.equal(near.speed, far.speed);
  assert.equal(far.score > near.score, true);
});

// ------------------------------------------------------------------ delivering
/** The room's clock when a guest who took a delivery could first be at \`id\`, walking: the table's metres at the walk's pace. */
const walkMs = (id) => Math.ceil(paceOf(addressById[id].metres).walk * second);

test("배달 왔습니다: 주소에 닿아 건네면 방이 시간과 국물로 점수를 매기고, 점수는 모두가, 시간과 국물과 순위는 그 손님만 듣는다", () => {
  const { join, take, walk, hand, me, room, feed, refusal } = cart({ demaeTo: numberOf("cafe") });
  join("a");
  join("b", { x: 0, z: 10 });
  take("a");
  walk("a", { x: 0, z: 12 }, walkMs("cafe") - 2000);
  assert.deepEqual(hand("a", 100).judged, { reason: "far" }, "주소에 닿기 전에는 건넬 수 없다");
  assert.equal(me("a").hold, "okamochi", "그릇은 아직 손에 있다");
  walk("a", spotOf("cafe"), 2000);
  const { judged, events } = hand("a", 100, 300);
  assert.equal(judged.to, "cafe");
  assert.deepEqual([judged.soup, judged.speed, judged.way], [100, 0, Math.round(24 * 0.6)]);
  assert.equal(judged.score, 100 + judged.way, "걸어서 가득 채운 그릇은 100점에 길의 수당");
  const played = kindOf(events, "played");
  assert.deepEqual([played.play, played.id, played.to, played.score, played.only], ["demae_done", "a", "cafe", judged.score, undefined]);
  assert.equal("soup" in played || "ms" in played, false);
  const own = kindOf(events, "delivered");
  assert.deepEqual([own.only, own.soup, own.ms, own.score, own.rank], ["a", 100, judged.ms, judged.score, null]);
  assert.deepEqual([me("a").hold, me("a").demae], [undefined, undefined], "손이 빈다");
  assert.equal(room.guests.get("a").demaeAt, 0);
  assert.deepEqual(hand("a", 100).judged, { reason: "noRound" }, "한 배달에 결과는 한 번");
  walk("a", pickup);
  const soon = kindOf(take("a", 1000), "refused");
  assert.deepEqual([soon.reason, soon.wait], ["tooSoon", defaultRules.demaeRestMs - 1000], "다음 배달은 3초 뒤에");
  assert.equal(kindOf(take("a", 2000), "played").play, "demae");
  assert.equal(refusal(feed({ type: "play", id: "b", kind: "demae_quit" })), "noRound");
});

test("배달 판정: 거리에 비해 너무 빠른 결과, 달린 시간과 방이 본 점프와 부딪힘에 비해 국물이 너무 많은 결과는 세지 않는다", () => {
  const address = addressById.jungle;
  const straight = Math.hypot(address.at[0] - pickup.x, address.at[2] - pickup.z) - DEMAE.reach;
  const carried = { to: addressIndex("jungle"), at: 1_000_000, x: pickup.x, z: pickup.z, jumps: 0, bumps: 0 };
  const at = (ms, soup, more = {}, pose = spotOf("jungle")) => judge({ soup, carried: { ...carried, ...more }, pose, now: carried.at + ms });
  const fastest = (straight / (DEMAE_RULES.demaeRunSpeed * DEMAE_RULES.demaeSpeedSlack)) * second;
  assert.deepEqual(judge({ soup: 100, carried: null, pose: pickup, now: 5 }), { reason: "noRound" });
  assert.deepEqual(at(fastest - 500, 0), { reason: "tooFast" }, "달려도 닿을 수 없는 시간");
  assert.deepEqual(at(3000, 100), { reason: "tooFast" }, "순간 이동");
  assert.equal(at(fastest + 500, 20).soup, 20, "한껏 달려 닿은 시간은 받는다");
  // In a run's time the soup cannot be full: the room knows how long the guest must have run.
  const runMs = Math.ceil(paceOf(address.metres).run * second);
  const most = mostSoup({ straight, ms: runMs });
  assert.equal(most < 90 && most > 60, true, "내리 달린 배달에 남을 수 있는 국물: " + most.toFixed(1));
  assert.deepEqual(at(runMs, 100), { reason: "soup" });
  assert.equal(at(runMs, Math.floor(most)).soup, Math.floor(most));
  assert.equal(mostSoup({ straight, ms: walkMs("jungle") }), 100, "걸어간 시간이면 가득일 수 있다");
  assert.equal(at(walkMs("jungle"), 100).score, 100 + Math.round(address.metres * 0.6));
  // Every jump and every bump the room saw cost theirs.
  assert.deepEqual(at(walkMs("jungle"), 100, { jumps: 2 }), { reason: "soup" });
  assert.equal(at(walkMs("jungle"), 83, { jumps: 2 }).soup, 83, "점프 둘이면 " + DEMAE.sure * 20 + "은 흘렸다");
  assert.deepEqual(at(walkMs("jungle"), 95, { bumps: 1 }), { reason: "soup" });
  assert.equal(at(walkMs("jungle"), 89, { bumps: 1 }).soup, 89);
  assert.deepEqual(at(walkMs("jungle"), 100, {}, { x: address.at[0] - 3, z: address.at[2] }), { reason: "far" });
  assert.deepEqual(at(DEMAE_RULES.demaeLimitMs + DEMAE.slackMs + 1, 100), { reason: "late" });
  assert.equal(at(DEMAE_RULES.demaeLimitMs + DEMAE.slackMs, 100).soup, 100, "링크가 늦은 만큼은 기다린다");
  // A room with other rules judges by them.
  assert.equal(judge({ soup: 100, carried, pose: spotOf("jungle"), now: carried.at + runMs, rules: { demaeRunSpill: 0, demaeStartSpill: 0 } }).soup, 100);
});

test("배달 판정: 방은 손님이 뛴 점프를 세고, 세지 않는 결과는 배달을 실패로 끝낸다", () => {
  const { join, take, walk, hand, me, feed, room } = cart({ demaeTo: numberOf("tavern") });
  join("a");
  take("a");
  for (let n = 0; n < 3; n += 1) feed({ type: "play", id: "a", kind: "jump", pick: 8 }, 700);
  assert.equal(room.guests.get("a").demaeJumps, 3, "방이 본 점프");
  walk("a", spotOf("tavern"), 6000);
  const { judged, events } = hand("a", 100);
  assert.deepEqual(judged, { reason: "soup" });
  const failed = kindOf(events, "undelivered");
  assert.deepEqual([failed.id, failed.to, failed.why, failed.only], ["a", "tavern", "soup", undefined]);
  assert.equal(kindOf(events, "played"), undefined, "점수는 없다");
  assert.equal(me("a").hold, undefined);
  feed({ type: "play", id: "a", kind: "jump", pick: 8 }, 700);
  assert.equal(room.guests.get("a").demaeJumps, 0, "배달하지 않는 손님의 점프는 세지 않는다");
});

// --------------------------------------------------------------------- ending
test("배달의 끝: 시간이 다 되면 실패이고, 그만두기로 언제든 내려놓으며, 방의 모두가 그 일을 듣는다", () => {
  const { join, take, feed, me, room, now } = cart({ demaeTo: numberOf("clock") });
  join("late");
  join("quits");
  const taken = kindOf(take("late"), "played");
  take("quits");
  const quit = kindOf(feed({ type: "play", id: "quits", kind: "demae_quit" }, 5000), "undelivered");
  assert.deepEqual([quit.id, quit.to, quit.why], ["quits", "clock", "quit"]);
  assert.equal(me("quits").hold, undefined);
  assert.equal(room.guests.get("quits").playAt.demae, now() + defaultRules.demaeRestMs);
  assert.deepEqual(feed({ type: "tick" }, defaultRules.demaeLimitMs - 5000 - 1), [], "한도 직전까지는 든 채로");
  assert.equal(me("late").hold, "okamochi");
  const failed = kindOf(feed({ type: "tick" }, DEMAE.slackMs + 1), "undelivered");
  assert.deepEqual([failed.id, failed.to, failed.why, failed.t - taken.t > defaultRules.demaeLimitMs], ["late", "clock", "late", true]);
  assert.deepEqual([me("late").hold, me("late").demae], [undefined, undefined]);
  const short = cart({ demaeLimitMs: 4000, demaeTo: numberOf("cafe") });
  short.join("a");
  short.take("a");
  assert.equal(kindOf(short.feed({ type: "tick" }, 4000 + DEMAE.slackMs), "undelivered").why, "late", "한도는 방의 규칙");
});

test("배달의 끝: 의자에 앉거나, 줄을 서거나, 놀이를 열거나 끼면 배달이 끝난다", () => {
  const { join, take, walk, feed, me, room } = cart({ demaeTo: numberOf("clock"), demaeRestMs: 0 });
  join("a");
  take("a");
  walk("a", { x: stoolSpots[0].x, z: stoolSpots[0].z + 0.6 }, 4000);
  const sat = feed({ type: "act", id: "a", action: "sit", stool: 0 });
  assert.deepEqual([kindOf(sat, "sat").id, kindOf(sat, "undelivered").why], ["a", "sat"]);
  assert.deepEqual([me("a").stool, me("a").hold], [0, undefined]);
  // The line.
  for (let n = 1; n < 6; n += 1) {
    join("s" + n, { x: stoolSpots[n].x, z: stoolSpots[n].z + 0.6 });
    feed({ type: "act", id: "s" + n, action: "sit", stool: n });
  }
  join("b");
  take("b", 1500);
  walk("b", { x: LINE.x, z: LINE.z }, 3000);
  assert.equal(kindOf(feed({ type: "act", id: "b", action: "wait" }), "undelivered").why, "line");
  assert.equal(me("b").hold, undefined);
  // The game on the field: the one who opens it and the one who joins.
  const circle = world.park.kankeri.circle;
  join("c");
  join("d");
  take("c", 1500);
  take("d");
  walk("c", { x: circle.x, z: circle.z + 1 }, 30000);
  walk("d", { x: circle.x + 0.6, z: circle.z + 1 });
  const opened = feed({ type: "play", id: "c", kind: "kankeri" });
  assert.deepEqual([kindOf(opened, "game").what, kindOf(opened, "undelivered").id, kindOf(opened, "undelivered").why], ["gather", "c", "game"]);
  assert.equal(me("d").hold, "okamochi", "끼지 않은 손님의 배달은 그대로");
  assert.equal(kindOf(feed({ type: "play", id: "d", kind: "kankeri" }, 500), "undelivered").why, "game");
  assert.equal(room.game.players.length, 2);
});

test("배달의 끝: 그릇을 들고 멀리 가 버린 채 오래 있으면 실패이고, 돌아오면 다시 센다. 방을 나가면 배달도 사라진다", () => {
  const { join, take, walk, feed, me, room } = cart({ demaeTo: numberOf("tavern") });
  join("a");
  take("a");
  const away = spotOf("jungle");
  walk("a", away, 20000);
  assert.equal(room.guests.get("a").demaeOffAt > 0, true, "선술집 배달을 들고 공원 끝에 있다");
  assert.equal(kindOf(feed({ type: "tick" }, defaultRules.demaeStrayMs - 1000), "undelivered"), undefined);
  walk("a", { x: 0, z: 10 }, 500);
  assert.equal(room.guests.get("a").demaeOffAt, 0, "돌아오면 다시 센다");
  walk("a", away, 5000);
  assert.equal(kindOf(feed({ type: "tick" }, defaultRules.demaeStrayMs - 1), "undelivered"), undefined);
  assert.equal(kindOf(feed({ type: "tick" }, 1), "undelivered").why, "stray");
  assert.equal(me("a").hold, undefined);
  join("b");
  take("b", 4000);
  const left = feed({ type: "leave", id: "b" });
  assert.equal(kindOf(left, "left").id, "b");
  assert.equal(snapshot(room).guests.some((guest) => guest.id === "b"), false);
  // A guest whose socket closed is passed over until they are back, or gone.
  join("c");
  take("c", 4000);
  feed({ type: "drop", id: "c" });
  assert.equal(kindOf(feed({ type: "tick" }, defaultRules.demaeLimitMs + 5000), "undelivered"), undefined);
  assert.equal(kindOf(feed({ type: "back", id: "c" }, 100), "undelivered").why, "late", "돌아오면 그때 끝난다");
});

test("툭 치기: 배달 중인 손님 곁에서만 할 수 있는 장난이고, 방이 세어 두어 결과에 반영하며, 장난 받지 않는 손님에게는 못 한다", () => {
  const { join, take, walk, hand, feed, refusal, room } = cart({ demaeTo: numberOf("cafe") });
  join("a");
  join("b", { x: pickup.x + 0.8, z: pickup.z });
  join("calm", pickup, { calm: true });
  assert.equal(refusal(feed({ type: "play", id: "b", kind: "demae_bump", target: "a" })), "noRound", "배달하지 않는 손님은 칠 수 없다");
  take("a");
  take("calm");
  const bumped = kindOf(feed({ type: "play", id: "b", kind: "demae_bump", target: "a" }, 4100), "played");
  assert.deepEqual([bumped.play, bumped.id, bumped.to], ["demae_bump", "b", "a"]);
  assert.equal(room.guests.get("a").demaeBumps, 1);
  assert.equal(refusal(feed({ type: "play", id: "b", kind: "demae_bump", target: "calm" }, 4100)), "calm");
  walk("b", { x: pickup.x + 4, z: pickup.z + 3 });
  assert.equal(refusal(feed({ type: "play", id: "b", kind: "demae_bump", target: "a" }, 4100)), "far");
  walk("a", spotOf("cafe"), walkMs("cafe"));
  assert.deepEqual(hand("a", 100).judged, { reason: "soup" }, "부딪히고도 가득일 수는 없다");
});

// ------------------------------------------------------------------ the server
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
  const base = "127.0.0.1:" + server.address().port;
  const sockets = [];
  t.after(() => {
    for (const ws of sockets) ws.terminate();
    rooms.shutdown();
    server.close();
  });
  function guest(room, hello = {}) {
    const ws = new WebSocket("ws://" + base + "/room?room=" + room);
    sockets.push(ws);
    const seen = { messages: [], state: null, welcome: null };
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw);
      seen.messages.push(msg);
      if (msg.type === "state" || msg.type === "welcome") seen.state = msg.state;
      if (msg.type === "welcome") seen.welcome = msg;
    });
    ws.on("open", () => ws.send(JSON.stringify({ type: "hello", token: "demae-token-" + String(++serial).padStart(8, "0"), name: "손님", ...hello })));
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
    seen.after = (from, pick) => seen.until((msg) => seen.messages.indexOf(msg) >= from && pick(msg));
    seen.at = (spot) => seen.send({ type: "move", x: spot.x, z: spot.z, yaw: 0, moving: false });
    /** Walks to the cart's flank and takes a delivery; resolves with the room's \`played\` or \`refused\`. */
    seen.take = async () => {
      const from = seen.messages.length;
      seen.at(pickup);
      seen.send({ type: "play", kind: "demae" });
      return seen.after(from, (msg) => msg.type === "event" && ["played", "refused"].includes(msg.event.kind) && msg.event.play === "demae");
    };
    return seen;
  }
  const http = (path) => fetch("http://" + base + path);
  const client = (room, options = {}) => {
    const made = connectRoom({ url: "ws://" + base + "/room", room, name: "하루", WebSocket, ...options });
    t.after(() => made.close());
    return made;
  };
  return { guest, http, clock, client };
}

const event = (kind, extra = () => true) => (msg) => msg.type === "event" && msg.event.kind === kind && extra(msg.event);

test("서버: 건넨 그릇을 판정해 소속의 오늘 밤 기록으로 세고, 모든 포장마차가 새 순위를 듣고, GET /festival에 나온다", async (t) => {
  const { guest, http, clock } = await openServer(t, { demaeTo: numberOf("cafe") });
  const carrier = guest("demae-a", { name: "하루", aff: { campus: "서울", cls: 3 } });
  const neighbour = guest("demae-a", { name: "옆 손님" });
  const elsewhere = guest("demae-b", { name: "다른 포장마차" });
  await Promise.all([carrier.ready(), neighbour.ready(), elsewhere.ready()]);
  for (const name of demaePublic) assert.equal(carrier.welcome.rules[name], defaultRules[name], "인사의 " + name);
  assert.equal(carrier.welcome.v, 1);
  assert.equal(carrier.welcome.plays.includes("demae"), true);

  const taken = await carrier.take();
  assert.deepEqual([taken.event.kind, taken.event.to], ["played", "cafe"]);
  await neighbour.until(() => neighbour.state.guests.find((one) => one.id === carrier.welcome.id)?.hold === "okamochi", "옆 손님이 오카모치를 봄");
  assert.equal(neighbour.state.guests.find((one) => one.id === carrier.welcome.id).demae, addressIndex("cafe"));

  // Too soon for the distance: refused, and the delivery has failed.
  carrier.at(spotOf("cafe"));
  const early = carrier.messages.length;
  carrier.send({ type: "demae", soup: 100 });
  const refused = await carrier.after(early, event("refused"));
  assert.deepEqual([refused.event.action, refused.event.reason], ["demae", "tooFast"]);
  const failed = await neighbour.until(event("undelivered"));
  assert.deepEqual([failed.event.id, failed.event.why], [carrier.welcome.id, "tooFast"]);
  await carrier.until(() => carrier.me()?.hold === undefined, "실패한 뒤 손이 빔");
  assert.equal((await (await http("/festival")).json()).leaderboards.demae, undefined, "세지 않은 배달은 순위에 없다");

  clock.skew += defaultRules.demaeRestMs;
  assert.equal((await carrier.take()).event.kind, "played");
  clock.skew += walkMs("cafe");
  carrier.at(spotOf("cafe"));
  const from = carrier.messages.length;
  carrier.send({ type: "demae", soup: 92, score: 9999 });
  const delivered = await carrier.after(from, event("delivered"));
  assert.equal(delivered.event.soup, 92);
  assert.equal(delivered.event.score, 92 + 14, "걸어서 92%: 92점에 길의 수당 14점");
  assert.deepEqual([delivered.event.to, delivered.event.rank, delivered.event.speed], ["cafe", 1, 0]);
  const shout = await neighbour.until(event("played", (e) => e.play === "demae_done"));
  assert.deepEqual([shout.event.to, shout.event.score, shout.event.soup, shout.event.rank], ["cafe", 106, undefined, undefined], "옆 손님은 점수만 듣는다");
  assert.equal(neighbour.messages.some(event("delivered")), false);
  const heard = await elsewhere.until((msg) => msg.type === "board");
  assert.equal(heard.game, "demae");
  assert.deepEqual(heard.standings.classes, [{ campus: "서울", cls: 3, best: 106, total: 106, plays: 1 }]);
  assert.ok(!JSON.stringify(heard).includes("하루") && !JSON.stringify(heard).includes("demae-a"), "이름과 방 코드는 건너가지 않는다");
  const listed = await (await http("/festival")).json();
  assert.deepEqual(listed.leaderboards.demae.classes.map((row) => [row.campus, row.cls, row.best]), [["서울", 3, 106]]);

  const twice = carrier.messages.length;
  carrier.send({ type: "demae", soup: 92 });
  assert.equal((await carrier.after(twice, event("refused"))).event.reason, "noRound", "한 배달에 결과는 한 번");
});

test("서버: 주소에 닿기 전의 그릇은 거절만 하고 배달은 이어지며, 소속이 없는 손님은 배달하되 순위에 오르지 않는다", async (t) => {
  const { guest, http, clock } = await openServer(t, { demaeTo: numberOf("tavern") });
  const plain = guest("demae-c");
  await plain.ready();
  await plain.take();
  clock.skew += walkMs("tavern");
  const short = plain.messages.length;
  plain.send({ type: "demae", soup: 100 });
  assert.equal((await plain.after(short, event("refused"))).event.reason, "far");
  assert.equal(plain.me().hold, "okamochi", "그릇은 아직 손에 있다");
  plain.at(spotOf("tavern"));
  const from = plain.messages.length;
  plain.send({ type: "demae", soup: 100 });
  const delivered = await plain.after(from, event("delivered"));
  assert.deepEqual([delivered.event.soup, delivered.event.rank], [100, null]);
  assert.equal((await (await http("/festival")).json()).leaderboards.demae, undefined, "소속이 없으면 순위에 없다");
});

test("방 연결: demae로 그릇을 건네고 다른 포장마차의 순위를 board로 들으며, 혼자 있는 방에서도 배달은 되고 기록만 없다", async (t) => {
  const { client, clock } = await openServer(t, { demaeTo: numberOf("tavern") });
  const a = client("demae-rc", { aff: { campus: "구미", cls: 4 } });
  const b = client("demae-rc-2");
  const boards = [];
  b.on("board", (message) => boards.push(message));
  for (const one of [a, b]) await new Promise((resolve) => (one.status === "online" ? resolve() : one.on("status", (status) => status === "online" && resolve())));
  assert.equal(a.rules.demaeRunSpill, defaultRules.demaeRunSpill, "페이지는 방의 규칙으로 흘린다");
  const answers = [];
  a.on("event", (told) => ["played", "delivered", "undelivered", "refused"].includes(told.kind) && answers.push(told));
  const settle = async (pick) => {
    for (let n = 0; n < 200 && !answers.some(pick); n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  };
  a.move({ x: pickup.x, z: pickup.z, yaw: 0, moving: false });
  a.play("demae");
  await settle((told) => told.play === "demae");
  clock.skew += walkMs("tavern");
  a.move({ x: spotOf("tavern").x, z: spotOf("tavern").z, yaw: 0, moving: false });
  a.demae(77);
  await settle((told) => told.kind === "delivered");
  for (let n = 0; n < 100 && !boards.length; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(answers.map((told) => told.kind), ["played", "played", "delivered"]);
  assert.deepEqual([boards[0]?.game, boards[0]?.standings.classes[0]?.cls], ["demae", 4]);

  let now = Date.now();
  const alone = connectRoom({ name: "혼자", room: "solo", WebSocket: undefined, rules: { demaeTo: numberOf("tavern") }, now: () => now });
  t.after(() => alone.close());
  const told = [];
  alone.on("event", (one) => ["played", "delivered", "undelivered", "refused"].includes(one.kind) && told.push(one));
  await new Promise((resolve) => (alone.status === "offline" ? resolve() : alone.on("status", (status) => status === "offline" && resolve())));
  alone.move({ x: pickup.x, z: pickup.z, yaw: 0, moving: false });
  alone.play("demae");
  await new Promise((resolve) => setTimeout(resolve, 30));
  now += walkMs("tavern");
  alone.move({ x: spotOf("tavern").x, z: spotOf("tavern").z, yaw: 0, moving: false });
  alone.demae(100);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(told.map((one) => [one.kind, one.play ?? null, one.rank ?? null]), [["played", "demae", null], ["played", "demae_done", null], ["delivered", null, null]]);
});
