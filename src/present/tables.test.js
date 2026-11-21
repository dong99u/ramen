import assert from "node:assert/strict";
import test from "node:test";
import { fullBowl } from "../../shared/dishes.js";
import { defaultRules, newsTopics, walkable } from "../../shared/room-core.js";
import {
  BITE_TIMING,
  CLEARING,
  GUEST_EVENT_CLIP,
  LAMPS,
  LEFT_STEAM,
  NEWS_LINE,
  OWNER_CLIPS,
  OWNER_LINE,
  OWNER_SPEECH,
  OWNER_TURN,
  OWNER_TURN_PATIENCE,
  REFUSAL,
  STACK,
  WARM_SEAT,
  actionBar,
  ambience,
  announce,
  awayCaption,
  bowlFor,
  cameraMode,
  cartPill,
  cartSheet,
  clearingX,
  confirmMove,
  greetingFor,
  guestBaseClip,
  leftBowl,
  leftSteam,
  lineBadge,
  nameBadge,
  lineOf,
  refusal,
  freeElsewhere,
  serverRows,
  turnedAway,
  ownerNews,
  ownerRestX,
  ownerStage,
  speakingTime,
  stackBowls,
  stackStep,
  hushed,
} from "./tables.js";

const guest = (patch = {}, visit = {}) => ({
  id: "me",
  name: "동규",
  look: { body: "a", scarf: "#c0563f" },
  x: 0,
  z: 20,
  yaw: Math.PI,
  moving: false,
  stool: null,
  ...patch,
  visit: { phase: "street", dish: "shoyu", remaining: fullBowl, ...visit },
});
const seated = (phase, visit = {}) => guest({ stool: 2 }, { phase, ...visit });
const idle = { mode: "idle", guestId: null, dish: null, until: 0 };

test("골목에 선 손님은 비를 맞으면 떨고, 걸으면 걷고, 처마 밑에서는 편히 선다", () => {
  assert.equal(guestBaseClip(guest(), { moving: false }, 0), "shiver");
  assert.equal(guestBaseClip(guest(), { moving: true }, 0), "walk");
  assert.equal(guestBaseClip(guest(), { moving: false }, 1), "idle");
  assert.equal(guestBaseClip(seated("served"), { moving: true }, 1), "sit_idle");
});

test("이벤트마다 정해진 한 번짜리 동작이 나온다", () => {
  assert.deepEqual(GUEST_EVENT_CLIP.sat({}), { clip: "sit_down" });
  assert.equal(GUEST_EVENT_CLIP.bite({ sip: false }).clip, "eat");
  assert.equal(GUEST_EVENT_CLIP.bite({ sip: true }).clip, "sip");
  assert.equal(GUEST_EVENT_CLIP.finished({}).queue, true);
  assert.equal(GUEST_EVENT_CLIP.said({}).layer, true);
  assert.ok(BITE_TIMING.eat.bowlChanges < BITE_TIMING.eat.mouth);
});

test("카메라는 방문 단계를 따라 바뀐다", () => {
  assert.equal(cameraMode({ started: false, me: null }), "portrait");
  assert.equal(cameraMode({ started: true, me: guest() }), "follow");
  assert.equal(cameraMode({ started: true, me: seated("menu") }), "seat");
  assert.equal(cameraMode({ started: true, me: seated("cooking") }), "seat");
  assert.equal(cameraMode({ started: true, me: seated("served") }), "bowl");
  assert.equal(cameraMode({ started: true, me: seated("finished") }), "seat");
  assert.equal(cameraMode({ started: true, me: seated("served"), glance: true }), "glance");
  assert.equal(cameraMode({ started: true, me: guest(), glance: true }), "follow");
});

test("마지막 국물을 마시는 동안은 그릇 화면에 머문다", () => {
  const me = seated("finished");
  assert.equal(cameraMode({ started: true, me, eating: true }), "bowl");
  assert.equal(cameraMode({ started: true, me, eating: false }), "seat");
  const bar = actionBar({ me, eating: true });
  assert.deepEqual(bar.actions, []);
  assert.match(bar.detail, /마시는 중/);
  assert.ok(actionBar({ me, eating: false }).actions.some((action) => action.id === "again"));
});

test("후기 남기기: 그릇을 비우면 행동 막대에 뜨고, 두 그릇째부터는 몇 그릇째인지 말하며 눈에 띄고, 남기면 들어간다", () => {
  const done = (bowls, view = {}) =>
    actionBar({ me: guest({ stool: 2, ...(bowls ? { bowls } : null) }, { phase: "finished", remaining: 0 }), ...view }).actions;
  const review = (bowls, view) => done(bowls, view).find((action) => action.id === "review") ?? null;
  assert.equal(review(0), null, "비운 그릇이 없으면 없다");
  assert.deepEqual(review(1), { id: "review", label: "후기 남기기", hint: "R" });
  assert.deepEqual(review(3), { id: "review", label: "후기 남기기", hint: "R", lead: "오늘 3그릇째 · ", festive: true });
  assert.equal(review(3, { reviewed: 3 }), null, "이 그릇의 후기를 남기면 들어간다");
  assert.ok(review(3, { reviewed: 2 }), "다음 그릇을 비우면 다시 뜬다");
  assert.deepEqual(
    done(2).map((action) => action.id),
    ["again", "review", "stand"],
    "한 그릇 더가 여전히 Enter의 큰 버튼이다",
  );
  assert.ok(review(2, { line: { waiting: 2 } }), "줄이 있어도 후기는 남긴다");
  assert.equal(
    actionBar({ me: guest({ stool: 2, bowls: 2 }, { phase: "served", remaining: 3 }) }).actions.some((action) => action.id === "review"),
    false,
    "먹는 중에는 없다",
  );
});

test("주인은 조리 끝에 맞춰 담고, 들고 가서, 내려놓는다", () => {
  const cooking = { mode: "cooking", guestId: "me", dish: "shoyu", until: 0 };
  const serving = { ...cooking, mode: "serving" };
  const walk = 1.5;
  assert.equal(ownerStage(cooking, 6, walk), "cook");
  assert.equal(ownerStage(cooking, OWNER_CLIPS.plate + walk - 0.1, walk), "plate");
  assert.equal(ownerStage(cooking, walk - 0.1, walk), "carry");
  assert.equal(ownerStage(serving, OWNER_CLIPS.serve + 0.5, walk), "carry");
  assert.equal(ownerStage(serving, 1.5, walk), "serve");
  assert.equal(ownerStage(serving, 0.5, walk), "set");
  assert.equal(ownerStage(idle, 0, walk), null);
});

test("그릇은 고르는 동안엔 내 앞에만, 나올 땐 주인 손에, 나온 뒤엔 모두에게 보인다", () => {
  assert.equal(bowlFor(guest(), idle, true), null);
  assert.deepEqual(bowlFor(seated("menu"), idle, true), {
    dish: "shoyu",
    remaining: fullBowl,
    place: "sample",
  });
  assert.equal(bowlFor(seated("menu"), idle, false), null);
  const cooking = { mode: "cooking", guestId: "me", dish: "shoyu", until: 0 };
  assert.equal(bowlFor(seated("cooking"), cooking, true, "cook"), null);
  assert.equal(bowlFor(seated("cooking"), cooking, true, "carry").place, "owner");
  assert.equal(bowlFor(seated("cooking"), cooking, true, "set").place, "counter");
  assert.equal(
    bowlFor(seated("cooking"), { ...cooking, guestId: "other" }, true, "carry"),
    null,
  );
  assert.deepEqual(bowlFor(seated("served", { remaining: 3 }), idle, false), {
    dish: "shoyu",
    remaining: 3,
    place: "counter",
    lost: null,
  });
  assert.equal(bowlFor(seated("finished", { remaining: 0 }), idle, false).remaining, 0);
  const robbed = { ...seated("served", { remaining: 3 }), lost: 0 };
  assert.equal(bowlFor(robbed, idle, false).lost, 0, "뺏긴 토핑이 첫 번째 것이어도 그릇은 한 조각이 빈다");
  assert.equal(bowlFor({ ...robbed, visit: { ...robbed.visit, phase: "finished" } }, idle, false).lost, 0);
});

test("행동 막대는 지금 할 수 있는 일만 보여 준다", () => {
  const ids = (view) => actionBar(view).actions.map((action) => action.id);
  assert.deepEqual(ids({ me: null }), []);
  assert.deepEqual(ids({ me: guest(), nearStool: null, cartDistance: 12 }), ["walk"]);
  assert.deepEqual(ids({ me: guest(), nearStool: 3, cartDistance: 1 }), ["sit"]);
  assert.deepEqual(ids({ me: seated("menu") }), ["prev", "next", "order", "stand"]);
  assert.deepEqual(ids({ me: seated("menu"), neighbours: true }), [
    "prev",
    "next",
    "order",
    "glance",
    "stand",
  ]);
  assert.deepEqual(ids({ me: seated("cooking") }), []);
  assert.deepEqual(ids({ me: seated("served", { remaining: 4 }) }), ["eat"]);
  assert.deepEqual(ids({ me: seated("finished", { remaining: 0 }) }), ["again", "stand"]);

  const eating = actionBar({ me: seated("served", { remaining: 4 }), eating: true });
  assert.equal(eating.actions[0].disabled, true);
  assert.equal(eating.remaining, 4);
  const last = actionBar({ me: seated("served", { remaining: 1 }) });
  assert.equal(last.actions[0].label, "국물까지 마시기");
  const waiting = actionBar({ me: seated("cooking"), queueAhead: 2 });
  assert.match(waiting.status, /앞 손님 2명/);
});

