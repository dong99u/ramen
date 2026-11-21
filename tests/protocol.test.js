import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lineLimits } from "../shared/chat.js";
import { dishIds } from "../shared/dishes.js";
import { createRoom, guestActions, reduce, snapshot, stoolSpots } from "../shared/room-core.js";
import {
  cleanName,
  createClockGap,
  defaultName,
  inputFor,
  limits,
  parseClientMessage,
  parseRoomCode,
  parseServerMessage,
  phrases,
  poseTime,
  roomCodeFor,
  roomUrl,
  sendable,
  socketUrl,
  toClient,
  toServer,
} from "../shared/protocol.js";

const contract = JSON.parse(
  readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"),
);
const token = "tok_0123456789abcdef";
const parse = (value) => parseClientMessage(JSON.stringify(value));
const accepted = (value) => {
  const result = parse(value);
  assert.equal(result.ok, true, JSON.stringify(value) + " " + result.code);
  return result.msg;
};
const rejected = (value, code) =>
  assert.deepEqual(parse(value), { ok: false, code }, JSON.stringify(value));
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));

test("JSON이 아니거나 모양이 틀린 메시지는 이유와 함께 거절된다", () => {
  for (const raw of ["", "{", "어서 오세요", "undefined", "{'type':'bye'}"])
    assert.deepEqual(parseClientMessage(raw), { ok: false, code: "json" }, raw);
  for (const value of [null, 7, "bye", true, [], [{ type: "bye" }]])
    rejected(value, "shape");
  for (const type of [undefined, 3, "", "fly", "__proto__", "constructor", "toString", "join", "tick", "leave", "alley", "away", "news"])
    rejected({ type }, "type");
  assert.deepEqual(parseClientMessage(Buffer.from([0xff, 0xfe, 0x00])), {
    ok: false,
    code: "json",
  });
  assert.deepEqual(parseClientMessage(42), { ok: false, code: "shape" });
});

test("1KB를 넘는 메시지는 내용을 보기 전에 거절된다", () => {
  const padded = (size) =>
    JSON.stringify({ type: "bye", pad: "x".repeat(size) });
  assert.equal(parseClientMessage(padded(900)).ok, true);
  assert.deepEqual(parseClientMessage(padded(2000)), {
    ok: false,
    code: "too-big",
  });
  const korean = JSON.stringify({ type: "bye", pad: "라".repeat(400) });
  assert.ok(korean.length < limits.messageBytes);
  assert.deepEqual(parseClientMessage(korean), { ok: false, code: "too-big" });
  assert.deepEqual(parseClientMessage(Buffer.alloc(5000, 32)), {
    ok: false,
    code: "too-big",
  });
});

test("이름은 제어 문자를 지우고 보이는 글자 12자까지만 남긴다", () => {
  const name = (value) => accepted({ type: "hello", token, name: value }).name;
  assert.equal(name("동규"), "동규");
  assert.equal(name("  비 오는 밤  "), "비 오는 밤");
  assert.equal(name("가나다라마바사아자차카타파하"), "가나다라마바사아자차카타");
  assert.equal(name("abcdefghijklmnop"), "abcdefghijkl");
  assert.equal(name("밤\u0000비\u0007 \u001b[31m라\u200b멘\u202e"), "밤비 [31m라멘");
  assert.equal(name("줄\n바꿈\t탭"), "줄 바꿈 탭");
  assert.equal(name("👨‍👩‍👧‍👦🍜🍜🍜🍜🍜🍜🍜🍜🍜🍜🍜🍜🍜"), "👨‍👩‍👧‍👦" + "🍜".repeat(11));
  assert.equal(name("\ud83d라멘"), "라멘", "짝 없는 서로게이트는 버린다");
  for (const blank of ["", "   ", "\u0000\u0001", "\u200b\u200e"])
    assert.equal(name(blank), defaultName);
  assert.equal(accepted({ type: "hello", token }).name, defaultName);
  assert.equal(cleanName("é"), "é");

  for (const wrong of [7, null, ["a"], { toString: "x" }])
    rejected({ type: "hello", token, name: wrong }, "name");
  rejected({ type: "hello", token, name: "가".repeat(97) }, "name");
});

test("차림새는 계약에 있는 값만 남고 나머지는 계약 안의 값으로 바뀐다", () => {
  const { body, scarf } = contract.guestLooks;
  for (const b of body)
    for (const s of scarf)
      assert.deepEqual(
        accepted({ type: "hello", token, look: { body: b, scarf: s, hat: 1 } }).look,
        { body: b, scarf: s },
      );
  for (const look of [undefined, {}, { body: "z", scarf: "#000000" }, { body: 1, scarf: "red" }]) {
    const cleaned = accepted({ type: "hello", token, look }).look;
    assert.ok(body.includes(cleaned.body));
    assert.ok(scarf.includes(cleaned.scarf));
    assert.deepEqual(accepted({ type: "hello", token, look }).look, cleaned);
  }
  for (const wrong of ["a", 3, null, ["a"]])
    rejected({ type: "hello", token, look: wrong }, "look");
});

