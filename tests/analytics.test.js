import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HUMAN_VISIBLE_MS,
  createAnalytics,
  eventsFor,
  hiddenProps,
  isTeam,
  jumpsAfter,
  mealAfter,
  viewOf,
  receiptEvent,
  wantsTracking,
  whenHuman,
} from "../src/analytics.js";
import { receiptOf } from "../src/receipt.js";

const me = "me";
const view = { guests: 3, meal: null };
/** The one analytics event a room event makes for this guest, or null when it makes none. */
const eventFor = (event, id, seen) => {
  const made = eventsFor(event, id, seen);
  assert.ok(made.length <= 1, `one event at most: ${JSON.stringify(made)}`);
  return made[0] ?? null;
};

test("a guest's own visit becomes the funnel's steps", () => {
  assert.deepEqual(eventFor({ kind: "joined", id: me, carried: false }, me, view), [
    "joined_cart",
    { others: 2, carried: false },
  ]);
  assert.deepEqual(eventFor({ kind: "sat", id: me, stool: 2 }, me, view), ["sat", {}]);
  assert.deepEqual(eventFor({ kind: "ordered", id: me, dish: "shoyu", ahead: 1 }, me, view), [
    "ordered",
    { dish: "shoyu", ahead: 1 },
  ]);
  assert.deepEqual(eventFor({ kind: "finished", id: me, dish: "shoyu" }, me, view), [
    "ate",
    { dish: "shoyu" },
  ]);
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "shake", to: "you" }, me, view), [
    "played",
    { play: "shake", with_other: true, with_regular: false },
  ]);
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "clap" }, me, view), [
    "played",
    { play: "clap", with_other: false },
  ]);
});

test("a request this guest made ends in a yes when it is played, or in why not", () => {
  assert.deepEqual(eventsFor({ kind: "played", id: me, play: "highfive", to: "you" }, me, view), [
    ["played", { play: "highfive", with_other: true, with_regular: false }],
    ["request_ended", { play: "highfive", role: "asker", answer: "yes" }],
  ]);
  for (const why of ["no", "expired", "left", "far"])
    assert.deepEqual(
      eventsFor({ kind: "declined", id: me, only: me, play: "cheers", to: "you", n: 4, why }, me, view),
      [["request_ended", { play: "cheers", role: "asker", answer: why }]],
    );
});

test("a request made of this guest ends for them too, never as a play of theirs", () => {
  assert.deepEqual(eventsFor({ kind: "played", id: "you", play: "highfive", to: me }, me, view), [
    ["request_ended", { play: "highfive", role: "asked", answer: "yes" }],
  ]);
  assert.deepEqual(
    eventsFor({ kind: "declined", id: "you", only: me, play: "highfive", to: me, n: 2, why: "expired" }, me, view),
    [["request_ended", { play: "highfive", role: "asked", answer: "expired" }]],
  );
  assert.deepEqual(eventsFor({ kind: "requested", id: "you", only: me, play: "highfive", to: me }, me, view), []);
});

test("a prank on this guest is played_on_me, with nothing of who did it", () => {
  for (const play of ["heckle", "shake", "steal", "tell"]) {
    const made = eventsFor({ kind: "played", id: "you", play, to: me, line: 1, topping: 2 }, me, view);
    assert.deepEqual(made, [["played_on_me", { play, by: "guest" }]]);
    assert.ok(!JSON.stringify(made).includes("you"));
  }
});

test("the owner's ladle and glare land on this guest, and are not plays of theirs", () => {
  assert.deepEqual(
    eventsFor({ kind: "played", id: me, play: "rap", by: "owner", why: "slow", hits: 2 }, me, view),
    [["played_on_me", { play: "rap", by: "owner", why: "slow" }]],
  );
  assert.deepEqual(eventsFor({ kind: "played", id: me, play: "scold", by: "owner" }, me, view), [
    ["played_on_me", { play: "scold", by: "owner" }],
  ]);
});

