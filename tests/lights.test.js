import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { TIERS } from "../src/engine/quality.js";
import { createLightRig } from "../src/world/lights.js";

const lamp = (name, x, z, intensity = 3) => ({
  name,
  position: new THREE.Vector3(x, 3, z),
  color: new THREE.Color(1, 0.8, 0.6),
  intensity,
  range: 8,
  flicker: 0,
  shadow: false,
  channel: 0,
});
/** Runs the rig for `seconds` with the guest standing at (x, z). */
function stand(rig, x, z, seconds = 3) {
  const focus = new THREE.Vector3(x, 0, z);
  for (let t = 0; t < seconds; t += 1 / 30) rig.update(1 / 30, t, focus);
}
const lit = (scene) => {
  const lights = [];
  scene.traverse((node) => node.isPointLight && node.intensity > 0 && lights.push(node));
  return lights.length;
};
const count = (scene) => {
  let n = 0;
  scene.traverse((node) => (n += node.isLight ? 1 : 0));
  return n;
};

test("구역의 등은 골목의 등과 같은 자리를 나눠 쓰고, 구역이 나가면 곧 꺼진다", () => {
  for (const tier of ["low", "medium", "high"]) {
    const scene = new THREE.Scene();
    // A lamp every 2 m up the alley, as many as the alley has.
    const alley = Array.from({ length: 30 }, (_, n) => lamp("light_alley_" + n, n % 2 ? 2 : -2, n * 0.9));
    const rig = createLightRig({ scene, anchors: alley, settings: TIERS[tier] });
    const budget = TIERS[tier].lights;
    const made = count(scene);
    stand(rig, 0, 22);
    assert.equal(rig.active.length, budget, `${tier}: 골목에서는 가까운 등 ${budget}개가 켜진다`);

    const park = [lamp("light_park_gate", 11, 38, 4), lamp("light_park_west", 1, 50, 4), lamp("light_park_east", 17, 50, 4), lamp("light_park_north", 9, 58, 4)];
    rig.add(park);
    assert.equal(count(scene), made, `${tier}: 등을 더 만들지 않는다`);
    assert.equal(rig.descriptors.length, alley.length + park.length + 2, "비와 김을 비추는 등 목록에 구역의 등이 든다");
    stand(rig, 0, 22);
    assert.ok(!rig.active.some((name) => name.startsWith("light_park_")), `${tier}: 멀리 있는 공원의 등은 골목의 등을 밀어내지 않는다`);

    // On the field every one of the park's lamps that the tier affords is lit, though the alley's are still held.
    stand(rig, 9, 50);
    const there = rig.active.filter((name) => name.startsWith("light_park_"));
    assert.equal(there.length, Math.min(budget, park.length), `${tier}: 공원 한가운데서는 공원의 등이 켜진다 (${rig.active})`);
    assert.ok(rig.active.length <= budget && lit(scene) <= budget + 1, `${tier}: 켜진 등은 등급의 몫을 넘지 않는다`);

    rig.remove(park);
    assert.ok(!rig.active.some((name) => name.startsWith("light_park_")), `${tier}: 구역이 나가면 그 등은 곧 자리를 내놓는다`);
    assert.equal(rig.descriptors.length, alley.length + 2);
    assert.equal(count(scene), made);
    stand(rig, 0, 22);
    assert.equal(rig.active.length, budget, `${tier}: 골목으로 돌아오면 골목의 등이 다시 켜진다`);
    assert.ok(rig.active.every((name) => name.startsWith("light_alley_")));
    rig.dispose();
  }
});