test("입장 인사는 토큰, 아이디, 위치, 이어받을 방문 상태를 모두 확인한다", () => {
  for (const wrong of [undefined, "", "short", "has space in token!!", "가".repeat(20), 12345678901234567, "x".repeat(65)])
    rejected({ type: "hello", token: wrong }, "token");
  rejected({ type: "hello", token, v: 2 }, "version");
  for (const id of ["", "Short", "UPPERCASE1", "has-dash-1", "x".repeat(17), 12345678])
    rejected({ type: "hello", token, id }, "id");
  assert.equal(accepted({ type: "hello", token, id: "abc123def4" }).id, "abc123def4");

  for (const at of [null, {}, { x: 0, z: 0 }, { x: "0", z: 0, yaw: 0 }, { x: 0, z: 9999, yaw: 0 }])
    rejected({ type: "hello", token, at }, "at");
  assert.deepEqual(accepted({ type: "hello", token, at: { x: 1, z: 2, yaw: 7 } }).at, {
    x: 1,
    z: 2,
    yaw: Math.atan2(Math.sin(7), Math.cos(7)),
  });

  const visit = { phase: "served", dish: "miso", remaining: 3 };
  assert.deepEqual(accepted({ type: "hello", token, carry: { stool: 4, visit } }).carry, {
    stool: 4,
    visit,
  });
  assert.equal(accepted({ type: "hello", token }).adopt, false);
  assert.equal(accepted({ type: "hello", token, adopt: true }).adopt, true);
  rejected({ type: "hello", token, adopt: "yes" }, "adopt");
  for (const carry of [
    null,
    {},
    { stool: 6, visit },
    { stool: -1, visit },
    { stool: 1.5, visit },
    { stool: 1, visit: { ...visit, remaining: 9 } },
    { stool: 1, visit: { ...visit, dish: "pizza" } },
    { stool: 1, visit: { ...visit, phase: "king" } },
  ])
    rejected({ type: "hello", token, carry }, "carry");
});

test("걷기는 유한한 좌표와 방향, 참거짓 값만 받는다", () => {
  const move = { type: "move", x: 1.5, z: 12, yaw: 0.5, moving: true, t: 5120 };
  assert.deepEqual(accepted(move), move);
  assert.equal(accepted({ ...move, t: undefined }).t, null);
  for (const t of ["now", null, {}]) rejected({ ...move, t }, "time");
  assert.ok(Math.abs(accepted({ ...move, yaw: 3 * Math.PI }).yaw - Math.PI) < 1e-9);
  assert.ok(Math.abs(accepted({ ...move, yaw: -100 }).yaw) <= Math.PI);
  for (const x of [undefined, null, "1", [], {}, limits.coordinate + 1, -1e9])
    rejected({ ...move, x }, "position");
  rejected({ ...move, z: "far" }, "position");
  rejected({ ...move, yaw: null }, "yaw");
  rejected({ ...move, moving: 1 }, "moving");
  assert.deepEqual(
    parseClientMessage('{"type":"move","x":1e999,"z":0,"yaw":0,"moving":false}'),
    { ok: false, code: "position" },
  );
  assert.deepEqual(
    parseClientMessage('{"type":"move","x":0,"z":0,"yaw":-1e999,"moving":false}'),
    { ok: false, code: "yaw" },
  );
});

test("시선은 옆으로 몇 걸음, 위아래로 몇 걸음인지 정수 두 개만 받는다", () => {
  const table = [
    [{ yaw: 0, pitch: 0 }, null, "정면"],
    [{ yaw: -12, pitch: 5 }, null, "오른쪽 끝, 아래"],
    [{ yaw: 9, pitch: -3 }, null, "왼쪽, 위"],
    [{ yaw: 400, pitch: -400 }, null, "목이 닿지 않는 곳은 방이 줄인다"],
    [{ yaw: 2.5, pitch: 0 }, "gaze", "걸음 사이의 값"],
    [{ yaw: 0, pitch: 0.1 }, "gaze", "걸음 사이의 값"],
    [{ yaw: "3", pitch: 0 }, "gaze", "글자"],
    [{ yaw: null, pitch: 0 }, "gaze", "빈 값"],
    [{ yaw: 3 }, "gaze", "위아래가 없음"],
    [{ pitch: 3 }, "gaze", "옆이 없음"],
    [{ yaw: [3], pitch: 0 }, "gaze", "배열"],
    [{}, "gaze", "아무것도 없음"],
  ];
  for (const [look, code, why] of table) {
    const message = { type: "gaze", ...look };
    if (code) rejected(message, code);
    else assert.deepEqual(accepted({ ...message, x: 9, text: "덤" }), message, why);
  }
  for (const number of ["1e999", "-1e999"])
    assert.deepEqual(parseClientMessage(`{"type":"gaze","yaw":${number},"pitch":0}`), {
      ok: false,
      code: "gaze",
    });
  const widest = JSON.stringify(toServer.gaze({ yaw: -12, pitch: -5 }));
  assert.equal(widest, '{"type":"gaze","yaw":-12,"pitch":-5}');
  assert.ok(widest.length <= 40, "시선 메시지는 40바이트를 넘지 않는다");
});

