import { test } from "node:test";
import assert from "node:assert/strict";
import { startTier } from "../src/engine/quality.js";

const desktop = { cores: 8, memory: 8, phone: false };

test("phones start on low, however strong", () => {
  assert.equal(startTier({ ...desktop, phone: true, gpu: "Adreno (TM) 840" }), "low");
  assert.equal(startTier({ ...desktop, phone: true, gpu: "Apple GPU" }), "low");
});

test("Intel graphics start on low", () => {
  const arc = "ANGLE (Intel, Intel(R) Arc(TM) Graphics (0x00007D55) Direct3D11 vs_5_0 ps_5_0, D3D11)";
  assert.equal(startTier({ ...desktop, gpu: arc }), "low");
  assert.equal(startTier({ ...desktop, gpu: "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)" }), "low");
});

test("software renderers start on low", () => {
  assert.equal(startTier({ ...desktop, gpu: "Google SwiftShader" }), "low");
});

test("other computers keep the old guess", () => {
  const m4 = "ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)";
  assert.equal(startTier({ ...desktop, gpu: m4 }), "high");
  assert.equal(startTier({ ...desktop, gpu: "NVIDIA GeForce RTX 4070" }), "high");
  assert.equal(startTier({ ...desktop, cores: 4, gpu: "AMD Radeon" }), "medium");
});
