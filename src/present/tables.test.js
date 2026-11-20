import assert from "node:assert/strict";
import test from "node:test";
import { fullBowl } from "../../shared/dishes.js";
import { defaultRules, newsTopics } from "../../shared/room-core.js";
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
  STACK,
  WARM_SEAT,
  actionBar,
  ambience,
  announce,
  awayCaption,
  bowlFor,
  cameraMode,
  cartPill,
  clearingX,
  guestBaseClip,
  leftBowl,
  leftSteam,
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
  });
  assert.equal(bowlFor(seated("finished", { remaining: 0 }), idle, false).remaining, 0);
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

test("자리가 차서 옮겨진 손님은 몇 번째 포장마차인지 듣는다", () => {
  const say = (event, myId = "me") => announce(event, { myId, names: new Map() });
  assert.equal(say({ kind: "moved", id: "me", cart: 2 }), "자리가 꽉 차서 2번째 포장마차로 안내했어요.");
  assert.equal(say({ kind: "moved", id: "me", cart: 11 }), "자리가 꽉 차서 11번째 포장마차로 안내했어요.");
  assert.equal(say({ kind: "moved", id: "me", cart: null }), "자리가 꽉 차서 옆 포장마차로 안내했어요.");
  assert.equal(say({ kind: "moved", id: "me" }), "자리가 꽉 차서 옆 포장마차로 안내했어요.");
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
