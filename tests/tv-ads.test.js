import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { requireTvAds } from "../scripts/check-tv-ads.mjs";
import tvAds from "../shared/tv-ads.json" with { type: "json" };

test("the build rejects a missing or empty required TV video", (t) => {
  const publicDir = mkdtempSync(join(tmpdir(), "ramen-tv-ads-"));
  t.after(() => rmSync(publicDir, { recursive: true, force: true }));
  const adsDir = join(publicDir, "ads");
  mkdirSync(adsDir);
  const [promo, project] = tvAds.map((file) => join(adsDir, file));
  writeFileSync(promo, "video");

  assert.throws(() => requireTvAds(publicDir, tvAds), /public\/ads\/02-dero-project\.mp4/);
  writeFileSync(project, "");
  assert.throws(() => requireTvAds(publicDir, tvAds), /public\/ads\/02-dero-project\.mp4/);
  writeFileSync(project, "video");
  assert.doesNotThrow(() => requireTvAds(publicDir, tvAds));
});
