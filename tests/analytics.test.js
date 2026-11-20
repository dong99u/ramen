import { test } from "node:test";
import assert from "node:assert/strict";
import { createAnalytics, eventFor, wantsTracking } from "../src/analytics.js";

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
