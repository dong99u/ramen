import contract from "./contract.json" with { type: "json" };

const { world } = contract;

/**
 * The walkable outline of the alley: the pocket, the alley run (which runs on
 * into the pocket, so the two overlap at the mouth) and the bay of the 사격
 * stall off the run's right side (whose floor reaches into the run). The page
 * holds its guest and its loose things to it (src/world/colliders.js), and the
 * room refuses a loose thing that is said to be outside it (shared/loose.js).
 */
export const STREET = Object.freeze([
  world.pocket,
  { ...world.alleyRun, minZ: world.pocket.minZ },
  world.festival.shooting.walk,
]);

/** Whether (x, z) is on that outline at all. */
export const onStreet = (x, z) =>
  STREET.some((rect) => x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ);
