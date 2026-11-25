import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { LINE, calledSpot, lineSlot } from "../shared/line.js";
import { places, plays } from "../shared/play.js";
import { cleanLook, inputFor, parseClientMessage, protocolVersion, sendable, toServer } from "../shared/protocol.js";
import { ALLEY, RALLY, STANDS, fullAt, hasSeal, readSeals, sealCount, sealIds, sealsOf, standBox, standById, standDistricts, standIndex, useSpot, withSeal } from "../shared/rally.js";
import { createRoom, defaultRules, keepsake, reduce, snapshot, spawnSpots, stoolSpots } from "../shared/room-core.js";
import { DISTRICTS, STREET, districtAt, onStreet } from "../shared/street.js";
import { colBoxes } from "../tools/col-boxes.mjs";

const { world } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));
const look = { body: "a", scarf: "#c0563f" };
const RADIUS = 0.27;
const ids = STANDS.map((stand) => stand.id);

/** A room with guests who walk to stands and press, as their pages' messages would arrive. */
function rally(rules = {}) {
  const room = createRoom({ code: "rally", rules });
  const log = [];
  let now = 1_764_000_000_000;
  const feed = (input, wait = 0) => {
    const events = reduce(room, input, (now += wait));
    log.push(...events);
    return events;
  };
  const kit = {
    room,
    log,
    feed,
    guest: (id) => snapshot(room).guests.find((guest) => guest.id === id),
    /** A hello as the page sends it, read as the server reads it, and joined. */
    join(id, { at = { x: 0, z: 10 }, ...hello } = {}) {
      const parsed = parseClientMessage(JSON.stringify(toServer.hello({ name: id, look, token: "t".repeat(24), at: { ...at, yaw: 0 }, ...hello })));
      assert.equal(parsed.ok, true, parsed.code);
      return feed(inputFor.hello(parsed.msg, id));
    },
    /** Walks to where a guest presses at `stand`, `off` metres short of it. */
    walkTo(id, stand, off = 0) {
      const spot = useSpot(standById[stand]);
      return feed({ type: "move", id, x: spot.x + Math.sin(spot.yaw + Math.PI) * off, z: spot.z + Math.cos(spot.yaw + Math.PI) * off, yaw: spot.yaw, moving: false }, 200);
    },
    press(id, stand, pick = standIndex(stand)) {
      const parsed = parseClientMessage(JSON.stringify(toServer.play("goshuin", { pick })));
      assert.equal(parsed.ok, true, parsed.code);
      return feed(inputFor.play(parsed.msg, id), RALLY.restMs + 100);
    },
    stamp(id, stand) {
      kit.walkTo(id, stand);
      return kit.press(id, stand);
    },
    wait: (ms) => feed({ type: "tick" }, ms),
  };
  return kit;
}

const played = (events) => events.filter((event) => event.kind === "played" && event.play === "goshuin");
const refusal = (events) => events.find((event) => event.kind === "refused")?.reason ?? null;

test("고슈인: 스탬프대 앞에 선 손님만 도장을 찍고, 방의 모두가 그 일을 듣는다", () => {
  const r = rally();
  r.join("haru");
  r.join("mina");
  r.walkTo("haru", "cart", 2.5);
  assert.equal(refusal(r.press("haru", "cart")), "far", "두어 걸음 밖에서는 찍지 못한다");
  assert.equal(r.guest("haru").seals, undefined, "찍지 못한 책은 스냅숏에 없다");
  r.walkTo("haru", "cart", 0.5);
  const [event] = played(r.press("haru", "cart"));
  assert.deepEqual({ id: event.id, stand: event.stand, only: event.only, full: event.full }, { id: "haru", stand: "cart", only: undefined, full: undefined });
  assert.equal(hasSeal(r.guest("haru").seals, standIndex("cart")), true, "스냅숏이 찍은 도장을 알린다");
  assert.equal(r.guest("mina").seals, undefined, "다른 손님의 책은 그대로다");
  assert.equal(r.guest("haru").look.seal, undefined, "한 장으로는 표가 붙지 않는다");
});

