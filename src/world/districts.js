import { DISTRICTS, districtAt, wantsDistrict } from "../../shared/street.js";

/** Milliseconds before a district whose model could not be read is asked for again. */
const RETRY_MS = 4000;

/**
 * 구역: keeps each district of the wider map (shared/street.js DISTRICTS) in
 * or out as the guest's own body walks. A district is read when the body
 * comes within `near` of its bounds, put in once its model is ready, and
 * taken out when the body is well away again; its ground is walkable all the
 * while. `world.districts` (world.js) does the putting in and taking out,
 * `loadModel(name)` reads a model once and answers the same one after.
 *
 * Each district is "out", "reading" or "in". `onChange` is told when one has
 * come in or gone out.
 */
export function createDistricts({ world, loadModel, onChange = () => {} }) {
  const entries = DISTRICTS.map((district) => ({ district, state: "out", retryAt: 0 }));
  let disposed = false;

  function read(entry) {
    const { name, model } = entry.district;
    entry.state = "reading";
    loadModel(model)
      .then((loaded) => world.districts.ready(loaded).then(() => loaded))
      .then(
        (loaded) => {
          // The guest walked away while it was on its way: it is read, and goes in when they come back.
          if (disposed || entry.state !== "reading") return;
          world.districts.add(name, loaded);
          entry.state = "in";
          onChange(name, true);
        },
        (error) => {
          console.warn(`${name} 구역을 읽지 못했어요.`, error);
          if (entry.state !== "reading") return;
          entry.state = "out";
          entry.retryAt = performance.now() + RETRY_MS;
        },
      );
  }

  return {
    /** Follows the guest's own body at `pose` { x, z }; null while they have none, which changes nothing. */
    follow(pose, now = performance.now()) {
      if (!pose || disposed || !loadModel) return;
      for (const entry of entries) {
        const wanted = wantsDistrict(entry.district, pose.x, pose.z, entry.state !== "out");
        if (wanted && entry.state === "out" && now >= entry.retryAt) read(entry);
        else if (!wanted && entry.state === "reading") entry.state = "out";
        else if (!wanted && entry.state === "in") {
          world.districts.remove(entry.district.name);
          entry.state = "out";
          onChange(entry.district.name, false);
        }
      }
    },
    /**
     * Whether a body at (x, z) stands on a district's ground that this page
     * does not have in. Such a guest is not drawn: there is nothing there for
     * them to stand on.
     */
    unread(x, z) {
      const district = districtAt(x, z);
      return district !== null && entries.find((entry) => entry.district === district).state !== "in";
    },
    /** Whether the district of that name is in right now: what stands in it is drawn only then. */
    isIn: (name) => entries.some((entry) => entry.district.name === name && entry.state === "in"),
    /** Each district's state by name, for the browser test. */
    describe() {
      return Object.fromEntries(entries.map((entry) => [entry.district.name, entry.state]));
    },
    dispose() {
      disposed = true;
    },
  };
}
