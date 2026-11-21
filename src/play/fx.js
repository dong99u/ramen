import * as THREE from "three";

const from = new THREE.Vector3();

/**
 * The small things of props.glb that a kind shows for a moment: a star off a
 * rapped head, a sweat drop, a heart. Each is a copy placed every frame from a
 * point that moves with somebody.
 *
 *   fx.show("fx_star", { anchor, seconds, motion });
 *
 * `anchor(out)` answers the world point it is placed from, or null when that
 * somebody is gone, which ends it. `motion(age, k)` answers where it is from
 * there after `age` seconds (`k` is 0..1 of its `seconds`): { x, y, z } metres
 * in world axes, `spin` radians about the upright and `scale` of its modelled
 * size. The first prop of a visit is drawn when the file has arrived; its
 * seconds count from then.
 */
export function createFx({ scene, props }) {
  const live = new Set();

  function end(item) {
    item.over = true;
    item.object?.removeFromParent();
    live.delete(item);
  }

  return {
    show(name, { anchor, seconds, motion }) {
      const item = { name, object: null, age: 0, seconds, anchor, motion, over: false };
      live.add(item);
      props
        .take(name)
        .then((object) => {
          if (item.over) return;
          object.traverse((node) => {
            if (!node.isMesh) return;
            node.castShadow = false;
            node.frustumCulled = false;
          });
          object.visible = false;
          scene.add(object);
          item.object = object;
        })
        .catch(() => end(item));
      return item;
    },
    update(dt) {
      for (const item of live) {
        if (!item.object) continue;
        item.age += dt;
        const k = item.age / item.seconds;
        const at = k < 1 ? item.anchor(from) : null;
        if (!at) {
          end(item);
          continue;
        }
        const { x = 0, y = 0, z = 0, spin = 0, scale = 1 } = item.motion(item.age, k);
        item.object.position.set(at.x + x, at.y + y, at.z + z);
        item.object.rotation.set(0, spin, 0);
        item.object.scale.setScalar(Math.max(1e-4, scale));
        item.object.visible = scale > 0.01;
      }
    },
    /** The names of the props that are up now, for the browser test. */
    get shown() {
      return [...live].filter((item) => item.object).map((item) => item.name);
    },
    /** Takes down everything that is up. */
    clear() {
      for (const item of [...live]) end(item);
    },
    dispose() {
      for (const item of [...live]) end(item);
    },
  };
}
