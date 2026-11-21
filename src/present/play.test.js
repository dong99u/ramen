import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import contract from "../../shared/contract.json" with { type: "json" };
import { plays } from "../../shared/play.js";
import { STICK, stickPush } from "../input/controls.js";
import { allowed } from "../play/emote.js";
import { MEET } from "../play/highfive.js";
import { kinds, offers, playLine, requestPrompt, stage } from "../play/index.js";
import { meeting } from "../play/meet.js";
import { biteWaits, onePrompt, tapAction } from "../play/pick.js";
import { ANSWER_REFUSAL, BITE_WAITS, PLAY_REFUSAL, playRefusal } from "../play/words.js";
import { FOOT_SPLASH, RUN_STEPS, ambience, announce, footSplash, guestBaseClip, refusal } from "./tables.js";

const clips = contract.clips.guest;
const NOW = 1_763_643_600_000;
const guest = (id, patch = {}) => ({
  id,
  name: id,
  x: 0,
  z: 6,
  stool: null,
  visit: { phase: "street", dish: null, remaining: 0 },
  ...patch,
});
const view = (patch = {}) => ({ now: NOW, sky: null, me: guest("me"), eating: false, asking: false, cooling: {}, ...patch });
const names = new Map([
  ["me", "동규"],
  ["you", "하루"],
  ["her", "민지"],
]);

test("놀이 표의 종류마다 화면 쪽 항목이 하나씩 있고, 이름표와 그림과 자리가 정해져 있다", () => {
  const sendable = Object.keys(plays).filter((kind) => !plays[kind].auto);
  const offered = Object.keys(kinds).filter((kind) => kinds[kind].offer !== "auto");
  assert.deepEqual(offered.sort(), sendable.sort(), "서버의 표와 화면의 등록부는 같은 종류를 가진다");
  for (const kind of Object.keys(kinds))
    assert.equal(kinds[kind].offer === "auto", Boolean(plays[kind]?.auto), `${kind}: 방이 시작하는 종류만 내놓는 자리가 없다`);
  const icons = readFileSync(new URL("../icons.js", import.meta.url), "utf8");
  const drawn = icons.match(/export const icons = \{([^}]*)\}/)[1].split(",").map((name) => name.trim());
  for (const [name, kind] of Object.entries(kinds)) {
    assert.equal(kind.kind, name);
    assert.ok(kind.label.length > 0 && kind.label.length <= 6, `${name}: 버튼에 들어가는 짧은 이름`);
    assert.ok(drawn.includes(kind.icon), `${name}: 그림 "${kind.icon}"이 icons.js에 있다`);
    assert.ok(["emote", "ring", "place", "tool", "auto"].includes(kind.offer), `${name}: 내놓는 자리`);
    assert.equal(typeof kind.stage, "function");
    assert.equal(Boolean(kind.ask), Boolean(plays[name].consent), `${name}: 승낙이 필요한 종류만 청하는 말을 가진다`);
    assert.equal(Boolean(plays[name].target?.guest), kind.offer === "ring", `${name}: 손님을 고르는 종류는 고리에서 내놓는다`);
    assert.ok(kind.offer !== "emote" || kind.did, `${name}: 혼자 하는 동작은 읽어 줄 말이 있다`);
    if (clips[name]) assert.ok(clips[name].layer, `${name}: 제 이름의 클립은 덧입히는 동작이다`);
  }
  assert.deepEqual(
    offers("emote", view()).map((offer) => [offer.kind, offer.label, offer.off]),
    [
      ["clap", "박수", null],
      ["bow", "꾸벅 인사", null],
      ["laugh", "웃기", null],
      ["rub_hands", "손 비비기", null],
    ],
    "인사 칸의 감정 표현 줄",
  );
  assert.deepEqual(
    offers("ring", view(), guest("you", { x: 1 })).map((offer) => [offer.kind, offer.label, offer.off]),
    [["highfive", "하이파이브", null]],
    "고른 손님 둘레의 고리",
  );
});

