import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import contract from "../../shared/contract.json" with { type: "json" };
import { plays } from "../../shared/play.js";
import { STICK, stickPush } from "../input/controls.js";
import { allowed } from "../play/emote.js";
import { MEET } from "../play/highfive.js";
import { kinds, offers, playLine, promptFor, requestPrompt, stage } from "../play/index.js";
import { meeting } from "../play/meet.js";
import { biteWaits, onePrompt, tapAction } from "../play/pick.js";
import { REACH } from "../play/steal.js";
import { ROCK, stoolLean } from "../play/shake.js";
import { heckleLines } from "../../shared/play.js";
import { defaultRules } from "../../shared/room-core.js";
import { ANSWER_REFUSAL, BITE_WAITS, KIND_REFUSAL, PLAY_REFUSAL, playRefusal } from "../play/words.js";
import {
  FOOT_SPLASH,
  OWNER_LINE,
  OWNER_MODE,
  OWNER_TURN,
  RUN_STEPS,
  ambience,
  announce,
  footSplash,
  guestBaseClip,
  ownerVoice,
  refusal,
} from "./tables.js";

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
  assert.deepEqual(Object.keys(kinds).sort(), Object.keys(plays).sort(), "서버의 표와 화면의 등록부는 같은 종류를 가진다");
  const icons = readFileSync(new URL("../icons.js", import.meta.url), "utf8");
  const drawn = icons.match(/export const icons = \{([^}]*)\}/)[1].split(",").map((name) => name.trim());
  for (const [name, kind] of Object.entries(kinds)) {
    const rule = plays[name];
    assert.equal(kind.kind, name);
    // A place's label floats in its prompt, which has room for a letter or two more (the festival's "오미쿠지 뽑기", the delivery's "배달 왔습니다!").
    assert.ok(kind.label.length > 0 && kind.label.length <= (kind.offer === "place" ? 8 : 6), `${name}: 버튼에 들어가는 짧은 이름`);
    assert.ok(drawn.includes(kind.icon), `${name}: 그림 "${kind.icon}"이 icons.js에 있다`);
    assert.ok(["emote", "guest", "place", "prompt", "tool", "stick", "round", "touch", "auto"].includes(kind.offer), `${name}: 내놓는 자리`);
    assert.equal(kind.offer === "auto", Boolean(rule.auto), `${name}: 방이 시작하는 종류만 내놓지 않는다`);
    assert.equal(typeof kind.stage, "function");
    assert.equal(typeof kind.available, rule.auto ? "undefined" : "function", `${name}: 손님이 하는 종류는 지금 되는지 답한다`);
    assert.equal(Boolean(kind.ask), Boolean(rule.consent), `${name}: 승낙이 필요한 종류만 청하는 말을 가진다`);
    // 몸으로 하는 판정: an act of a game on the field is done by touching or looking, and is offered nowhere.
    assert.equal(Boolean(rule.target?.guest) && !rule.auto && kind.offer !== "touch", kind.offer === "guest", `${name}: 손님에게 하는 종류는 그 손님의 프롬프트와 휠에서 내놓는다`);
    assert.equal(typeof kind.prompt === "function", kind.offer === "prompt", `${name}: 알림 칸으로 내놓는 종류는 언제 뜨는지 안다`);
    // A choice is a list of labels on the wheel, and a spot to tap for each at a place. The stick's button says its pick
    // by how long it is held, and a beat of a game's round is the game's to choose.
    const choices =
      kind.offer === "place"
        ? kind.spots(view()).filter((spot) => spot.pick !== undefined).length
        : kind.offer === "stick" || kind.offer === "round"
          ? (rule.picks ?? 0)
          : (kind.picks?.length ?? 0);
    assert.equal(choices, rule.picks ?? 0, `${name}: 고를 것이 있는 종류는 방이 세는 만큼 내놓는다`);
    assert.ok(kind.offer !== "emote" || kind.did, `${name}: 혼자 하는 동작은 읽어 줄 말이 있다`);
    assert.ok(kind.did || kind.together || kind.line, `${name}: 일어난 일을 읽어 줄 말이 있다`);
    if (kind.offer === "emote" || kind.ask)
      assert.ok((kind.clips?.guest ?? [name]).some((clip) => clips[clip]?.layer), `${name}: 덧입히는 동작 클립이 계약에 있다`);
    for (const [role, list] of Object.entries(kind.clips ?? { guest: [name] }))
      for (const clip of list) assert.ok(contract.clips[role][clip], `${name}: ${role}의 "${clip}" 클립이 계약에 있다`);
    for (const prop of kind.props ?? [])
      assert.ok(contract.nodes.props.required.includes(prop), `${name}: 소품 "${prop}"이 계약에 있다`);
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
    offers("guest", view(), guest("you", { x: 1 })).map((offer) => [offer.kind, offer.label, offer.off]),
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
    [{ reason: "pose", of: "them", need: "seated", play: "poke" }, "앉아 있는 손님에게만 할 수 있어요."],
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
    [{ reason: "line" }, "줄을 선 손님만 재촉할 수 있어요."],
    [{ reason: "robbed" }, "이미 누가 하나 집어 갔어요."],
    [{ reason: "none" }, "사장님께 이를 일이 없어요."],
    [{ reason: "late" }, "이미 늦었어요."],
    [{ reason: "noRound" }, "먼저 시작해 주세요."],
    [{ reason: "empty" }, "다 썼어요."],
    [{ reason: "playing", of: "them" }, "그 손님은 놀이 중이에요. 끝나면 청해 주세요."],
    [{ reason: "playing", of: "me" }, "놀이 중에는 청할 수 없어요."],
    [{ reason: "noThrow" }, "지금은 던지는 때가 아니에요."],
    [{ reason: "thrown" }, "이미 던졌어요."],
    [{ reason: "inside" }, "도효 밖에서 던져요."],
    [{ reason: "miss" }, "도효를 바라보고 던져요."],
    [{ reason: "someGuardOfALaterKind" }, "지금은 할 수 없어요."],
  ];
  for (const [detail, sentence] of table) {
    const event = { kind: "refused", id: "me", only: "me", action: "play", play: "highfive", ...detail };
    assert.equal(refusal(event), sentence, JSON.stringify(detail));
    assert.equal(announce(event, { myId: "me", names }), sentence, "내게 온 거절은 읽어 준다");
    assert.equal(announce(event, { myId: "you", names }), null, "남의 거절은 읽지 않는다");
  }
  // Every reason the contract of the room lists has a row of its own, and so does the page's own.
  const reasons =
    "pose phase hold weather pick target away far calm full taken tooSoon tooMany asking busy rest connecting noPlay bite line ahead queued robbed none late tray cooking noRound empty playing running joined alone crowded noHunt notIt found caught outside nobody otherGame noTurn notRunner looking early rushing noChase notPolice police safe notThief noThrow thrown inside miss stamped carrying";
  assert.deepEqual(Object.keys(PLAY_REFUSAL).sort(), reasons.split(" ").sort());

  // Where the general sentence would not say what to do, the kind says it in its own words.
  const own = [
    ["demae", { reason: "far" }, "포장마차 옆 오카모치 앞으로 가 주세요."],
    ["demae", { reason: "queued" }, "줄에 선 동안은 배달을 나갈 수 없어요."],
    ["demae", { reason: "playing", of: "me" }, "놀이에 낀 동안은 배달을 나갈 수 없어요."],
    ["demae", { reason: "carrying" }, "지금 들고 있는 배달부터 가져다 주세요."],
    ["demae", { reason: "full", of: "me", held: "can" }, "캔을 든 손으로는 오카모치를 들 수 없어요."],
    ["demae", { reason: "tooSoon", wait: 2100 }, "다음 그릇을 담는 중이에요. 3초 뒤에 다시 와 주세요."],
    ["can", { reason: "full", of: "me", held: "okamochi" }, "오카모치를 든 손으로는 할 수 없어요."],
    ["highfive", { reason: "full", of: "them", held: "okamochi" }, "그 손님은 손에 오카모치를 들고 있어요."],
    ["demae_done", { reason: "far" }, "주소 앞까지 가서 건네 주세요."],
    ["demae_bump", { reason: "noRound" }, "배달 중인 손님에게만 할 수 있어요."],
    ["demae_bump", { reason: "calm" }, "이 손님은 조용히 드시고 싶대요."],
    ["heckle", { reason: "pose", of: "me", need: "standing" }, "줄에 서 있을 때만 재촉할 수 있어요."],
    ["heckle", { reason: "pose", of: "them", need: "seated" }, "앉아 있는 손님만 재촉할 수 있어요."],
    ["heckle", { reason: "line" }, "줄을 선 손님만 재촉할 수 있어요."],
    ["heckle", { reason: "tooSoon", wait: 28000 }, "사장님이 보고 계세요. 조금 있다가요."],
    ["heckle", { reason: "calm" }, "이 손님은 조용히 드시고 싶대요."],
    ["tap", { reason: "line" }, "줄에 서 있을 때만 할 수 있어요."],
    ["tap", { reason: "ahead" }, "줄에서 바로 앞 손님에게만 할 수 있어요."],
    ["bench", { reason: "queued" }, "줄에 서 있는 동안은 제자리를 지켜 주세요."],
    ["tap", { reason: "calm" }, "이 손님은 조용히 드시고 싶대요."],
    ["tap", { reason: "rest" }, "그 손님은 방금도 장난을 받았어요. 조금 있다가 해 주세요."],
    ["shake", { reason: "pose", of: "me", need: "standing" }, "일어서서 의자 뒤로 가 주세요."],
    ["shake", { reason: "pose", of: "them", need: "seated" }, "앉아 있는 손님의 의자만 흔들 수 있어요."],
    ["shake", { reason: "far" }, "의자 뒤로 가 주세요."],
    ["shake", { reason: "calm" }, "이 손님은 조용히 드시고 싶대요."],
    ["shake", { reason: "tooSoon", wait: 3000 }, "조금 쉬었다 해 주세요."],
    ["shake", { reason: "tooMany", wait: 3000 }, "너무 자주 했어요. 조금 쉬었다 해 주세요."],
    ["shake", { reason: "rest", wait: 2000 }, "그 손님은 방금도 장난을 받았어요. 조금 있다가 해 주세요."],
    ["heckle", { reason: "rest", wait: 42000 }, "그 손님은 방금도 장난을 받았어요. 조금 있다가 해 주세요."],
    ["steal", { reason: "rest", wait: 500 }, "그 손님은 방금도 장난을 받았어요. 조금 있다가 해 주세요."],
    ["highfive", { reason: "rest", wait: 4000 }, "그 손님은 잠깐 쉬고 싶대요. 조금 뒤에 청해 주세요."],
    ["steal", { reason: "pose", of: "me", need: "seated" }, "옆자리에 앉아야 손이 닿아요."],
    ["steal", { reason: "pose", of: "them", need: "seated" }, "옆자리에 앉아야 손이 닿아요."],
    ["steal", { reason: "far" }, "옆자리에 앉아야 손이 닿아요."],
    ["steal", { reason: "phase", of: "them" }, "뺏어 먹을 토핑이 없어요."],
    ["steal", { reason: "robbed" }, "이미 누가 하나 집어 갔어요."],
    ["steal", { reason: "calm" }, "이 손님은 조용히 드시고 싶대요."],
    ["tell", { reason: "pose", of: "me", need: "seated" }, "자리에서 일어나면 이를 수 없어요."],
    ["tell", { reason: "none" }, "사장님께 이를 일이 없어요."],
    ["tell", { reason: "late" }, "이미 늦었어요."],
    ["tell", { reason: "target" }, "그 손님은 벌써 갔어요."],
    ["shoot", { reason: "taken" }, "다른 손님이 쏘는 중이에요. 잠깐만요."],
    ["shoot", { reason: "far" }, "사격 판 앞으로 가 주세요."],
    ["shoot", { reason: "tooSoon", wait: 2100 }, "코르크를 다시 채우는 중이에요. 3초 뒤에 다시 쏴 주세요."],
    ["shoot", { reason: "tooSoon", wait: 1 }, "코르크를 다시 채우는 중이에요. 1초 뒤에 다시 쏴 주세요."],
    ["shoot", { reason: "tooSoon" }, "코르크를 다시 채우는 중이에요. 1초 뒤에 다시 쏴 주세요."],
    ["goldfish", { reason: "tooSoon", wait: 3000 }, "새 뜰채를 꺼내는 중이에요. 3초 뒤에 다시 떠 주세요."],
    ["goldfish", { reason: "tooSoon", wait: 400 }, "새 뜰채를 꺼내는 중이에요. 1초 뒤에 다시 떠 주세요."],
    ["cork", { reason: "empty" }, "코르크를 다 쐈어요."],
  ];
  for (const [play, detail, sentence] of own)
    assert.equal(refusal({ kind: "refused", id: "me", only: "me", action: "play", play, ...detail }), sentence, `${play} ${JSON.stringify(detail)}`);
  for (const [play, rows] of Object.entries(KIND_REFUSAL)) {
    assert.ok(kinds[play], `${play}: 등록된 종류다`);
    for (const reason of Object.keys(rows)) assert.ok(PLAY_REFUSAL[reason], `${play}의 "${reason}"은 방이 대는 까닭이다`);
  }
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

