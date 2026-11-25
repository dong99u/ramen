// 고슈인 스탬프 랠리 (御朱印 / スタンプラリー): the stamp stands around the map and
// the book a guest fills at them. One table. The book's pages, the keys over
// the stands, the room's judgement, the drawn stands and the tests all read
// it, so a new district adds its stands by adding rows here.
import contract from "./contract.json" with { type: "json" };

const { world } = contract;

/** The ground every stand of the alley's own model stands on: no district, always drawn. */
export const ALLEY = "alley";

export const RALLY = Object.freeze({
  /** Metres from a stand's middle to where a guest stands to press, in front of it. */
  front: 0.62,
  /** Metres from that spot within which the room takes a press. */
  reach: 0.9,
  /** The stand's walk collider: `width` across its front, `depth` front to back, `height` up from the ground. Taller than a guest can jump onto. */
  box: Object.freeze({ width: 0.56, depth: 0.42, height: 0.98 }),
  /** How long before the same guest may press again. */
  restMs: 1500,
  /** A book has at most this many pages: a guest's seals are kept as one whole number, a bit a stand. */
  most: 48,
});

const row = (id, district, [x, z], facing, kanji, ja, name) =>
  Object.freeze({ id, district, at: Object.freeze([x, 0, z]), facing, seal: Object.freeze({ kanji, ja, name }) });

const NORTH = 0;
const EAST = Math.PI / 2;
const SOUTH = Math.PI;
const WEST = -Math.PI / 2;

/**
 * The stands: { id, district, at, facing, seal }.
 *   id        what a book remembers a seal by. Never reused for another place.
 *   district  "alley", or the name of the entry of world.districts whose model
 *             the stand appears with
 *   at        [x, 0, z], the middle of the stand on the ground
 *   facing    the yaw its front faces (0 is +Z, positive turns toward +X): the
 *             guest stands `RALLY.front` metres that way and looks back at it
 *   seal      what the stamp shows: `kanji` cut in the red seal, `ja` the name
 *             brushed over it, `name` the place in Korean
 * A stand is added at the end: a guest's seals are told to the room by id, but
 * a page of the book keeps its place.
 */
export const STANDS = Object.freeze([
  row("cart", ALLEY, [2.9, 0.35], EAST, "麺", "ばんび屋台", "라멘 포장마차"),
  row("cat", ALLEY, [-3.8, 0.55], NORTH, "猫", "路地の猫", "고양이 골목"),
  row("festival", ALLEY, [-2.33, 18.3], EAST, "祭", "路地祭り", "축제 골목"),
  row("lane", ALLEY, [-1.5, 29.12], SOUTH, "路", "裏路地", "골목 끝"),
  row("park", "park", [11.6, 36.1], NORTH, "公園", "ばんび", "어린이공원"),
  row("clock", "park", [3.85, 40.4], SOUTH, "時", "時計塔", "시계탑"),
  row("elephant", "park", [18.55, 49.9], WEST, "象", "ぞうさん", "코끼리"),
  row("wisteria", "park", [13.9, 59.3], SOUTH, "藤", "藤棚", "등나무 시렁"),
  row("swings", "park", [-2.6, 49.9], EAST, "遊", "ぶらんこ", "그네"),
]);

export const standById = Object.freeze(Object.fromEntries(STANDS.map((stand) => [stand.id, stand])));
/** A stand's number in the table: the `pick` of a press, and its bit in a guest's seals. -1 for no stand. */
export const standIndex = (id) => STANDS.findIndex((stand) => stand.id === id);

const wrap = (yaw) => Math.atan2(Math.sin(yaw), Math.cos(yaw));
const milli = (value) => Math.round(value * 1000) / 1000;

/** Where a guest stands to press at a stand, facing it: { x, z, yaw }. */
export function useSpot(stand) {
  return {
    x: milli(stand.at[0] + Math.sin(stand.facing) * RALLY.front),
    z: milli(stand.at[2] + Math.cos(stand.facing) * RALLY.front),
    yaw: wrap(stand.facing + Math.PI),
  };
}