test("고슈인: 같은 스탬프대에서는 한 번만 찍힌다", () => {
  const r = rally();
  r.join("haru");
  assert.equal(played(r.stamp("haru", "festival")).length, 1);
  const again = r.press("haru", "festival");
  assert.equal(refusal(again), "stamped");
  assert.equal(played(again).length, 0);
  assert.equal(sealCount(r.guest("haru").seals), 1);
  assert.equal(played(r.stamp("haru", "lane")).length, 1, "다른 스탬프대에서는 찍힌다");
});

test("고슈인: 표에 없는 스탬프대, 의자에 앉은 손님, 벤치에 앉은 손님은 찍지 못한다", () => {
  const r = rally();
  r.join("haru");
  r.walkTo("haru", "cart");
  assert.equal(refusal(r.press("haru", "cart", STANDS.length)), "pick", "표 밖의 번호");
  assert.equal(parseClientMessage(JSON.stringify({ type: "play", kind: "goshuin", pick: 64 })).ok, false);
  assert.equal(parseClientMessage(JSON.stringify({ type: "play", kind: "goshuin", pick: "cart" })).ok, false);
  assert.equal(refusal(r.feed({ type: "play", id: "haru", kind: "goshuin" }, 2000)), "pick", "번호 없이");
  assert.equal(r.guest("haru").seals, undefined);
  // The stand by the cat's bench is within reach of nobody who sits.
  r.feed({ type: "move", id: "haru", x: stoolSpots[0].x, z: 1.9, yaw: Math.PI, moving: false }, 200);
  r.feed({ type: "act", id: "haru", action: "sit", stool: 0 }, 200);
  assert.equal(refusal(r.press("haru", "cart")), "pose");
});

test("고슈인: 책은 끊겼다 돌아와도, 새로 방문해도 손님의 것이다", () => {
  const r = rally();
  r.join("haru");
  r.stamp("haru", "cart");
  r.stamp("haru", "cat");
  // The server takes a guest out and puts them back in one breath (room.js `enter`): what the room knew comes along.
  const kept = keepsake(r.room, "haru");
  r.feed({ type: "leave", id: "haru" });
  r.feed({ type: "join", id: "haru", name: "haru", look, at: { x: 0, z: 10, yaw: 0 }, kept });
  assert.deepEqual(sealIds(r.guest("haru").seals), ["cart", "cat"]);
  assert.equal(refusal(r.stamp("haru", "cart")), "stamped");

  // A new visit is a new guest to the room: the page says what its book has, by id.
  const next = rally();
  next.join("haru", { seals: ["cart", "lane", "no-such-stand"] });
  assert.deepEqual(sealIds(next.guest("haru").seals), ["cart", "lane"], "아는 스탬프대만 받는다");
  assert.equal(refusal(next.stamp("haru", "lane")), "stamped", "지난 방문에 찍은 곳은 다시 찍히지 않는다");
  assert.equal(played(next.stamp("haru", "cat")).length, 1);
  assert.deepEqual(sealIds(next.guest("haru").seals), ["cart", "cat", "lane"]);

  assert.equal(parseClientMessage(JSON.stringify(toServer.hello({ name: "x", look, token: "t".repeat(24) }))).ok, true, "책이 없는 예전 화면의 인사");
  for (const seals of ["cart", [1, 2], Array(100).fill("cart")])
    assert.equal(parseClientMessage(JSON.stringify({ type: "hello", v: 1, token: "t".repeat(24), seals })).code, "seals");
  assert.equal(Buffer.byteLength(JSON.stringify(toServer.hello({ name: "가".repeat(12), look: { ...look, star: true, seal: true }, token: "t".repeat(64), id: "a".repeat(16), at: { x: -123.456, z: 123.456, yaw: -3.14159 }, carry: { stool: 5, visit: { phase: "served", dish: "miso_butter", remaining: 5 } }, adopt: true, calm: true, aff: { campus: "부울경", cls: 30 }, seals: ids }))) < 1024, true, "꽉 찬 책을 실은 인사도 한 메시지에 든다");
});

