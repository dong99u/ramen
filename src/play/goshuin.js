// 고슈인 (shared/rally.js) in the scene: the stamp stand at every place of the
// table, the key over one the guest has not pressed, and what everyone at the
// cart sees and hears of a press. The guest's own book and the seal landing on
// its page are the page's (src/rally/index.js).
import * as THREE from "three";
import { ALLEY, STANDS, hasSeal, standBox, standById, useSpot } from "../../shared/rally.js";
import { districtAt } from "../../shared/street.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

/** Metres over the ground where a stand's prompt floats and a tap on it lands: the front of its desk, clear of the signboard. */
const KEY_AT = 0.72;
/** Metres from a stand within which its quiet line reads, for a guest whose book already has it. */
const READ_WITHIN = 2.6;
/**
 * How far off a stand is drawn, in metres from the camera. From the ground it stands on (the alley, or its
 * district) its lit signboard shows from `sign` away, a lamp to walk toward, and the whole stand from `whole`.
 * From any other ground the houses stand between, and it is drawn only `across` away: up the passage, at the gate.
 */
const DRAW_WITHIN = { sign: 44, whole: 20, across: 14 };
/** The moment of the press in the bow that makes it, in seconds: the hands come down on the stamp. */
const PRESS = { clip: "bow", at: 0.62, seconds: 1.6 };
/** Seconds the press stays up over the guest's head. */
const SHOUT = 2.8;

const pressLine = (stand) => `${stand.seal.kanji} 도장 쾅!`;
const FULL_SHOUT = "고슈인초 완성! 満願";

/** The stands of a room that takes presses, as spots of the play round. A room from before the rally has none. */
function spots(view) {
  if (view.kinds && !view.kinds.includes("goshuin")) return [];
  return STANDS.map((stand, pick) => {
    const spot = useSpot(stand);
    return {
      pick,
      at: [stand.at[0], KEY_AT, stand.at[2]],
      reach: 0.55,
      stand: spot,
      status: `${stand.seal.name} 스탬프대예요.`,
      detail: "고슈인초에 붉은 도장을 받아 가세요.",
      off: allowed("goshuin", view, null, { pick }),
    };
  });
}

/** A lit surface: the puddles are for those, so the wet ground's mirror always draws them. */
const isLit = (mesh) => ([mesh.material].flat()[0]?.name ?? "").startsWith("M_paper_lantern");

/** One copy of the model's stand, at a place of the table. The copies share their geometry and materials. */
function copyOf(template, stand) {
  const copy = template.clone();
  copy.name = `stamp_stand:${stand.id}`;
  copy.position.set(stand.at[0], 0, stand.at[2]);
  copy.rotation.y = stand.facing;
  copy.traverse((node) => {
    if (!node.isMesh) return;
    // It takes the alley's shadows and throws none: a draw call a shadow light for a thing this small is not worth it.
    node.receiveShadow = true;
    node.castShadow = false;
  });
  copy.updateMatrixWorld(true);
  return copy;
}