/** A stand's walk collider as an upright box of the world: { minX, maxX, minZ, maxZ, minY, maxY }. Stands face along an axis. */
export function standBox(stand) {
  const along = Math.abs(Math.sin(stand.facing)) > 0.5;
  const halfX = (along ? RALLY.box.depth : RALLY.box.width) / 2;
  const halfZ = (along ? RALLY.box.width : RALLY.box.depth) / 2;
  const [x, , z] = stand.at;
  return { minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ, minY: 0, maxY: RALLY.box.height };
}

/** The districts stands are drawn with, as the table names them: "alley" and the names of world.districts. */
export const standDistricts = Object.freeze([ALLEY, ...world.districts.map((district) => district.name)]);

// A guest's seals, as the room keeps them and a snapshot lists them: one whole
// number, bit n for stand n of the table. Plain arithmetic, so a table past
// 31 stands still counts.
const bit = (n) => 2 ** n;
export const hasSeal = (seals, n) => Math.floor((seals ?? 0) / bit(n)) % 2 === 1;
export const withSeal = (seals, n) => (hasSeal(seals, n) ? seals : (seals ?? 0) + bit(n));
export const sealCount = (seals) => STANDS.reduce((sum, stand, n) => sum + (hasSeal(seals, n) ? 1 : 0), 0);
/** The seals a page says its book already has, by stand id: what the room does not know is left out. */
export const sealsOf = (ids) =>
  (Array.isArray(ids) ? ids : []).reduce((seals, id) => (standIndex(id) < 0 ? seals : withSeal(seals, standIndex(id))), 0);
/** The ids of the stands in `seals`, in the table's order. */
export const sealIds = (seals) => STANDS.filter((stand, n) => hasSeal(seals, n)).map((stand) => stand.id);

/** How many seals fill the book: every stand, unless the room's rules say fewer (a test's short rally). */
export const fullAt = (rules) => {
  const asked = rules?.goshuinFull;
  return Number.isInteger(asked) && asked > 0 ? Math.min(asked, STANDS.length) : STANDS.length;
};

/** The ids a hello may carry in `seals`: strings, at most a book's worth. Null for anything else. */
export function readSeals(value) {
  if (!Array.isArray(value) || value.length > RALLY.most * 2) return null;
  if (!value.every((id) => typeof id === "string" && id.length <= 24)) return null;
  return [...new Set(value.filter((id) => standIndex(id) >= 0))];
}

export const goshuinKinds = {
  /**
   * 도장 찍기: at a stand, on one's feet, once a stand. `pick` is the stand's
   * number. The room keeps which stands the guest has pressed (`seals`, which
   * a snapshot lists, so a page offers no key at a stand already pressed) and
   * everyone at the cart hears the press with the stand's id. The press that
   * brings the book to `fullAt` seals says `full`, once, and the guest wears
   * the mark of a full book from then on (`look.seal`, as the ★ is worn).
   */
  goshuin: {
    who: "standing",
    target: { place: "goshuin", metres: RALLY.reach },
    picks: STANDS.length,
    cooldownMs: RALLY.restMs,
    perMinute: 12,
    state: { guest: { seals: 0 } },
    needs: ({ actor, pick }) =>
      actor.bench != null ? { reason: "pose", of: "me", need: "standing" } : hasSeal(actor.seals, pick) ? "stamped" : null,
    apply(room, actor, target, { pick }) {
      const before = sealCount(actor.seals);
      actor.seals = withSeal(actor.seals, pick);
      const full = before < fullAt(room.rules) && before + 1 >= fullAt(room.rules);
      if (full && !actor.look.seal) actor.look = { ...actor.look, seal: true };
      return { stand: STANDS[pick].id, ...(full ? { full: true } : null) };
    },
  },
};
