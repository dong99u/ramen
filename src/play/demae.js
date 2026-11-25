// 데마에 (shared/demae.js) in the scene: the okamochi that waits at the cart,
// the one in the hand of every guest who carries a delivery, the 出前 lantern
// and its beam at the address of this page's own guest, the keys over the
// cart's flank and the door, and what everyone sees and hears. The guest's
// own bowl, its meter and the result card are the page's (src/demae/index.js).
import * as THREE from "three";
import { ADDRESSES, ALLEY, DEMAE, addressById } from "../../shared/demae.js";
import { districtAt } from "../../shared/street.js";
import { toward } from "../demae/card.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

/** The looping arm poses that carry the box by its handle: the can's, the fist closed at the chest. */
const CARRY = { standing: "hold_can", seated: "hold_can_seated" };
/** Metres from the handle down to the box's foot (public/models/demae.glb `okamochi`). */
const HANGS = 0.385;
/** Radians the box swings from the fist as its guest walks and runs, and how fast. */
const SWING = { walk: 0.05, run: 0.13, rate: 7.5 };
/** The beam over the address: metres tall, so it shows over the roofs between, and how wide at its foot and its top. */
const BEAM = { height: 34, foot: 0.2, top: 1.3, colour: 0xffa23c, opacity: 0.46 };
/** The ring of light on the ground at the door: its radius, and how far it swells and fades each second and a half. */
const RING = { radius: 0.55, width: 0.07, swell: 0.5, seconds: 1.5 };
/** Metres from the camera within which the lantern itself is drawn, on its own ground and across a district's edge. */
const DRAW_WITHIN = { own: 60, across: 18 };
/** Metres from the cart's flank within which the waiting okamochi says what it is. */
const READ_WITHIN = 7;
/** Seconds a line stays over a head. */
const SHOUT = 3;

/** Which way a district is, for a guest who carries to a door of it from somewhere else. */
const WAY = { park: "공원은 골목 끝 「← 児童公園」 간판에서 꺾어 들어가요.", [ALLEY]: "골목은 공원 문을 나가 샛길을 따라가면 나와요." };

const { pickup } = DEMAE;
const stand = { x: pickup.at[0], z: pickup.at[2], yaw: pickup.yaw };
const carries = (guest) => guest?.hold === "okamochi";

/** The cart's flank, for a guest who may take a delivery there. A room from before the delivery has no such place. */
function pickupSpots(view) {
  if (view.kinds && !view.kinds.includes("demae")) return [];
  if (view.me?.demae != null) return [];
  return [
    {
      at: [pickup.rack[0], 0.86, pickup.rack[2]],
      reach: 0.5,
      stand,
      status: "배달 나가는 오카모치예요.",
      detail: "라멘 한 그릇을 골목이나 공원의 주소까지 들고 가요. 국물을 흘리지 않을수록, 빠를수록 점수가 높아요.",
      off: allowed("demae", view),
    },
  ];
}

/** Why this guest cannot hand the bowl over where they stand ({ reason }), or null: at the door they carry to. */
function handOff(view) {
  const to = view.me?.demae;
  if (to == null || !ADDRESSES[to]) return { reason: "noRound" };
  const [x, , z] = ADDRESSES[to].at;
  return Math.hypot(view.me.x - x, view.me.z - z) > DEMAE.reach * 0.8 ? { reason: "far" } : null;
}

/** The door this guest carries to, as the one spot of the play round where the bowl is handed over. */
function doorSpots(view) {
  const to = view.me?.demae;
  if (to == null || !ADDRESSES[to]) return [];
  const address = ADDRESSES[to];
  return [
    {
      at: [address.at[0], 1.15, address.at[2]],
      reach: 0.7,
      stand: { x: address.at[0], z: address.at[2], yaw: address.facing },
      status: address.name + "에 다 왔어요.",
      detail: "그릇을 건네면 배달 끝이에요.",
      off: handOff(view),
    },
  ];
}

