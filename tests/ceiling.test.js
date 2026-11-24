import test from "node:test";
import assert from "node:assert/strict";
import { SHOOTERS, shootRound, summary } from "../scripts/skill-ceiling.mjs";

// A few of the rounds scripts/skill-ceiling.mjs measures (it prints the full table): the
// ceiling is a matter of skill, and an ordinary round scores about what it did.
const runs = 24;
const scores = (play, policy, extra = {}) => summary(Array.from({ length: runs }, (_, seed) => play(seed + 1, { ...policy, ...extra }).score));

test("사격의 천장: 오늘처럼 쏘면 오늘만큼, 빠르고 정확하면 예전 최고 31점을 훌쩍 넘고, 맨 위는 시간이 막는다", () => {
  const typical = scores(shootRound, SHOOTERS.typical);
  assert.ok(typical.median >= 15 && typical.median <= 35, `보통 판 ${typical.median}점`);
  const skilled = scores(shootRound, SHOOTERS.skilled);
  assert.ok(skilled.median > 41 * 2, `잘 쏘는 판 ${skilled.median}점`);
  const best = scores(shootRound, SHOOTERS.best);
  assert.ok(best.max <= 41 * 4, `45초에 선반을 네 번 넘게 비우지는 못한다 (${best.max}점)`);
});