test("what happens between two other guests is not this guest's to report", () => {
  for (const event of [
    { kind: "played", id: "you", play: "shake", to: "them" },
    { kind: "played", id: "you", play: "rap", by: "owner", why: "thief" },
    { kind: "declined", id: "you", only: "them", play: "highfive", to: "them", why: "no" },
    { kind: "refused", id: "you", only: "you", action: "play", reason: "far", play: "shake" },
    { kind: "stood", id: "you", stool: 1, by: "owner", why: "idle" },
  ])
    assert.deepEqual(eventsFor(event, me, view), [], JSON.stringify(event));
});

test("a refusal says what was tried and why, and whether the page or the room said no", () => {
  assert.deepEqual(
    eventFor({ kind: "refused", id: me, only: me, action: "play", reason: "rest", play: "shake", wait: 900 }, me, view),
    ["refused", { action: "play", reason: "rest", play: "shake", page: false, wait_s: 1 }],
  );
  assert.deepEqual(
    eventFor({ kind: "refused", id: me, action: "play", reason: "calm", play: "heckle", page: true }, me, view),
    ["refused", { action: "play", reason: "calm", play: "heckle", page: true }],
  );
  assert.deepEqual(
    eventFor({ kind: "refused", id: me, only: me, action: "sit", reason: "full", ahead: 2 }, me, view),
    ["refused", { action: "sit", reason: "full", page: false }],
  );
  // How long it stays closed, and whose hand holds what: the room's word or the page's, as far as it said.
  assert.deepEqual(
    eventFor({ kind: "refused", id: me, only: me, action: "play", reason: "tooSoon", play: "shoot", wait: 2600 }, me, view),
    ["refused", { action: "play", reason: "tooSoon", play: "shoot", page: false, wait_s: 3 }],
  );
  assert.deepEqual(
    eventFor({ kind: "refused", id: me, action: "play", reason: "tooSoon", play: "goldfish", wait: 1200, page: true }, me, view),
    ["refused", { action: "play", reason: "tooSoon", play: "goldfish", page: true, wait_s: 1 }],
  );
  assert.deepEqual(
    eventFor({ kind: "refused", id: me, only: me, action: "play", reason: "full", play: "highfive", of: "them", held: "tako" }, me, view),
    ["refused", { action: "play", reason: "full", play: "highfive", page: false, of: "them", held: "tako" }],
  );
});

test("standing up says how far the meal had come and who made them", () => {
  let meal = null;
  const seen = [];
  for (const event of [
    { kind: "sat", id: me, stool: 1 },
    { kind: "stood", id: me, stool: 1 },
    { kind: "sat", id: me, stool: 2 },
    { kind: "ordered", id: me, dish: "shoyu", ahead: 0 },
    { kind: "sat", id: "you", stool: 3 },
    { kind: "finished", id: me, dish: "shoyu" },
    { kind: "stood", id: me, stool: 2, by: "owner", why: "done" },
  ]) {
    seen.push(...eventsFor(event, me, { guests: 2, meal }).filter(([name]) => name === "stood_up"));
    meal = mealAfter(meal, event, me);
  }
  assert.deepEqual(seen, [
    ["stood_up", { meal: "menu", by: "self" }],
    ["stood_up", { meal: "eaten", by: "owner", why: "done" }],
  ]);
  assert.equal(meal, null);
});

test("단골은 손님 수에 들지 않고, 단골과 논 것은 그렇게 적힌다", () => {
  const guests = [{ id: me }, { id: "you" }, { id: "taxi", regular: true }, { id: "nurse", regular: true }];
  const cart = viewOf(guests);
  assert.equal(cart.guests, 2);
  assert.deepEqual(eventFor({ kind: "joined", id: me, carried: false }, me, cart), [
    "joined_cart",
    { others: 1, carried: false },
  ]);
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "steal", to: "taxi" }, me, cart), [
    "played",
    { play: "steal", with_other: true, with_regular: true },
  ]);
  assert.equal(viewOf(undefined).guests, 1);
});