test("지금 할 수 있는지는 손님과 상대의 모습으로 정해진다", () => {
  const seated = (stool, phase = "menu") => ({ stool, visit: { phase, dish: null, remaining: 0 } });
  const table = [
    // kind, what differs about me and the moment, the target, the reason or null
    ["clap", {}, null, null, "서서 박수"],
    ["clap", { me: guest("me", seated(2)) }, null, null, "앉아서 박수"],
    ["bow", { me: guest("me", seated(0, "served")) }, null, null, "라멘을 받은 뒤에도 꾸벅"],
    ["laugh", { me: guest("me", seated(5, "finished")) }, null, null, "다 먹고 웃기"],
    ["rub_hands", {}, null, null, "골목에서 손 비비기"],
    ["rub_hands", { me: null }, null, "connecting", "방에 들어가기 전"],
    ["clap", { eating: true }, null, "bite", "한 입 먹는 중에는 몸이 바쁘다"],
    ["bow", { cooling: { bow: NOW + 900 } }, null, "tooSoon", "방금 한 동작"],
    ["bow", { cooling: { bow: NOW } }, null, null, "쉬는 시간이 끝난 순간"],
    ["bow", { cooling: { clap: NOW + 900 } }, null, null, "다른 동작의 쉬는 시간은 상관없다"],
    ["laugh", { asking: true }, null, null, "청한 답을 기다리는 중에도 혼자 하는 동작은 된다"],
    ["highfive", {}, guest("you", { x: 1.5 }), null, "서서 1.5 m"],
    ["highfive", {}, guest("you", { x: 1.7 }), "far", "서서 1.7 m"],
    ["highfive", {}, null, "target", "고른 손님이 나갔다"],
    ["highfive", {}, guest("me"), "target", "나 자신"],
    ["highfive", {}, guest("you", { x: 1, gone: true }), "away", "연결이 끊긴 손님"],
    ["highfive", {}, guest("you", { x: 0.5, ...seated(2) }), "pose", "나는 서 있고 상대는 앉아 있다"],
    ["highfive", { me: guest("me", seated(2)) }, guest("you", { x: 0.5 }), "pose", "나는 앉아 있고 상대는 서 있다"],
    ["highfive", { me: guest("me", seated(2)) }, guest("you", seated(3)), null, "옆자리"],
    ["highfive", { me: guest("me", seated(2, "served")) }, guest("you", seated(1, "finished")), null, "반대쪽 옆자리, 먹는 중에도"],
    ["highfive", { me: guest("me", seated(2)) }, guest("you", seated(4)), "far", "한 자리 건너"],
    ["highfive", {}, guest("you", { x: 1, calm: true }), null, "장난 받지 않기는 청하는 것을 막지 않는다"],
    ["highfive", { asking: true }, guest("you", { x: 1 }), "asking", "먼저 청한 답을 기다리는 중"],
    ["highfive", { cooling: { highfive: NOW + 2000 } }, guest("you", { x: 1 }), "tooSoon", "방금 청했다"],
    ["highfive", { cooling: { highfive: NOW + 2000 }, asking: true }, guest("you", { x: 1 }), "tooSoon", "방이 따지는 차례대로 쉬는 시간이 먼저"],
    ["highfive", { eating: true }, guest("you", { x: 1 }), "bite", "한 입 먹는 중"],
  ];
  for (const [kind, patch, target, reason, why] of table) {
    const off = kinds[kind].available(view(patch), target);
    assert.equal(off?.reason ?? null, reason, why);
    assert.deepEqual(allowed(kind, view(patch), target), off, `${why}: 항목의 답은 표의 답이다`);
    if (off) assert.ok(playRefusal({ ...off, play: kind }).length > 4, `${why}: 안 되는 까닭을 말해 준다`);
  }
  assert.equal(kinds.bow.available(view({ cooling: { bow: NOW + 900 } })).wait, 900, "얼마나 기다리면 되는지");
});