test("행동은 앉아서 하는 여섯 가지와 줄에 관한 세 가지뿐이고 의자와 메뉴 범위를 지킨다", () => {
  assert.deepEqual(guestActions, [
    "sit",
    "choose",
    "order",
    "eat",
    "again",
    "stand",
    "wait",
    "unwait",
    "accept",
  ]);
  for (const action of ["order", "eat", "again", "stand", "wait", "unwait", "accept"])
    assert.deepEqual(accepted({ type: "act", action, dish: "x", stool: 99, from: "203.0.113.7" }), {
      type: "act",
      action,
    });
  for (const stool of [0, 1, 2, 3, 4, 5])
    assert.equal(accepted({ type: "act", action: "sit", stool }).stool, stool);
  assert.equal(accepted({ type: "act", action: "sit" }).stool, null);
  for (const stool of [-1, 6, 2.5, "2", {}, 1e9])
    rejected({ type: "act", action: "sit", stool }, "stool");
  for (const dish of dishIds)
    assert.equal(accepted({ type: "act", action: "choose", dish }).dish, dish);
  for (const dish of [undefined, "", "pizza", 0, ["shoyu"], "__proto__"])
    rejected({ type: "act", action: "choose", dish }, "dish");
  for (const action of [undefined, "serve", "leave", "join", "tick", "fly", 3, "constructor"])
    rejected({ type: "act", action }, "action");
});

test("단골 도장: 꽉 찬 카드의 ★은 모습에 실리고, 별 소식은 켜기만 한다", () => {
  assert.equal(accepted({ type: "hello", name: "a", look: { body: "a", star: true }, token }).look.star, true);
  for (const star of [false, "yes", 1, undefined])
    assert.equal("star" in accepted({ type: "hello", name: "a", look: { body: "a", star }, token }).look, false);
  assert.deepEqual(accepted({ type: "star", on: false }), { type: "star" });
  assert.deepEqual(accepted(toServer.star()), { type: "star" });
  assert.deepEqual(inputFor.star(accepted(toServer.star()), "g1"), { type: "star", id: "g1" });
});

test("먹는 순간의 리듬: 한입은 '불고'와 '후루룩'만 싣고, 모르는 말은 그냥 한입이 된다", () => {
  for (const how of ["blow", "slurp"]) {
    assert.deepEqual(accepted({ type: "act", action: "eat", how }), { type: "act", action: "eat", how });
    assert.equal(inputFor.act(accepted(toServer.act("eat", { how })), "g1").how, how);
  }
  for (const how of [undefined, "", "burp", 1, ["slurp"], "__proto__"])
    assert.deepEqual(accepted({ type: "act", action: "eat", how }), { type: "act", action: "eat" });
  assert.deepEqual(accepted({ type: "act", action: "order", how: "slurp" }), { type: "act", action: "order" });
  assert.equal("how" in inputFor.act(accepted({ type: "act", action: "eat" }), "g1"), false);
});

test("포장마차 고르기: 번호나 '새로 열기'만 받고, 방 코드는 실려 와도 읽지 않는다", () => {
  for (const cart of [1, 2, 17, limits.cartNumber])
    assert.deepEqual(accepted({ type: "go", cart }), { type: "go", open: false, cart });
  assert.deepEqual(accepted({ type: "go", open: true }), { type: "go", open: true, cart: null });
  assert.deepEqual(
    accepted({ type: "go", cart: 2, room: "bambi-2", code: "bambi-2" }),
    { type: "go", open: false, cart: 2 },
    "코드를 붙여 보내도 번호만 남는다",
  );
  const refusedGo = [
    {},
    { cart: 0 },
    { cart: -1 },
    { cart: 1.5 },
    { cart: "2" },
    { cart: "bambi-2" },
    { cart: null },
    { cart: limits.cartNumber + 1 },
    { cart: 2, open: true },
    { cart: 2, open: false },
    { open: false },
    { open: "yes" },
    { room: "bambi-2" },
  ];
  for (const choice of refusedGo) rejected({ type: "go", ...choice }, "cart");

  assert.deepEqual(accepted(toServer.go({ cart: 3 })), { type: "go", open: false, cart: 3 });
  assert.deepEqual(accepted(toServer.go({ open: true })), { type: "go", open: true, cart: null });
  assert.deepEqual(toServer.go({ cart: 3 }), { type: "go", cart: 3 });
  assert.ok(!("go" in inputFor), "포장마차를 옮기는 일은 방 하나의 규칙이 아니라 서버가 한다");
});

