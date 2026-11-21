import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HUMAN_VISIBLE_MS,
  createAnalytics,
  eventFor,
  isTeam,
  viewOf,
  receiptEvent,
  wantsTracking,
  whenHuman,
} from "../src/analytics.js";
import { receiptOf } from "../src/receipt.js";

const me = "me";
const view = { guests: 3 };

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
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "highfive", to: "you" }, me, view), [
    "played",
    { play: "highfive", with_other: true, with_regular: false },
  ]);
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "clap" }, me, view), [
    "played",
    { play: "clap", with_other: false },
  ]);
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

test("타코야키: a tray bought and a ball shared are events of their own, from the guest who did it", () => {
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "takoyaki", until: 4000 }, me, view), ["takoyaki_bought", {}]);
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "takoyaki_share", to: "you", left: 5, hot: true }, me, view), [
    "takoyaki_shared",
    { hot: true },
  ]);
  assert.equal(eventFor({ kind: "played", id: "you", play: "takoyaki_share", to: me, hot: false }, me, view), null, "받은 손님은 세지 않는다");
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "takoyaki_eat", left: 4, hot: false }, me, view), [
    "played",
    { play: "takoyaki_eat", with_other: false },
  ]);
  assert.deepEqual(eventFor({ kind: "played", id: me, play: "constructor" }, me, view), ["played", { play: "constructor", with_other: false }]);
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
  analytics.watch({ id: me, state: null, on: (type, fn) => (handlers[type] = fn) });
  handlers.event({ kind: "sat", id: me });
  handlers.status("offline");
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