test("단골 도장: 꽉 찬 카드의 손님 이름표에 ★이 붙고, 줄 번호가 있으면 번호가 먼저다", () => {
  const state = { waiting: ["w"], held: [] };
  assert.equal(nameBadge(state, { id: "s", look: { star: true } }), "★");
  assert.equal(nameBadge(state, { id: "w", look: { star: true } }), "1");
  assert.equal(nameBadge(state, { id: "p", look: {} }), null);
  assert.equal(OWNER_LINE.regular({ visits: 1 }), null, "첫 방문에는 사장님이 더 말하지 않는다");
  assert.equal(OWNER_LINE.regular({ visits: 3, lastDish: "miso" }), "또 오셨네요! 지난번엔 미소 버터 라멘이었죠.");
  assert.match(OWNER_LINE.stampFull(), /단골/);
});

test("먹는 순간의 리듬: 아래 막대가 그릇이 뜨거운지, 딱 좋은지, 부는 중인지 말한다", () => {
  const me = seated("served", { remaining: 3 });
  assert.equal(actionBar({ me, heat: "hot" }).detail, "남은 3입 · 아직 뜨거워요");
  assert.equal(actionBar({ me, heat: "sweet" }).detail, "남은 3입 · 지금 딱 좋아요");
  assert.equal(actionBar({ me, heat: "good" }).detail, "남은 3입");
  assert.equal(actionBar({ me }).detail, "남은 3입");
  const blowing = actionBar({ me, heat: "hot", eating: true, blowing: true });
  assert.equal(blowing.actions[0].label, "후후 부는 중…");
  assert.equal(blowing.actions[0].disabled, true);
});

test("처마 밑으로 들어가면 빗소리가 지붕 소리로 바뀐다", () => {
  const out = ambience({ cover: 0, cooking: 0, stoveDistance: 20, kettleDistance: 20, walking: true });
  const under = ambience({ cover: 1, cooking: 1, stoveDistance: 1, kettleDistance: 1, walking: false });
  assert.ok(out.rain > under.rain);
  assert.equal(out.roof, 0);
  assert.ok(under.roof > 0.3);
  assert.ok(under.boil > out.boil * 5);
  assert.ok(out.steps > 0);
  assert.equal(under.steps, 0);
});

test("이벤트는 읽어 줄 문장으로 바뀐다", () => {
  const names = new Map([
    ["me", "동규"],
    ["you", "하루"],
  ]);
  const say = (event) => announce(event, { myId: "me", names });
  assert.equal(say({ kind: "sat", id: "you", stool: 3 }), "하루 님이 4번 자리에 앉았어요.");
  assert.equal(say({ kind: "ordered", id: "me", dish: "miso" }), "내가 미소 버터 라멘을 주문했어요.");
  assert.equal(say({ kind: "said", id: "you", text: "안녕하세요!" }), "하루: 안녕하세요!");
  assert.equal(say({ kind: "bite", id: "you", remaining: 2 }), null);
  assert.equal(say({ kind: "bite", id: "me", remaining: 2 }), "남은 2입");
  assert.equal(say({ kind: "refused", id: "me", reason: "full" }), "지금은 빈 자리가 없어요.");
  assert.equal(say({ kind: "said", id: "you", phrase: null, text: "국물이 진하네요" }), "하루: 국물이 진하네요");
  assert.equal(say({ kind: "said", id: "me", phrase: null, text: "잘 먹겠습니다" }), "나: 잘 먹겠습니다");
  assert.equal(say({ kind: "said", id: "you", text: null }), null, "숨긴 손님의 말은 읽어 주지 않는다");
  const hurried = { kind: "refused", id: "me", action: "line", reason: "tooSoon" };
  assert.equal(say({ ...hurried, wait: 1200 }), "말이 너무 빨라요. 2초 뒤에 다시 말해 주세요.");
  assert.equal(say({ ...hurried, wait: 10000 }), "말이 너무 빨라요. 10초 뒤에 다시 말해 주세요.");
  assert.equal(say({ ...hurried, wait: 1 }), "말이 너무 빨라요. 1초 뒤에 다시 말해 주세요.");
  assert.equal(say({ ...hurried, id: "you", wait: 1200 }), null);
  assert.equal(say({ kind: "refused", id: "me", action: "eat", reason: "tooSoon", wait: 900 }), null);
  assert.equal(hushed("하루"), "하루 님의 말을 숨겼어요.");
  assert.equal(hushed(undefined), "손님 님의 말을 숨겼어요.");
  assert.equal(say({ kind: "unknown", id: "me" }), null);
  assert.match(OWNER_LINE.ordered({ dish: "kimchi" }), /얼큰 김치 라멘/);
});

test("주인은 메뉴를 보는 손님 옆으로 비켜서고 먹는 손님 앞은 비워 둔다", () => {
  const stoolX = [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75];
  assert.equal(ownerRestX([], stoolX), 0, "손님이 없으면 가운데");
  assert.equal(ownerRestX([guest()], stoolX), 0, "서 있는 손님은 세지 않는다");

  const plaqueX = { shoyu: -1, miso: -0.5, tantan: 0, tonkotsu: 0.5, kimchi: 1 };
  let last = -Infinity;
  for (const [dish, plaque] of Object.entries(plaqueX)) {
    const x = ownerRestX([seated("menu", { dish })], stoolX, 0, plaqueX);
    const sight = stoolX[2] + (plaque - stoolX[2]) * 0.48;
    assert.ok(Math.abs(x - sight) >= 0.2, `${dish} 메뉴판과 손님 사이를 막지 않는다`);
    assert.ok(Math.abs(x - stoolX[2]) <= 0.55, "그 손님 가까이에 선다");
    assert.ok(x > last, "고르는 메뉴판을 따라 한쪽으로 옮겨 선다");
    last = x;
  }

  const eating = ownerRestX([seated("served")], stoolX);
  assert.ok(Math.abs(eating - stoolX[2]) >= 1, "먹는 손님의 그릇에서 한 자리만큼 떨어진다");
  const thanks = ownerRestX([seated("finished")], stoolX);
  assert.ok(Math.abs(thanks - stoolX[2]) <= 0.35, "다 먹은 손님 곁에 선다");
  const beside = [seated("finished"), guest({ id: "n", stool: 3 }, { phase: "served" })];
  assert.ok(Math.abs(ownerRestX(beside, stoolX) - stoolX[3]) >= 1, "옆 손님이 먹는 중이면 그 앞은 비워 둔다");

  const full = stoolX.map((_, stool) => guest({ id: "g" + stool, stool }, { phase: "served" }));
  assert.ok(Number.isFinite(ownerRestX(full, stoolX)), "자리가 꽉 차도 설 곳이 있다");

  const both = [guest({ id: "a", stool: 1 }, { phase: "menu" }), guest({ id: "b", stool: 5 }, { phase: "menu" })];
  const spots = both.map((one) => ownerRestX([one], stoolX, 0, plaqueX));
  assert.equal(
    ownerRestX(both, stoolX, 0, plaqueX),
    Math.abs(spots[0]) < Math.abs(spots[1]) ? spots[0] : spots[1],
    "메뉴를 보는 손님이 여럿이면 가운데에서 가까운 쪽에 선다",
  );
  assert.equal(
    ownerRestX(both, stoolX, 0, plaqueX),
    ownerRestX([...both].reverse(), stoolX, 0, plaqueX),
    "같은 방 상태면 손님 순서와 상관없이 같은 자리에 선다",
  );
  assert.equal(ownerRestX([guest({ stool: 5 }, { phase: "served" })], stoolX, 0.1), 0.1, "기준 자리는 owner_idle");
});

test("만드는 단계에 따라 안내 문장이 바뀐다", () => {
  const me = seated("cooking");
  assert.match(actionBar({ me }).detail, /면 삶는/);
  assert.match(actionBar({ me, ownerStage: "cook" }).detail, /면 삶는/);
  assert.match(actionBar({ me, ownerStage: "plate" }).status, /담고/);
  for (const stage of ["carry", "serve", "set"]) {
    const bar = actionBar({ me, ownerStage: stage });
    assert.match(bar.status, /내오고/);
    assert.doesNotMatch(bar.detail, /삶는/);
  }
});

test("먹는 동작의 길이는 계약에서 온다", () => {
  assert.equal(BITE_TIMING.eat.duration, 2.6);
  assert.equal(BITE_TIMING.sip.duration, 3);
  assert.equal(OWNER_CLIPS.serve, 2);
  assert.equal(OWNER_CLIPS.serveTouch, 1);
});