test("예전 화면이 보내던 메시지는 그대로 같은 뜻으로 읽힌다", () => {
  const old = [
    [{ type: "hello", v: 1, token, name: "동규", look: { body: "c", scarf: "#d3a441" } }, { type: "hello", name: "동규", carry: null, at: null, adopt: false }],
    [
      { type: "hello", v: 1, token, id: "abc123def4", at: { x: 1, z: 2, yaw: 0 }, carry: { stool: 2, visit: { phase: "served", dish: "miso", remaining: 3 } }, adopt: true },
      { type: "hello", id: "abc123def4", at: { x: 1, z: 2, yaw: 0 }, carry: { stool: 2, visit: { phase: "served", dish: "miso", remaining: 3 } }, adopt: true },
    ],
    [{ type: "move", x: 0.5, z: 3, yaw: 1, moving: true, t: 9 }, { type: "move", x: 0.5, z: 3, yaw: 1, moving: true, t: 9 }],
    [{ type: "act", action: "sit", stool: 4 }, { type: "act", action: "sit", stool: 4 }],
    [{ type: "act", action: "sit" }, { type: "act", action: "sit", stool: null }],
    [{ type: "act", action: "choose", dish: "kimchi" }, { type: "act", action: "choose", dish: "kimchi" }],
    [{ type: "act", action: "again" }, { type: "act", action: "again" }],
    [{ type: "say", phrase: 2 }, { type: "say", phrase: 2 }],
    [{ type: "say", text: "잘 먹었습니다" }, { type: "say", text: "잘 먹었습니다" }],
    [{ type: "ping", t: 5 }, { type: "ping", t: 5 }],
    [{ type: "bye" }, { type: "bye" }],
  ];
  for (const [sent, read] of old) {
    const msg = accepted(sent);
    assert.deepEqual(pick(msg, Object.keys(read)), read, JSON.stringify(sent));
  }

  const room = createRoom({ code: "old" });
  const welcome = toClient.welcome({
    id: "abc123def4",
    room: room.code,
    resumed: false,
    moved: false,
    rules: room.rules,
    state: snapshot(room),
  });
  assert.deepEqual(Object.keys(welcome), [
    "type",
    "v",
    "id",
    "room",
    "resumed",
    "moved",
    "rules",
    "serverTime",
    "alley",
    "state",
  ]);
  assert.equal(welcome.v, 1, "판 번호를 올리면 예전 화면은 혼자 도는 방으로 떨어진다");
  assert.deepEqual(
    pick(welcome.rules, ["cookMs", "serveMs", "greetMs", "biteMs", "sayMs"]),
    { cookMs: 7000, serveMs: 2000, greetMs: 2600, biteMs: 2400, sayMs: 1200 },
  );
  assert.deepEqual(
    pick(welcome.rules, ["capacity", "callMs", "holdMs"]),
    { capacity: 24, callMs: 20000, holdMs: 25000 },
    "새 화면은 정원과 부름의 기한도 읽는다",
  );
  assert.equal(toClient.welcome({ ...welcome, rules: room.rules, state: snapshot(room), went: true }).went, true);
});

test("인사말은 목록 안의 번호만 고를 수 있다", () => {
  phrases.forEach((text, phrase) => {
    assert.equal(typeof text, "string");
    assert.deepEqual(accepted({ type: "say", phrase }), { type: "say", phrase });
  });
  for (const phrase of [-1, phrases.length, 0.5, "0", null, undefined, "length", "안녕"])
    rejected({ type: "say", phrase }, "phrase");
  assert.deepEqual(accepted({ type: "say", phrase: 0, text: "마음대로 쓴 말" }), {
    type: "say",
    phrase: 0,
  });
});

test("번호 없이 글을 실은 말은 다듬고 가려서 받고, 번호만 보내는 예전 메시지도 그대로 받는다", () => {
  assert.deepEqual(accepted({ type: "say", text: "  국물이\n진하네요 " }), {
    type: "say",
    text: "국물이 진하네요",
  });
  assert.deepEqual(accepted({ type: "say", text: "씨발 맛있다" }), { type: "say", text: "** 맛있다" });
  assert.equal(accepted({ type: "say", text: "가".repeat(200) }).text, "가".repeat(lineLimits.length));
  for (const text of ["", "   ", "\u200b\ufeff", "\u3164", "\u0007"])
    rejected({ type: "say", text }, "empty");
  for (const text of [7, null, true, ["말"], { text: "말" }])
    rejected({ type: "say", text }, "phrase");
  for (const phrase of [null, 99, "0"]) rejected({ type: "say", phrase, text: "말" }, "phrase");
  assert.deepEqual(accepted({ type: "say", phrase: 2 }), { type: "say", phrase: 2 });
  assert.deepEqual(
    parseClientMessage(JSON.stringify({ type: "say", text: "국".repeat(400) })),
    { ok: false, code: "too-big" },
    "말 한 줄도 메시지 한도를 넘으면 읽지 않는다",
  );

  assert.deepEqual(accepted(toServer.say("안녕하세요")), { type: "say", text: "안녕하세요" });
  assert.deepEqual(inputFor.say({ type: "say", text: "안녕" }, "ha"), { type: "say", id: "ha", text: "안녕" });
  assert.deepEqual(inputFor.say({ type: "say", phrase: 1 }, "ha"), { type: "say", id: "ha", phrase: 1 });
});