test("a note put up is counted by board and bowls, never by what it says", () => {
  const made = eventFor({ kind: "noted", id: me, board: "review", bowls: 3, note: "abcdefgh", text: "너무 맛있어요" }, me, view);
  assert.deepEqual(made, ["note_written", { board: "review", bowls: 3 }]);
  assert.deepEqual(eventFor({ kind: "noted", id: me, board: "ema", bowls: 0 }, me, view), ["note_written", { board: "ema", bowls: 0 }]);
  assert.equal(eventFor({ kind: "noted", id: "you", board: "ema" }, me, view), null);
});

test("점프: the 1st, 10th and 50th jump of a visit, never each one, and nobody else's", () => {
  let jumps = 0;
  const told = [];
  for (let n = 0; n < 60; n += 1) {
    const event = { kind: "played", id: me, play: "jump", held: 8, from: n === 9 ? 0.42 : 0 };
    jumps = jumpsAfter(jumps, event, me);
    told.push(...eventsFor(event, me, { ...view, jumps }));
  }
  assert.deepEqual(told, [
    ["jumped", { count: 1, up: false }],
    ["jumped", { count: 10, up: true }],
    ["jumped", { count: 50, up: false }],
  ]);
  assert.equal(jumpsAfter(3, { kind: "played", id: "you", play: "jump" }, me), 3, "다른 손님의 점프는 세지 않는다");
  assert.deepEqual(eventsFor({ kind: "played", id: "you", play: "jump", held: 8, from: 0 }, me, { ...view, jumps: 1 }), []);
});

test("타코야키: a tray bought and a ball shared are events of their own, from the guest who did it", () => {
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "takoyaki", until: 4000 }, me, view), ["takoyaki_bought", {}]);
  assert.deepEqual(eventsFor({ kind: "played", id: me, play: "takoyaki_share", to: "you", left: 5, hot: true }, me, view), [
    ["takoyaki_shared", { hot: true }],
    ["request_ended", { play: "takoyaki_share", role: "asker", answer: "yes" }],
  ]);
  assert.deepEqual(
    eventsFor({ kind: "played", id: "you", play: "takoyaki_share", to: me, hot: false }, me, view),
    [["request_ended", { play: "takoyaki_share", role: "asked", answer: "yes" }]],
    "받은 손님은 takoyaki_shared를 세지 않고, 받은 청의 끝만 센다",
  );
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "takoyaki_eat", left: 4, hot: false }, me, view), [
    "played",
    { play: "takoyaki_eat", with_other: false },
  ]);
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "constructor" }, me, view), ["played", { play: "constructor", with_other: false }]);
});

test("데마에: 받은 배달, 방이 센 배달, 실패한 배달이 저마다 한 번씩이고, 반의 이름은 가지 않는다", () => {
  assert.deepEqual(eventsFor({ kind: "played", id: me, play: "demae", to: "cafe", until: 99 }, me, view), [["demae_started", { to: "cafe" }]]);
  assert.deepEqual(eventsFor({ kind: "played", id: me, play: "demae_done", to: "cafe", score: 173 }, me, view), [], "건넨 그릇은 delivered가 센다");
  assert.deepEqual(
    eventsFor({ kind: "delivered", id: me, only: me, to: "cafe", soup: 87, ms: 14249, score: 173, speed: 0.83, way: 14, rank: 2 }, me, view),
    [["demae_delivered", { to: "cafe", soup: 87, seconds: 14, score: 173, ranked: true }]],
  );
  assert.equal(eventsFor({ kind: "delivered", id: me, only: me, to: "cafe", soup: 87, ms: 14249, score: 173, rank: null }, me, view)[0][1].ranked, false);
  for (const why of ["late", "quit", "sat", "line", "game", "stray", "tooFast", "soup"])
    assert.deepEqual(eventsFor({ kind: "undelivered", id: me, to: "jungle", why }, me, view), [["demae_failed", { to: "jungle", why }]]);
  for (const event of [
    { kind: "played", id: "you", play: "demae", to: "cafe" },
    { kind: "played", id: "you", play: "demae_done", to: "cafe", score: 120 },
    { kind: "undelivered", id: "you", to: "cafe", why: "late" },
  ])
    assert.deepEqual(eventsFor(event, me, view), [], JSON.stringify(event));
  assert.deepEqual(eventsFor({ kind: "played", id: "you", play: "demae_bump", to: me }, me, view), [["played_on_me", { play: "demae_bump", by: "guest" }]], "툭 치기는 내게 한 장난");
  assert.deepEqual(eventsFor({ kind: "played", id: me, play: "demae_bump", to: "you" }, me, view)[0][0], "played");
});