test("고슈인: 책을 다 채우면 방의 모두가 한 번 듣고, 그 손님은 표를 달고 다닌다", () => {
  const r = rally();
  r.join("haru");
  r.join("mina");
  const told = [];
  for (const id of ids) told.push(...played(r.stamp("haru", id)));
  assert.equal(told.length, STANDS.length);
  assert.deepEqual(told.filter((event) => event.full).map((event) => event.stand), [ids.at(-1)], "마지막 도장에서 한 번");
  assert.equal(told.at(-1).only, undefined, "혼자만 듣는 일이 아니다");
  assert.equal(r.guest("haru").look.seal, true);
  assert.equal(r.guest("mina").look.seal, undefined);
  assert.equal(sealCount(r.guest("haru").seals), STANDS.length);
  for (const id of ids) assert.equal(refusal(r.press("haru", id)) !== null, true);
  assert.equal(r.log.filter((event) => event.full).length, 1, "다시 눌러도 또 알리지 않는다");
});

test("고슈인: 다 채운 표는 다음 방문에도 달려 있고, 다시 알리지 않는다", () => {
  assert.deepEqual(cleanLook({ ...look, seal: true }, "seed"), { ...look, seal: true });
  assert.deepEqual(cleanLook({ ...look, seal: "yes" }, "seed"), look);
  const r = rally();
  const events = r.join("haru", { look: { ...look, seal: true }, seals: ids });
  assert.equal(r.guest("haru").look.seal, true);
  assert.equal(events.some((event) => event.full), false);
  // A book that is full by what the page says is marked, even from a page that forgot to say so.
  r.join("mina", { seals: ids });
  assert.equal(r.guest("mina").look.seal, true);
  // A full book of an earlier, smaller table keeps its mark while the new pages are empty.
  const grown = rally();
  grown.join("haru", { look: { ...look, seal: true }, seals: ids.slice(0, 3) });
  assert.equal(grown.guest("haru").look.seal, true);
  assert.equal(played(grown.stamp("haru", ids[3]))[0].full, undefined);
});

test("고슈인: 규칙으로 줄인 랠리는 그만큼에서 끝나고, 그 뒤의 도장은 다시 알리지 않는다", () => {
  assert.equal(defaultRules.goshuinFull, STANDS.length);
  assert.equal(fullAt({ goshuinFull: 2 }), 2);
  assert.equal(fullAt({ goshuinFull: 999 }), STANDS.length);
  assert.equal(fullAt({ goshuinFull: 0 }), STANDS.length);
  const r = rally({ goshuinFull: 2 });
  r.join("haru");
  assert.equal(played(r.stamp("haru", "festival"))[0].full, undefined);
  assert.equal(played(r.stamp("haru", "park"))[0].full, true);
  assert.equal(r.guest("haru").look.seal, true);
  assert.equal(played(r.stamp("haru", "clock"))[0].full, undefined);
});

test("고슈인: 프로토콜 판은 그대로이고, 방은 이 종류를 받는다고 인사에서 말한다", () => {
  assert.equal(protocolVersion, 1);
  assert.equal(sendable(plays).includes("goshuin"), true);
  assert.equal(places.goshuin.length, STANDS.length);
  // A room of the build before the rally keeps its guests: its table has no such kind, and nothing is refused aloud.
  const { goshuin, ...before } = plays;
  const old = createRoom({ code: "old", plays: before });
  reduce(old, { type: "join", id: "haru", name: "haru", look, seals: ["cart"] }, 1000);
  assert.deepEqual(reduce(old, { type: "play", id: "haru", kind: "goshuin", pick: 0 }, 2000), []);
});

test("고슈인: 도장을 세는 수는 표의 순서를 따르고 서른한 곳을 넘어도 센다", () => {
  let seals = 0;
  for (const n of [0, 5, 31, 40]) seals = withSeal(seals, n);
  assert.deepEqual([0, 5, 31, 40, 1, 32].map((n) => hasSeal(seals, n)), [true, true, true, true, false, false]);
  assert.equal(withSeal(seals, 5), seals);
  assert.deepEqual(sealIds(sealsOf(["swings", "cart", "cart", "nowhere"])), ["cart", "swings"]);
  assert.deepEqual(readSeals(["cart", "nowhere", "cart"]), ["cart"]);
  assert.equal(readSeals("cart"), null);
});

