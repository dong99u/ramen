import assert from "node:assert/strict";
import test from "node:test";
import { adSlot } from "./ads.js";

test("ads play in file order, one slot each", () => {
  const seen = [0, 8000, 16000].map((t) => adSlot(t, 3, 8, 0.6).index);
  assert.deepEqual(seen, [0, 1, 2]);
});

test("the rotation wraps and the previous ad wraps with it", () => {
  assert.deepEqual(adSlot(24000, 3, 8, 0.6), { index: 0, previous: 2, blend: 0 });
  assert.equal(adSlot(0, 3, 8, 0.6).previous, 2);
});

test("the fade runs over the first fadeSeconds of a slot, then holds", () => {
  assert.equal(adSlot(8000, 3, 8, 0.6).blend, 0);
  assert.ok(Math.abs(adSlot(8300, 3, 8, 0.6).blend - 0.5) < 1e-9);
  assert.equal(adSlot(8600, 3, 8, 0.6).blend, 1);
  assert.equal(adSlot(15999, 3, 8, 0.6).blend, 1);
});

test("no ads gives no slot", () => {
  assert.equal(adSlot(12345, 0, 8, 0.6), null);
});

test("one ad never fades", () => {
  assert.deepEqual(adSlot(8000, 1, 8, 0.6), { index: 0, previous: 0, blend: 1 });
});

test("every caller with the same clock sees the same slot", () => {
  assert.deepEqual(adSlot(1_700_000_123_456, 4, 8, 0.6), adSlot(1_700_000_123_456, 4, 8, 0.6));
});
