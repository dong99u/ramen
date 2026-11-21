import { test } from "node:test";
import assert from "node:assert/strict";
import { createAnalytics, eventFor, isTeam, receiptEvent, wantsTracking } from "../src/analytics.js";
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
    { play: "highfive", with_other: true },
  ]);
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
