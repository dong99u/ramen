// 금붕어 뜨기의 반 순위 판: a small standing board at the near end of the
// booth, facing the guests who walk in from the spawn (rank-sign.js).
import contract from "../../shared/contract.json" with { type: "json" };
import { FISH } from "../../shared/goldfish.js";
import { createRankSign } from "./rank-sign.js";

const { tub } = contract.world.festival.goldfish;

/**
 * Where the board stands: against the booth's near end, between the wall and
 * the nobori, inside the booth's collider so nobody walks through it, its
 * face to +Z, below the nobori's cloth. `y` is the middle of the face; two
 * legs hold it up.
 */
export const SIGN = Object.freeze({
  x: tub.minX + 0.15,
  y: 0.84,
  z: tub.maxZ + 0.25,
  width: 0.6,
  height: 0.4,
});

export function createSign({ scene }) {
  return createRankSign({
    scene,
    name: "goldfish_sign",
    at: { x: SIGN.x, y: SIGN.y, z: SIGN.z, yaw: 0, floor: 0 },
    size: [SIGN.width, SIGN.height],
    title: "오늘 밤 금붕어 반 순위",
    empty: `금붕어 ${FISH.red.points}점 · 데메킨 ${FISH.black.points}점 · 황금 ${FISH.gold.points}점`,
  });
}