test("묻는 것은 한 번에 하나: 줄의 호출, 다른 손님의 청, 초점이 간 것의 프롬프트 차례다", () => {
  const request = { n: 17, until: NOW + 5000, line: "하루 님이 하이파이브를 청해요" };
  const table = [
    // call, request, focus, mode -> the request shown, the focus kept
    [null, null, null, "follow", null, null, "아무 일도 없을 때"],
    [null, request, null, "follow", request, null, "청이 오면 보여 준다"],
    [null, request, "guest:you", "follow", request, null, "청이 오면 프롬프트는 물러난다: E와 Y, N이 함께 뜨지 않는다"],
    [{ accepted: false }, request, "guest:you", "follow", null, null, "호출이 먼저다: 청도 프롬프트도 물러난다"],
    [{ accepted: false }, null, "stool:2", "follow", null, null, "호출 중에는 의자의 프롬프트도 없다"],
    [{ accepted: true }, request, null, "follow", request, null, "자리로 가기를 누른 뒤에는 기다리던 청이 뜬다"],
    [{ accepted: true }, null, "guest:you", "follow", null, "guest:you", "자리로 걸어가는 동안의 프롬프트"],
    [null, null, "place:can", "follow", null, "place:can", "골목에서 바라보는 자판기"],
    [null, null, "guest:you", "seat", null, "guest:you", "자리에서 바라보는 손님"],
    [null, null, "guest:you", "glance", null, "guest:you", "옆자리를 보며 바라보는 손님"],
    [null, null, "guest:you", "bowl", null, null, "먹는 클로즈업에서는 아무것도 초점에 두지 않는다"],
    [null, request, null, "bowl", request, null, "클로즈업에서도 청은 뜬다"],
    [null, { ...request, until: NOW }, null, "follow", null, null, "시간이 다 된 청"],
    [null, { ...request, until: NOW - 1 }, "guest:you", "seat", null, "guest:you", "지나간 청은 프롬프트를 막지 않는다"],
  ];
  for (const [call, pending, focus, mode, ask, kept, why] of table)
    assert.deepEqual(onePrompt({ call, request: pending, focus, mode, now: NOW }), { ask, focus: kept }, why);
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
    assert.ok(kind.seconds >= (clips[kind.kind] ?? clips[kind.clips.guest[0]]).duration, `${kind.kind}: 둘이 하는 동작의 길이만큼 한입을 미룬다`);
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

// 국자와 깽판 (slice 2): the owner's ladle and the three pranks.

/** A guest on a stool, as the snapshot lists them. */
const sitter = (id, stool, phase = "served", patch = {}) =>
  guest(id, { stool, visit: { phase, dish: "shoyu", remaining: 4 }, ...patch });
/** The snapshot of a cart with a line. */
const lineUp = (waiting = [], held = []) => ({ waiting, held: held.map((id) => ({ id, stool: 0, until: NOW + 9000 })) });

test("고리에는 그 손님에게 할 수 있는 장난만 뜬다", () => {
  const table = [
    // me, the cart's line, the picked guest -> the ring
    [guest("me"), lineUp(), guest("you", { x: 1 }), ["highfive"], "골목에서 만난 손님"],
    [guest("me"), lineUp(), sitter("you", 2), ["highfive", "shake"], "서서 앉은 손님을 골랐다"],
    [guest("me"), lineUp(["me"]), sitter("you", 2), ["highfive", "heckle", "shake"], "줄에 서서 앉은 손님을 골랐다"],
    [guest("me"), lineUp([], ["me"]), sitter("you", 2), ["highfive", "heckle", "shake"], "불려서 자리로 가는 손님도 재촉할 수 있다"],
    [guest("me"), lineUp(["her"]), sitter("you", 2), ["highfive", "shake"], "남이 선 줄은 내 줄이 아니다"],
    [guest("me"), lineUp(["me"]), guest("you", { x: 1 }), ["highfive"], "줄에 서 있어도 서 있는 손님은 재촉하지 않는다"],
    [sitter("me", 3), lineUp(), sitter("you", 2), ["highfive", "steal"], "나란히 앉은 손님"],
    [sitter("me", 3), lineUp(), sitter("you", 0), ["highfive", "steal"], "멀리 앉은 손님에게는 흐리게 뜬다"],
    [sitter("me", 3), lineUp(), guest("you", { x: 1 }), ["highfive"], "앉아서 서 있는 손님을 골랐다"],
  ];
  for (const [me, cart, target, ring, why] of table)
    assert.deepEqual(offers("guest", view({ me, cart }), target).map((offer) => offer.kind), ring, why);
  const [, heckle] = offers("guest", view({ me: guest("me"), cart: lineUp(["me"]) }), sitter("you", 2));
  assert.deepEqual(heckle.picks, heckleLines, "재촉하기는 세 마디 가운데 하나를 고른다");
  assert.deepEqual(heckleLines, ["빨리 먹고 나와!!!", "언제까지 드실 거예요!!", "뒤에 줄 있어요!!!"]);
  assert.equal(offers("guest", view(), guest("you", { x: 1 }))[0].picks, null);
  assert.deepEqual(offers("prompt", view()).map((offer) => offer.kind), ["tell"]);
});

test("장난은 설 자리와 상대의 모습이 맞아야 하고, 장난 받지 않는 손님에게는 하지 못한다", () => {
  const behind = { x: contract.world.stoolX[2], z: contract.world.stoolZ + 0.55 };
  const stool = (index) => ({ x: contract.world.stoolX[index], z: contract.world.stoolZ });
  const table = [
    // kind, me, the cart, the target, the pick -> the reason or null
    ["heckle", guest("me"), lineUp(["me"]), sitter("you", 2), 0, null, "줄에서 앉은 손님에게"],
    ["heckle", guest("me"), lineUp(["me"]), sitter("you", 2, "finished"), 2, null, "다 먹고 앉아 있는 손님에게"],
    ["heckle", guest("me"), lineUp(["me"]), sitter("you", 5, "menu"), 1, null, "거리와 상관없이"],
    ["heckle", guest("me"), lineUp([], ["me"]), sitter("you", 2), 0, null, "불린 손님도"],
    ["heckle", guest("me"), lineUp(), sitter("you", 2), 0, "line", "줄에 서지 않은 손님"],
    ["heckle", guest("me"), null, sitter("you", 2), 0, "line", "줄이 없는 예전 방"],
    ["heckle", guest("me"), lineUp(["me"]), sitter("you", 2), 3, "pick", "없는 대사"],
    ["heckle", guest("me"), lineUp(["me"]), guest("you", { x: 1 }), 0, "pose", "서 있는 손님에게"],
    ["heckle", sitter("me", 1), lineUp(["me"]), sitter("you", 2), 0, "pose", "앉아서는 재촉하지 못한다"],
    ["heckle", guest("me"), lineUp(["me"]), sitter("you", 2, "served", { calm: true }), 0, "calm", "장난 받지 않기"],
    ["heckle", guest("me"), lineUp(["me"]), sitter("you", 2, "served", { gone: true }), 0, "away", "연결이 끊긴 손님"],
    ["shake", guest("me", behind), null, sitter("you", 2, "served", stool(2)), undefined, null, "의자 뒤에서"],
    ["shake", guest("me", { ...behind, x: stool(3).x }), null, sitter("you", 2, "served", stool(2)), undefined, null, "옆 의자 뒤에서도 손이 닿는다"],
    ["shake", guest("me", { ...behind, z: behind.z + 1 }), null, sitter("you", 2, "served", stool(2)), undefined, "far", "한 걸음 떨어져서"],
    ["shake", sitter("me", 3), null, sitter("you", 2), undefined, "pose", "앉아서는 흔들지 못한다"],
    ["shake", guest("me", behind), null, guest("you", behind), undefined, "pose", "서 있는 손님"],
    ["shake", guest("me", behind), null, sitter("you", 2, "menu", { ...stool(2), calm: true }), undefined, "calm", "장난 받지 않기"],
    ["steal", sitter("me", 3), null, sitter("you", 2), undefined, null, "옆자리의 라멘"],
    ["steal", sitter("me", 3, "menu"), null, sitter("you", 4), undefined, null, "내 라멘이 없어도 뺏어 먹는다"],
    ["steal", sitter("me", 3), null, sitter("you", 5), undefined, "far", "한 자리 건너"],
    ["steal", sitter("me", 3), null, sitter("you", 2, "cooking"), undefined, "phase", "아직 라멘이 나오지 않았다"],
    ["steal", sitter("me", 3), null, sitter("you", 2, "finished"), undefined, "phase", "다 먹은 그릇"],
    ["steal", sitter("me", 3), null, sitter("you", 2, "served", { lost: 0 }), undefined, "robbed", "이미 한 조각 뺏긴 그릇 (첫 조각이어도)"],
    ["steal", sitter("me", 3), null, sitter("you", 2, "served", { calm: true }), undefined, "calm", "장난 받지 않기"],
    ["steal", guest("me"), null, sitter("you", 2), undefined, "pose", "서서는 손이 닿지 않는다"],
    ["tell", sitter("me", 3), null, null, undefined, null, "앉아 있으면 이를 수 있다 (뺏겼는지는 방이 안다)"],
    ["tell", guest("me"), null, null, undefined, "pose", "일어나면 이르지 못한다"],
  ];
  for (const [kind, me, cart, target, pick, reason, why] of table) {
    const off = kinds[kind].available(view({ me, cart }), target, pick);
    assert.equal(off?.reason ?? null, reason, `${kind}: ${why}`);
    if (off) assert.ok(playRefusal({ ...off, play: kind }).length > 4, `${kind}: ${why}: 까닭을 말해 준다`);
  }
  const eating = view({ me: sitter("me", 3), eating: true });
  assert.equal(kinds.steal.available(eating, sitter("you", 2)).reason, "bite", "한 입 먹는 중에는 뺏어 먹지 못한다");
  assert.equal(kinds.tell.available(eating), null, "이르는 데는 손이 필요 없다");
  const hushed = view({ me: guest("me"), cart: lineUp(["me"]), cooling: { heckle: NOW + 28000 } });
  assert.deepEqual(kinds.heckle.available(hushed, sitter("you", 2), 0), { reason: "tooSoon", wait: 28000 }, "혼난 뒤 쉬는 시간");
});

test("국자와 장난은 당한 손님, 한 손님, 지켜본 손님에게 각자의 말로 읽힌다", () => {
  const table = [
    // the event, read by me, by you, by her
    [{ play: "rap", id: "you", by: "owner", why: "slow", hits: 2 }, "하루 님이 사장님 국자에 두 대 맞았어요.", "사장님 국자에 두 대 맞았어요.", "하루 님이 사장님 국자에 두 대 맞았어요."],
    [{ play: "rap", id: "you", by: "owner", why: "done", hits: 1 }, "하루 님이 사장님 국자에 한 대 맞았어요.", "사장님 국자에 한 대 맞았어요.", "하루 님이 사장님 국자에 한 대 맞았어요."],
    [{ play: "scold", id: "me", by: "owner" }, "사장님께 혼났어요. 한동안 재촉할 수 없어요.", "동규 님이 사장님께 혼났어요.", "동규 님이 사장님께 혼났어요."],
    [{ play: "heckle", id: "me", to: "you", line: 1 }, "하루 님을 재촉했어요.", "동규 님이 재촉해요. “언제까지 드실 거예요!!”", "동규 님이 하루 님을 재촉했어요."],
    [{ play: "shake", id: "me", to: "you" }, "하루 님의 의자를 흔들었어요.", "동규 님이 의자를 흔들었어요!", "동규 님이 하루 님의 의자를 흔들었어요."],
    [{ play: "steal", id: "me", to: "you", topping: 3 }, "하루 님의 토핑을 하나 뺏어 먹었어요.", "동규 님이 내 토핑을 하나 뺏어 먹었어요!", "동규 님이 하루 님의 토핑을 뺏어 먹었어요."],
    [{ play: "tell", id: "you", to: "me" }, "하루 님이 사장님께 일렀어요.", "사장님께 동규 님을 일렀어요.", "하루 님이 사장님께 동규 님을 일렀어요."],
  ];
  for (const [detail, mine, yours, hers] of table) {
    const event = { kind: "played", t: NOW, ...detail };
    assert.deepEqual(
      ["me", "you", "her"].map((myId) => announce(event, { myId, names })),
      [mine, yours, hers],
      detail.play,
    );
  }

  assert.equal(OWNER_LINE.rap({ why: "slow" }), "식기 전에 얼른 드세요!");
  assert.equal(OWNER_LINE.rap({ why: "done" }), "다 드셨으면 자리 좀 내 주세요~");
  assert.equal(OWNER_LINE.rap({ why: "thief" }), "남의 그릇에 손대면 안 돼요!");
  assert.equal(OWNER_LINE.rap({ why: "whyOfANewerRoom" }), null, "모르는 까닭에는 말하지 않는다");
  assert.equal(OWNER_LINE.scold({}), "줄에서 떠들지 마세요!");
  assert.ok(OWNER_TURN.rap && OWNER_TURN.scold, "국자를 든 말은 부르는 말과 차례를 지킨다");
  assert.deepEqual(
    ["slow", "done", "thief"].map((why) => ownerVoice("rap", { why })),
    ["eatUp", "makeRoom", "handsOff"],
  );
  assert.deepEqual(
    [ownerVoice("scold", {}), ownerVoice("asked", { why: "idle" }), ownerVoice("asked", { why: "done" })],
    ["hush", "seatPlease", "makeRoom"],
  );
  assert.deepEqual([ownerVoice("served"), ownerVoice("news", {}), ownerVoice("rap", { why: "other" })], ["enjoy", null, null]);
  assert.deepEqual(OWNER_MODE.rap, { spot: "stool", look: "guest", stern: true }, "국자를 들면 그 손님의 의자 앞으로 간다");
  assert.deepEqual(OWNER_MODE.scold, { spot: "stay", look: "guest", turn: true, stern: true }, "꾸중은 선 자리에서 몸을 돌려");
});

/**
 * A stage that writes down what a kind of slice 2 asks of it. `absent` guests do not show a clip, `eaters` are in a
 * mouthful, or a function of the seconds since the event answers who is. `reach` is what the owner's ladle measures
 * at each hit, in turn. What a kind puts off (`mark`, `after`, `each`) is run in the order of its moment.
 */
function staged(event, { late = 0, absent = [], standing = [], eaters = [], piece = { name: "top_4_menma" }, rules = defaultRules, owner = true, reach = [] } = {}) {
  const calls = [];
  const log = (...call) => void calls.push(call);
  let clock = 0;
  let cued = owner;
  const reaches = [...reach];
  const eatingNow = (id) => (typeof eaters === "function" ? eaters(clock) : eaters).includes(id);
  /** What waits for its moment. A watch (`each`) is asked just before everything that falls inside its seconds. */
  const later = [];
  const watches = [];
  const ctx = {
    late,
    rules,
    perform: (id, clip, face) => (log("perform", id, clip, face ?? null), !absent.includes(id)),
    react: (id, clip, how) => log("react", id, clip, how ?? null),
    seated: (id) => !standing.includes(id),
    eating: eatingNow,
    brace: (id, seconds) => log("brace", id, seconds, clock),
    meet: (a, b, how) => log("meet", a, b, how),
    turn: (id, to, how) => log("turn", id, to, how),
    glance: (id, at, seconds) => log("glance", id, at, seconds),
    mark(second, name, run) {
      log("mark", second, name);
      // As game.js does: a mark of a clip of his that he took back is not played.
      later.push([second - late, () => cued && run()]);
    },
    after(seconds, run) {
      log("after", seconds);
      later.push([seconds, run]);
    },
    each(seconds, tick, done) {
      if (event.play === "rap") return void watches.push({ seconds, tick, over: false });
      log("each", seconds, [0, 0.1, 0.3, seconds].map((age) => (tick(age), ctx.leans.at(-1))));
      done?.();
    },
    settled(id, wait, run) {
      log("settled", id, wait);
      run();
    },
    sound: (key, how) => log("sound", key, how),
    shout: (id, text, seconds, tone = "shout") => log("shout", id, text, tone),
    over: (id, prop, how) => log("over", id, prop, how.seconds, how.wait ?? 0),
    knock: (id, size) => log("knock", id, size),
    hand: (node, id, how, done) => (log("hand", node.name, id, how), done()),
    leans: [],
    stool: (id) => ({ rock: (angle) => ctx.leans.push(Math.round(angle * 1000) / 1000) }),
    bowl: (id) => ({
      take: (topping) => (log("take", id, topping), piece),
      release: (node) => log("release", node.name),
      slosh: (side) => log("slosh", id, side),
    }),
    report: (about) => log("report", about.hits ?? null, playLine(about, { myId: about.id, names })),
    owner: {
      says: (kind) => log("says", kind),
      plays: (clip, how) => (log("plays", clip, how), owner),
      reach: () => (reaches.length ? reaches.shift() : { gap: 3 }),
      stops: () => (log("stops", clock), (cued = false)),
    },
    note: (more) => log("note", more),
  };
  stage(ctx, { kind: "played", t: NOW, ...event });
  later.sort(([a], [b]) => a - b);
  for (const [at, run] of later) {
    clock = Math.max(0, at);
    for (const watch of watches)
      if (!watch.over && clock <= watch.seconds && watch.tick(clock) === true) watch.over = true;
    run();
  }
  return calls;
}
const of = (calls, ...names) => calls.filter(([call]) => names.includes(call));
/** Seconds after the last hit that the stars begin to circle (play/rap.js `DIZZY.after`). */
const DIZZY_AFTER = 0.15;
/** Seconds before the first hit that the guest's body is held for it (play/rap.js `BRACE`). */
const BRACE = 0.35;

test("사장님의 국자는 한마디 하고 걸어가 클립의 내려치는 순간마다 머리를 울린다", () => {
  const { rap, rap_once: once, glare } = contract.clips.owner;
  const lead = defaultRules.rapLeadMs / 1000;
  const slow = staged({ play: "rap", id: "you", by: "owner", why: "slow", hits: 2 });
  assert.deepEqual(slow.slice(0, 2), [
    ["says", "rap"],
    ["plays", "rap", { at: lead, to: "you", aim: rap.aim, marks: rap.marks.hits }],
  ]);
  assert.deepEqual(
    of(slow, "mark").map(([, second, name]) => [second, name]),
    [...rap.marks.hits.map((hit) => [lead + hit, "hits"]), [lead + rap.marks.hits[1] + 0.15, "dizzy"]],
    "말한 뒤 걸어가는 시간을 지나 클립의 표시마다",
  );
  assert.deepEqual(
    of(slow, "sound").map(([, key, how]) => [key, how.among, how.part, how.rate ?? 1]),
    [["ladleRap", ["you"], "head", 1], ["ladleRap", ["you"], "head", 1.06], ["dizzy", ["you"], "head", 1]],
    "깡, 깡, 그리고 별이 도는 소리: 맞은 손님의 머리에서",
  );
  assert.deepEqual(of(slow, "react"), [["react", "you", "flinch_seated", { wait: 1.2 }]], "첫 대에 움찔하고, 한 입 중이면 삼킨 뒤에");
  assert.deepEqual(of(slow, "knock").map(([, id]) => id), ["you", "you"], "맞은 손님의 화면이 두 번 흔들린다");
  assert.deepEqual(of(slow, "over").map(([, id, prop]) => [id, prop]), Array(5).fill(["you", "fx_star"]), "한 대에 별 하나, 끝나고 머리 위를 도는 별 셋");
  assert.ok(kinds.rap.later, "맞았다는 말은 소식이 온 때가 아니라 맞은 뒤에 한다");
  assert.deepEqual(of(slow, "report"), [["report", 2, "사장님 국자에 두 대 맞았어요."]]);
  const [, toldAt] = of(slow, "after").at(-1);
  assert.ok(toldAt > lead + rap.marks.hits[1] && toldAt < lead + rap.marks.hits[1] + DIZZY_AFTER, `마지막 대가 떨어진 바로 뒤에 (${toldAt}초)`);
  assert.deepEqual(slow.map(([call]) => call).filter((call) => ["sound", "report"].includes(call)), ["sound", "sound", "report", "sound"]);

  const done = staged({ play: "rap", id: "you", by: "owner", why: "done", hits: 1 });
  assert.deepEqual(done[1], ["plays", "rap_once", { at: lead, to: "you", aim: once.aim, marks: once.marks.hits }]);
  assert.equal(of(done, "sound").filter(([, key]) => key === "ladleRap").length, 1, "다 먹은 손님에게는 한 대");
  assert.equal(staged({ play: "rap", id: "you", by: "owner", why: "thief", hits: 2 })[1][1], "rap", "도둑에게는 두 대");

  const dodged = staged({ play: "rap", id: "you", by: "owner", why: "slow", hits: 2 }, { standing: ["you"] });
  assert.deepEqual(of(dodged, "sound", "react", "over", "knock", "report", "brace"), [], "걸어오는 사이에 일어선 손님은 맞지 않고, 맞았다는 말도 듣지 않는다");

  // The head is the ladle's from just before it falls: a sip, a clink or a bow does not carry it out from under the swing.
  const first = lead + rap.marks.hits[0];
  const braced = of(slow, "brace");
  assert.equal(braced.length, 1, "국자가 떨어지기 전에 한 번 몸을 붙든다");
  const [, bracedId, bracedFor, bracedAt] = braced[0];
  assert.deepEqual([bracedId, bracedFor], ["you", BRACE], "맞을 손님의 몸을, 첫 대가 떨어질 때까지");
  assert.ok(Math.abs(bracedAt - (first - BRACE)) < 1e-9, `첫 대의 ${BRACE}초 앞에서 (${bracedAt}초)`);
  assert.ok(BRACE > 0.3 && BRACE < 0.5, "덧입힌 동작이 걷히고(0.15초) 돌았던 몸이 돌아올(0.3초) 만큼은 길고, 그 앞의 한 모금은 끊지 않을 만큼 짧다");
  assert.ok(slow.indexOf(braced[0]) < slow.findIndex(([call, key]) => call === "sound" && key === "ladleRap"), "붙든 다음에 떨어진다");
  const hurried = of(staged({ play: "rap", id: "you", by: "owner", why: "thief", hits: 2 }, { late: first - 0.1 }), "brace");
  assert.deepEqual(hurried.map(([, id, , at]) => [id, at]), [["you", 0]], "소식이 늦게 와 첫 대가 코앞이면 곧바로 붙든다");
  const missed = staged({ play: "rap", id: "you", by: "owner", why: "thief", hits: 2 }, { late: first + 0.5 });
  assert.deepEqual(of(missed, "brace"), [], "첫 대가 지나간 뒤에 온 소식에는 붙들 것이 없다");
  for (const why of ["slow", "done", "thief"])
    assert.equal(of(staged({ play: "rap", id: "you", by: "owner", why, hits: why === "done" ? 1 : 2 }), "brace").length, 1, `${why}: 누구의 국자든`);
  const gone = staged({ play: "rap", id: "you", by: "owner", why: "slow", hits: 2 }, { owner: false });
  assert.deepEqual(gone.map(([call]) => call), ["says", "plays"], "클립이 이미 지나간 소식에는 표시도 걸지 않는다");

  // What lands, and what the guest is told of it. A swing whose cup is more than 5 cm from the crown has missed the head.
  const landing = [
    // why, the cup at each hit, when the guest is in a mouthful (seconds after the event), -> 깡, flinch, stars, knocks, what is told, he stops at
    ["slow", [{ gap: 3 }, { gap: 3.4 }], null, 2, 1, 5, 2, "사장님 국자에 두 대 맞았어요.", null, "머리에 닿은 두 대"],
    ["thief", [{ gap: 2.1 }, { gap: 7.8 }], null, 1, 1, 4, 1, "사장님 국자에 한 대 맞았어요.", null, "두 번째 대가 머리를 못 찾으면 한 대"],
    ["thief", [{ gap: 6.5 }, { gap: 3 }], null, 1, 1, 4, 1, "사장님 국자에 한 대 맞았어요.", null, "첫 대만 빗나가도 맞은 대에 움찔한다"],
    ["thief", [{ gap: 11 }, { gap: 9.3 }], null, 0, 0, 0, 0, null, null, "둘 다 허공이면 소리도 별도 말도 없다"],
    ["done", [{ gap: 5.1 }], null, 0, 0, 0, 0, null, null, "한 대짜리가 빗나감"],
    ["thief", [null, null], null, 2, 1, 5, 2, "사장님 국자에 두 대 맞았어요.", null, "국자를 잴 수 없는 모델에서는 맞은 것으로 친다"],
    // This stage asks the watch at the moments something waits for: the first of them is now the brace before the first hit.
    ["slow", [], [0.8, 3.2], 0, 0, 0, 0, null, lead + rap.marks.hits[0] - BRACE, "말을 듣고 곧 한입 먹으면 국자를 거둔다"],
    ["slow", [], [lead + rap.marks.hits[0] + 0.1, 5], 1, 1, 1, 1, "사장님 국자에 한 대 맞았어요.", lead + rap.marks.hits[1], "한 대 맞고 먹기 시작하면 두 번째는 거둔다"],
    ["slow", [], [lead + rap.marks.hits[1] + 0.01, 5], 2, 1, 5, 2, "사장님 국자에 두 대 맞았어요.", null, "다 맞은 뒤의 한입은 상관없다"],
    ["thief", [], [0.8, 3.2], 2, 1, 5, 2, "사장님 국자에 두 대 맞았어요.", null, "도둑은 먹는다고 봐주지 않는다"],
  ];
  for (const [why, reach, bite, rings, flinches, stars, knocks, told, stopsAt, name] of landing) {
    const hits = why === "done" ? 1 : 2;
    const calls = staged(
      { play: "rap", id: "you", by: "owner", why, hits },
      { reach, eaters: (at) => (bite && at >= bite[0] && at < bite[1] ? ["you"] : []) },
    );
    assert.deepEqual(
      [
        of(calls, "sound").filter(([, key]) => key === "ladleRap").length,
        of(calls, "react").length,
        of(calls, "over").length,
        of(calls, "knock").length,
        of(calls, "report")[0]?.[2] ?? null,
        of(calls, "stops")[0]?.[1] ?? null,
      ],
      [rings, flinches, stars, knocks, told, stopsAt],
      name,
    );
    assert.equal(of(calls, "note").length, of(calls, "stops").length ? rings : hits, name + ": 잰 거리는 대마다 적어 둔다");
  }
  const seen = staged({ play: "rap", id: "you", by: "owner", why: "thief", hits: 2 }, { reach: [{ gap: 2 }, { gap: 8 }] });
  assert.equal(playLine({ kind: "played", play: "rap", id: "you", by: "owner", hits: 1 }, { myId: "her", names }), "하루 님이 사장님 국자에 한 대 맞았어요.", "지켜본 손님에게도 맞은 만큼");
  assert.equal(of(seen, "report")[0][1], 1);
  const slowRoom = staged({ play: "rap", id: "you", by: "owner", why: "slow", hits: 2 }, { rules: {} });
  assert.equal(slowRoom[1][2].at, 1.5, "방이 말해 주지 않으면 걸어가는 시간은 1.5초");

  assert.deepEqual(staged({ play: "scold", id: "me", by: "owner" }), [
    ["says", "scold"],
    ["plays", "glare", { at: 0, to: "me" }],
  ]);
  assert.ok(glare.duration >= 2 && Math.abs(rap.marks.hits[1] - rap.marks.hits[0] - 0.4) < 1e-9, "두 번째 대는 움찔을 시작하고 0.4초 뒤의 머리에 떨어진다");
});

test("재촉하기는 주먹을 흔들며 외치고, 들은 손님은 땀을 흘린다", () => {
  const fist = clips.fist_shake;
  const calls = staged({ play: "heckle", id: "me", to: "you", line: 2 });
  assert.deepEqual(calls.slice(0, 4), [
    ["shout", "me", "뒤에 줄 있어요!!!", "shout"],
    ["turn", "me", "you", { seconds: fist.duration }],
    ["perform", "me", "fist_shake", { mouth: 1 }],
    ["glance", "you", "me", fist.duration],
  ]);
  assert.deepEqual(of(calls, "mark"), [["mark", fist.marks.beats[0], "beats"]], "주먹이 처음 내려오는 순간에");
  assert.deepEqual(of(calls, "over"), [["over", "you", "fx_sweat", 1.5, 1.6]], "땀방울은 한 입 중이면 삼킬 때까지 기다린다");
  assert.deepEqual(of(calls, "knock").map(([, id]) => id), ["you"], "들은 손님의 화면이 살짝 흔들린다");
  const eating = staged({ play: "heckle", id: "me", to: "you", line: 0 }, { eaters: ["you"] });
  assert.deepEqual(of(eating, "knock"), [], "한 입 먹는 중에는 화면을 흔들지 않는다");
  assert.equal(staged({ play: "heckle", id: "me", to: "you", line: 9 })[0][2], heckleLines[0], "모르는 번호는 첫 대사로");
});

test("의자 흔들기는 손님과 의자와 국물을 함께 흔들고 삐걱 소리를 낸다", () => {
  const { tips } = clips.wobble.marks;
  const calls = staged({ play: "shake", id: "me", to: "you" });
  assert.deepEqual(calls.slice(0, 3), [
    ["turn", "me", "you", { seconds: clips.wobble.duration }],
    ["settled", "you", 2.8],
    ["react", "you", "wobble", null],
  ]);
  assert.deepEqual(of(calls, "slosh").map(([, id, side]) => [id, side]), tips.map((_, n) => ["you", n % 2 ? 1 : -1]), "흔들릴 때마다 국물이 이쪽저쪽으로");
  assert.deepEqual(
    of(calls, "sound").map(([, key, how]) => [key, how.among, how.part, how.rate]),
    [["stoolCreak", ["you"], "seat", 0.9], ["stoolCreak", ["you"], "seat", 1.1]],
  );
  assert.deepEqual(of(calls, "each")[0].slice(1), [ROCK.still, [0, ROCK.angle, -ROCK.angle * ROCK.fade, 0].map((angle) => Math.round(angle * 1000) / 1000 || 0)]);
  assert.deepEqual(of(staged({ play: "shake", id: "me", to: "you" }, { standing: ["you"] }), "react", "each", "sound"), [], "그새 일어선 손님의 의자는 흔들리지 않는다");

  const lean = [
    [0, 0, "시작"],
    [tips[0], ROCK.angle, "첫 흔들림은 손님의 왼쪽으로"],
    [tips[1], -ROCK.angle * ROCK.fade, "다음은 오른쪽으로 조금 덜"],
    [tips[4], ROCK.angle * ROCK.fade ** 4, "다섯 번째"],
    [ROCK.still, 0, "카운터를 잡으면 멈춘다"],
    [clips.wobble.duration, 0, "끝"],
    [-1, 0, "시작 전"],
  ];
  for (const [age, angle, why] of lean) assert.ok(Math.abs(stoolLean(age) - angle) < 1e-9, `${why}: ${stoolLean(age)}`);
  for (let age = 0; age < ROCK.still; age += 0.01) assert.ok(Math.abs(stoolLean(age)) <= ROCK.angle + 1e-9);
  assert.ok(ROCK.angle * contract.world.seatHeight < 0.07, "의자 윗면이 7 cm 넘게 기울지 않는다");
});

test("토핑 뺏어 먹기는 옆 그릇의 한 조각을 집어 입으로 가져가고, 뺏긴 손님에게 이를 기회를 준다", () => {
  const calls = staged({ play: "steal", id: "me", to: "you", topping: 3 });
  assert.deepEqual(calls, [
    ["turn", "me", "you", { swivel: REACH.swivel, seconds: clips.eat.duration, clip: "eat" }],
    ["perform", "me", "eat", { smile: 0.8 }],
    ["take", "you", 3],
    ["note", { piece: "top_4_menma" }],
    ["glance", "you", "me", REACH.gone[1]],
    ["hand", "top_4_menma", "me", REACH],
    ["release", "top_4_menma"],
    ["mark", REACH.leap[1], "grab"],
    ["sound", "chopsticksA", { among: ["me"], volume: 0.4, rate: 1.1 }],
  ]);
  assert.equal(kinds.steal.later, undefined, "뺏긴 일은 소식이 온 그때 알린다");
  assert.ok(REACH.leap[1] <= 0.7 && REACH.gone[0] >= 1.2 && REACH.gone[1] < clips.eat.duration, "젓가락이 내려간 뒤 집고, 입에 닿은 뒤 사라진다");
  const unseen = staged({ play: "steal", id: "me", to: "you", topping: 3 }, { absent: ["me"] });
  assert.deepEqual(of(unseen, "release", "hand"), [["release", "top_4_menma"]], "도둑의 몸이 바빠도 그릇의 조각은 사라진다");
  assert.deepEqual(of(staged({ play: "steal", id: "me", to: "you", topping: 3 }, { piece: null }), "hand", "release"), [], "남은 조각이 없으면 옮길 것도 없다");

  const theft = { kind: "played", play: "steal", id: "me", to: "you", topping: 3, t: NOW };
  const rules = { tellMs: 10000 };
  assert.deepEqual(promptFor(theft, { myId: "you", names, rules }), {
    kind: "tell",
    line: "동규 님이 토핑을 집어 갔어요",
    yes: "사장님한테 이르기",
    no: "봐주기",
    ms: 10000,
    until: NOW + 10000,
  });
  assert.equal(promptFor(theft, { myId: "me", names, rules }), null, "도둑에게는 묻지 않는다");
  assert.equal(promptFor(theft, { myId: "her", names, rules }), null, "지켜본 손님에게도");
  assert.equal(promptFor({ ...theft, play: "shake" }, { myId: "you", names, rules }), null);
  assert.equal(promptFor(theft, { myId: "you", names, rules: {} }).until, NOW + 10000, "방이 말해 주지 않으면 10초");
  assert.equal(defaultRules.tellMs, 10000);

  assert.deepEqual(staged({ play: "tell", id: "you", to: "me" }), [
    ["shout", "you", "사장님, 여기요!", "guest"],
    ["perform", "you", "wave", null],
  ]);
});

test("이르기는 다른 손님의 청 다음, 초점이 간 것의 프롬프트 앞 차례다", () => {
  const request = { n: 17, until: NOW + 5000, line: "하루 님이 하이파이브를 청해요" };
  const offer = { kind: "tell", until: NOW + 9000, line: "하루 님이 토핑을 집어 갔어요", yes: "사장님한테 이르기", no: "봐주기" };
  const table = [
    // call, request, offer, focus, mode -> what is asked, the focus kept
    [null, null, offer, null, "bowl", offer, null, "먹는 클로즈업에서도 이르기는 뜬다"],
    [null, null, offer, "you", "seat", offer, null, "이르기가 뜨면 프롬프트는 물러난다"],
    [null, request, offer, null, "seat", request, null, "다른 손님이 답을 기다리는 청이 먼저다"],
    [null, { ...request, until: NOW }, offer, null, "seat", offer, null, "청이 끝나면 남은 시간과 함께 다시 뜬다"],
    [null, null, { ...offer, until: NOW }, "you", "seat", null, "you", "10초가 지나면 사라진다"],
    [{ accepted: false }, null, offer, null, "follow", null, null, "호출이 무엇보다 먼저다"],
  ];
  for (const [call, pending, offered, focus, mode, ask, kept, why] of table)
    assert.deepEqual(onePrompt({ call, request: pending, offer: offered, focus, mode, now: NOW }), { ask, focus: kept }, why);
});