test("사장님의 전언은 소식마다 자연스러운 한 문장이 된다", () => {
  const table = [
    [{ topic: "lastGuest", dish: "tantan", minutes: 0 }, "방금 전에 탄탄멘 드신 분이 다녀가셨어요."],
    [{ topic: "lastGuest", dish: "kimchi", minutes: 3 }, "3분 전에 얼큰 김치 라멘 드신 분이 다녀가셨어요."],
    [{ topic: "lastGuest", dish: "shoyu", minutes: 30 }, "30분 전에 쇼유 라멘 드신 분이 다녀가셨어요."],
    [{ topic: "topDish", dish: "miso", count: 12 }, "오늘은 미소 버터 라멘이 제일 많이 나갔네요."],
    [{ topic: "topDish", dish: "tantan", count: 2 }, "오늘은 탄탄멘이 제일 많이 나갔네요."],
    [{ topic: "nextFull", cart: 1 }, "1번째 포장마차는 지금 만석이래요."],
    [{ topic: "nextFull", cart: 3 }, "3번째 포장마차는 지금 만석이래요."],
    [{ topic: "bowls", count: 1 }, "오늘 밤 골목의 첫 그릇이 나갔어요."],
    [{ topic: "bowls", count: 37 }, "오늘 밤 골목에서 37그릇 나갔어요."],
    [{ topic: "carts", count: 2 }, "오늘 밤 골목에 포장마차가 두 곳 열렸어요."],
    [{ topic: "carts", count: 5 }, "오늘 밤 골목에 포장마차가 다섯 곳 열렸어요."],
    [{ topic: "carts", count: 10 }, "오늘 밤 골목에 포장마차가 열 곳 열렸어요."],
    [{ topic: "carts", count: 14 }, "오늘 밤 골목에 포장마차가 14곳 열렸어요."],
    [{ topic: "yesterday", count: 212 }, "어제는 212그릇 나갔어요."],
    [{ topic: "review", text: "너무 맛있어서 세 그릇 먹었어요", bowls: 3 }, "‘너무 맛있어서 세 그릇 먹었어요’ 하셨대요."],
    [{ topic: "review", text: "국물이 미쳤다 또 올게요 사장님 최고예요", bowls: 1 }, "‘국물이 미쳤다 또 올게요 사장님 최고예요’ 하셨대요."],
  ];
  for (const [facts, sentence] of table) {
    const event = { kind: "news", id: "you", stool: 3, t: 0, ...facts };
    assert.equal(ownerNews(event), sentence, JSON.stringify(facts));
    assert.equal(OWNER_LINE.news(event), sentence, "사장님의 말풍선에 같은 문장이 실린다");
    assert.ok(sentence.length <= 30, `${sentence}: 말풍선 두 줄 안에 들어간다`);
  }
  assert.deepEqual(
    [...new Set(table.map(([facts]) => facts.topic))].sort(),
    [...newsTopics].sort(),
    "방이 고르는 소식마다 표에 문장이 있다",
  );
  assert.deepEqual(Object.keys(NEWS_LINE).sort(), [...newsTopics].sort(), "방이 보내지 않는 소식의 문장은 없다");
});

test("사장님은 말할 것이 없으면 아무 말도 하지 않는다", () => {
  const silent = [
    { topic: "weather" },
    { topic: "constructor" },
    {},
    { topic: "lastGuest", dish: "curry", minutes: 2 },
    { topic: "lastGuest", dish: "miso" },
    { topic: "lastGuest", dish: "miso", minutes: -1 },
    { topic: "topDish" },
    { topic: "nextFull", cart: 0 },
    { topic: "nextFull", cart: "2" },
    { topic: "bowls", count: 0 },
    { topic: "bowls", count: 2.5 },
    { topic: "carts", count: 1 },
    { topic: "yesterday" },
  ];
  for (const facts of silent)
    assert.equal(ownerNews({ kind: "news", id: "you", ...facts }), null, JSON.stringify(facts));
  assert.equal(
    announce({ kind: "news", id: "me", topic: "bowls", count: 3 }, { myId: "me", names: new Map() }),
    null,
    "전언은 사장님의 말로만 읽힌다",
  );
});

test("전언의 말풍선은 방이 비워 둔 시간 안에 끝나고, 사장님은 말하는 동안만 손님을 본다", () => {
  assert.ok(OWNER_SPEECH.seconds.news * 1000 <= defaultRules.newsHoldMs, "다음 그릇을 치우기 전에 말풍선이 닫힌다");
  for (const line of ["네.", OWNER_LINE.clearing(), OWNER_LINE.greeted(), "가".repeat(60)]) {
    const seconds = speakingTime(line, OWNER_SPEECH.seconds.news);
    assert.ok(seconds > 0.8 && seconds <= OWNER_SPEECH.seconds.news - 0.5, `${line.length}자: ${seconds}초`);
  }
  assert.ok(speakingTime("가".repeat(20)) > speakingTime("가".repeat(5)), "긴 말은 더 오래 한다");
});

test("손님이 가득 차서 옮겨진 손님은 몇 번째 포장마차인지 듣는다", () => {
  const say = (event, myId = "me") => announce(event, { myId, names: new Map() });
  assert.equal(say({ kind: "moved", id: "me", cart: 2 }), "손님이 가득 차서 2번째 포장마차로 안내했어요.");
  assert.equal(say({ kind: "moved", id: "me", cart: 11 }), "손님이 가득 차서 11번째 포장마차로 안내했어요.");
  assert.equal(say({ kind: "moved", id: "me", cart: null }), "손님이 가득 차서 옆 포장마차로 안내했어요.");
  assert.equal(say({ kind: "moved", id: "me" }), "손님이 가득 차서 옆 포장마차로 안내했어요.");
  assert.equal(say({ kind: "moved", id: "you", cart: 2 }), null);
});

test("남은 그릇 자리에 앉으면 사장님이 치워 주고, 앉은 손님만 따뜻한 자리라는 말을 듣는다", () => {
  const say = (event) => announce(event, { myId: "me", names: new Map([["you", "하루"]]) });
  const cleared = { kind: "cleared", stool: 3, dish: "tantan", remaining: 0, away: false, stack: 4 };
  assert.equal(OWNER_LINE.clearing(cleared), "치워 드릴게요.");
  assert.equal(say({ ...cleared, by: "sit", id: "me" }), WARM_SEAT);
  assert.equal(WARM_SEAT, "아직 따뜻한 자리예요.");
  assert.equal(say({ ...cleared, by: "sit", id: "you" }), null);
  assert.equal(say({ ...cleared, by: "sit", id: "me", away: true }), null, "다른 포장마차에서 온 그릇은 이 자리를 데우지 않았다");
  assert.equal(say({ ...cleared, by: "owner", id: null }), "사장님이 4번 자리의 그릇을 치웠어요.");
});

test("치우는 동작은 방이 다음 일을 시작하기 전에 끝난다", () => {
  const chore = defaultRules.choreMs / 1000;
  assert.ok(CLEARING.seconds <= chore, "행주질");
  for (const by of ["sit", "owner"])
    assert.ok(
      CLEARING.wait[by] + CLEARING.pull + CLEARING.sink + CLEARING.wash + STACK.land <= chore,
      `${by}: 그릇이 탑에 놓일 때까지`,
    );
  assert.ok(CLEARING.limbo * 1000 < defaultRules.choreMs, "치웠다는 소식이 오지 않는 그릇은 다음 그릇 전에 사라진다");
  assert.ok(CLEARING.reach.sit < 0.35, "한 자리 폭의 절반 안쪽이라 옆자리 그릇 앞은 가리지 않는다");
  assert.ok(CLEARING.reach.owner < CLEARING.reach.sit, "아무도 없는 자리는 바로 앞에서 치운다");

  const table = [
    [0, 1.05, "sit", 1.05 - CLEARING.reach.sit, "멀리 쉬고 있으면 앉은 손님 곁으로 온다"],
    [1.3, 1.05, "sit", 1.3, "이미 곁에 있으면 그대로 선다"],
    [1.75, -1.75, "sit", -1.75 + CLEARING.reach.sit, "반대쪽 끝에서는 손이 닿는 데까지 온다"],
    [-0.35, -0.35, "sit", -0.35, "바로 앞이면 움직이지 않는다"],
    [0, 1.05, "owner", 1.05 - CLEARING.reach.owner, "빈 자리의 그릇은 바로 앞까지 가서 치운다"],
    [1.3, 1.05, "owner", 1.05 + CLEARING.reach.owner, "곁에 있어도 빈 자리 앞으로 옮겨 선다"],
    [0, 1.05, undefined, 1.05 - CLEARING.reach.owner, "누가 치웠는지 모르면 빈 자리로 본다"],
  ];
  for (const [rest, stool, by, stands, why] of table) {
    assert.ok(Math.abs(clearingX(rest, stool, by) - stands) < 1e-9, why);
    assert.ok(Math.abs(clearingX(rest, stool, by) - stool) < CLEARING.near, "그릇을 가져갈 수 있는 거리");
  }
});

