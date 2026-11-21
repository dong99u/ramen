import { test } from "node:test";
import assert from "node:assert/strict";
import { createAnalytics, eventsFor, hiddenProps, isTeam, mealAfter, wantsTracking } from "../src/analytics.js";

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
    { play: "shake", with_other: true },
  ]);
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "clap" }, me, view), [
    "played",
    { play: "clap", with_other: false },
  ]);
});

test("a request this guest made ends in a yes when it is played, or in why not", () => {
  assert.deepEqual(eventsFor({ kind: "played", id: me, play: "highfive", to: "you" }, me, view), [
    ["played", { play: "highfive", with_other: true }],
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
    ["refused", { action: "play", reason: "rest", play: "shake", page: false }],
  );
  assert.deepEqual(
    eventFor({ kind: "refused", id: me, action: "play", reason: "calm", play: "heckle", page: true }, me, view),
    ["refused", { action: "play", reason: "calm", play: "heckle", page: true }],
  );
  assert.deepEqual(
    eventFor({ kind: "refused", id: me, only: me, action: "sit", reason: "full", ahead: 2 }, me, view),
    ["refused", { action: "sit", reason: "full", page: false }],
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