test("거절된 놀이는 까닭마다 문장이 있다", () => {
  const table = [
    [{ reason: "pose", of: "me", need: "seated" }, "앉아서만 할 수 있어요."],
    [{ reason: "pose", of: "me", need: "standing" }, "서서만 할 수 있어요."],
    [{ reason: "pose", of: "them", need: "standing", play: "highfive" }, "둘 다 서 있거나 나란히 앉아 있어야 해요."],
    [{ reason: "pose", of: "them", need: "seated", play: "highfive" }, "둘 다 서 있거나 나란히 앉아 있어야 해요."],
    [{ reason: "pose", of: "them", need: "seated", play: "heckle" }, "앉아 있는 손님에게만 할 수 있어요."],
    [{ reason: "pose", of: "them", need: "standing", play: "snowball" }, "서 있는 손님에게만 할 수 있어요."],
    [{ reason: "phase", of: "me" }, "지금은 할 수 없어요."],
    [{ reason: "phase", of: "them" }, "그 손님은 지금 받을 수 없어요."],
    [{ reason: "hold", of: "me", need: "can" }, "캔이 있어야 해요."],
    [{ reason: "hold", of: "them", need: "can" }, "그 손님도 캔을 들고 있어야 해요."],
    [{ reason: "weather", need: "snow" }, "눈이 올 때만 할 수 있어요."],
    [{ reason: "pick" }, "다시 골라 주세요."],
    [{ reason: "target" }, "그 손님은 여기 없어요."],
    [{ reason: "away" }, "잠깐 자리를 비운 손님이에요."],
    [{ reason: "far" }, "조금 더 가까이 가 주세요."],
    [{ reason: "calm" }, "이 손님은 조용히 드시고 싶대요."],
    [{ reason: "tooSoon", wait: 1240 }, "조금 쉬었다 해 주세요."],
    [{ reason: "tooMany", wait: 31000 }, "너무 자주 했어요. 조금 쉬었다 해 주세요."],
    [{ reason: "asking" }, "먼저 청한 것의 답을 기다리는 중이에요."],
    [{ reason: "busy", of: "me" }, "먼저 받은 청에 답해 주세요."],
    [{ reason: "busy", of: "them" }, "그 손님은 다른 청에 답하는 중이에요."],
    [{ reason: "rest", wait: 4000 }, "그 손님은 잠깐 쉬고 싶대요. 조금 뒤에 청해 주세요."],
    [{ reason: "connecting" }, "골목에 연결하는 중이에요. 잠시만요."],
    [{ reason: "noPlay" }, "이 포장마차는 아직 놀이를 할 수 없어요. 잠시 뒤에 다시 해 주세요."],
    [{ reason: "bite" }, "한입 먹는 중이에요."],
    [{ reason: "someGuardOfALaterKind" }, "지금은 할 수 없어요."],
  ];
  for (const [detail, sentence] of table) {
    const event = { kind: "refused", id: "me", only: "me", action: "play", play: "highfive", ...detail };
    assert.equal(refusal(event), sentence, JSON.stringify(detail));
    assert.equal(announce(event, { myId: "me", names }), sentence, "내게 온 거절은 읽어 준다");
    assert.equal(announce(event, { myId: "you", names }), null, "남의 거절은 읽지 않는다");
  }
  // Every reason the contract of the room lists has a row of its own, and so does the page's own.
  const reasons = "pose phase hold weather pick target away far calm full taken tooSoon tooMany asking busy rest connecting noPlay bite";
  assert.deepEqual(Object.keys(PLAY_REFUSAL).sort(), reasons.split(" ").sort());
  assert.equal(
    refusal({ kind: "refused", action: "sit", reason: "far" }),
    "자리에 조금 더 가까이 가 주세요.",
    "앉기의 거절은 예전 문장 그대로다",
  );

  assert.deepEqual(Object.keys(ANSWER_REFUSAL), ["gone", "pick"]);
  assert.equal(refusal({ action: "answer", reason: "gone", n: 17 }), "이미 지나간 청이에요.");
  assert.equal(refusal({ action: "answer", reason: "pick", n: 17 }), "다시 골라 주세요.");
  assert.equal(refusal({ action: "answer", reason: "other", n: 17 }), null);
});