test("남겨진 그릇은 남은 양 그대로 놓이고, 김은 시간이 갈수록 가늘어지다 사라진다", () => {
  assert.deepEqual(leftBowl({ stool: 5, dish: "miso", remaining: 3, at: 1000, away: false }), {
    dish: "miso",
    remaining: 3,
    place: "left",
    at: 1000,
    away: false,
  });
  assert.equal(leftBowl({ stool: 1, dish: "tantan", remaining: 0, at: 5, away: true }).away, true);
  assert.equal(leftBowl({ stool: 1, dish: "tantan", remaining: 0, at: 5 }).away, false);
  assert.equal(leftBowl({ stool: 1, dish: "curry", remaining: 2, at: 5 }), null, "모르는 라멘은 그리지 않는다");

  const table = [
    [-5000, LEFT_STEAM.level],
    [0, LEFT_STEAM.level],
    [(LEFT_STEAM.seconds * 1000) / 2, LEFT_STEAM.level / 2],
    [LEFT_STEAM.seconds * 1000, 0],
    [defaultRules.clearMs, 0],
    [600000, 0],
  ];
  for (const [age, level] of table) assert.ok(Math.abs(leftSteam(age) - level) < 1e-9, `${age}ms`);
  assert.ok(LEFT_STEAM.level <= 0.5, "먹는 중인 그릇보다 가는 김");
  assert.ok(LEFT_STEAM.seconds * 1000 < defaultRules.clearMs, "치워지기 전에 김이 먼저 멎는다");
  let last = Infinity;
  for (let age = 0; age <= 90000; age += 5000) {
    assert.ok(leftSteam(age) <= last, "김은 다시 짙어지지 않는다");
    last = leftSteam(age);
  }
});

test("다른 포장마차에서 온 그릇의 설명에는 라멘과 지난 시간만 있다", () => {
  const now = 1_763_643_600_000;
  const bowl = (ago, dish = "tantan") => ({ stool: 2, dish, remaining: 0, at: now - ago, away: true });
  const table = [
    [0, "다른 포장마차 · 방금 비운 탄탄멘"],
    [59_000, "다른 포장마차 · 방금 비운 탄탄멘"],
    [61_000, "다른 포장마차 · 1분 전에 비운 탄탄멘"],
    [9 * 60_000 + 30_000, "다른 포장마차 · 9분 전에 비운 탄탄멘"],
    [-4000, "다른 포장마차 · 방금 비운 탄탄멘"],
  ];
  for (const [ago, text] of table) assert.equal(awayCaption(bowl(ago), now), text, `${ago}ms 전`);
  assert.equal(awayCaption(bowl(0, "miso"), now), "다른 포장마차 · 방금 비운 미소 버터 라멘");
  assert.equal(awayCaption(bowl(0, "curry"), now), null);
});

