import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lineLimits } from "../shared/chat.js";
import { dishIds } from "../shared/dishes.js";
import { createRoom, snapshot } from "../shared/room-core.js";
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

test("행동은 손님이 할 수 있는 여섯 가지뿐이고 의자와 메뉴 범위를 지킨다", () => {
  for (const action of ["order", "eat", "again", "stand"])
    assert.deepEqual(accepted({ type: "act", action, dish: "x", stool: 99 }), {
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
      { cart: 1, guests: 6 },
      { cart: 2, guests: 3 },
    ],
    capacity: 6,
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
  assert.ok(JSON.stringify(toClient.alley(alley)).length < 256);
  assert.deepEqual(
    Object.keys(inputFor),
    ["hello", "move", "gaze", "act", "say"],
    "손님 메시지에서 만들어지는 방 입력은 다섯 가지뿐이다",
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