test("someone else's events are not this guest's to report", () => {
  assert.equal(eventFor({ kind: "sat", id: "you", stool: 1 }, me, view), null);
  assert.equal(eventFor({ kind: "joined", id: "you" }, me, view), null);
});

test("what a guest typed never leaves, only whether it was a preset", () => {
  const typed = eventFor({ kind: "said", id: me, phrase: null, text: "내 번호 010" }, me, view);
  assert.deepEqual(typed, ["chatted", { preset: false }]);
  assert.ok(!JSON.stringify(typed).includes("010"));
  assert.deepEqual(eventFor({ kind: "said", id: me, phrase: "hi", text: "안녕" }, me, view), [
    "chatted",
    { preset: true },
  ]);
});

test("leaving the line by choice counts, being passed over does not", () => {
  assert.deepEqual(eventFor({ kind: "unwaited", id: me, why: "self" }, me, view), ["left_queue", {}]);
  assert.equal(eventFor({ kind: "unwaited", id: me, why: "expired" }, me, view), null);
});

test("events with no analytics meaning stay out", () => {
  assert.equal(eventFor({ kind: "bite", id: me }, me, view), null);
  assert.equal(eventFor({ kind: "toString", id: me }, me, view), null);
});

test("tracking runs on the public build only, and the address can say otherwise", () => {
  const site = { search: "", hostname: "k15f107.p.ssafy.io", prod: true, webdriver: false };
  assert.equal(wantsTracking(site), true);
  assert.equal(wantsTracking({ ...site, prod: false }), false);
  assert.equal(wantsTracking({ ...site, webdriver: true }), false);
  assert.equal(wantsTracking({ ...site, hostname: "localhost" }), false);
  assert.equal(wantsTracking({ ...site, hostname: "127.0.0.1" }), false);
  assert.equal(wantsTracking({ ...site, search: "?track=0" }), false);
  assert.equal(wantsTracking({ ...site, hostname: "localhost", search: "?room=a&track=1" }), true);
});

test("a page that does not track sends nothing, and follows a room without error", () => {
  const analytics = createAnalytics({ enabled: false });
  const handlers = {};
  let pageRefusal = null;
  analytics.watch(
    { id: me, state: null, on: (type, fn) => (handlers[type] = fn) },
    { onRefused: (fn) => (pageRefusal = fn) },
  );
  handlers.event({ kind: "sat", id: me });
  handlers.status("offline");
  pageRefusal({ kind: "refused", id: me, action: "play", reason: "bite", play: "clap", page: true });
  analytics.capture("entered", {});
});

test("a builder's browser stays marked once ?team=1 says so, until ?team=0", () => {
  const kept = new Map();
  const storage = {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => kept.set(k, v),
    removeItem: (k) => kept.delete(k),
  };
  const store = () => storage;
  assert.equal(isTeam({ search: "", store }), false);
  assert.equal(isTeam({ search: "?team=1", store }), true);
  assert.equal(isTeam({ search: "?room=a", store }), true);
  assert.equal(isTeam({ search: "?team=0", store }), false);
  assert.equal(isTeam({ search: "", store }), false);
});