test("방 코드는 소문자, 숫자, 하이픈 24자까지다", () => {
  for (const code of ["a", "bambi", "rainy-night-2", "0", "-", "a".repeat(24)])
    assert.equal(parseRoomCode(code), code);
  assert.equal(parseRoomCode("  Bambi-Ramen "), "bambi-ramen");
  for (const code of ["", " ", "a".repeat(25), "라멘", "a b", "a_b", "a/b", "../etc", "a?b", 7, null, undefined, ["a"]])
    assert.equal(parseRoomCode(code), null, String(code));
});

test("방 이름은 무엇을 적든 같은 이름이면 같은 코드가 된다", () => {
  for (const nothing of ["", "   ", undefined, null, 7, ["a"]])
    assert.equal(roomCodeFor(nothing), null, String(nothing));
  assert.equal(roomCodeFor("  Bambi-Ramen "), "bambi-ramen");
  assert.equal(roomCodeFor("a".repeat(24)), "a".repeat(24));

  const names = ["민지네", "우리 팀", "a".repeat(25), "a_b", "a/b", "../etc", "a?b", "라멘 🍜"];
  const codes = names.map(roomCodeFor);
  for (const code of codes) {
    assert.match(code, /^r-[a-z0-9]{1,7}$/);
    assert.equal(parseRoomCode(code), code, "서버가 받는 코드다");
    assert.equal(roomCodeFor(code), code, "초대 링크로 다시 넣어도 그대로다");
  }
  assert.equal(new Set(codes).size, names.length);
  assert.equal(roomCodeFor(" 민지네\n"), codes[0]);
  assert.equal(roomCodeFor("민지네".normalize("NFD")), codes[0]);
  assert.equal(roomCodeFor("우리   팀"), codes[1]);
  assert.equal(roomCodeFor("Team Lunch"), roomCodeFor("team lunch"));
});

test("소켓 주소는 페이지 주소를 따라가서 https 뒤에서는 wss가 된다", () => {
  assert.equal(
    roomUrl("https://rainy-cart.trycloudflare.com/?room=old#x", "bambi"),
    "wss://rainy-cart.trycloudflare.com/room?room=bambi",
  );
  assert.equal(roomUrl("http://192.168.0.7:4173/"), "ws://192.168.0.7:4173/room");
  assert.equal(
    socketUrl("ws://127.0.0.1:5000/room", "a-1"),
    "ws://127.0.0.1:5000/room?room=a-1",
  );
  assert.equal(
    socketUrl("https://example.com/proxy/room"),
    "wss://example.com/proxy/room",
  );
});

test("서버와 손님이 만드는 메시지는 서로의 검사기를 통과한다", () => {
  const hello = accepted(
    toServer.hello({ name: "동규", look: { body: "c", scarf: "#d3a441" }, token, id: "abc123def4" }),
  );
  assert.equal(hello.name, "동규");
  assert.deepEqual(accepted(toServer.move({ x: 0, z: 1, yaw: 2, moving: false, t: 9 })), {
    type: "move",
    x: 0,
    z: 1,
    yaw: 2,
    moving: false,
    t: 9,
  });
  assert.deepEqual(accepted(toServer.gaze({ yaw: -12, pitch: 3 })), {
    type: "gaze",
    yaw: -12,
    pitch: 3,
  });
  assert.deepEqual(accepted(toServer.act("sit", { stool: 2 })), {
    type: "act",
    action: "sit",
    stool: 2,
  });
  assert.deepEqual(accepted(toServer.act("choose", { dish: "tantan" })).dish, "tantan");
  assert.deepEqual(accepted(toServer.say(1)), { type: "say", phrase: 1 });
  assert.deepEqual(accepted(toServer.ping(5)), { type: "ping", t: 5 });
  assert.deepEqual(accepted(toServer.bye()), { type: "bye" });

  assert.deepEqual(
    parseServerMessage(JSON.stringify(toClient.event({ kind: "sat", id: "a", stool: 1 }))),
    { type: "event", event: { kind: "sat", id: "a", stool: 1 } },
  );
  assert.equal(parseServerMessage("nope"), null);
  assert.equal(parseServerMessage("[1]"), null);
});

test("골목 소식은 서버만 보낸다: 입장 인사와 따로 오는 메시지에 실리고, 손님 메시지로는 만들 수 없다", () => {
  const alley = {
    cart: 2,
    chain: [
      { cart: 1, guests: 12, seated: 6, waiting: 6 },
      { cart: 2, guests: 3, seated: 3, waiting: 0 },
    ],
    capacity: 6,
    places: 12,
    canOpen: false,
    open: 5,
    bowls: 37,
    yesterday: 212,
    top: { dish: "miso", count: 12 },
    night: 20777,
  };
  const room = createRoom({ code: "lane-2" });
  const welcome = (extra) =>
    toClient.welcome({
      id: "abc123def4",
      room: room.code,
      resumed: false,
      moved: true,
      rules: room.rules,
      state: snapshot(room),
      ...extra,
    });
  assert.deepEqual(parseServerMessage(JSON.stringify(toClient.alley(alley))), {
    type: "alley",
    alley,
  });
  assert.deepEqual(welcome({ alley }).alley, alley);
  assert.equal(welcome().alley, null, "골목을 모르는 서버의 인사에는 비어 있다");
  assert.ok(JSON.stringify(toClient.alley(alley)).length < 300);
  assert.deepEqual(
    Object.keys(inputFor),
    ["hello", "move", "play", "answer", "calm", "star", "gaze", "act", "say"],
    "손님 메시지에서 만들어지는 방 입력은 아홉 가지뿐이다",
  );
});

