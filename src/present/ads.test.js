import assert from "node:assert/strict";
import test from "node:test";
import tvAds from "../../shared/tv-ads.json" with { type: "json" };
import { adSlot } from "./ads.js";

const slides = [...tvAds, "contact"];
const durationsMs = [59750, 95208, 3700];
const fadeMs = 600;

test("both full-length videos play in order before the contact card", () => {
  const times = [0, 59749, 59750, 154957, 154958, 158657, 158658];
  const seen = times.map((time) => slides[adSlot(time, durationsMs, fadeMs).index]);
  assert.deepEqual(seen, [
    "01-dero-promo.mp4",
    "01-dero-promo.mp4",
    "02-dero-project.mp4",
    "02-dero-project.mp4",
    "contact",
    "contact",
    "01-dero-promo.mp4",
  ]);
  assert.equal(adSlot(154957, durationsMs, fadeMs).elapsedMs, 95207);
});

test("the next cycle starts the promo video at zero after the contact card", () => {
  assert.deepEqual(adSlot(158658, durationsMs, fadeMs), {
    index: 0, previous: 2, elapsedMs: 0, blend: 0,
  });
  assert.deepEqual(adSlot(218408, durationsMs, fadeMs), {
    index: 1, previous: 0, elapsedMs: 0, blend: 0,
  });
});

test("the fade uses the start of the current slot and the previous slide", () => {
  assert.deepEqual(adSlot(60050, durationsMs, fadeMs), {
    index: 1, previous: 0, elapsedMs: 300, blend: 0.5,
  });
  assert.equal(adSlot(60350, durationsMs, fadeMs).blend, 1);
  assert.equal(adSlot(59749, durationsMs, fadeMs).blend, 1);
  assert.equal(adSlot(59750, durationsMs, 0).blend, 1);
});

test("no slides gives no slot, and a lone slide never fades", () => {
  assert.equal(adSlot(12345, [], fadeMs), null);
  assert.deepEqual(adSlot(3701, [3700], fadeMs), {
    index: 0, previous: 0, elapsedMs: 1, blend: 1,
  });
});

test("every cycle uses the same offsets even at wall-clock timestamps", () => {
  const nowMs = 1_700_000_078_500;
  const expected = { index: 1, previous: 0, elapsedMs: 15632, blend: 1 };
  assert.deepEqual(adSlot(nowMs, durationsMs, fadeMs), expected);
  assert.deepEqual(adSlot(nowMs + 158658, durationsMs, fadeMs), expected);
});
