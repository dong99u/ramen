// 축제 자리: the things of the festival a guest walks up to and opens on the
// page (a board, the shrine). One row each; a new place is one more row here.
// A place floats its prompt ("[E] 맛집 후기") over its thing when the guest
// walks up to it and turns to it, like the vending machine, and opens when its
// thing is tapped (play/index.js `places`, play/focus.js, game.js `usePlace`).
import contract from "../../shared/contract.json" with { type: "json" };

const F = contract.world.festival;

/** Metres from a place's spot within which it is used where the guest stands; from farther, E walks there first. */
export const USE_REACH = 1;

const standAt = ({ at, yaw }) => Object.freeze({ x: at[0], z: at[2], yaw });
const middle = (points) => points[0].map((_, axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);

/**
 * { id, label, icon, stand, at, reach, status, detail, open }
 *   stand   where the guest stands to use it ({ x, z, yaw }, from world.festival)
 *   at      the point of the thing a tap lands on, [x, y, z], and `reach` the
 *           metres from the tap's line that still count
 *   status, detail  what the help box reads while the place is in focus
 *   open(festival)  what it opens (festival/index.js)
 */
export const PLACES = Object.freeze([
  {
    id: "review",
    label: "맛집 후기",
    icon: "note",
    stand: standAt(F.reviewBoard.use),
    at: F.reviewBoard.rect.centre,
    reach: Math.max(F.reviewBoard.rect.width, F.reviewBoard.rect.height) / 2,
    status: "맛집 후기 판이에요.",
    detail: "다녀간 손님들이 남긴 후기를 읽어 보세요.",
    open: (festival) => festival.open("review"),
  },
  {
    id: "ema",
    label: "소원 걸기",
    icon: "wish",
    stand: standAt(F.ema.use),
    at: middle([...F.ema.hooks, ...F.ema.hung]).map((value, axis) => (axis === 1 ? value - F.ema.plaque.drop : value)),
    reach: 0.5,
    status: "소원을 거는 에마 걸이예요.",
    detail: "소원을 적어 걸어 두면 다음 손님도 읽어요.",
    open: (festival) => festival.open("ema"),
  },
  {
    id: "omikuji",
    label: "오미쿠지 뽑기",
    icon: "omikuji",
    stand: standAt(F.shrine.pray),
    at: F.shrine.omikuji,
    reach: 0.25,
    status: "작은 신사의 오미쿠지예요.",
    detail: "오늘의 운세를 뽑아 보세요. 하루에 한 장이에요.",
    open: (festival) => festival.open("omikuji"),
  },
  {
    id: "goldfish",
    label: "금붕어 뜨기",
    icon: "fish",
    stand: standAt(F.goldfish.use),
    at: [(F.goldfish.tub.minX + F.goldfish.tub.maxX) / 2, F.goldfish.tub.y, (F.goldfish.tub.minZ + F.goldfish.tub.maxZ) / 2],
    reach: (F.goldfish.tub.maxZ - F.goldfish.tub.minZ) / 2,
    status: "금붕어 뜨기 수조예요.",
    detail: "포이로 금붕어를 떠 보세요. 소속을 고르면 반 순위에 올라가요.",
    open: (festival) => festival.open("goldfish"),
  },
  {
    id: "shooting",
    label: "사격",
    icon: "target",
    stand: standAt(F.shooting.use),
    at: [F.shooting.shelves[0].minX, F.shooting.shelves[1].y, (F.shooting.walk.minZ + F.shooting.walk.maxZ) / 2],
    reach: (F.shooting.shelves[1].maxZ - F.shooting.shelves[1].minZ) / 2,
    status: "코르크 총 사격 판이에요.",
    detail: "경품을 떨어뜨리면 코르크가 돌아와요. 여섯 발을 놓치거나 45초가 지나면 끝나요. 소속을 고르면 반 순위에 올라가요.",
    open: (festival) => festival.open("shooting"),
  },
]);

export const placeById = Object.freeze(Object.fromEntries(PLACES.map((place) => [place.id, place])));

/** Why the guest cannot open `place` right now ({ reason }), or null: on their feet, at its spot. */
export function placeOff(view, place) {
  if (!view.me) return { reason: "connecting" };
  if (view.me.stool !== null && view.me.stool !== undefined) return { reason: "pose", need: "standing" };
  const away = Math.hypot(view.me.x - place.stand.x, view.me.z - place.stand.z);
  return away > USE_REACH ? { reason: "far" } : null;
}

/** The bar action that opens a place: "fest:review". */
export const festAct = (id) => `fest:${id}`;
/** The place a bar action made by `festAct` opens, or null. */
export const readFestAct = (id) => {
  const [lead, place] = String(id).split(":");
  return lead === "fest" && Object.hasOwn(placeById, place) ? place : null;
};