test("그릇 탑은 밤새 자라되 정해진 높이까지만 그려진다", () => {
  const dishes = ["shoyu", "miso", "tantan", "tonkotsu", "kimchi"];
  const table = [
    [0, 0],
    [1, 1],
    [5, 5],
    [STACK.cap - 1, STACK.cap - 1],
    [STACK.cap, STACK.cap],
    [STACK.cap + 1, STACK.cap],
    [400, STACK.cap],
    [-3, 0],
    [undefined, 0],
  ];
  for (const [count, drawn] of table)
    assert.equal(stackBowls(count, dishes).length, drawn, `${count}그릇`);

  assert.deepEqual(stackBowls(9, dishes), stackBowls(9, dishes), "같은 수면 누구에게나 같은 탑");
  const nine = stackBowls(9, dishes);
  assert.deepEqual(stackBowls(10, dishes).slice(0, 9), nine, "새 그릇이 올라가도 아래 그릇은 그대로다");
  assert.deepEqual(nine.map((bowl) => bowl.index), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(stackBowls(400, dishes).at(-1).index, 399, "꽉 찬 탑의 맨 위는 가장 최근 그릇");
  assert.deepEqual(stackBowls(400, dishes).slice(0, -1), stackBowls(STACK.cap, dishes).slice(0, -1));

  const tower = stackBowls(STACK.cap, dishes);
  assert.deepEqual([tower[0].x, tower[0].z], [0, 0], "맨 아래 그릇이 탑의 자리");
  for (let slot = 1; slot < tower.length; slot++) {
    const step = Math.hypot(tower[slot].x - tower[slot - 1].x, tower[slot].z - tower[slot - 1].z);
    assert.ok(step <= STACK.drift * Math.SQRT2 + 1e-9, "그릇은 아래 그릇에서 조금만 어긋난다");
    assert.ok(dishes.includes(tower[slot].dish));
  }
  assert.ok(Math.hypot(tower.at(-1).x, tower.at(-1).z) < 0.04, "탑은 살짝 기울 뿐 쓰러지지 않는다");
  assert.ok(new Set(stackBowls(STACK.cap, dishes).map((bowl) => bowl.dish)).size > 1, "여러 라멘의 그릇이 섞인다");
});

test("그릇 탑은 방의 수를 따라가되, 치운 그릇은 다 씻긴 뒤에 하나씩 내려앉는다", () => {
  const stay = (shown) => ({ shown, drop: false });
  const table = [
    // shown, the room's count, bowls on their way, left bowls awaiting `cleared`, what happens, why
    [null, 0, 0, 0, stay(0), "처음 받은 수는 그대로 보인다"],
    [null, 5, 0, 0, stay(5), "그릇이 쌓여 있는 포장마차에 들어서면 한꺼번에 보인다"],
    [null, 1, 0, 0, stay(1), "한 그릇이어도 떨어뜨리지 않는다"],
    [null, 4, 1, 0, stay(3), "들어설 때 씻는 중이던 그릇은 아직 탑에 없다"],
    [3, 3, 0, 0, stay(3), "그대로"],
    [3, 4, 0, 1, stay(3), "스냅숏이 먼저: 자리에서 사라진 그릇의 cleared를 기다린다"],
    [3, 4, 1, 0, stay(3), "주인이 가져가 씻는 동안"],
    [3, 4, 0, 0, { shown: 4, drop: true }, "다 씻긴 그릇이 내려앉는다"],
    [3, 5, 0, 0, { shown: 4, drop: true }, "두 그릇이 늘어도 하나씩"],
    [3, 6, 0, 0, stay(6), "자리를 비운 사이 많이 늘었으면 한꺼번에"],
    [3, 3, 1, 0, stay(3), "cleared가 스냅숏보다 먼저 와도 탑에서 그릇을 빼지 않는다"],
    [3, 3, 2, 0, stay(3), "먼저 온 cleared가 둘이어도"],
    [3, 4, 2, 0, stay(3)],
    [3, 0, 0, 0, stay(0), "밤이 바뀌면 다시 0부터"],
    [3, 0, 1, 0, stay(3), "밤이 바뀔 때 씻던 그릇이 있으면 다 씻긴 뒤에 맞춘다"],
    [3, 1, 0, 0, stay(1), "방의 수가 줄면 그 수로"],
    [0, 1, 0, 1, stay(0)],
    [0, 0, 1, 0, stay(0), "0보다 줄지는 않는다"],
  ];
  for (const [shown, count, flying, awaited, next, why = ""] of table)
    assert.deepEqual(
      stackStep(shown, count, flying, awaited),
      next,
      `보이는 ${shown}, 방 ${count}, 씻는 중 ${flying}, 기다림 ${awaited}: ${why}`,
    );
});

test("포장마차 번호와 등불 줄: 연결 상태와 골목 소식에 따라 알림 칸이 바뀐다", () => {
  const text = (model, narrow = false) =>
    model.parts
      .filter((part) => !(narrow && part.long))
      .map((part) => part.text)
      .join("");
  const alley = (patch = {}) => ({
    cart: 1,
    chain: [{ cart: 1, guests: 3 }],
    capacity: 6,
    open: 1,
    bowls: 0,
    yesterday: 0,
    top: null,
    night: 1,
    ...patch,
  });

  const connecting = cartPill({ count: 1, status: "connecting", alley: null });
  assert.equal(text(connecting), "골목 연결 중");
  assert.deepEqual([connecting.lamps, connecting.open, connecting.label], [[], null, "골목 연결 중"]);

  const offline = cartPill({ count: 1, status: "offline", alley: null });
  assert.equal(text(offline), "연결 끊김 · 혼자 식사");
  assert.equal(text(offline, true), "혼자 식사");
  assert.equal(offline.lamps.length, 1, "혼자일 때는 등불 하나");
  assert.equal(offline.lamps[0].mine, true);
  assert.equal(offline.open, null, "혼자일 때는 골목 수를 말하지 않는다");

  const old = cartPill({ count: 3, status: "online", alley: null });
  assert.equal(text(old), "골목 손님 3명");
  assert.deepEqual([old.lamps, old.open, old.label], [[], null, "골목 손님 3명"]);

  const one = cartPill({ count: 3, status: "online", alley: alley() });
  assert.equal(text(one), "1번째 포장마차 · 3명");
  assert.equal(text(one, true), "1번째 · 3명", "좁은 화면에서는 번호와 손님 수만");
  assert.deepEqual(one.lamps, [{ cart: 1, fill: 0.5, mine: true }]);
  assert.equal(one.open, 1);
  assert.equal(one.label, "1번째 포장마차 · 손님 3명 · 오늘 밤 포장마차 1곳");

  const two = cartPill({
    count: 2,
    status: "online",
    alley: alley({ cart: 2, chain: [{ cart: 1, guests: 6 }, { cart: 2, guests: 2 }], open: 5 }),
  });
  assert.equal(text(two), "2번째 포장마차 · 2명");
  assert.deepEqual(two.lamps, [
    { cart: 1, fill: 1, mine: false },
    { cart: 2, fill: 2 / 6, mine: true },
  ]);
  assert.equal(two.label, "2번째 포장마차 · 손님 2명 · 이어진 포장마차 2곳 · 오늘 밤 포장마차 5곳");

  const gap = cartPill({ count: 1, status: "online", alley: alley({ cart: 2, chain: [{ cart: 2, guests: 1 }] }) });
  assert.deepEqual(gap.lamps.map((lamp) => [lamp.cart, lamp.mine]), [[2, true]], "앞 포장마차가 닫히면 등불도 하나");

  const small = cartPill({
    count: 2,
    status: "online",
    alley: alley({ capacity: 2, chain: [{ cart: 1, guests: 2 }, { cart: 2, guests: 9 }] }),
  });
  assert.deepEqual(small.lamps.map((lamp) => lamp.fill), [1, 1], "밝기는 그 포장마차의 정원에 대한 비율이고 1을 넘지 않는다");

  const long = Array.from({ length: 9 }, (_, i) => ({ cart: i + 1, guests: 6 }));
  for (const cart of [1, 5, 9]) {
    const lamps = cartPill({ count: 6, status: "online", alley: alley({ cart, chain: long, open: 9 }) }).lamps;
    assert.equal(lamps.length, LAMPS.most, "등불 줄은 좁은 화면에 들어갈 만큼만");
    assert.equal(lamps.filter((lamp) => lamp.mine).length, 1, `${cart}번째: 내 등불은 늘 줄 안에 있다`);
    assert.deepEqual(lamps.map((lamp) => lamp.cart), [...lamps.map((lamp) => lamp.cart)].sort((a, b) => a - b));
  }

  for (const cart of [1, 5, 9]) {
    const lamps = cartPill({ count: 6, status: "online", alley: alley({ cart, chain: long }), most: LAMPS.narrow }).lamps;
    assert.equal(lamps.length, LAMPS.narrow, "휴대폰에서는 더 짧은 줄");
    assert.ok(lamps.some((lamp) => lamp.mine && lamp.cart === cart), `${cart}번째: 짧은 줄에도 내 등불이 있다`);
  }

  for (const broken of [{ cart: 0 }, { cart: "2" }, { cart: undefined }])
    assert.equal(text(cartPill({ count: 4, status: "online", alley: alley(broken) })), "골목 손님 4명");
  const bare = cartPill({ count: 4, status: "online", alley: { cart: 3 } });
  assert.equal(text(bare), "3번째 포장마차 · 4명");
  assert.deepEqual([bare.lamps, bare.open], [[], null]);
  for (const model of [connecting, offline, old, one, two, gap, bare])
    assert.doesNotMatch(model.label, /bambi|undefined|null|NaN/, "알림 칸은 방 코드를 말하지 않는다");
});

/** A cart's snapshot as far as the line reads it. `stools` holds guest ids, null for an empty stool. */
const cart = ({ stools = Array(6).fill(null), waiting = [], held = [] } = {}) => ({ stools, waiting, held });
const fullStools = ["a", "b", "c", "d", "e", "f"];
const call = (id, stool, accepted = false) => ({ stool, id, until: 20000, accepted });

test("줄: 손님이 앉을 수 있는지, 줄을 설 수 있는지는 방의 상태만으로 정해진다", () => {
  const rows = [
    ["빈 자리가 있고 줄이 없으면 바로 앉는다", cart(), { stools: [0, 1, 2, 3, 4, 5], maySit: true, mayWait: false, place: 0, count: 0 }],
    ["여섯 자리가 다 차면 줄을 선다", cart({ stools: fullStools }), { stools: [], maySit: false, mayWait: true, place: 0, count: 0 }],
    [
      "줄에 서 있으면 내 번호를 안다",
      cart({ stools: fullStools, waiting: ["you", "me"] }),
      { stools: [], maySit: false, mayWait: false, place: 2, count: 2 },
    ],
    [
      "자리가 비어도 기다리는 손님이 있으면 앉지 못하고 줄을 선다",
      cart({ stools: [null, "b", "c", "d", "e", "f"], waiting: ["you"] }),
      { stools: [], maySit: false, mayWait: true, place: 0, count: 1 },
    ],
    [
      "불린 손님은 맡아 둔 그 자리에만 앉는다",
      cart({ stools: [null, "b", null, "d", "e", "f"], held: [call("me", 2)] }),
      { stools: [2], maySit: true, mayWait: false, place: 0, count: 1 },
    ],
    [
      "다른 손님에게 맡아 둔 자리는 빈 자리가 아니다",
      cart({ stools: [null, "b", "c", "d", "e", "f"], held: [call("you", 0)] }),
      { stools: [], maySit: false, mayWait: true, place: 0, count: 1 },
    ],
    [
      "줄이 비었으면 맡아 둔 자리 말고 다른 빈 자리에는 앉는다",
      cart({ stools: [null, null, "c", "d", "e", "f"], held: [call("you", 0)] }),
      { stools: [1], maySit: true, mayWait: false, place: 0, count: 1 },
    ],
    ["예전 서버는 줄을 보내지 않는다", { stools: [null, "b"] }, { stools: [0], maySit: true, mayWait: false, place: 0, count: 0 }],
  ];
  for (const [why, state, want] of rows) {
    const line = lineOf(state, "me");
    assert.deepEqual(
      { stools: line.stools, maySit: line.maySit, mayWait: line.mayWait, place: line.place, count: line.count },
      want,
      why,
    );
  }
  assert.deepEqual(lineOf(null, "me").stools, [], "방에 들어서기 전에는 앉을 자리도 없다");
  const crowd = Array.from({ length: 15 }, (_, n) => "w" + n);
  assert.equal(lineOf(cart({ stools: fullStools, waiting: crowd }), "me").full, true, "열다섯이면 줄이 꽉 찬다");
  assert.equal(lineOf(cart({ stools: fullStools, waiting: crowd.slice(1) }), "me").full, false);
  assert.equal(lineOf(cart({ stools: fullStools, waiting: ["a"] }), "me", 1).full, true, "방의 lineMax를 따른다");
  assert.equal(lineOf(cart({ held: [call("me", 3, true)] }), "me").call.accepted, true);
});

test("행동 막대: 서 있는 손님은 앉기, 줄 서기, 대기 순서, 자리로 가기 가운데 하나를 본다", () => {
  const bar = (state, view = {}) =>
    actionBar({ me: guest(), nearStool: null, cartDistance: 2, line: lineOf(state, "me"), ...view });
  const shape = (model) => [model.status, model.actions.map((action) => [action.id, action.label, Boolean(action.primary)])];
  const rows = [
    [
      "빈 자리 옆에서는 앉기",
      bar(cart(), { nearStool: 3 }),
      ["빈 자리가 있어요.", [["sit", "앉기", true]]],
    ],
    [
      "빈 자리가 있으면 걸어가기",
      bar(cart()),
      ["포장마차 앞이에요. 빈 자리로 가 보세요.", [["walk", "포장마차로 걸어가기", true]]],
    ],
    [
      "자리가 다 차면 앉기 자리에 줄 서기",
      bar(cart({ stools: fullStools }), { nearStool: null }),
      ["자리가 모두 찼어요.", [["wait", "줄 서기", true]]],
    ],
    [
      "줄이 있으면 몇 명이 기다리는지 말한다",
      bar(cart({ stools: fullStools, waiting: ["a1", "a2"] })),
      ["자리가 없어요 · 대기 2명", [["wait", "줄 서기", true]]],
    ],
    [
      "골목 저편에서는 줄을 서고 걸어갈 수도 있다",
      bar(cart({ stools: fullStools }), { cartDistance: 15 }),
      ["자리가 모두 찼어요.", [["wait", "줄 서기", true], ["walk", "포장마차로 걸어가기", false]]],
    ],
    [
      "줄에 서면 대기 순서와 줄에서 나가기",
      bar(cart({ stools: fullStools, waiting: ["you", "me"] })),
      ["대기 2번째", [["unwait", "줄에서 나가기", false]]],
    ],
    [
      "줄이 꽉 차면 줄 서기 대신 다른 포장마차를 고르라고 한다",
      bar(cart({ stools: fullStools, waiting: Array.from({ length: 15 }, (_, n) => "w" + n) }), { cartDistance: 15 }),
      ["줄이 꽉 찼어요 · 대기 15명", [["walk", "포장마차로 걸어가기", false]]],
    ],
    [
      "불리면 자리로 가기 하나가 큰 버튼이다",
      bar(cart({ stools: [null, "b", "c", "d", "e", "f"], held: [call("me", 0)] }), { callSeconds: 17 }),
      ["자리가 났어요! 1번 자리", [["accept", "자리로 가기", true], ["unwait", "양보하기", false]]],
    ],
    [
      "받은 뒤에도 같은 버튼으로 다시 걸어간다",
      bar(cart({ stools: [null, "b", "c", "d", "e", "f"], held: [call("me", 0, true)] }), { callSeconds: 22 }),
      ["1번 자리를 맡아 두었어요.", [["accept", "자리로 가기", true], ["unwait", "양보하기", false]]],
    ],
    [
      "불린 손님은 맡아 둔 자리 옆에 서 있어도 같은 버튼을 본다",
      bar(cart({ stools: [null, "b", "c", "d", "e", "f"], held: [call("me", 0)] }), { nearStool: 0, callSeconds: 3 }),
      ["자리가 났어요! 1번 자리", [["accept", "자리로 가기", true], ["unwait", "양보하기", false]]],
    ],
  ];
  for (const [why, model, want] of rows) assert.deepEqual(shape(model), want, why);

  const called = bar(cart({ held: [call("me", 0)] }), { callSeconds: 17 });
  assert.equal(called.call, true, "불린 손님의 막대는 표시가 난다");
  assert.equal(called.actions[0].seconds, 17, "남은 시간은 버튼 안에서 줄어든다");
  assert.equal(bar(cart({ held: [call("me", 0)] }), { callSeconds: -2 }).actions[0].seconds, 0, "남은 시간은 0 아래로 내려가지 않는다");
  assert.equal(bar(cart()).call, undefined);
  const waiting = cart({ stools: fullStools, waiting: ["you", "me"] });
  assert.match(bar(waiting).detail, /제자리에 서 있어요 · X 줄에서 나가기$/, "줄에서는 움직일 수 없고, X가 나가는 길이다");
  assert.doesNotMatch(bar(waiting, { touch: true }).detail, /X/, "터치 화면에는 키를 말하지 않는다");
  assert.doesNotMatch(bar(waiting).detail, /돌아다녀도/);
  assert.deepEqual(
    [...new Set(rows.flatMap(([, model]) => model.actions.filter((action) => action.primary).length))].sort(),
    [0, 1],
    "큰 버튼은 많아야 하나다",
  );
});

test("행동 막대: 기다리는 손님이 있으면 다 먹은 손님에게 한 그릇 더를 권하지 않는다", () => {
  const done = seated("finished", { remaining: 0 });
  const quiet = actionBar({ me: done, line: lineOf(cart({ stools: fullStools }), "me") });
  assert.deepEqual(quiet.actions.map((action) => action.id), ["again", "stand"]);
  const busy = actionBar({ me: done, line: lineOf(cart({ stools: fullStools, waiting: ["you"] }), "me") });
  assert.deepEqual(busy.actions.map((action) => [action.id, Boolean(action.primary)]), [["stand", true]]);
  assert.equal(busy.detail, "기다리는 손님이 있어 한 그릇 더는 어려워요.");
  const calledOnly = actionBar({ me: done, line: lineOf(cart({ held: [call("you", 0)] }), "me") });
  assert.deepEqual(
    calledOnly.actions.map((action) => action.id),
    ["again", "stand"],
    "불린 손님뿐이면 방도 한 그릇 더를 받아 준다",
  );
  for (const phase of ["menu", "cooking", "served"]) {
    const line = lineOf(cart({ stools: fullStools, waiting: ["you"] }), "me");
    assert.deepEqual(
      actionBar({ me: seated(phase, { remaining: 3 }), line }),
      actionBar({ me: seated(phase, { remaining: 3 }) }),
      `${phase}: 앉은 손님의 막대는 줄이 있어도 그대로다`,
    );
  }
});

test("행동 막대: 자리를 부탁받은 손님은 남은 시간을 제 버튼 안에서 본다", () => {
  const line = lineOf(cart({ stools: fullStools, waiting: ["you"] }), "me");
  const counted = (model) => model.actions.filter((action) => action.seconds !== undefined).map((action) => [action.id, action.seconds]);
  const rows = [
    [
      "주문하지 않고 앉아 있으면 주문하기 안에서 시간이 준다",
      { me: seated("menu"), line, asked: { why: "idle", seconds: 27 } },
      [["order", 27]],
      "기다리는 손님이 있어요. 시간 안에 주문해 주세요.",
    ],
    [
      "다 먹고 앉아 있으면 일어서기 안에서 시간이 준다",
      { me: seated("finished", { remaining: 0 }), line, asked: { why: "done", seconds: 58 } },
      [["stand", 58]],
      "기다리는 손님이 있어요. 곧 자리를 내어 드려요.",
    ],
    ["부탁받지 않았으면 시간이 없다", { me: seated("menu"), line, asked: null }, [], null],
    ["시간이 다 된 부탁은 0초로 남지 않는다", { me: seated("menu"), line, asked: { why: "idle", seconds: 0 } }, [], null],
    ["주문한 뒤에는 지난 부탁이 남지 않는다", { me: seated("cooking"), line, asked: { why: "idle", seconds: 20 } }, [], null],
    ["먹는 동안에는 지난 부탁이 남지 않는다", { me: seated("served", { remaining: 3 }), line, asked: { why: "idle", seconds: 20 } }, [], null],
    [
      "다 먹은 손님에게 주문하라고 하지 않는다",
      { me: seated("finished", { remaining: 0 }), line, asked: { why: "idle", seconds: 20 } },
      [],
      "기다리는 손님이 있어 한 그릇 더는 어려워요.",
    ],
    [
      "기다리던 손님이 가 버리면 부탁도 없던 일이 된다",
      { me: seated("menu"), line: lineOf(cart({ stools: fullStools }), "me"), asked: { why: "idle", seconds: 20 } },
      [],
      null,
    ],
  ];
  for (const [why, view, want, detail] of rows) {
    const model = actionBar(view);
    assert.deepEqual(counted(model), want, why);
    if (detail) assert.equal(model.detail, detail, why);
    assert.deepEqual(
      model.actions.map((action) => action.id),
      actionBar({ ...view, asked: null }).actions.map((action) => action.id),
      why + ": 버튼은 그대로다",
    );
  }
});

test("알림 칸은 기다리는 손님 수를 덧붙이고, 골목이 있으면 포장마차를 고르는 버튼이 된다", () => {
  const text = (model, narrow = false) =>
    model.parts
      .filter((part) => !(narrow && part.long))
      .map((part) => part.text)
      .join("");
  const alley = { cart: 1, chain: [{ cart: 1, guests: 9, seated: 6, waiting: 3 }], capacity: 6, places: 12, open: 2 };
  const waiting = cartPill({ count: 9, status: "online", alley, waiting: 3 });
  assert.equal(text(waiting), "1번째 포장마차 · 9명 · 대기 3");
  assert.equal(text(waiting, true), "1번째 · 대기 3", "좁은 화면에서는 손님 수 자리에 대기 수가 온다");
  assert.equal(waiting.label, "1번째 포장마차 · 손님 9명 · 대기 3명 · 오늘 밤 포장마차 2곳");
  assert.equal(waiting.pick, true);
  assert.deepEqual(waiting.lamps, [{ cart: 1, fill: 1, mine: true }], "여섯 명이 넘어도 등불은 가득 켜진 그대로다");
  const none = cartPill({ count: 9, status: "online", alley, waiting: 0 });
  assert.equal(text(none), "1번째 포장마차 · 9명");
  for (const status of ["connecting", "offline"])
    assert.ok(!cartPill({ count: 1, status, alley: null, waiting: 2 }).pick, `${status}: 고를 포장마차가 없다`);
  assert.ok(!cartPill({ count: 3, status: "online", alley: null }).pick, "골목 소식이 없으면 고를 수 없다");
  assert.ok(
    !cartPill({ count: 3, status: "online", alley: { cart: 1, chain: [{ cart: 1, guests: 3 }], capacity: 6 } }).pick,
    "손님을 옮겨 주지 않는 예전 서버에서는 버튼이 되지 않는다",
  );
  assert.equal(text(cartPill({ count: 1, status: "offline", alley: null, waiting: 2 })), "연결 끊김 · 혼자 식사");
});

test("포장마차 고르기: 줄마다 손님과 대기 수가 있고, 내 포장마차는 표시되고, 모두 차면 새로 연다", () => {
  const alley = {
    cart: 2,
    chain: [
      { cart: 1, guests: 12, seated: 6, waiting: 6 },
      { cart: 2, guests: 4, seated: 4, waiting: 0 },
      { cart: 4, guests: 7, seated: 6, waiting: 1 },
    ],
    capacity: 6,
    places: 12,
    canOpen: false,
  };
  const sheet = cartSheet({ alley, me: guest(), line: lineOf(cart(), "me") });
  assert.deepEqual(
    sheet.rows.map((row) => [row.text, row.note, row.mine, row.full]),
    [
      ["1번째 · 손님 12명 · 대기 6명", "가득 참", false, true],
      ["2번째 · 손님 4명 · 대기 0명", "지금 여기", true, false],
      ["4번째 · 손님 7명 · 대기 1명", null, false, false],
    ],
  );
  assert.equal(sheet.rows[1].label, "2번째 포장마차 · 손님 4명 · 대기 0명 · 지금 여기");
  assert.deepEqual([sheet.open, sheet.leaving], [false, null]);
  assert.equal(
    cartSheet({ alley: { ...alley, chain: [{ cart: 3, guests: 2, seated: 1, waiting: 0 }, alley.chain[1]] }, me: guest() }).rows[0].note,
    "빈 자리 5",
    "줄이 없는 포장마차는 빈 자리 수를 알려 준다",
  );
  assert.equal(cartSheet({ alley: { ...alley, canOpen: true }, me: guest() }).open, true);

  const leaving = [
    ["서 있는 손님은 묻지 않고 옮긴다", guest(), cart(), null, null],
    ["앉은 손님에게는 묻는다", seated("menu"), cart(), "seat", "menu"],
    ["먹는 손님에게는 묻는다", seated("served", { remaining: 3 }), cart(), "seat", "served"],
    ["줄에 선 손님에게는 묻는다", guest(), cart({ stools: fullStools, waiting: ["me"] }), "line", null],
    ["불린 손님에게는 묻는다", guest(), cart({ held: [call("me", 1)] }), "line", null],
  ];
  for (const [why, me, state, want, phase] of leaving) {
    const model = cartSheet({ alley, me, line: lineOf(state, "me") });
    assert.deepEqual([model.leaving, model.phase], [want, phase], why);
  }

  for (const none of [null, { cart: 0, chain: [] }, { cart: 1, chain: [] }, { cart: 1 }])
    assert.equal(cartSheet({ alley: none, me: guest() }), null, "골목 소식이 없으면 고를 것도 없다");
  assert.doesNotMatch(JSON.stringify(sheet), /bambi|undefined|NaN/, "줄에는 방 코드가 없다");

  const asks = [
    [{ cart: 3, leaving: "seat", phase: "menu" }, "자리에서 일어나 3번째 포장마차로 갈까요?"],
    [{ cart: 3, leaving: "seat", phase: "cooking" }, "자리에서 일어나 3번째 포장마차로 갈까요? 주문한 라멘은 취소돼요."],
    [{ cart: 3, leaving: "seat", phase: "served" }, "자리에서 일어나 3번째 포장마차로 갈까요? 먹던 라멘은 두고 가요."],
    [{ cart: null, leaving: "seat", phase: "finished" }, "자리에서 일어나 새 포장마차로 갈까요?"],
    [{ cart: 1, leaving: "line" }, "줄에서 나와 1번째 포장마차로 갈까요? 지금 순서는 없어져요."],
  ];
  for (const [ask, want] of asks) assert.equal(confirmMove(ask), want);
});

test("거절은 이유마다 한 문장이 된다", () => {
  const say = (event) => refusal({ kind: "refused", id: "me", ...event });
  const rows = [
    [{ action: "sit", reason: "full", ahead: 0 }, "지금은 빈 자리가 없어요."],
    [{ action: "sit", reason: "full" }, "지금은 빈 자리가 없어요."],
    [{ action: "sit", reason: "full", ahead: 2 }, "기다리는 손님이 먼저예요. 줄을 서 주세요."],
    [
      { action: "sit", reason: "full", ahead: 1, returning: true },
      "자리를 비운 사이에 줄이 생겼어요. 줄을 서면 차례에 불러 드려요.",
    ],
    [
      { action: "sit", reason: "full", ahead: 0, returning: true },
      "자리를 비운 사이에 자리가 다 찼어요. 줄을 서면 자리가 날 때 불러 드려요.",
    ],
    [{ action: "sit", reason: "far" }, "자리에 조금 더 가까이 가 주세요."],
    [{ action: "wait", reason: "free" }, "빈 자리가 있어요. 바로 앉으세요."],
    [{ action: "wait", reason: "already" }, "이미 줄에 서 있어요."],
    [{ action: "wait", reason: "lineFull" }, "줄이 꽉 찼어요. 다른 포장마차를 골라 보세요."],
    [{ action: "unwait", reason: "notWaiting" }, "지금은 줄에 서 있지 않아요."],
    [{ action: "accept", reason: "notCalled" }, "아직 차례가 아니에요."],
    [{ action: "accept", reason: "already" }, null],
    [{ action: "again", reason: "waiting" }, "기다리는 손님이 있어 한 그릇 더는 어려워요."],
    [{ action: "go", reason: "full", cart: 1 }, "그 포장마차는 손님이 가득 찼어요."],
    [{ action: "go", reason: "gone", cart: 3 }, "그 포장마차는 방금 문을 닫았어요."],
    [{ action: "go", reason: "here", cart: 2 }, "지금 계신 포장마차예요."],
    [{ action: "go", reason: "free" }, "이 포장마차에 빈 자리가 있어요. 여기 앉으세요."],
    [{ action: "go", reason: "tooSoon", wait: 900 }, "방금 옮기셨어요. 잠시 뒤에 다시 골라 주세요."],
    [{ action: "go", reason: "offline" }, "혼자 식사 중이라 다른 포장마차로 갈 수 없어요."],
    [{ action: "go", reason: "connecting" }, "골목에 연결하는 중이에요. 잠시만요."],
    [{ action: "wait", reason: "connecting" }, "골목에 연결하는 중이에요. 잠시만요."],
    [{ action: "wait", reason: "phase" }, null],
    [{ action: "line", reason: "tooSoon", wait: 1200 }, "말이 너무 빨라요. 2초 뒤에 다시 말해 주세요."],
  ];
  for (const [event, want] of rows) assert.equal(say(event), want, `${event.action} ${event.reason}`);
  for (const line of Object.values(REFUSAL)) assert.match(line, /[.요]$/, "거절은 끝맺은 문장이다");
  const names = new Map([["you", "하루"]]);
  assert.equal(
    announce({ kind: "refused", id: "you", action: "wait", reason: "already" }, { myId: "me", names }),
    null,
    "남의 거절은 읽어 주지 않는다",
  );
});

test("줄의 이벤트는 그 손님에게 건네는 문장이 된다", () => {
  const names = new Map([
    ["me", "동규"],
    ["you", "하루"],
  ]);
  const say = (event) => announce({ t: 1000, ...event }, { myId: "me", names });
  const rows = [
    [{ kind: "waited", id: "me", place: 2 }, "줄을 섰어요. 대기 2번째예요."],
    [{ kind: "waited", id: "you", place: 1 }, "하루 님이 줄을 섰어요."],
    [{ kind: "called", id: "me", stool: 2, until: 21000, name: "동규" }, "자리가 났어요! 20초 안에 자리로 가기를 눌러 주세요."],
    [{ kind: "called", id: "you", stool: 2, until: 21000, name: "하루" }, null],
    [{ kind: "accepted", id: "me", stool: 2, until: 26000 }, "3번 자리를 맡아 두었어요. 25초 안에 앉아 주세요."],
    [{ kind: "accepted", id: "you", stool: 2, until: 26000 }, null],
    [{ kind: "unwaited", id: "me", stool: null, why: "self" }, "줄에서 나왔어요."],
    [{ kind: "unwaited", id: "me", stool: 2, why: "expired" }, "시간 안에 누르지 않아 순서가 지나갔어요. 다시 줄을 설 수 있어요."],
    [{ kind: "unwaited", id: "me", stool: 2, why: "late" }, "시간 안에 앉지 못해 순서가 지나갔어요. 다시 줄을 설 수 있어요."],
    [{ kind: "unwaited", id: "you", stool: 2, why: "expired" }, null],
    [{ kind: "uncalled", id: "me", stool: 2, why: "dropped" }, null],
    [
      { kind: "asked", id: "me", stool: 0, why: "idle", until: 31000 },
      "기다리는 손님이 있어요. 30초 안에 주문하지 않으면 자리를 내어 드려요.",
    ],
    [{ kind: "asked", id: "me", stool: 0, why: "done", until: 61000 }, "기다리는 손님이 있어요. 60초 뒤에 자리를 내어 드려요."],
    [{ kind: "asked", id: "you", stool: 0, why: "idle", until: 31000 }, null],
    [{ kind: "stood", id: "me", stool: 0 }, "내가 자리에서 일어났어요."],
    [
      { kind: "stood", id: "me", stool: 0, by: "owner", why: "idle" },
      "기다리는 손님께 자리를 내어 드렸어요. 다시 줄을 설 수 있어요.",
    ],
    [{ kind: "stood", id: "you", stool: 0, by: "owner", why: "done" }, "하루 님이 기다리는 손님께 자리를 내어 주었어요."],
    [{ kind: "went", id: "me", from: 1, cart: 2 }, "2번째 포장마차로 옮겼어요."],
    [{ kind: "went", id: "me", from: 1, cart: null }, null],
    [{ kind: "greeted", id: "me" }, "사장님: 어서 오세요! 추운데 얼른 앉으세요."],
    [{ kind: "greeted", id: "me", greeting: "greeted" }, "사장님: 어서 오세요! 추운데 얼른 앉으세요."],
    [{ kind: "greeted", id: "me", greeting: "greetedFull" }, "사장님: 어서 오세요! 자리가 다 찼어요. 줄을 서시면 불러 드릴게요."],
    [{ kind: "greeted", id: "me", greeting: "greetedWaiting" }, "사장님: 어서 오세요! 자리 나면 바로 불러 드릴게요."],
  ];
  for (const [event, want] of rows) assert.equal(say(event), want, `${event.kind} ${event.id} ${event.why ?? ""}`);
});

test("사장님의 인사는 다가온 손님이 앉을 수 있는지, 줄을 설 수 있는지, 이미 줄에 서 있는지에 맞춘다", () => {
  const rows = [
    ["빈 자리가 있으면 앉으라고 한다", cart(), "greeted"],
    ["자리가 다 찼으면 줄을 서라고 한다", cart({ stools: fullStools }), "greetedFull"],
    ["남들이 줄을 서 있어도 줄을 서라고 한다", cart({ stools: fullStools, waiting: ["you"] }), "greetedFull"],
    ["이미 줄에 선 손님에게 줄을 서라고 하지 않는다", cart({ stools: fullStools, waiting: ["you", "me"] }), "greetedWaiting"],
    ["불린 손님은 맡아 둔 자리에 앉으면 된다", cart({ stools: [null, "b", "c", "d", "e", "f"], held: [call("me", 0)] }), "greeted"],
    ["예전 서버에서는 늘 앉으라고 한다", { stools: [null, "b"] }, "greeted"],
  ];
  for (const [why, state, want] of rows) {
    assert.equal(greetingFor(state, "me"), want, why);
    assert.equal(typeof OWNER_LINE[want], "function", why);
  }
  assert.doesNotMatch(OWNER_LINE.greetedWaiting(), /줄을 서|앉으세요/, "줄에 선 손님에게 줄을 서라고도, 앉으라고도 하지 않는다");
});

test("사장님은 부르고, 자리를 부탁하고, 일으켜 세울 때 그 손님에게 한마디 한다", () => {
  assert.equal(OWNER_LINE.called({ name: "하루" }), "하루 님, 자리 났어요!");
  assert.equal(OWNER_LINE.called({ name: "" }), "손님 님, 자리 났어요!");
  assert.equal(OWNER_LINE.asked({ why: "idle" }), "주문하실 분께 자리 좀 부탁드릴게요.");
  assert.equal(OWNER_LINE.asked({ why: "done" }), "다 드셨으면 자리 좀 내 주세요~");
  assert.equal(OWNER_LINE.stoodUp({ why: "idle" }), "죄송해요, 기다리시는 분 먼저 모실게요.");
  assert.equal(OWNER_LINE.stoodUp({ why: "done" }), "감사합니다! 다음 손님 모실게요.");
  for (const kind of ["asked", "stoodUp"])
    assert.equal(OWNER_LINE[kind]({ why: "ladle" }), null, "모르는 까닭에는 말하지 않는다");
  assert.notEqual(OWNER_LINE.greetedFull(), OWNER_LINE.greeted(), "앉을 수 없는 손님에게 얼른 앉으라고 하지 않는다");
  assert.doesNotMatch(OWNER_LINE.greetedFull(), /앉으세요/);
  const longest = Math.max(
    ...Object.keys(OWNER_TURN).flatMap((kind) =>
      ["idle", "done", "slow", "thief"]
        .map((why) => OWNER_LINE[kind]({ name: "열두글자이름의손님이에요", why }))
        .filter(Boolean)
        .map((line) => speakingTime(line)),
    ),
  );
  assert.ok(
    longest * 3 <= OWNER_TURN_PATIENCE,
    "일으켜 세운 말 뒤에 세 손님을 연달아 불러도 마지막 말까지 차례가 온다",
  );
});

test("이름표는 줄의 번호를 달고, 불린 손님은 차례라고 단다", () => {
  const state = cart({ stools: fullStools, waiting: ["x", "y"], held: [call("z", 0)] });
  assert.deepEqual(
    ["x", "y", "z", "a", "nobody"].map((id) => lineBadge(state, id)),
    ["1", "2", "차례", null, null],
  );
  assert.equal(lineBadge({ stools: [] }, "x"), null, "예전 서버에는 줄이 없다");
  assert.equal(lineBadge(null, "x"), null);
});


test("서버 고르기: 시작 카드는 공개 서버 셋을 늘 보이고, 가장 좋은 곳을 골라 두고, 손님이 고른 곳은 새로 고쳐도 그대로다", () => {
  const list = [
    { n: 1, code: "bambi", seated: 6, seats: 6, waiting: 4, lineMax: 15, guests: 12, full: false },
    { n: 2, code: "bambi-2", seated: 3, seats: 6, waiting: 0, lineMax: 15, guests: 3, full: false },
    { n: 3, code: "bambi-3", seated: 6, seats: 6, waiting: 15, lineMax: 15, guests: 24, full: true },
  ];
  const model = serverRows({ carts: list });
  assert.deepEqual(
    model.rows.map((row) => [row.title, row.text, row.note, row.full, row.picked]),
    [
      ["1호점", "손님 12명 · 대기 4명", "줄 서기", false, false],
      ["2호점", "손님 3명 · 대기 0명", "빈 자리 3", false, true],
      ["3호점", "손님 24명 · 대기 15명", "가득 참", true, false],
    ],
  );
  assert.equal(model.picked, "bambi-2", "빈 자리가 있는 곳을 골라 둔다");
  assert.equal(model.note, null);
  assert.equal(serverRows({ carts: list, chosen: "bambi" }).picked, "bambi", "손님이 고른 곳은 그대로다");
  assert.equal(serverRows({ carts: list, chosen: "bambi-3" }).picked, "bambi-2", "가득 찬 곳은 고를 수 없다");
  const lines = list.map((cart) => ({ ...cart, seated: 6, waiting: cart.n === 3 ? 15 : cart.n, full: false }));
  assert.equal(serverRows({ carts: lines }).picked, "bambi", "빈 자리가 없으면 줄이 짧은 곳");
  assert.equal(serverRows({ carts: lines }).rows[2].note, "줄이 꽉 참");
  const invited = serverRows({ carts: list, invite: "our-club" });
  assert.deepEqual(invited.rows.map((row) => row.title), ["초대받은 포장마차", "1호점", "2호점", "3호점"]);
  assert.equal(invited.picked, "our-club", "초대 링크의 포장마차가 먼저다");
  const loading = serverRows({ carts: null, chosen: "bambi-3" });
  assert.deepEqual([loading.rows, loading.picked, loading.note], [[], "bambi-3", "서버 목록을 불러오는 중이에요."]);
  assert.equal(serverRows({ carts: null }).picked, "bambi");
  const packed = serverRows({ carts: list.map((cart) => ({ ...cart, full: true })) });
  assert.equal(packed.note, "모든 서버가 가득 찼어요. 잠시 뒤에 다시 골라 주세요.");
  assert.equal(turnedAway("bambi-2", 2), "2호점이 가득 찼어요. 다른 곳을 골라 주세요.");
  assert.equal(turnedAway("our-club", null), "그 포장마차가 가득 찼어요. 다른 곳을 골라 주세요.");
});

test("서버 안에서: 공개 서버는 호점으로 부르고, 서버 버튼의 칸은 셋을 다 보이고, 줄에 선 손님은 빈 자리가 난 다른 서버를 듣는다", () => {
  const alley = {
    cart: 1,
    public: true,
    chain: [
      { cart: 1, guests: 12, seated: 6, waiting: 4 },
      { cart: 2, guests: 2, seated: 2, waiting: 0 },
      { cart: 3, guests: 0, seated: 0, waiting: 0 },
    ],
    capacity: 6,
    places: 24,
    canOpen: false,
    open: 2,
  };
  const line = lineOf(cart({ stools: fullStools, waiting: ["me"] }), "me");
  const sheet = cartSheet({ alley, me: guest(), line });
  assert.deepEqual(
    sheet.rows.map((row) => [row.text, row.note, row.mine]),
    [
      ["1호점 · 손님 12명 · 대기 4명", "지금 여기", true],
      ["2호점 · 손님 2명 · 대기 0명", "빈 자리 4", false],
      ["3호점 · 손님 0명 · 대기 0명", "빈 자리 6", false],
    ],
  );
  assert.deepEqual([sheet.title, sheet.open, sheet.leaving, sheet.named], ["서버 고르기", false, "line", true]);
  assert.equal(confirmMove({ cart: 2, leaving: "line", named: true }), "줄에서 나와 2호점으로 갈까요? 지금 순서는 없어져요.");
  assert.equal(confirmMove({ cart: 2, leaving: "line" }), "줄에서 나와 2번째 포장마차로 갈까요? 지금 순서는 없어져요.");
  const pill = cartPill({ count: 12, status: "online", alley, waiting: 4 });
  assert.equal(pill.parts.map((part) => part.text).join(""), "1호점 · 12명 · 대기 4");
  assert.match(pill.label, /^1호점 · 손님 12명 · 대기 4명/);
  assert.equal(freeElsewhere(alley), "2호점");
  assert.equal(freeElsewhere({ ...alley, public: false }), null, "초대 코드의 포장마차는 공개 서버를 권하지 않는다");
  assert.equal(freeElsewhere({ ...alley, chain: alley.chain.map((entry) => ({ ...entry, seated: 6 })) }), null);
  const bar = actionBar({ me: guest(), nearStool: null, cartDistance: 2, line, elsewhere: "2호점" });
  assert.equal(bar.detail, "2호점에 빈 자리가 있어요 · 위쪽 서버 버튼으로 옮길 수 있어요");
});