// ---- the table against the map ----

const parkBoxes = Array.isArray(world.park.boxes) ? world.park.boxes : Object.entries(world.park.boxes).map(([name, box]) => ({ name, ...box }));
const colliders = [...(await colBoxes("alley")), ...(await colBoxes("yatai")), ...(await colBoxes("festival")), ...parkBoxes];
/** Metres from (x, z) to an upright box: 0 inside it. */
const gapTo = (box, x, z) => Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ));
const overlap = (a, b, slack = 0) => a.minX < b.maxX + slack && a.maxX > b.minX - slack && a.minZ < b.maxZ + slack && a.maxZ > b.minZ - slack;
const rectOf = ({ minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ });
const grown = (rect, by) => ({ minX: rect.minX - by, maxX: rect.maxX + by, minZ: rect.minZ - by, maxZ: rect.maxZ + by });
const inRect = (rect, x, z) => x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
const xz = ([x, , z]) => ({ x, z });

/** Every spot of the map a guest is sent to or stands at for something else, by name. */
function knownSpots() {
  const { play, festival, park } = world;
  const spots = {
    vending: xz(play.vending.stand.at),
    ...Object.fromEntries(play.bench.seats.map((seat, n) => ["bench" + n, xz(seat.approach)])),
    ...Object.fromEntries(play.catPerches.filter((perch) => perch.pet).map((perch) => ["pet_" + perch.id, xz(perch.pet.at)])),
    snowman: xz(play.snowman.build.at),
    takoyaki: xz(festival.takoyaki.customer.at),
    goldfish: xz(festival.goldfish.use.at),
    pray: xz(festival.shrine.pray.at),
    ema: xz(festival.ema.use.at),
    review: xz(festival.reviewBoard.use.at),
    shooting: xz(festival.shooting.use.at),
    ...Object.fromEntries(Object.entries(park.spots).map(([name, at]) => ["park_" + name, xz(at)])),
    ...Object.fromEntries(Object.entries(park.hides).map(([name, at]) => ["hide_" + name, xz(at)])),
    kankeriCan: { x: park.kankeri.circle.x, z: park.kankeri.circle.z + 1 },
    keidoroGate: { x: park.keidoro.gate.x, z: park.keidoro.gate.z + 0.6 },
    darumaStand: park.daruma.stand,
    ...Object.fromEntries(stoolSpots.map((spot, n) => ["stool" + n, { x: spot.x, z: spot.z + 0.75 }])),
    ...Object.fromEntries(Array.from({ length: LINE.places }, (_, n) => ["line" + n, xz(lineSlot(n).at)])),
    ...Object.fromEntries(stoolSpots.map((spot, n) => ["called" + n, xz(calledSpot(n).at)])),
    ...Object.fromEntries(spawnSpots.map((spot, n) => ["spawn" + n, spot])),
  };
  return spots;
}

/**
 * Which of `targets` a guest's body (a disc of RADIUS) can walk to from the
 * first spawn spot, on the walkable outline past every box of `walls`: a
 * flood over a 0.1 m grid.
 */
