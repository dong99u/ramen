import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

/**
 * The small things of the play round (public/models/props.glb: the can, the
 * snowball and the snowman, the signs, the stars, the cat). The file is not
 * read while the loading bar is up. The first `take` reads it, once, and every
 * later one copies from the same read.
 *
 * `load()` resolves to the model { scene, animations }; `materials.upgrade`
 * dresses it by the contract's material names.
 *
 *   const star = await props.take("fx_star");   // an Object3D of its own, at the origin, front on +Z
 *   socket.add(star);
 *   const { object, animations } = await props.take("cat", { clips: true });
 *
 * A copy shares its geometry and materials with the file, so it is removed
 * from its parent when it is done with, never disposed. A staging that only
 * needs a prop for a moment can `props.warm()` when the guest comes near, so
 * the first one does not arrive late.
 */
export function createProps({ load, materials }) {
  let reading = null;
  let model = null;

  function read() {
    reading ??= load()
      .then((loaded) => {
        const unknown = materials.upgrade(loaded.scene);
        if (unknown.length) console.warn("계약에 없는 재질 이름:", unknown.join(", "));
        model = loaded;
        return loaded;
      })
      .catch((error) => {
        // A read that failed is tried again by the next take.
        reading = null;
        throw error;
      });
    return reading;
  }

  return {
    /** A copy of the prop node `name`. With `clips`, { object, animations } for a prop that moves (the cat). */
    async take(name, { clips = false } = {}) {
      const { scene, animations } = await read();
      const node = scene.getObjectByName(name);
      if (!node) throw new Error(`props.glb에 "${name}"이(가) 없습니다.`);
      const object = cloneSkinned(node);
      return clips ? { object, animations } : object;
    },
    /** Starts the read without waiting for it. */
    warm() {
      read().catch(() => {});
    },
    get loaded() {
      return model !== null;
    },
  };
}