test("걸음에 찍힌 손님 시계는 가장 빨리 도착한 메시지를 기준으로 서버 시각이 된다", () => {
  const gapOf = createClockGap();
  const stamp = (t, now) => poseTime({ t }, now, gapOf);
  assert.equal(stamp(1000, 50_040), 50_040);
  assert.equal(stamp(1083, 50_103), 50_103, "더 빨리 온 메시지가 기준을 당긴다");
  assert.equal(stamp(1166, 50_230), 50_186.25, "늦게 온 메시지는 보낸 간격대로 놓인다");
  assert.equal(stamp(1249, 50_271), 50_269.5);
  assert.equal(stamp(1332, 58_000), 58_000, "시계가 크게 어긋나면 새로 맞춘다");
  assert.equal(poseTime({ t: null }, 777, gapOf), 777);
});

test("열두 손님과 여섯 손님의 줄이 실린 상태 메시지는 3.2KB를 넘지 않는다", (t) => {
  const room = createRoom({ code: "bambi" });
  const look = { body: "c", scarf: "#d3a441" };
  const ids = Array.from({ length: 12 }, (_, n) => "k3j2h1g0f" + n.toString(36));
  let now = 1763643600000;
  const feed = (input) => reduce(room, input, (now += 83));
  const bytes = () => Buffer.byteLength(JSON.stringify(toClient.state(snapshot(room))));
  for (const [n, id] of ids.entries()) {
    feed({ type: "join", id, name: "열두글자이름의손님" + String(n).padStart(3, "0"), look });
    feed({ type: "move", id, x: 0.137 * n - 0.9, z: 2.6 + 0.123 * n, yaw: 2.957, moving: true, at: now });
  }
  const walking = bytes();
  for (const [stool, id] of ids.slice(0, 6).entries()) {
    feed({ type: "move", id, x: stoolSpots[stool].x, z: 1.9, yaw: 3.1, moving: false });
    feed({ type: "act", id, action: "sit", stool });
  }
  for (const id of ids.slice(6)) feed({ type: "act", id, action: "wait" });
  const view = snapshot(room);
  assert.equal(view.guests.length, 12);
  assert.equal(view.stools.filter(Boolean).length, 6);
  assert.equal(view.waiting.length, 6);
  const waiting = bytes();
  feed({ type: "act", id: ids[0], action: "stand" });
  assert.equal(snapshot(room).held.length, 1);
  const calling = bytes();
  t.diagnostic(`state bytes: 12 walking ${walking}, 6 seated + line of 6 ${waiting}, with one call ${calling}`);
  for (const size of [walking, waiting, calling]) assert.ok(size < 3200, String(size));
  assert.ok(waiting - walking < 120, "줄은 손님 한 명 몫보다 적게 더한다");
});