function reachable(walls, targets) {
  const CELL = 0.1;
  const minX = Math.min(...STREET.map((rect) => rect.minX));
  const minZ = Math.min(...STREET.map((rect) => rect.minZ));
  const cols = Math.ceil((Math.max(...STREET.map((rect) => rect.maxX)) - minX) / CELL) + 1;
  const rows = Math.ceil((Math.max(...STREET.map((rect) => rect.maxZ)) - minZ) / CELL) + 1;
  const open = new Uint8Array(cols * rows);
  // A box whose foot is off the ground (the kettle on the bench) stops nobody's feet.
  const solid = walls.filter((box) => (box.minY ?? 0) < 0.3);
  for (let row = 0; row < rows; row += 1)
    for (let col = 0; col < cols; col += 1) {
      const [x, z] = [minX + col * CELL, minZ + row * CELL];
      open[row * cols + col] = onStreet(x, z) && !solid.some((box) => gapTo(box, x, z) < RADIUS) ? 1 : 0;
    }
  const cellOf = ({ x, z }) => Math.round((z - minZ) / CELL) * cols + Math.round((x - minX) / CELL);
  const seen = new Uint8Array(cols * rows);
  const queue = [cellOf(spawnSpots[0])];
  seen[queue[0]] = 1;
  for (let head = 0; head < queue.length; head += 1) {
    const at = queue[head];
    for (const step of [1, -1, cols, -cols]) {
      const next = at + step;
      if (next < 0 || next >= open.length || seen[next] || !open[next]) continue;
      if (Math.abs(step) === 1 && Math.floor(next / cols) !== Math.floor(at / cols)) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  // A spot counts when a cell beside it does: spots sit between grid points.
  const near = (spot) => [0, 1, -1, cols, -cols, cols + 1, cols - 1, -cols + 1, -cols - 1].some((step) => seen[cellOf(spot) + step] === 1);
  return Object.fromEntries(Object.entries(targets).map(([name, spot]) => [name, near(spot)]));
}

test("고슈인 표: 일곱 곳 이상이고 그 가운데 셋 이상이 공원에 있으며, 스탬프대마다 이름과 도장 글자가 있다", () => {
  assert.equal(STANDS.length >= 7, true);
  assert.equal(STANDS.length <= RALLY.most && STANDS.length <= 64, true, "pick과 seals에 드는 수");
  assert.equal(new Set(ids).size, STANDS.length, "id는 하나씩");
  assert.equal(STANDS.filter((stand) => stand.district === "park").length >= 3, true);
  assert.equal(STANDS.filter((stand) => stand.district === ALLEY).length >= 3, true);
  for (const stand of STANDS) {
    assert.match(stand.id, /^[a-z][a-z0-9_]{1,23}$/, stand.id);
    assert.equal(standDistricts.includes(stand.district), true, stand.id + "의 구역");
    assert.equal([...stand.seal.kanji].length >= 1 && [...stand.seal.kanji].length <= 2, true, stand.id + "의 도장 글자");
    assert.match(stand.seal.kanji, /^\p{Script=Han}+$/u, stand.id);
    assert.equal(stand.seal.name.length > 0 && stand.seal.ja.length > 0, true, stand.id);
    assert.equal(Math.abs(Math.sin(stand.facing * 2)) < 1e-9, true, stand.id + "는 벽을 따라 선다");
  }
  assert.equal(new Set(STANDS.map((stand) => stand.seal.kanji)).size, STANDS.length, "도장 글자는 겹치지 않는다");
  assert.equal(RALLY.box.height > 0.53, true, "뛰어 올라설 수 없는 높이");
});

test("고슈인 표: 스탬프대와 그 앞자리는 제 구역의 걸을 수 있는 땅 위에 있고, 벽과 물건에 닿지 않는다", () => {
  for (const stand of STANDS) {
    const box = standBox(stand);
    const spot = useSpot(stand);
    const district = stand.district === ALLEY ? null : DISTRICTS.find((entry) => entry.name === stand.district);
    for (const [x, z] of [[box.minX, box.minZ], [box.minX, box.maxZ], [box.maxX, box.minZ], [box.maxX, box.maxZ], [spot.x, spot.z]]) {
      assert.equal(onStreet(x, z), true, stand.id + ": 걸을 수 있는 땅 밖");
      assert.equal(districtAt(x, z), district, stand.id + ": 표가 말한 구역의 땅이 아니다");
    }
    for (const wall of colliders) {
      assert.equal(overlap(box, wall, 0.02), false, stand.id + "가 " + wall.name + "에 닿는다");
      if ((wall.minY ?? 0) < 0.3) assert.equal(gapTo(wall, spot.x, spot.z) >= RADIUS, true, stand.id + "의 앞자리가 " + wall.name + "에 닿는다");
    }
    assert.equal(gapTo(box, spot.x, spot.z) >= RADIUS, true, stand.id + "의 앞자리가 스탬프대 안이다");
    assert.equal(Math.hypot(spot.x - places.goshuin[standIndex(stand.id)].x, spot.z - places.goshuin[standIndex(stand.id)].z) < 1e-9, true);
  }
});

test("고슈인 표: 놀이 자리(마당, 깡통차기의 원과 우리, 다루마상의 선과 칸, 사격 칸)와 줄, 의자, 다른 자리를 비켜 서 있다", () => {
  const { park, festival } = world;
  const circle = park.kankeri.circle;
  const fields = {
    마당: grown(rectOf(park.field), 0.3),
    우리: grown(rectOf(park.kankeri.pen), 1),
    "다루마상 칸": grown(rectOf(park.daruma.box), 1),
    "다루마상 선": grown({ minX: park.daruma.line.minX, maxX: park.daruma.line.maxX, minZ: park.daruma.line.z, maxZ: park.daruma.line.z }, 1),
    "사격 칸": rectOf(festival.shooting.walk),
    "공원 문": { minX: park.gate.minX - 0.3, maxX: park.gate.maxX + 0.3, minZ: park.gate.z - 1, maxZ: park.gate.z + 2.5 },
    포렴: { minX: world.stoolX[0] - 0.8, maxX: world.stoolX.at(-1) + 0.8, minZ: world.stoolZ - 0.4, maxZ: LINE.calledZ + 0.5 },
  };
  const spots = knownSpots();
  for (const stand of STANDS) {
    const box = standBox(stand);
    const use = useSpot(stand);
    for (const [name, rect] of Object.entries(fields)) {
      assert.equal(overlap(box, rect), false, stand.id + "가 " + name + " 안에 있다");
      assert.equal(inRect(rect, use.x, use.z), false, stand.id + "의 앞자리가 " + name + " 안에 있다");
    }
    assert.equal(gapTo(box, circle.x, circle.z) > circle.radius + 2, true, stand.id + "가 깡통차기 원에 가깝다");
    assert.equal(gapTo(box, park.daruma.post.x, park.daruma.post.z) > 2.5, true, stand.id + "가 다루마상 기둥에 가깝다");
    for (const [name, spot] of Object.entries(spots)) {
      assert.equal(gapTo(box, spot.x, spot.z) >= RADIUS + 0.1, true, stand.id + "가 " + name + " 자리를 막는다");
      assert.equal(Math.hypot(use.x - spot.x, use.z - spot.z) >= 0.5, true, stand.id + "의 앞자리가 " + name + " 자리와 겹친다");
    }
  }
});

test("고슈인 표: 스탬프대끼리 떨어져 있고, 지도에 퍼져 있다", () => {
  for (const [n, a] of STANDS.entries())
    for (const b of STANDS.slice(n + 1))
      assert.equal(Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]) >= 4, true, a.id + "와 " + b.id + "가 가깝다");
  const zs = STANDS.map((stand) => stand.at[2]);
  assert.equal(Math.max(...zs) - Math.min(...zs) > 50, true, "포장마차에서 공원 북쪽까지");
  const park = STANDS.filter((stand) => stand.district === "park");
  const middle = { x: (world.park.field.minX + world.park.field.maxX) / 2, z: (world.park.field.minZ + world.park.field.maxZ) / 2 };
  const sides = new Set(park.map((stand) => (Math.abs(stand.at[0] - middle.x) > Math.abs(stand.at[2] - middle.z) ? (stand.at[0] > middle.x ? "east" : "west") : stand.at[2] > middle.z ? "north" : "south")));
  assert.equal(sides.size >= 3, true, "공원의 세 변 이상: " + [...sides].join(", "));
});

test("고슈인 표: 처음 서는 곳에서 스탬프대마다 걸어갈 수 있고, 스탬프대가 다른 자리로 가는 길을 막지 않는다", () => {
  const spots = knownSpots();
  const uses = Object.fromEntries(STANDS.map((stand) => ["goshuin_" + stand.id, useSpot(stand)]));
  const before = reachable(colliders, spots);
  const after = reachable([...colliders, ...STANDS.map(standBox)], { ...spots, ...uses });
  for (const name of Object.keys(uses)) assert.equal(after[name], true, name + "까지 걸어갈 수 없다");
  for (const [name, could] of Object.entries(before)) if (could) assert.equal(after[name], true, name + "로 가는 길이 막혔다");
  assert.equal(Object.values(before).filter(Boolean).length > 50, true, "길을 찾는 검사가 지도를 읽었다");
});
