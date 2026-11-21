import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyModel, firstModels } from "../src/assets/lazy.js";
import { createBootNote, unfinishedLoad } from "../src/analytics.js";

const names = ["alley", "yatai", "owner", "ramen", "guest_a", "guest_b", "guest_c", "guest_d", "props"];

test("the start card waits for the alley, the cart, the owner, the ramen and one body only", () => {
  assert.deepEqual(firstModels(names, "c"), ["alley", "yatai", "owner", "ramen", "guest_c"]);
});

test("a guest whose body is not read yet wears one that is, and their own once it arrives", () => {
  const a = { path: "/models/guest_a_low.glb" };
  const c = { path: "/models/guest_c_low.glb" };
  assert.equal(bodyModel({ alley: {}, guest_c: c }, "b"), c);
  assert.equal(bodyModel({ guest_c: c, guest_a: a }, "b"), a, "the stand-in is the same whatever order bodies came in");
  assert.equal(bodyModel({ guest_c: c, guest_a: a }, "c"), c);
  assert.equal(bodyModel({ alley: {} }, "b"), null);
});

function memoryStore() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

test("a load that never finished is reported by the next one, with how far it got", () => {
  const store = memoryStore();
  let now = 1_000_000;
  const first = createBootNote({ store: () => store, now: () => now });
  assert.equal(first.begin({ phone: true }), null, "the first load has nothing before it");
  now += 4000;
  first.update({ progress: 0.6 });
  now += 60000;
  // The page dies here: no finish, no pagehide.
  const second = createBootNote({ store: () => store, now: () => now });
  assert.deepEqual(second.begin({ phone: true }), [
    "load_unfinished",
    { ago_s: 64, lasted_ms: 4000, progress: 0.6, hidden: false, closed: false, phone: true },
  ]);
  second.finish();
  const third = createBootNote({ store: () => store, now: () => now });
  assert.equal(third.begin(), null, "a load that finished leaves no note");
});

test("a page left on purpose during loading says so", () => {
  const store = memoryStore();
  const note = createBootNote({ store: () => store, now: () => 0 });
  note.begin();
  note.update({ hidden: true, closed: true });
  assert.deepEqual(unfinishedLoad(JSON.parse(store.getItem("ramen.boot")), 1000)[1].closed, true);
  assert.equal(unfinishedLoad(null, 0), null);
  assert.equal(unfinishedLoad({ junk: 1 }, 0), null);
});

test("a store that throws keeps no note and breaks nothing", () => {
  const broken = () => {
    throw new Error("private mode");
  };
  const note = createBootNote({ store: broken });
  assert.equal(note.begin(), null);
  note.update({ progress: 0.5 });
  note.finish();
});