test("청하고, 받고, 거절하고, 지나간 일은 두 손님에게 각자의 말로 전해진다", () => {
  const requested = { kind: "requested", id: "me", play: "highfive", to: "you", n: 17, t: NOW, until: NOW + 8000 };
  assert.deepEqual(requestPrompt(requested, names), {
    n: 17,
    id: "me",
    play: "highfive",
    line: "동규 님이 하이파이브를 청해요",
    until: NOW + 8000,
  });
  assert.equal(requestPrompt({ ...requested, play: "kindOfANewerPage" }, names), null, "모르는 종류는 묻지 않는다");
  assert.equal(playLine(requested, { myId: "me", names }), "하루 님께 하이파이브를 청했어요.");
  assert.equal(playLine(requested, { myId: "you", names }), null, "청을 받은 손님은 알림 칸으로 본다");

  const declined = (why) => ({ kind: "declined", id: "me", play: "highfive", to: "you", n: 17, why });
  const table = [
    // why, to the guest who asked, to the guest who was asked
    ["no", "하루 님이 다음에 하재요.", null],
    ["expired", "하루 님의 답이 없었어요.", null],
    ["left", "하루 님이 자리를 떠났어요.", "동규 님이 자리를 떠났어요."],
    ["away", "하루 님의 연결이 잠깐 끊겼어요.", null],
    ["far", "조금 더 가까이 가 주세요.", "조금 더 가까이 가 주세요."],
    ["pose", "둘 다 서 있거나 나란히 앉아 있어야 해요.", "둘 다 서 있거나 나란히 앉아 있어야 해요."],
  ];
  for (const [why, asker, asked] of table) {
    assert.equal(playLine(declined(why), { myId: "me", names }), asker, `${why}: 청한 손님에게`);
    assert.equal(announce(declined(why), { myId: "you", names }), asked, `${why}: 청을 받은 손님에게`);
    assert.equal(playLine(declined(why), { myId: "her", names }), null, `${why}: 다른 손님에게는 아무 말도 없다`);
  }

  const five = { kind: "played", id: "me", play: "highfive", to: "you", t: NOW };
  assert.equal(playLine(five, { myId: "me", names }), "하루 님과 하이파이브를 했어요.");
  assert.equal(playLine(five, { myId: "you", names }), "동규 님과 하이파이브를 했어요.");
  assert.equal(playLine(five, { myId: "her", names }), "동규 님과 하루 님이 하이파이브를 했어요.");
  const lines = { clap: "박수를 쳤어요.", bow: "꾸벅 인사했어요.", laugh: "크게 웃었어요.", rub_hands: "언 손을 비볐어요." };
  for (const [kind, did] of Object.entries(lines)) {
    const event = { kind: "played", id: "you", play: kind, t: NOW };
    assert.equal(announce(event, { myId: "me", names }), `하루 님이 ${did}`);
    assert.equal(announce(event, { myId: "you", names }), did);
  }
  assert.equal(playLine({ kind: "played", id: "you", play: "kindOfANewerPage" }, { myId: "me", names }), null);
  assert.equal(playLine({ kind: "played", id: "gone", play: "clap" }, { myId: "me", names }), "손님 님이 박수를 쳤어요.");
});