test("a browser that refuses storage still honours ?team=1 for this visit", () => {
  const store = () => {
    throw new Error("blocked");
  };
  assert.equal(isTeam({ search: "?team=1", store }), true);
  assert.equal(isTeam({ search: "", store }), false);
});

test("a page left during loading says how far the bar was, and one left at the cart how far the meal was", () => {
  assert.deepEqual(hiddenProps({ stage: "loading", bar: "37", ms: 8123.6, seen: true, meal: null }), {
    stage: "loading",
    progress: 37,
    ms: 8124,
    seen: true,
  });
  assert.deepEqual(hiddenProps({ stage: "loading", bar: null, ms: 40, seen: false, meal: null }), {
    stage: "loading",
    progress: 0,
    ms: 40,
    seen: false,
  });
  assert.deepEqual(hiddenProps({ stage: "start", bar: "100", ms: 20000, seen: true, meal: null }), {
    stage: "start",
    ms: 20000,
    seen: true,
  });
  assert.deepEqual(hiddenProps({ stage: "alley", bar: "100", ms: 90000, seen: true, meal: "menu" }), {
    stage: "alley",
    ms: 90000,
    seen: true,
    meal: "menu",
  });
  assert.deepEqual(hiddenProps({ stage: "alley", bar: "100", ms: 90000, seen: true, meal: null }), {
    stage: "alley",
    ms: 90000,
    seen: true,
  });
});

test("영수증 카드: 보여 줬을 때와 건넸을 때를 세고, 옆자리 이름은 보내지 않는다", () => {
  const receipt = receiptOf({ at: new Date(2026, 10, 21, 21), sky: null, bowls: ["miso"], bites: 5, neighbours: ["민지"], stamps: 2 });
  const shown = receiptEvent("shown", { receipt });
  assert.deepEqual(shown, ["receipt_shown", { bowls: 1, bites: 5, neighbours: 1, stamps: 2 }]);
  assert.equal(JSON.stringify(shown).includes("민지"), false);
  assert.deepEqual(receiptEvent("shared", { via: "share" }), ["receipt_shared", { via: "share" }]);
  assert.deepEqual(receiptEvent("shared", { via: "download" }), ["receipt_shared", { via: "download" }]);
  assert.equal(receiptEvent("other"), null);
});

function memoryStore() {
  const kept = new Map();
  return {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => kept.set(k, v),
    removeItem: (k) => kept.delete(k),
  };
}

test("a check room or a forced ?track marks the browser as ours, unless ?team=0 says not", () => {
  const store = memoryStore();
  assert.equal(isTeam({ search: "?room=phlive2", store: () => store }), true);
  assert.equal(isTeam({ search: "", store: () => store }), true);
  const other = memoryStore();
  assert.equal(isTeam({ search: "?track=1", store: () => other }), true);
  const tv = memoryStore();
  assert.equal(isTeam({ search: "?room=tv-restore&team=0", store: () => tv }), false);
  assert.equal(isTeam({ search: "?room=A1B2", store: () => memoryStore() }), false);
});

/** A window and document that only hold listeners, for whenHuman. */
function fakePage({ hidden = false } = {}) {
  const on = new Map();
  const target = {
    addEventListener: (type, fn) => on.set(type, fn),
    removeEventListener: (type) => on.delete(type),
  };
  const doc = { ...target, hidden };
  let clock = 0;
  const timers = [];
  return {
    win: target,
    doc,
    on,
    now: () => clock,
    after(ms, fn) {
      const timer = { at: clock + ms, fn };
      timers.push(timer);
      return () => timers.splice(timers.indexOf(timer), 1);
    },
    tick(ms) {
      clock += ms;
      for (const timer of timers.filter((t) => t.at <= clock)) timer.fn();
    },
    show(isHidden) {
      doc.hidden = isHidden;
      on.get("visibilitychange")?.();
    },
  };
}