test("놀이 메시지: 표에 있는 종류, 손님 아이디, 작은 정수, 참거짓만 받는다", () => {
  const you = "k3j2h1g0f9";
  const table = [
    [{ type: "play", kind: "clap" }, null, { type: "play", kind: "clap" }],
    [{ type: "play", kind: "rub_hands", target: you, x: 9 }, null, { type: "play", kind: "rub_hands" }, "상대가 없는 종류에 실린 상대는 버린다"],
    [{ type: "play", kind: "highfive", target: you }, null, { type: "play", kind: "highfive", target: you }],
    [{ type: "play", kind: "highfive", target: you, pick: 63 }, null, { type: "play", kind: "highfive", target: you, pick: 63 }],
    [{ type: "play", kind: "highfive" }, "target"],
    [{ type: "play", kind: "highfive", target: "bambi-2" }, "target", null, "방 이름은 손님 아이디가 아니다"],
    [{ type: "play", kind: "highfive", target: 7 }, "target"],
    [{ type: "play", kind: "highfive", target: ["k3j2h1g0f9"] }, "target"],
    [{ type: "play", kind: "highfive", target: you, pick: 64 }, "pick"],
    [{ type: "play", kind: "clap", pick: -1 }, "pick"],
    [{ type: "play", kind: "clap", pick: 1.5 }, "pick"],
    [{ type: "play", kind: "clap", pick: "1" }, "pick"],
    [{ type: "play" }, "kind"],
    [{ type: "play", kind: "fly" }, "kind"],
    [{ type: "play", kind: "constructor" }, "kind"],
    [{ type: "play", kind: "__proto__" }, "kind"],
    [{ type: "play", kind: ["clap"] }, "kind"],

    [{ type: "answer", n: 1, yes: true }, null, { type: "answer", n: 1, yes: true }],
    [{ type: "answer", n: 4294967296, yes: false }, null, { type: "answer", n: 4294967296, yes: false }],
    [{ type: "answer", n: 3, pick: 0 }, null, { type: "answer", n: 3, pick: 0 }],
    [{ type: "answer", n: 3, yes: true, pick: 0 }, "answer", null, "받기와 고르기를 한 번에 하지 않는다"],
    [{ type: "answer", n: 3 }, "answer"],
    [{ type: "answer", n: 0, yes: true }, "answer"],
    [{ type: "answer", n: 1.5, yes: true }, "answer"],
    [{ type: "answer", n: "1", yes: true }, "answer"],
    [{ type: "answer", n: 2 ** 60, yes: true }, "answer"],
    [{ type: "answer", n: 1, yes: 1 }, "answer"],
    [{ type: "answer", n: 1, pick: 64 }, "answer"],
    [{ type: "answer", yes: true }, "answer"],

    [{ type: "calm", on: true }, null, { type: "calm", on: true }],
    [{ type: "calm", on: false, text: "덤" }, null, { type: "calm", on: false }],
    [{ type: "calm" }, "calm"],
    [{ type: "calm", on: 1 }, "calm"],
    [{ type: "calm", on: "true" }, "calm"],

    [{ type: "move", x: 1, z: 2, yaw: 0, moving: true, run: true }, null, { type: "move", x: 1, z: 2, yaw: 0, moving: true, t: null, run: true }],
    [{ type: "move", x: 1, z: 2, yaw: 0, moving: true, run: false }, null, { type: "move", x: 1, z: 2, yaw: 0, moving: true, t: null }],
    [{ type: "move", x: 1, z: 2, yaw: 0, moving: false, run: true }, null, { type: "move", x: 1, z: 2, yaw: 0, moving: false, t: null }, "서 있는 손님은 달리지 않는다"],
    [{ type: "move", x: 1, z: 2, yaw: 0, moving: true, run: 1 }, "run"],
    [{ type: "hello", token, calm: "yes" }, "calm"],
  ];
  for (const [message, code, expected, why] of table) {
    if (code) rejected(message, code);
    else assert.deepEqual(accepted(message), expected, why ?? JSON.stringify(message));
  }
  assert.equal(accepted({ type: "hello", token, calm: true }).calm, true);
  assert.equal("calm" in accepted({ type: "hello", token, calm: false }), false);

  assert.deepEqual(accepted(toServer.play("clap")), { type: "play", kind: "clap" });
  assert.deepEqual(accepted(toServer.play("highfive", { target: you })), {
    type: "play",
    kind: "highfive",
    target: you,
  });
  assert.deepEqual(accepted(toServer.answer(12, true)), { type: "answer", n: 12, yes: true });
  assert.deepEqual(accepted(toServer.answer(12, 2)), { type: "answer", n: 12, pick: 2 });
  assert.deepEqual(accepted(toServer.calm(true)), { type: "calm", on: true });
  assert.deepEqual(inputFor.play(accepted(toServer.play("highfive", { target: you, pick: 2 })), "me"), {
    type: "play",
    id: "me",
    kind: "highfive",
    target: you,
    pick: 2,
  });
  assert.deepEqual(inputFor.answer(accepted(toServer.answer(12, false)), "me"), {
    type: "answer",
    id: "me",
    n: 12,
    yes: false,
    pick: undefined,
  });
  assert.deepEqual(inputFor.calm(accepted(toServer.calm(false)), "me"), { type: "calm", id: "me", on: false });
  const widest = JSON.stringify(toServer.play("highfive", { target: "k3j2h1g0f9abcdef", pick: 63 }));
  assert.ok(widest.length <= 80, "놀이 메시지는 80바이트를 넘지 않는다: " + widest.length);
});