function mount(ctx) {
  const root = new THREE.Group();
  root.name = "stamp_stands";
  ctx.scene.add(root);
  /** By stand id: the drawn copy (once the model is read), and the quiet line of a stand already pressed. */
  const drawn = new Map();
  const lines = new Map();
  let disposed = false;
  /** The meshes of the stands that the lighter mirror leaves out (world.js `mirrorSkipLow`). */
  const lean = [];
  // The collider is the table's, not the model's: a stand is solid whether or not its model has come.
  const boxes = ctx.world.physics.addBoxes(
    STANDS.map((stand) => {
      const box = standBox(stand);
      return {
        name: `col_stamp_stand_${stand.id}`,
        cx: stand.at[0],
        cz: stand.at[2],
        ax: [1, 0],
        az: [0, 1],
        hx: (box.maxX - box.minX) / 2,
        hz: (box.maxZ - box.minZ) / 2,
        minY: box.minY,
        maxY: box.maxY,
      };
    }),
  );
  for (const stand of STANDS) {
    const anchor = new THREE.Object3D();
    anchor.position.set(stand.at[0], 1.66, stand.at[2]);
    root.add(anchor);
    lines.set(stand.id, { anchor, caption: null, shown: false });
  }
  ctx
    .loadModel?.("rally")
    .then((model) => {
      if (disposed) return;
      const template = model.scene.getObjectByName("stamp_stand");
      if (!template) throw new Error('rally.glb에 "stamp_stand"가 없습니다.');
      // Only what is drawn is dressed: the file's col_ box is the table's (shared/rally.js), checked by check:assets.
      const unknown = ctx.materials.upgrade(template) ?? [];
      if (unknown.length) console.warn("계약에 없는 재질 이름:", unknown.join(", "));
      for (const stand of STANDS) {
        const copy = copyOf(template, stand);
        copy.visible = false;
        root.add(copy);
        // In the lighter mirror of the wet ground only the lit signboard of a stand is drawn, as for the alley's small things.
        const plain = [];
        copy.traverse((node) => node.isMesh && !isLit(node) && plain.push(node));
        drawn.set(stand.id, { copy, plain });
        lean.push(...plain);
        ctx.world.mirrorSkipLow.push(...plain);
      }
    })
    .catch((error) => console.warn("스탬프대 모델을 읽지 못했어요.", error));

  const at = new THREE.Vector3();
  return {
    update({ guests, bodies, camera }) {
      const me = ctx.me();
      const seals = guests.find((guest) => guest.id === me)?.seals ?? 0;
      const body = bodies.find((item) => item.id === me) ?? null;
      /** The ground the camera is over: the alley's own, or a district's. */
      const ground = districtAt(camera.position.x, camera.position.z)?.name ?? ALLEY;
      for (const [n, stand] of STANDS.entries()) {
        const here = stand.district === ALLEY || (ctx.districtIn?.(stand.district) ?? true);
        const made = drawn.get(stand.id);
        if (made) {
          const away = at.set(stand.at[0], 1, stand.at[2]).distanceTo(camera.position);
          made.copy.visible = here && away < (stand.district === ground ? DRAW_WITHIN.sign : DRAW_WITHIN.across);
          const whole = away < DRAW_WITHIN.whole;
          if (made.copy.visible && made.whole !== whole) {
            made.whole = whole;
            for (const mesh of made.plain) mesh.visible = whole;
          }
        }
        // A stand already in the book says so quietly, to the guest who walks up to it.
        const line = lines.get(stand.id);
        const read = here && hasSeal(seals, n) && body !== null && Math.hypot(body.x - stand.at[0], body.z - stand.at[2]) < READ_WITHIN;
        if (read && !line.caption) line.caption = ctx.labels.caption(line.anchor, `${stand.seal.kanji} 도장 받음`);
        if (line.caption && read !== line.shown) {
          line.shown = read;
          line.caption.setVisible(read);
        }
      }
    },
    /** The stands as this page has them, for the browser test: which are drawn, and which say they are in the book. */
    describe: () => ({
      drawn: STANDS.filter((stand) => drawn.get(stand.id)?.copy.visible).map((stand) => stand.id),
      whole: STANDS.filter((stand) => drawn.get(stand.id)?.copy.visible && drawn.get(stand.id).whole).map((stand) => stand.id),
      read: STANDS.filter((stand) => lines.get(stand.id).shown).map((stand) => stand.id),
      solid: boxes.length,
    }),
    dispose() {
      disposed = true;
      ctx.world.physics.removeBoxes(boxes);
      for (const line of lines.values()) line.caption?.dispose();
      const skip = ctx.world.mirrorSkipLow;
      for (const node of lean) if (skip.includes(node)) skip.splice(skip.indexOf(node), 1);
      ctx.scene.remove(root);
    },
  };
}

/**
 * 도장 찍기: at a stand the guest's book does not have yet. The guest leans
 * over the desk and brings the stamp down; everyone who sees them reads which
 * seal over their head, and nothing is written across the room for one seal.
 * The press that fills a book is told to the whole room, once.
 */
export default {
  kind: "goshuin",
  label: "도장 찍기",
  icon: "stamp",
  offer: "place",
  clips: { guest: [PRESS.clip] },
  available: (view, target, pick) => allowed("goshuin", view, null, { pick }),
  spots,
  mount,
  line(event, { myId, names }) {
    const name = standById[event.stand]?.seal.name ?? "스탬프대";
    const what = event.full ? `${name} 도장으로 고슈인초를 다 채웠어요` : `${name} 도장을 찍었어요`;
    return event.id === myId ? `${what}.` : `${named(names, event.id)}이 ${what}.`;
  },
  stage(ctx, event) {
    const stand = standById[event.stand];
    if (!stand) return;
    const spot = useSpot(stand);
    ctx.face(event.id, spot.yaw, PRESS.seconds);
    ctx.perform(event.id, PRESS.clip);
    ctx.mark(PRESS.at, "press", () => ctx.soundAt("bowlDown", [stand.at[0], 0.84, stand.at[2]], { by: event.id, volume: 0.55, rate: 0.7 }));
    // Over the head, for the guests who see it: a seal pressed out of sight is nobody else's news.
    ctx.shout(event.id, event.full ? FULL_SHOUT : pressLine(stand), SHOUT, "guest", { aside: false });
    if (event.full && event.id !== ctx.me) ctx.toast(`${ctx.nameOf(event.id)} 님이 고슈인초를 다 채웠어요! 満願`);
  },
};
