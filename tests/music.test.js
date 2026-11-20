import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { GAP, PLAYLIST, nowPlaying, radioTone } from "../src/audio/music.js";

const songs = [
  { file: "a", seconds: 100 },
  { file: "b", seconds: 50 },
];
const at = (seconds) => nowPlaying(seconds * 1000, songs, 10);

test("라디오는 같은 시각이면 어느 포장마차에서나 같은 곡의 같은 자리다", () => {
  const table = [
    [0, { index: 0, offset: 0, playing: true }],
    [99.5, { index: 0, offset: 99.5, playing: true }],
    [100, { index: 0, offset: 100, playing: false }],
    [109.9, { index: 0, playing: false }],
    [110, { index: 1, offset: 0, playing: true }],
    [159, { index: 1, offset: 49, playing: true }],
    [165, { index: 1, offset: 55, playing: false }],
    [170, { index: 0, offset: 0, playing: true }],
    [170 * 1000 + 42, { index: 0, offset: 42, playing: true }],
  ];
  for (const [seconds, want] of table) {
    const got = at(seconds);
    for (const [key, value] of Object.entries(want))
      if (key === "offset") assert.ok(Math.abs(got.offset - value) < 1e-6, `${seconds}s offset ${got.offset}`);
      else assert.equal(got[key], value, `${seconds}s ${key}`);
  }
  const night = Date.UTC(2026, 10, 20, 14, 3, 7, 250);
  const cycle = PLAYLIST.reduce((sum, song) => sum + song.seconds + GAP, 0) * 1000;
  const now = nowPlaying(night);
  const nextRound = nowPlaying(night + cycle);
  assert.equal(nextRound.index, now.index);
  assert.ok(Math.abs(nextRound.offset - now.offset) < 1e-3, "한 바퀴 뒤에는 같은 자리");
});

test("재생 목록의 곡은 모두 저장소에 있고 길이가 적혀 있다", () => {
  assert.ok(PLAYLIST.length >= 1 && GAP > 0);
  for (const song of PLAYLIST) {
    assert.ok(song.seconds > 30, song.file);
    assert.ok(existsSync(new URL("../public/audio/" + song.file, import.meta.url)), song.file);
  }
});

test("라디오는 골목에서는 가늘게, 자리에 앉으면 따뜻하게 들린다", () => {
  const alley = radioTone({ cover: 0, seated: false });
  const canopy = radioTone({ cover: 1, seated: false });
  const stool = radioTone({ cover: 1, seated: true });
  assert.ok(alley.highpass > 300 && alley.lowpass < 3000, "골목에서는 좁은 중역만");
  assert.ok(stool.highpass < 200 && stool.lowpass > 5000, "자리에서는 낮은 소리와 높은 소리가 돌아온다");
  assert.ok(alley.highpass > canopy.highpass && canopy.highpass > stool.highpass);
  assert.ok(alley.lowpass < canopy.lowpass && canopy.lowpass < stool.lowpass);
  assert.deepEqual(radioTone({ cover: 0, seated: true }), alley);
  assert.deepEqual(radioTone({ cover: 2, seated: true }), stool);
  for (const tone of [alley, canopy, stool]) assert.ok(tone.gain > 0 && tone.gain <= 0.6, "빗소리 아래에 머문다");
});