test("예전 화면이 보내는 메시지는 예전과 똑같은 방 입력이 되고, 예전 화면이 받는 상태에는 새 칸이 없다", () => {
  const old = {
    hello: { type: "hello", v: 1, name: "예전 화면", look: { body: "a", scarf: "#c0563f" }, token, id: "abc123def4" },
    move: { type: "move", x: 1.5, z: 12, yaw: 0.5, moving: true, t: 5120 },
    gaze: { type: "gaze", yaw: 3, pitch: -1 },
    sit: { type: "act", action: "sit", stool: 2 },
    say: { type: "say", phrase: 1 },
  };
  assert.deepEqual(inputFor.hello(accepted(old.hello), "abc123def4"), {
    type: "join",
    id: "abc123def4",
    name: "예전 화면",
    look: { body: "a", scarf: "#c0563f" },
    at: null,
    carry: null,
  });
  assert.deepEqual(Object.keys(inputFor.hello(accepted(old.hello), "abc123def4")), ["type", "id", "name", "look", "at", "carry"]);
  assert.deepEqual(inputFor.move(accepted(old.move), "abc123def4", 777), {
    type: "move",
    id: "abc123def4",
    x: 1.5,
    z: 12,
    yaw: 0.5,
    moving: true,
    at: 777,
  });
  assert.deepEqual(Object.keys(inputFor.move(accepted(old.move), "abc123def4", 777)), ["type", "id", "x", "z", "yaw", "moving", "at"]);
  assert.deepEqual(toServer.move({ x: 1, z: 2, yaw: 3, moving: true, t: 4 }), { type: "move", x: 1, z: 2, yaw: 3, moving: true, t: 4 });
  assert.equal("calm" in toServer.hello({ name: "가", token }), false);

  const room = createRoom({ code: "bambi" });
  let now = 1763643600000;
  const feed = (message, id) => reduce(room, inputFor[message.type](accepted(message), id, now), (now += 83));
  feed(old.hello, "abc123def4");
  feed(old.move, "abc123def4");
  feed({ type: "hello", token, calm: true }, "k3j2h1g0f9");
  feed({ type: "move", x: 0, z: 10, yaw: 0, moving: true, run: true }, "k3j2h1g0f9");
  const view = snapshot(room);
  assert.deepEqual(Object.keys(view), ["room", "guests", "stools", "owner", "queue", "waiting", "held", "left", "stack", "serverTime"]);
  const keys = ["id", "name", "look", "x", "z", "yaw", "moving", "t", "stool", "visit"];
  assert.deepEqual(Object.keys(view.guests[0]), keys, "예전 화면의 손님");
  assert.deepEqual(Object.keys(view.guests[1]), [...keys, "run", "calm"], "달리는, 장난을 받지 않는 손님");
  const { rules } = toClient.welcome({ id: "abc123def4", room: room.code, resumed: false, moved: false, rules: room.rules, state: view });
  assert.deepEqual(pick(rules, ["askMs", "pickMs"]), { askMs: 8000, pickMs: 5000 });
});

test("국자와 장난의 메시지: 재촉은 상대와 말의 번호를, 이르기는 아무것도 싣지 않고, 사장님이 하는 것은 보낼 수 없다", () => {
  const you = "k3j2h1g0f9";
  const table = [
    [{ type: "play", kind: "heckle", target: you, pick: 2 }, null, { type: "play", kind: "heckle", target: you, pick: 2 }],
    [{ type: "play", kind: "heckle", target: you }, null, { type: "play", kind: "heckle", target: you }, "말을 고르지 않은 것은 방이 거절한다"],
    [{ type: "play", kind: "heckle", pick: 1 }, "target"],
    [{ type: "play", kind: "shake", target: you }, null, { type: "play", kind: "shake", target: you }],
    [{ type: "play", kind: "shake" }, "target"],
    [{ type: "play", kind: "steal", target: you }, null, { type: "play", kind: "steal", target: you }],
    [{ type: "play", kind: "steal", target: "bambi-2" }, "target"],
    [{ type: "play", kind: "tell" }, null, { type: "play", kind: "tell" }],
    [{ type: "play", kind: "tell", target: you }, null, { type: "play", kind: "tell" }, "누가 털었는지는 방이 안다"],
    [{ type: "play", kind: "rap", target: you }, "kind"],
    [{ type: "play", kind: "scold", target: you }, "kind"],
  ];
  for (const [message, code, expected, why] of table) {
    if (code) rejected(message, code);
    else assert.deepEqual(accepted(message), expected, why ?? JSON.stringify(message));
  }
  assert.deepEqual(accepted(toServer.play("tell")), { type: "play", kind: "tell" });
  assert.deepEqual(accepted(toServer.play("heckle", { target: you, pick: 0 })), { type: "play", kind: "heckle", target: you, pick: 0 });

  const room = createRoom({ code: "bambi" });
  const hello = { id: "abc123def4", room: room.code, resumed: false, moved: false, rules: room.rules, state: snapshot(room) };
  const before = toClient.welcome(hello);
  const after = toClient.welcome({ ...hello, plays: sendable(room.plays) });
  assert.equal("plays" in before, false, "종류를 건네지 않은 인사는 예전 모양 그대로다");
  assert.deepEqual(
    after.plays,
    ["clap", "bow", "laugh", "rub_hands", "highfive", "heckle", "tap", "shake", "steal", "tell", "can", "drink", "cheers", "bench", "pet", "photo", "goldfish", "goldfish_done", "takoyaki", "takoyaki_eat", "takoyaki_share"],
  );
  assert.deepEqual(pick(after.rules, ["rapLeadMs", "tellMs"]), { rapLeadMs: 1500, tellMs: 10000 });
  assert.deepEqual(Object.keys(after).filter((key) => !(key in before)), ["plays"]);
  // What the welcome may cost follows the list, so that a round which adds kinds does not have to raise it.
  const grew = JSON.stringify(after).length - JSON.stringify(before).length;
  assert.equal(grew, `,"plays":${JSON.stringify(after.plays)}`.length, "인사는 종류의 목록만큼만, 한 번 커진다");
  assert.ok(grew < 12 * after.plays.length, `종류 하나에 12바이트 미만이다 (${after.plays.length}종류에 ${grew}바이트)`);
});