test("동작은 계약의 표시 시각에 맞춰 무대에 올린다", () => {
  /** A stage that writes down what a kind asks of it. */
  function record(late = 0) {
    const calls = [];
    const ctx = {
      late,
      perform: (id, clip, face) => (calls.push(["perform", id, clip, face ?? null]), !ctx.absent?.includes(id)),
      meet: (a, b, how) => calls.push(["meet", a, b, how]),
      glance: (id, at, seconds) => calls.push(["glance", id, at, seconds]),
      mark(second, name, run) {
        calls.push(["mark", second, name]);
        run();
      },
      sound: (key, how) => calls.push(["sound", key, how]),
    };
    return { ctx, calls };
  }

  const clap = record();
  stage(clap.ctx, { kind: "played", id: "you", play: "clap", t: NOW });
  assert.deepEqual(clap.calls[0], ["perform", "you", "clap", { smile: 0.7 }]);
  assert.deepEqual(
    clap.calls.filter(([call]) => call === "mark").map(([, second, name]) => [second, name]),
    clips.clap.marks.claps.map((second) => [second, "claps"]),
    "손뼉이 마주치는 순간마다",
  );
  const claps = clap.calls.filter(([call]) => call === "sound");
  assert.equal(claps.length, 5);
  for (const [, key, how] of claps) {
    assert.equal(key, "clap");
    assert.deepEqual(how.among, ["you"], "소리는 박수 치는 손에서 난다");
    assert.ok(how.rate >= 0.96 && how.rate <= 1.06 && how.volume === 0.55);
  }
  assert.equal(new Set(claps.map(([, , how]) => how.rate)).size, 5, "다섯 번의 박수는 높이가 조금씩 다르다");

  for (const kind of ["bow", "laugh", "rub_hands"]) {
    const quiet = record();
    stage(quiet.ctx, { kind: "played", id: "you", play: kind, t: NOW });
    assert.deepEqual(quiet.calls.map(([call, , clip]) => [call, clip]), [["perform", kind]], `${kind}: 클립 하나, 소리 없음`);
  }
  assert.deepEqual(record().calls, []);
  const unknown = record();
  stage(unknown.ctx, { kind: "played", id: "you", play: "kindOfANewerPage", t: NOW });
  assert.deepEqual(unknown.calls, [], "모르는 종류는 아무것도 하지 않는다");

  const busy = record();
  busy.ctx.absent = ["you"];
  stage(busy.ctx, { kind: "played", id: "you", play: "clap", t: NOW });
  assert.deepEqual(busy.calls.map(([call]) => call), ["perform"], "몸이 바빠 박수를 보이지 못하면 소리도 내지 않는다");

  const five = record();
  stage(five.ctx, { kind: "played", id: "me", play: "highfive", to: "you", t: NOW });
  assert.deepEqual(five.calls, [
    ["meet", "me", "you", { ...MEET, seconds: clips.highfive.duration }],
    ["perform", "me", "highfive", { smile: 1 }],
    ["perform", "you", "highfive", { smile: 1 }],
    ["glance", "me", "you", clips.highfive.duration],
    ["glance", "you", "me", clips.highfive.duration],
    ["mark", clips.highfive.marks.contact, "contact"],
    ["sound", "highFive", { among: ["me", "you"], volume: 0.85 }],
  ]);
  const alone = record();
  alone.ctx.absent = ["you"];
  stage(alone.ctx, { kind: "played", id: "me", play: "highfive", to: "you", t: NOW });
  assert.ok(!alone.calls.some(([call]) => call === "sound"), "한 사람만 손을 들면 손뼉 소리는 나지 않는다");
});