function mount(ctx) {
  const root = new THREE.Group();
  root.name = "demae";
  ctx.scene.add(root);
  let disposed = false;
  /** The model's two things, once read. */
  let box = null;
  let lantern = null;
  /** By guest id: the box in their hand, { object, phase }. */
  const held = new Map();
  /** The box that waits at the cart, its quiet line, and its collider (solid whether or not the model has come). */
  let rack = null;
  const rackAnchor = new THREE.Object3D();
  rackAnchor.position.set(pickup.rack[0], 1.02, pickup.rack[2]);
  root.add(rackAnchor);
  let rackLine = null;
  let rackRead = false;
  const { minX, maxX, minZ, maxZ, minY, maxY } = pickup.box;
  const boxes = ctx.world.physics.addBoxes([
    { name: "col_demae_rack", cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, ax: [1, 0], az: [0, 1], hx: (maxX - minX) / 2, hz: (maxZ - minZ) / 2, minY, maxY },
  ]);
  /** The marker of this guest's own address: the lantern, and a beam of light over it that shows from far. */
  const marker = new THREE.Group();
  marker.name = "demae_marker";
  marker.visible = false;
  root.add(marker);
  const beamShape = new THREE.CylinderGeometry(BEAM.top, BEAM.foot, BEAM.height, 12, 1, true).translate(0, BEAM.height / 2, 0);
  const beamLook = new THREE.MeshBasicMaterial({ color: BEAM.colour, transparent: true, opacity: BEAM.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const beam = new THREE.Mesh(beamShape, beamLook);
  beam.name = "demae_beam";
  beam.renderOrder = 4;
  marker.add(beam);
  const ringShape = new THREE.RingGeometry(RING.radius - RING.width, RING.radius, 32).rotateX(-Math.PI / 2);
  const ringLook = new THREE.MeshBasicMaterial({ color: BEAM.colour, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const ring = new THREE.Mesh(ringShape, ringLook);
  ring.name = "demae_ring";
  ring.renderOrder = 4;
  marker.add(ring);
  let markedAt = null;

  ctx
    .loadModel?.("demae")
    .then((model) => {
      if (disposed) return;
      box = model.scene.getObjectByName("okamochi");
      lantern = model.scene.getObjectByName("demae_lantern");
      if (!box || !lantern) throw new Error('demae.glb에 "okamochi"와 "demae_lantern"이 없습니다.');
      const unknown = [...(ctx.materials.upgrade(box) ?? []), ...(ctx.materials.upgrade(lantern) ?? [])];
      if (unknown.length) console.warn("계약에 없는 재질 이름:", unknown.join(", "));
      for (const thing of [box, lantern])
        thing.traverse((node) => {
          if (!node.isMesh) return;
          node.castShadow = false;
          node.receiveShadow = thing === box;
        });
      rack = box.clone();
      rack.name = "demae_rack";
      rack.position.set(pickup.rack[0], HANGS, pickup.rack[2]);
      rack.rotation.y = Math.PI / 2;
      root.add(rack);
      const lamp = lantern.clone();
      lamp.name = "demae_lantern";
      marker.add(lamp);
    })
    .catch((error) => console.warn("오카모치 모델을 읽지 못했어요.", error));

  function drop(id) {
    const mine = held.get(id);
    if (!mine) return;
    mine.object.removeFromParent();
    held.delete(id);
    ctx.actorOf(id)?.carry(null);
  }

  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const sway = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const UP = new THREE.Vector3(0, 1, 0);
  const ACROSS = new THREE.Vector3(1, 0, 0);

  return {
    update({ guests, camera, dt, t }) {
      const me = ctx.me();
      const mine = guests.find((guest) => guest.id === me) ?? null;
      const ground = districtAt(camera.position.x, camera.position.z)?.name ?? ALLEY;
      // The box at the cart: there while the cart is, and it says what it is to a guest with an empty hand who comes near.
      const nearRack = at.set(pickup.rack[0], 1, pickup.rack[2]).distanceTo(camera.position);
      if (rack) rack.visible = ground === ALLEY && nearRack < 40;
      const read = ground === ALLEY && nearRack < READ_WITHIN && Boolean(mine) && mine.demae == null && mine.stool == null;
      if (read && !rackLine) rackLine = ctx.labels.caption(rackAnchor, "出前 배달");
      if (rackLine && read !== rackRead) {
        rackRead = read;
        rackLine.setVisible(read);
      }
      // The box in the hand of every guest the snapshot says carries one.
      const carrying = new Set();
      for (const guest of guests) {
        const actor = ctx.actorOf(guest.id);
        if (!carries(guest) || !actor) continue;
        carrying.add(guest.id);
        actor.carry(CARRY);
        if (!box) continue;
        if (!held.has(guest.id)) {
          const object = box.clone();
          object.matrixAutoUpdate = false;
          ctx.scene.add(object);
          held.set(guest.id, { object, phase: 0, swing: 0 });
        }
        const item = held.get(guest.id);
        // A clip of the whole body has the hands (a stroke of the cat): the box is set down out of sight for it.
        item.object.visible = actor.rig.model.visible && !actor.handsBusy;
        const goal = guest.moving ? (guest.run ? SWING.run : SWING.walk) : 0;
        item.swing += (goal - item.swing) * Math.min(1, dt * 6);
        item.phase += dt * SWING.rate * (guest.run ? 1.35 : 1);
        actor.grip.getWorldPosition(at);
        turn.setFromAxisAngle(UP, actor.rig.object.rotation.y);
        sway.setFromAxisAngle(ACROSS, Math.sin(item.phase) * item.swing);
        item.object.matrix.compose(at, turn.multiply(sway), one);
        item.object.matrixWorldNeedsUpdate = true;
      }
      for (const id of [...held.keys()]) if (!carrying.has(id)) drop(id);
      // The marker: only this page's own guest has one, at the door they carry to.
      const address = mine && carries(mine) && mine.demae != null ? (ADDRESSES[mine.demae] ?? null) : null;
      marker.visible = Boolean(address);
      if (address) {
        if (markedAt !== address.id) {
          markedAt = address.id;
          // The lantern stands a step behind the spot, at the door, and hangs toward the guest who comes; the ring lies on the spot itself.
          marker.position.set(address.at[0] + Math.sin(address.facing) * 0.42, 0, address.at[2] + Math.cos(address.facing) * 0.42);
          marker.rotation.y = address.facing + Math.PI;
          ring.position.set(0, 0.03, 0.42);
          marker.updateMatrixWorld(true);
        }
        const away = at.set(address.at[0], 1.5, address.at[2]).distanceTo(camera.position);
        const lamp = marker.getObjectByName("demae_lantern");
        const here = address.district === ALLEY || (ctx.districtIn?.(address.district) ?? true);
        if (lamp) lamp.visible = here && away < (address.district === ground ? DRAW_WITHIN.own : DRAW_WITHIN.across);
        // The beam breathes a little, and thins as the guest comes up to it.
        beamLook.opacity = BEAM.opacity * (0.8 + 0.2 * Math.sin((t ?? 0) * 2.2)) * THREE.MathUtils.clamp(away / 12, 0.18, 1);
        const beat = (((t ?? 0) / RING.seconds) % 1 + 1) % 1;
        ring.scale.setScalar(1 + RING.swell * beat);
        ringLook.opacity = 0.85 * (1 - beat);
      } else markedAt = null;
    },
    /** What this page draws of the delivery, for the browser test. */
    describe: () => ({
      rack: Boolean(rack?.visible),
      solid: boxes.length,
      read: rackRead,
      held: Object.fromEntries(
        [...held].map(([id, { object }]) => [id, { shown: object.visible, at: at.setFromMatrixPosition(object.matrix).toArray().map((v) => Math.round(v * 1000) / 1000) }]),
      ),
      marker: marker.visible ? { to: markedAt, at: [marker.position.x, marker.position.z].map((v) => Math.round(v * 1000) / 1000), lantern: Boolean(marker.getObjectByName("demae_lantern")?.visible), beam: beam.visible } : null,
    }),
    dispose() {
      disposed = true;
      ctx.world.physics.removeBoxes(boxes);
      for (const id of [...held.keys()]) drop(id);
      rackLine?.dispose();
      beamShape.dispose();
      beamLook.dispose();
      ringShape.dispose();
      ringLook.dispose();
      ctx.scene.remove(root);
    },
  };
}

const toOf = (event) => addressById[event.to]?.name ?? "손님 댁";

/**
 * 배달 가기: at the cart's flank. The owner calls the address out, and the
 * guest walks off with the okamochi in hand for everyone to see.
 */
const demae = {
  kind: "demae",
  label: "배달 가기",
  icon: "demae",
  offer: "place",
  clips: { guest: Object.values(CARRY) },
  available: (view) => allowed("demae", view),
  spots: pickupSpots,
  mount,
  /** While a delivery is on, the help box says where to and how. */
  bar(view) {
    const to = view.me?.demae;
    if (to == null || !ADDRESSES[to]) return null;
    const address = ADDRESSES[to];
    // A door of another district is out of sight from here: the box says which way that district is.
    const here = districtAt(view.me.x, view.me.z)?.name ?? ALLEY;
    const way = address.district === here ? "出前 등불을 따라가세요." : (WAY[address.district] ?? WAY[ALLEY]);
    return { status: toward(address.name) + " 배달 중이에요.", detail: "걸으면 국물이 그대로예요. 달리면 흘리고, 뛰면 많이 쏟아요. " + way };
  },
  /** The guest's own start is read out by their strip (src/demae/index.js): the owner's call and the strip say it already. */
  line(event, { myId, names }) {
    return event.id === myId ? null : named(names, event.id) + "이 " + toward(toOf(event)) + " 배달을 나가요.";
  },
  stage(ctx, event) {
    ctx.owner.says("demae");
    ctx.face(event.id, stand.yaw, 1.2);
    ctx.soundAt("bowlDown", [pickup.rack[0], 0.5, pickup.rack[2]], { by: event.id, volume: 0.5, rate: 0.85 });
    ctx.shout(event.id, "出前 " + toOf(event), SHOUT, "guest", { aside: false });
  },
};

/**
 * 배달 왔습니다: at the door. The page hands the bowl over with what is left
 * in it (src/demae/index.js), the room judges it, and this is what the room
 * then says: everyone who sees the guest reads the points over their head.
 */
const demaeDone = {
  kind: "demae_done",
  label: "배달 왔습니다!",
  icon: "demae",
  offer: "place",
  clips: { guest: ["bow"] },
  available: (view) => handOff(view),
  spots: doorSpots,
  /** The guest's own result is on their card, which reads it out. */
  line(event, { myId, names }) {
    return event.id === myId ? null : named(names, event.id) + "이 " + toOf(event) + " 배달을 마쳤어요. " + event.score + "점.";
  },
  stage(ctx, event) {
    const address = addressById[event.to];
    if (address) ctx.face(event.id, address.facing, 1.6);
    ctx.perform(event.id, "bow");
    ctx.shout(event.id, "배달 완료! " + event.score + "점", SHOUT + 0.6, "guest");
    if (address) ctx.soundAt("bowlDown", [address.at[0], 0.9, address.at[2]], { by: event.id, volume: 0.6, rate: 1.1 });
  },
};

/** 그만두기: from the delivery's own strip on the HUD (src/demae/index.js). What comes of it is the room's `undelivered`. */
const demaeQuit = {
  kind: "demae_quit",
  label: "그만두기",
  icon: "demae",
  offer: "round",
  clips: {},
  available: (view) => allowed("demae_quit", view, null, { hands: false }),
  /** Nothing is `played`: the room says `undelivered`, and the card reads it out. */
  line: () => null,
  stage() {},
};

/** The room ends a delivery by itself (the limit, a stool, the line, a game, walking off): it too says `undelivered`, never a `played`. */
const demaeWatch = {
  kind: "demae_watch",
  label: "배달 살핌",
  icon: "demae",
  offer: "auto",
  clips: {},
  line: () => null,
  stage() {},
};

/**
 * 툭 치기: a nudge at the elbow of a guest who carries a delivery. Their soup
 * jumps; the page of the one who carries spills it (src/demae/index.js).
 */
const demaeBump = {
  kind: "demae_bump",
  label: "툭 치기",
  icon: "tap",
  offer: "guest",
  clips: { guest: [] },
  /** On the wheel only of a guest who carries a delivery, for a guest on their feet. */
  shown: (view, target) => Boolean(view.me && target) && carries(target) && view.me.stool == null,
  available: (view, target) => allowed("demae_bump", view, target),
  line(event, { myId, names }) {
    if (event.id === myId) return named(names, event.to) + "의 오카모치를 툭 쳤어요.";
    if (event.to === myId) return named(names, event.id) + "이 오카모치를 툭 쳤어요. 국물이 쏟아졌어요!";
    return named(names, event.id) + "이 " + named(names, event.to) + "의 오카모치를 툭 쳤어요.";
  },
  stage(ctx, event) {
    ctx.turn(event.id, event.to, { seconds: 1.4 });
    ctx.shout(event.to, "앗, 국물!", 2.2, "guest");
    ctx.knock(event.to, 0.5, 0.5);
    ctx.sound("canClink", { among: [event.to], volume: 0.5, rate: 0.6 });
    ctx.note({ bumped: event.to });
  },
};

export default [demae, demaeDone, demaeQuit, demaeWatch, demaeBump];