test("a real tap shows a person at once, and the browser remembers it", async () => {
  const page = fakePage();
  const store = memoryStore();
  const shown = whenHuman({ ...page, store: () => store });
  page.on.get("pointerdown")({ isTrusted: false });
  page.on.get("pointerdown")({ isTrusted: true });
  assert.equal(await shown, "input");
  assert.equal(page.on.size, 0);
  assert.equal(await whenHuman({ ...fakePage(), store: () => store }), "before");
});

test("ten seconds in view counts as a person, and time in the background does not", async () => {
  const page = fakePage();
  let how = null;
  whenHuman({ ...page, store: () => memoryStore() }).then((h) => (how = h));
  page.tick(6000);
  page.show(true);
  page.tick(60000);
  await Promise.resolve();
  assert.equal(how, null);
  page.show(false);
  page.tick(3999);
  await Promise.resolve();
  assert.equal(how, null);
  page.tick(1);
  await Promise.resolve();
  assert.equal(how, "time");
});

test("a page that closes within seconds, untouched, never shows a person", async () => {
  const page = fakePage();
  let how = null;
  whenHuman({ ...page, store: () => memoryStore() }).then((h) => (how = h));
  page.tick(HUMAN_VISIBLE_MS - 1);
  await Promise.resolve();
  assert.equal(how, null);
});

test("nothing is sent before the visit shows a person, then everything goes in order", async () => {
  let open;
  const gate = new Promise((resolve) => (open = resolve));
  const { default: posthog } = await import("posthog-js");
  const sent = [];
  let config = null;
  posthog.init = (_key, options) => (config = options);
  posthog.capture = (name) => sent.push([name]);
  const analytics = createAnalytics({ enabled: true, team: true, human: () => gate });
  const loading = analytics.load();
  analytics.capture("alley_loaded", { load_ms: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  analytics.capture("entered", {});
  assert.deepEqual(sent, []);
  open("input");
  await loading;
  assert.deepEqual(sent, [["alley_loaded"], ["entered"]]);
  const stamped = config.before_send({ event: "$pageview", properties: { $host: "bambiramen.com" } });
  assert.deepEqual(stamped.properties, { $host: "bambiramen.com", human: "input", team: true });
  assert.equal(config.before_send(null), null);
});

test("a page that goes out of view waits for a person like every event, and still goes by beacon", async () => {
  let open;
  const gate = new Promise((resolve) => (open = resolve));
  const { default: posthog } = await import("posthog-js");
  const sent = [];
  posthog.init = () => {};
  posthog.capture = (name, props, options) => sent.push([name, props, options]);
  const listeners = new Map();
  const doc = {
    hidden: false,
    getElementById: () => ({ getAttribute: () => "40" }),
    addEventListener: (type, fn) => listeners.set(type, fn),
  };
  const was = { document: globalThis.document, addEventListener: globalThis.addEventListener };
  globalThis.document = doc;
  globalThis.addEventListener = (type, fn) => listeners.set(`window:${type}`, fn);
  try {
    const analytics = createAnalytics({ enabled: true, human: () => gate });
    const loading = analytics.load();
    doc.hidden = true;
    listeners.get("visibilitychange")();
    listeners.get("window:pagehide")();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(sent, []);
    open("time");
    await loading;
    assert.equal(sent.length, 1, "hidden then closed is one page_hidden");
    const [name, props, options] = sent[0];
    assert.equal(name, "page_hidden");
    assert.equal(props.stage, "loading");
    assert.equal(props.progress, 40);
    assert.deepEqual(options, { transport: "sendBeacon", send_instantly: true });
  } finally {
    for (const [key, value] of Object.entries(was)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});