test("둘이 하는 동작은 서로를 향해 돌고 손이 닿는 거리로 선다", () => {
  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} ≠ ${b}`);
  const turn = (yaw) => Math.atan2(Math.sin(yaw), Math.cos(yaw));
  const table = [
    // a, b, where each ends up facing (radians), metres between them afterwards
    [{ x: 0, z: 0, yaw: 2 }, { x: 1.6, z: 0, yaw: -1 }, [Math.PI / 2, -Math.PI / 2], 0.8, "1.6 m 떨어져 선 둘은 반씩 다가선다"],
    [{ x: 0, z: 0, yaw: 0 }, { x: 0, z: 0.5, yaw: 0 }, [0, Math.PI], 0.8, "너무 가까우면 반씩 물러선다"],
    [{ x: 1, z: 1, yaw: 0 }, { x: 2, z: 2, yaw: 0 }, [Math.PI / 4, (-3 * Math.PI) / 4], 0.8, "비스듬히 선 둘"],
    [{ x: 0, z: 0, yaw: 1 }, { x: 0.8, z: 0, yaw: 1 }, [Math.PI / 2, -Math.PI / 2], 0.8, "이미 알맞은 거리"],
  ];
  for (const [a, b, yaws, apart, why] of table) {
    const [toA, toB] = meeting(a, b, MEET);
    near(turn(toA.yaw - yaws[0]), 0, why);
    near(turn(toB.yaw - yaws[1]), 0, why);
    near(Math.hypot(b.x + toB.x - a.x - toA.x, b.z + toB.z - a.z - toA.z), apart, why);
    near(Math.hypot(toA.x, toA.z), Math.hypot(toB.x, toB.z), `${why} (둘이 같은 만큼 움직인다)`);
  }

  // Stools 2 and 3 face the counter (yaw PI, toward -Z); stool 3 is on the +X side.
  const [x2, x3] = [contract.world.stoolX[2], contract.world.stoolX[3]];
  const seat = (x) => ({ x, z: contract.world.stoolZ, yaw: Math.PI, seated: true });
  const [left, right] = meeting(seat(x2), seat(x3), MEET);
  assert.deepEqual([left.x, left.z, right.x, right.z], [0, 0, 0, 0], "앉은 손님은 의자를 떠나지 않는다");
  near(left.yaw, Math.PI - MEET.swivel, "왼쪽 손님은 오른쪽으로 돈다");
  near(right.yaw, Math.PI + MEET.swivel, "오른쪽 손님은 왼쪽으로 돈다");
  const [swapped] = meeting(seat(x3), seat(x2), MEET);
  near(swapped.yaw, Math.PI + MEET.swivel, "누가 청했든 같은 쪽으로 돈다");
  assert.ok(MEET.swivel > 0.3 && MEET.swivel < 0.7, "팔이 엇갈려 빗나가지 않는 각도");
});

test("화면을 누르면 무엇을 하는지: 손님 고르기는 걷기와 앉기와 먹기를 가로채지 않는다", () => {
  const body = (depth, off = 0.2) => ({ depth, tag: false, off });
  const tag = (depth) => ({ depth, tag: true, off: 0 });
  const stool = (depth, off = 0.2) => ({ depth, direct: true, off });
  const cart = (depth) => ({ depth, direct: false, off: 1 });
  const table = [
    // mode, phase, what is under the tap, what the tap does
    ["bowl", "served", { guest: body(1) }, "eat", "클로즈업에서는 손님 위를 눌러도 한 입"],
    ["bowl", "served", { guest: tag(1) }, "eat", "클로즈업에서는 이름표 위를 눌러도 한 입"],
    ["bowl", "finished", {}, "eat", "국물을 마시는 동안"],
    ["glance", "served", { peek: true, guest: body(1) }, "eat", "저절로 돌아간 시점에서 누르면 돌아와 한 입"],
    ["glance", "cooking", { peek: true, guest: body(1) }, "none", "그릇이 없으면 시점만 돌아온다"],
    ["seat", "menu", { dish: "tantan", guest: body(1) }, "choose", "메뉴판 위에서는 메뉴 고르기"],
    ["seat", "menu", { guest: body(1) }, "pick", "메뉴판 옆의 손님"],
    ["seat", "menu", {}, "none", "메뉴판도 손님도 아닌 곳"],
    ["seat", "cooking", { guest: body(0.8) }, "pick", "기다리는 동안 옆 손님"],
    ["seat", "finished", { guest: tag(0.8) }, "pick", "다 먹고 옆 손님의 이름표"],
    ["seat", "cooking", { dish: "tantan" }, "none", "주문한 뒤의 메뉴판"],
    ["glance", "served", { guest: body(0.7) }, "pick", "옆자리 보기에서 그 손님"],
    ["glance", "served", {}, "none", "옆자리 보기에서 빈 곳"],
    ["follow", "street", { ground: true }, "walk", "맨바닥은 걷기"],
    ["follow", "street", {}, "none", "하늘"],
    ["follow", "street", { stool: stool(5), ground: true }, "sit", "빈 의자는 앉기"],
    ["follow", "street", { stool: cart(5), ground: true }, "sit", "포장마차 몸통을 누르면 가까운 빈 의자로"],
    ["follow", "street", { guest: body(3), ground: true }, "pick", "손님의 몸"],
    ["follow", "street", { guest: tag(3), ground: true }, "pick", "손님의 이름표"],
    ["follow", "street", { guest: body(3), stool: stool(5), ground: true }, "pick", "의자 앞을 가리고 선 손님"],
    ["follow", "street", { guest: body(6), stool: stool(4), ground: true }, "sit", "손님보다 앞에 있는 빈 의자"],
    ["follow", "street", { guest: body(5.2, 0.9), stool: stool(5, 0.1), ground: true }, "sit", "옆자리 손님 곁의 빈 의자 한가운데"],
    ["follow", "street", { guest: body(5.2, 0.1), stool: stool(5, 0.9), ground: true }, "pick", "빈 의자 곁에 앉은 손님의 몸 한가운데"],
    ["follow", "street", { guest: tag(6), stool: stool(4), ground: true }, "pick", "이름표는 무엇보다 위에 그려진다"],
    ["follow", "street", { guest: body(4), stool: cart(3), ground: true }, "pick", "포장마차 앞에 앉은 손님을 눌렀을 때 다른 의자로 걸어가지 않는다"],
    ["portrait", "street", { guest: body(3) }, "none", "입장 전"],
  ];
  for (const [mode, phase, under, action, why] of table)
    assert.equal(tapAction({ mode, phase, ...under }), action, why);
});

test("묻는 것은 한 번에 하나: 줄의 호출, 다른 손님의 청, 고른 손님의 고리 차례다", () => {
  const request = { n: 17, until: NOW + 5000, line: "하루 님이 하이파이브를 청해요" };
  const table = [
    // call, request, ring, mode -> the request shown, the ring kept
    [null, null, null, "follow", null, null, "아무 일도 없을 때"],
    [null, request, null, "follow", request, null, "청이 오면 보여 준다"],
    [null, request, "you", "follow", request, null, "청이 오면 고리는 닫힌다"],
    [{ accepted: false }, request, "you", "follow", null, null, "호출이 먼저다: 청도 고리도 물러난다"],
    [{ accepted: false }, null, "you", "follow", null, null, "호출 중에는 고리도 닫힌다"],
    [{ accepted: true }, request, null, "follow", request, null, "자리로 가기를 누른 뒤에는 기다리던 청이 뜬다"],
    [{ accepted: true }, null, "you", "follow", null, "you", "자리로 걸어가는 동안의 고리"],
    [null, null, "you", "follow", null, "you", "골목에서 고른 손님"],
    [null, null, "you", "seat", null, "you", "자리에서 고른 손님"],
    [null, null, "you", "glance", null, "you", "옆자리를 보며 고른 손님"],
    [null, null, "you", "bowl", null, null, "먹는 클로즈업에서는 고리가 뜨지 않는다"],
    [null, request, null, "bowl", request, null, "클로즈업에서도 청은 행동 막대 안에 뜬다"],
    [null, { ...request, until: NOW }, null, "follow", null, null, "시간이 다 된 청"],
    [null, { ...request, until: NOW - 1 }, "you", "seat", null, "you", "지나간 청은 고리를 막지 않는다"],
  ];
  for (const [call, pending, ring, mode, ask, kept, why] of table)
    assert.deepEqual(onePrompt({ call, request: pending, ring, mode, now: NOW }), { ask, ring: kept }, why);
});

test("둘이 하는 놀이와 한입: 내 청이 나가 있거나 둘이 동작을 하는 동안에는 한입을 시작하지 않는다", () => {
  const table = [
    // asking, pairUntil -> why not
    [null, 0, null, "아무 일도 없으면 먹는다"],
    [{ until: NOW + 3000 }, 0, "asking", "내 청의 답을 기다리는 동안"],
    [{ until: NOW }, 0, null, "시간이 다 된 청은 막지 않는다"],
    [null, NOW + 900, "pair", "둘이 동작을 하는 동안"],
    [null, NOW, null, "동작이 끝난 순간부터 먹는다"],
    [{ until: NOW + 3000 }, NOW + 900, "asking", "둘 다면 먼저 청부터 말한다"],
  ];
  for (const [asking, pairUntil, waits, why] of table) {
    assert.equal(biteWaits({ now: NOW, asking, pairUntil }), waits, why);
    if (waits) assert.ok(BITE_WAITS[waits].length > 4, `${why}: 까닭을 말해 준다`);
  }
  assert.equal(biteWaits({ now: NOW }), null);
  for (const kind of Object.values(kinds).filter((entry) => entry.ask))
    assert.ok(kind.seconds >= clips[kind.kind].duration, `${kind.kind}: 둘이 하는 동작의 길이만큼 한입을 미룬다`);
});

test("달리기: 스틱을 끝까지 밀거나 Shift를 누른 채 걸으면 달린다", () => {
  const radius = 62;
  const table = [
    // dx, dy in shares of the radius, was running -> x, z, run
    [0, 0, false, 0, 0, false, "가만히"],
    [0, -0.3, false, 0, 0.3 / STICK.reach, false, "조금 밀면 천천히 걷는다"],
    [0, -STICK.reach, false, 0, 1, false, "손잡이가 끝에 닿으면 걷는 빠르기"],
    [0, -0.85, false, 0, 1, false, "가장자리에 못 미치면 걷기"],
    [0, -0.92, false, 0, 1, true, "가장자리까지 밀면 달리기"],
    [0, -1.6, false, 0, 1, true, "스틱 밖으로 나간 엄지도 달리기"],
    [0, -0.85, true, 0, 1, true, "달리던 엄지는 조금 돌아와도 달린다"],
    [0, -0.79, true, 0, 1, false, "더 돌아오면 걷는다"],
    [1, 0, false, 1, 0, true, "옆으로 달리기"],
    [0.05, -1, false, 0, 1, true, "살짝 비껴 민 것은 곧게"],
  ];
  for (const [dx, dy, was, x, z, run, why] of table) {
    const push = stickPush(dx * radius, dy * radius, radius, was);
    assert.ok(Math.abs(push.x - x) < 2e-3 && Math.abs(push.z - z) < 2e-3, `${why}: ${push.x}, ${push.z}`);
    assert.equal(push.run, run, why);
    assert.ok(Math.hypot(push.knob.x, push.knob.y) <= 1 + 1e-9, "손잡이는 스틱 안에 머문다");
  }

  const street = { stool: null, visit: { phase: "street" } };
  const clip = [
    [street, { moving: true, running: true }, 0, "run", "달리는 손님"],
    [street, { moving: true, running: false }, 0, "walk", "걷는 손님"],
    [street, { moving: true }, 0, "walk", "예전 페이지의 손님은 걷는 모습으로"],
    [street, { moving: false, running: true }, 1, "idle", "서 있으면 달리지 않는다"],
    [street, { moving: false }, 0, "shiver", "비를 맞으며 서 있을 때"],
    [{ stool: 2, visit: { phase: "menu" } }, { moving: true, running: true }, 1, "sit_idle", "앉은 손님"],
  ];
  for (const [who, pose, cover, base, why] of clip) assert.equal(guestBaseClip(who, pose, cover), base, why);
  assert.ok(contract.clips.guest.run.loop && contract.clips.guest.run.speed > 1.9 * 1.5, "달리기는 걷기의 1.5배가 넘는다");

  const quiet = { cover: 0, cooking: 0, stoveDistance: 9, kettleDistance: 9 };
  const walking = ambience({ ...quiet, walking: true, stride: 1.5 });
  const running = ambience({ ...quiet, walking: true, running: true, stride: 1 });
  assert.equal(walking.stepRate, 1.5);
  assert.equal(running.stepRate, RUN_STEPS.rate);
  assert.ok(running.stepRate > walking.stepRate && running.steps > walking.steps, "달리면 발소리가 빠르고 크다");
  assert.equal(ambience({ ...quiet, walking: false, running: true }).steps, 0);

  assert.deepEqual(footSplash({ running: false, cover: 0 }), { ...FOOT_SPLASH.walk, level: 1 });
  assert.deepEqual(footSplash({ running: true, cover: 0.2 }), { ...FOOT_SPLASH.run, level: 1 });
  assert.equal(footSplash({ running: true, cover: 0.9 }), null, "천막 아래 마른 바닥");
  assert.ok(footSplash({ running: true, cover: 0, snow: 1 }).level < 0.3, "눈이 쌓이면 물이 덜 튄다");
  assert.ok(
    FOOT_SPLASH.run.radius > FOOT_SPLASH.walk.radius * 2 && FOOT_SPLASH.run.spray > 0 && FOOT_SPLASH.walk.spray === 0,
    "달릴 때 더 크게 튀고, 물보라는 달릴 때만",
  );
});
