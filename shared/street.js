import contract from "./contract.json" with { type: "json" };

const { world } = contract;

/**
 * The places of the wider map that a page reads only when its guest comes
 * near (shared/contract.json world.districts): { name, model, bounds, walk,
 * near }.
 */
export const DISTRICTS = Object.freeze(world.districts);

/**
 * The walkable outline, the one both sides hold a guest to: the pocket, the
 * alley run (which runs on into the pocket, so the two overlap at the mouth),
 * the bay of the 사격 stall off the run's right side (whose floor reaches
 * into the run), the side lane past the run's far end, and the `walk` of
 * every district. A district's ground is walkable whether its model is in or
 * out. The page holds its guest and its loose things to it
 * (src/world/colliders.js), and the room holds every pose and every loose
 * thing it is told of to it (shared/room-core.js, shared/loose.js).
 */
export const STREET = Object.freeze([
  world.pocket,
  { ...world.alleyRun, minZ: world.pocket.minZ },
  world.festival.shooting.walk,
  ...world.sideLane.walk,
  ...DISTRICTS.flatMap((district) => district.walk),
]);

/** Whether (x, z) is on that outline at all. */
export const onStreet = (x, z) =>
  STREET.some((rect) => x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ);

/** Metres past `near` a district that is in stays in, so a guest at the edge does not read it and drop it by turns. */
export const DISTRICT_KEEP = 6;

/** How far (x, z) is from a district's bounds, in metres: 0 on them. */
export function districtGap(district, x, z) {
  const { minX, maxX, minZ, maxZ } = district.bounds;
  return Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ));
}

/**
 * Whether a page whose guest stands at (x, z) has a district in: it comes in
 * within `near` of its bounds and, once `held`, stays until the guest is
 * `DISTRICT_KEEP` further off than that.
 */
export const wantsDistrict = (district, x, z, held) =>
  districtGap(district, x, z) <= district.near + (held ? DISTRICT_KEEP : 0);

/**
 * Where on the map (x, z) is, for what the page tells a guest about the way
 * to the cart: a district's name on its ground, "lane" past the alley run's
 * far end (the side lane and the passage, from where the cart is out of
 * sight), null in the alley and the cart's yard.
 */
export const placeAt = (x, z) =>
  districtAt(x, z)?.name ?? (z > world.alleyRun.maxZ ? "lane" : null);

/** The district whose ground (x, z) is on, or null on the alley's own. */
export const districtAt = (x, z) =>
  DISTRICTS.find((district) =>
    district.walk.some((rect) => x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ),
  ) ?? null;
