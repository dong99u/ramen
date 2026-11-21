// 타코야키 포장마차의 화면 쪽: the vendor at the griddle, the balls turning in
// its wells, the steam over it, the boat trays in the guests' hands and every
// ball on its way from a tray to a mouth. One part for the kinds of the stall
// (play/takoyaki/*.js); their `stage` reaches it as ctx.parts.takoyaki.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import contract from "../../../shared/contract.json" with { type: "json" };
import { TAKOYAKI, servingOf } from "../../../shared/takoyaki.js";
import { createAnimator } from "../../actors/animator.js";
import { bodyModel } from "../../assets/lazy.js";
import { REST, canPlace } from "../can.js";

const W = contract.world;
const F = W.festival.takoyaki;
const OWNER = contract.clips.owner;
/** The arm poses that carry a tray: the can's, the fist under the tray. */
export const CARRY = { standing: "hold_can", seated: "hold_can_seated" };
/** The clips of the arm that bring the tray up with the hand: a ball to the mouth, a ball held out. */
const USES = ["drink", "drink_seated", "cheers", "cheers_seated"];
/** The whole-body clips whose hand is at a bowl: the tray stands on the counter meanwhile (can.js). */
const FEEDS = ["eat", "sip"];

/**
 * The vendor: a young cook in a headband, guest_b's body (read after the
 * guest is in the alley, like any body nobody wears yet) moving with the
 * owner's clips. He turns the balls all the while with the pick (the owner's
 * `plate`, looping, slowly) and faster while a tray is his. `serve` hands it
 * over: at `serve.lands` seconds the tray leaves his hands.
 */
export const VENDOR = {
  body: "b",
  scarf: "#c0563f",
  /** The owner's clips he plays, as the animator takes them: `plate` loops for him. */
  clips: { plate: { loop: true }, serve: { loop: false }, greet: { loop: false } },
  /** Seconds after the round is mounted before his own body is read, so it does not crowd the first steps. */
  readAfter: 4,
  idleRate: 0.7,
  busyRate: 1.25,
  /** Seconds into `serve` when the tray is in his hands, and when it goes. */
  serve: { shows: 0.35, lands: OWNER.serve.duration / 2 },
  /** Metres from the customer spot within which a guest who walks up is greeted, and seconds before he greets again. */
  greet: { reach: 1.4, again: 25 },
};

/** What he says. */
export const VENDOR_LINE = {
  greet: "어서 오세요! 타코야키 있어요~",
  order: "네! 금방 구워 드릴게요~",
  hand: "자, 뜨거우니까 조심하세요!",
};

/**
 * A boat tray: 15 by 8.5 cm, its balls in two rows of three. A ball is
 * `ball` metres across its middle and sits in its slot on the tray's floor.
 */
export const TRAY = { length: 0.15, width: 0.085, floor: 0.004, wall: 0.012, ball: 0.017, onFist: 0.045 };
const SLOTS = [-1, 0, 1].flatMap((col) => [-1, 1].map((row) => [col * 0.045, row * 0.021]));
/** Seconds the tray takes from the vendor's hands to the guest's, and the height of its arc. */
const HANDING = { seconds: 0.45, lift: 0.18 };
/** A guest further than this from the stall gets the tray in the hand without a throw across the alley. */
const NEAR_STALL = 2.6;

/**
 * A ball eaten from the tray (`eat`) and one fed to another guest (`feed`):
 * seconds into the clip that goes with it. It leaves its slot at `leaves`
 * and is in the mouth at `mouth`, where it shrinks away by `gone`; a fed
 * ball rides the tray in the giver's held-out hand until it flies at `flies`.
 */
export const BALL = {
  eat: { leaves: 0.35, mouth: 0.75, gone: 0.88, lift: 0.05 },
  feed: { leaves: 0.08, flies: 0.72, mouth: 0.86, gone: 0.96, lift: 0.08 },
};

/** The griddle: a ball in each well but the empty ones, turned one after another by the pick. */
const GRIDDLE = { radius: F.griddle.wellRadius * 1.02, rise: 0.003, turn: 0.28, idle: 1.4, busy: 4.5 };

const linear = (r, g, b) => new THREE.Color(r, g, b);
/** The model's tints (tools/blender/festival/build.py), a shade darker for what the model also bakes in: a golden ball, its browned crust, the sauce. */
const TINT = {
  ball: linear(0.66, 0.38, 0.15),
  browned: linear(0.42, 0.21, 0.08),
  batter: linear(0.8, 0.6, 0.32),
  sauce: linear(0.25, 0.11, 0.05),
  mayo: linear(0.86, 0.82, 0.66),
  nori: linear(0.16, 0.26, 0.08),
};

const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A sphere coloured vertex by vertex: `paint(normal)` answers its colour. */
function paintedBall(radius, paint, segments = 12) {
  const geometry = new THREE.SphereGeometry(radius, segments, Math.round(segments * 0.7));
  const normal = new THREE.Vector3();
  const colours = [];
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    normal.fromBufferAttribute(position, i).normalize();
    const colour = paint(normal);
    colours.push(colour.r, colour.g, colour.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
}

/** On the griddle: golden, browned on one side and pale where the batter is still setting, so a turn shows. */
const griddleBall = () =>
  paintedBall(GRIDDLE.radius, (n) => {
    if (n.z > 0.35) return TINT.browned;
    if (n.z < -0.55) return TINT.batter;
    return hash(n.x, n.y, n.z) > 0.8 ? TINT.browned : TINT.ball;
  });

/** In the tray: sauce over the top, a line of mayonnaise and green flecks, golden underneath. */
const trayBall = (radius) =>
  paintedBall(radius, (n) => {
    if (n.y < 0.15) return TINT.ball;
    if (Math.abs(Math.sin(n.x * 9 + n.z * 3)) < 0.18 && n.y > 0.45) return TINT.mayo;
    if (hash(n.x, n.y, n.z) > 0.9) return TINT.nori;
    return TINT.sauce;
  }, 10);

function colouredBox(w, h, d, x, y, z, colour, tilt = 0) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  if (tilt) geometry.rotateX(tilt);
  geometry.translate(x, y, z);
  const colours = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colours.length; i += 3) colours.set([colour.r, colour.g, colour.b], i);
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/** The tray's wood and its pick, one geometry: the floor, two long sides leaning out, two low ends. */
function trayGeometry() {
  const { length, width, floor, wall } = TRAY;
  const wood = linear(0.86, 0.74, 0.55);
  const edge = linear(0.74, 0.6, 0.42);
  const pick = linear(0.9, 0.84, 0.66);
  const parts = [
    colouredBox(length, floor, width, 0, floor / 2, 0, wood),
    colouredBox(length, wall, 0.003, 0, wall / 2, width / 2, edge, -0.25),
    colouredBox(length, wall, 0.003, 0, wall / 2, -width / 2, edge, 0.25),
    colouredBox(0.003, wall * 0.7, width, length / 2, wall * 0.35, 0, edge),
    colouredBox(0.003, wall * 0.7, width, -length / 2, wall * 0.35, 0, edge),
  ];
  const stick = new THREE.CylinderGeometry(0.0012, 0.0012, 0.07, 4);
  stick.rotateZ(0.9);
  stick.translate(SLOTS[0][0] + 0.02, floor + TRAY.ball * 2 + 0.012, SLOTS[0][1]);
  const colours = new Float32Array(stick.attributes.position.count * 3);
  for (let i = 0; i < colours.length; i += 3) colours.set([pick.r, pick.g, pick.b], i);
  stick.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  parts.push(stick.toNonIndexed());
  return mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)));
}

/** The material of the model's balls, with what it had of the model's shading, or one of our own. */
function foodMaterial(festival) {
  let found = null;
  festival?.traverse((node) => {
    if (found || !node.isMesh) return;
    const material = Array.isArray(node.material) ? null : node.material;
    if (material?.name?.startsWith("M_food_takoyaki")) found = node;
  });
  return found;
}

const smooth = THREE.MathUtils.smoothstep;
const angleTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const toAt = new THREE.Vector3();
const fromAt = new THREE.Vector3();
const scratch = new THREE.Vector3();
const scale = new THREE.Vector3();
const turnQ = new THREE.Quaternion();
const levelQ = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const matrix = new THREE.Matrix4();

/**
 * ctx { scene, world, steam, labels, materials, models, actorOf, soundAt }
 * The vendor stands from the moment the round is mounted; the trays follow
 * the snapshot's `hold` and `tako` every frame.
 */
export function mountStall(ctx) {
  const customer = new THREE.Vector3(TAKOYAKI.customer.x, 0, TAKOYAKI.customer.z);
  const griddleAt = new THREE.Vector3(...F.griddle.at);

  // The model's balls and sauce share one mesh: it goes, and ours turn in its place.
  const modelBalls = foodMaterial(ctx.world.festival);
  if (modelBalls) modelBalls.visible = false;
  const food = modelBalls?.material.clone() ?? new THREE.MeshStandardMaterial({ roughness: 0.45 });
  food.vertexColors = true;
  food.color?.set(0xffffff);
  const owned = [food];

  const wells = F.griddle.wells.filter((_, i) => !F.griddle.empty.includes(i));
  const griddle = new THREE.InstancedMesh(griddleBall(), food, wells.length);
  griddle.name = "takoyaki_griddle";
  griddle.frustumCulled = false;
  griddle.castShadow = false;
  griddle.receiveShadow = true;
  ctx.scene.add(griddle);
  const turning = wells.map((_, i) => ({
    spin: new THREE.Quaternion().setFromAxisAngle(up, hash(i, 1, 2) * Math.PI * 2),
    from: null,
    at: -Infinity,
    axis: new THREE.Vector3(1, 0, 0),
  }));
  let sweep = 0;
  let next = 0;
  // The sauce in its pot, which went with the model's mesh.
  const sauce = new THREE.Mesh(
    (() => {
      const disc = new THREE.CircleGeometry(0.052, 14).rotateX(-Math.PI / 2);
      const colours = new Float32Array(disc.attributes.position.count * 3);
      for (let i = 0; i < colours.length; i += 3) colours.set([TINT.sauce.r, TINT.sauce.g, TINT.sauce.b], i);
      disc.setAttribute("color", new THREE.BufferAttribute(colours, 3));
      return disc;
    })(),
    food,
  );
  // The pot stands 0.48 m left of the stall's middle and 0.14 m behind it; the griddle is 0.05 right and 0.12 ahead.
  sauce.position.set(griddleAt.x - 0.05 - 0.48, 0.966, griddleAt.z - 0.12 - 0.14);
  ctx.scene.add(sauce);

  const steamAnchor = new THREE.Object3D();
  steamAnchor.position.copy(griddleAt).setY(griddleAt.y + 0.02);
  ctx.scene.add(steamAnchor);
  const steam = ctx.steam.emitter({ parent: steamAnchor, kind: "bowl", rate: 1.2, scale: 1.5 });

  // 굽는 사람. rig.js reads the contract as only the bundle can, so he comes in once the round is mounted,
  // in a body that is read already, and in his own once that is read too.
  let body = null;
  let rigs = null;
  let disposed = false;
  let asked = false;
  const dress = () => {
    const model = bodyModel(ctx.models, VENDOR.body);
    if (disposed || !rigs || !model || body?.model === model) return;
    if (body) {
      body.animator.dispose();
      body.rig.dispose();
    }
    body = makeVendor(ctx, rigs, model, owned);
  };
  import("../../actors/rig.js")
    .then((loaded) => {
      rigs = loaded;
      dress();
    })
    .catch((error) => console.warn("타코야키 가게 사람을 세우지 못했습니다:", error));
  function askForBody() {
    if (asked || !ctx.loadModel || ctx.models["guest_" + VENDOR.body]) return;
    asked = true;
    ctx.loadModel("guest_" + VENDOR.body).then(dress, (error) => console.warn("타코야키 가게 사람의 몸을 불러오지 못했습니다:", error));
  }
  const vendor = { said: null, greeted: new Map(), near: new Set(), clock: 0, quietUntil: 0, busy: false };

  function say(kind) {
    if (!body) return;
    const line = VENDOR_LINE[kind];
    ctx.labels.bubble(body.rig.sockets.socket_head_top, line, { seconds: 2.8, tone: "owner", key: "takoyaki-vendor" });
    vendor.said = { kind, text: line };
    vendor.quietUntil = vendor.clock + 2.8;
  }

  /** By guest id: { group, balls, where, handed, pending, keep, lifted, stool }. */
  const trays = new Map();
  const woodGeometry = trayGeometry();
  const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  const ballGeometry = trayBall(TRAY.ball);
  owned.push(woodGeometry, wood, ballGeometry, griddle.geometry, sauce.geometry);
  /** Balls on their way to a mouth: { mesh, age, path, shows, gone } (see `fly`). */
  const flying = new Set();
  /** Breath puffs of a hot ball: { emitter, left }. */
  const puffs = new Set();

  function makeTray() {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const body = new THREE.Mesh(woodGeometry, wood);
    const balls = new THREE.InstancedMesh(ballGeometry, food, SLOTS.length);
    SLOTS.forEach(([x, z], i) => balls.setMatrixAt(i, matrix.makeTranslation(x, TRAY.floor + TRAY.ball * 0.9, z)));
    balls.frustumCulled = false;
    body.castShadow = true;
    group.add(body, balls);
    ctx.scene.add(group);
    return { group, balls, where: "away", handed: null, pending: [], keep: 0, lifted: null, stool: null, shown: 0 };
  }

  function dropTray(id) {
    const tray = trays.get(id);
    if (!tray) return;
    tray.group.removeFromParent();
    trays.delete(id);
    ctx.actorOf(id)?.carry(null);
  }

  /** Where slot `i` of a guest's tray is in the world now, or null with no tray drawn. */
  function slotAt(id, i, out) {
    const tray = trays.get(id);
    if (!tray || !tray.group.visible) return null;
    const [x, z] = SLOTS[Math.min(i, SLOTS.length - 1)];
    return out.set(x, TRAY.floor + TRAY.ball, z).applyMatrix4(tray.group.matrix);
  }

  /**
   * A ball along `path(age, out)`, `age` being seconds into the clip it goes
   * with, of which `late` are gone already: drawn from `shows`, shrinking
   * away over `gone`.
   */
  function fly(path, { shows, gone }, late) {
    const mesh = new THREE.Mesh(ballGeometry, food);
    mesh.visible = false;
    mesh.frustumCulled = false;
    ctx.scene.add(mesh);
    flying.add({ mesh, age: late, path, shows, gone });
  }

  /** The tray is `left` balls short of being refilled: one more is drawn until `until` (frame clock), and the tray lingers. */
  function holdBack(id, left, leaves, ends) {
    const tray = trays.get(id) ?? (trays.set(id, makeTray()), trays.get(id));
    tray.pending.push({ left, until: vendor.clock + leaves });
    tray.keep = Math.max(tray.keep, vendor.clock + ends);
  }

  function updateGriddle(dt, busy) {
    next -= dt;
    const rate = busy ? GRIDDLE.busy : GRIDDLE.idle;
    if (next <= 0) {
      next += 1 / rate;
      const ball = turning[sweep % turning.length];
      ball.from = ball.spin.clone();
      ball.at = vendor.clock;
      ball.axis.set(1, 0, (hash(sweep, 3, 1) - 0.5) * 0.6).normalize();
      sweep += 1;
    }
    wells.forEach(([x, y, z], i) => {
      const ball = turning[i];
      const k = Math.min(1, (vendor.clock - ball.at) / GRIDDLE.turn);
      let lift = 0;
      if (ball.from) {
        turnQ.setFromAxisAngle(ball.axis, smooth(k, 0, 1) * Math.PI * 0.6);
        ball.spin.copy(ball.from).premultiply(turnQ);
        lift = Math.sin(Math.PI * k) * 0.006;
        if (k >= 1) ball.from = null;
      }
      const wobble = Math.sin(vendor.clock * 3 + i) * 0.0006;
      matrix.compose(scratch.set(x, y + GRIDDLE.rise + lift + wobble, z), ball.spin, scale.setScalar(1));
      griddle.setMatrixAt(i, matrix);
    });
    griddle.instanceMatrix.needsUpdate = true;
  }

  function updateVendor(dt, guests) {
    const serving = servingOf({ guests });
    vendor.busy = Boolean(serving);
    steam.setRate(serving ? 2.6 : 1.2);
    if (!body) return;
    const { rig, animator, look, aimHead, releaseHead } = body;
    animator.setSpeed(serving ? VENDOR.busyRate : VENDOR.idleRate);
    // A guest who walks up to the stall is greeted, each now and then, while he has nothing else to say.
    const near = new Set();
    let facing = null;
    for (const guest of guests) {
      if (guest.stool !== null && guest.stool !== undefined) continue;
      const actor = ctx.actorOf(guest.id);
      const at = actor?.rig.object.position ?? scratch.set(guest.x, 0, guest.z);
      if (Math.hypot(at.x - customer.x, at.z - customer.z) > VENDOR.greet.reach) continue;
      near.add(guest.id);
      facing ??= actor;
      const last = vendor.greeted.get(guest.id) ?? -Infinity;
      if (!vendor.near.has(guest.id) && vendor.clock - last > VENDOR.greet.again && vendor.clock >= vendor.quietUntil && !serving) {
        vendor.greeted.set(guest.id, vendor.clock);
        animator.play("greet", { fade: 0.2 });
        say("greet");
      }
    }
    vendor.near = near;
    releaseHead(rig, look);
    animator.update(dt);
    const who = serving ? ctx.actorOf(serving.id) : facing;
    const target = who ? who.headPosition(toAt) : toAt.copy(griddleAt).setY(griddleAt.y - 0.1);
    aimHead(rig, look, target, dt, who ? 0.8 : 0.5);
  }

  function updateTrays(guests, dt) {
    const holding = new Set();
    for (const guest of guests) {
      const tray = trays.get(guest.id);
      const has = guest.hold === "tako" && guest.tako > 0;
      if (has || tray) holding.add(guest.id);
    }
    for (const id of holding) {
      const guest = guests.find((item) => item.id === id);
      const actor = ctx.actorOf(id);
      if (!actor) continue;
      if (!trays.has(id)) trays.set(id, makeTray());
      const tray = trays.get(id);
      tray.pending = tray.pending.filter((ball) => ball.until > vendor.clock);
      const owned = guest?.hold === "tako" && guest.tako > 0 ? guest.tako : 0;
      const shown = tray.pending.length ? Math.min(...tray.pending.map((ball) => ball.left)) + 1 : owned;
      tray.shown = Math.min(SLOTS.length, shown);
      tray.balls.count = tray.shown;
      const handing = tray.handed === null ? Infinity : vendor.clock - tray.handed;
      const seated = actor.seatBlend > 0.5;
      let where;
      if (handing < VENDOR.serve.shows) where = "away";
      else if (handing < VENDOR.serve.lands && body) where = "vendor";
      else if (handing < VENDOR.serve.lands + HANDING.seconds) where = "air";
      else
        where = canPlace({
          since: Infinity,
          seated,
          eating: actor.eating || FEEDS.includes(actor.animator.state.shot),
          own: !actor.rig.model.visible,
          busy: actor.handsBusy,
          using: USES.includes(actor.animator.state.layer),
        });
      tray.where = where;
      actor.carry(where === "hand" || where === "counter" ? CARRY : null);
      tray.group.visible = where !== "away";
      const yaw = actor.rig.object.rotation.y;
      levelQ.setFromAxisAngle(up, yaw + Math.PI / 2);
      if (where === "vendor") {
        body.rig.sockets.socket_hand_R.getWorldPosition(toAt);
        body.rig.sockets.socket_hand_L.getWorldPosition(fromAt);
        toAt.lerp(fromAt, 0.5);
        levelQ.setFromAxisAngle(up, body.rig.object.rotation.y + Math.PI / 2);
        tray.group.matrix.compose(toAt, levelQ, scale.setScalar(1));
      } else if (where === "air") {
        const k = smooth((handing - VENDOR.serve.lands) / HANDING.seconds, 0, 1);
        if (body) body.rig.sockets.socket_hand_R.getWorldPosition(fromAt);
        else fromAt.set(TAKOYAKI.customer.x, 1.05, F.griddle.at[2]);
        actor.grip.getWorldPosition(toAt);
        toAt.y += TRAY.onFist;
        fromAt.lerp(toAt, k);
        fromAt.y += Math.sin(Math.PI * k) * HANDING.lift;
        tray.group.matrix.compose(fromAt, levelQ, scale.setScalar(1));
      } else if (where === "hand" || where === "counter") {
        const goal = where === "hand" ? 1 : 0;
        const step = Math.min(1, dt / 0.16);
        tray.lifted = tray.lifted === null ? goal : THREE.MathUtils.clamp(tray.lifted + (goal > tray.lifted ? step : -step), 0, 1);
        // The tray rests on the fist that holds it, not through it.
        actor.grip.getWorldPosition(toAt);
        toAt.y += TRAY.onFist;
        if (guest?.stool != null) tray.stool = guest.stool;
        if (tray.lifted < 1 && seated && tray.stool != null) {
          const seat = ctx.world.seats[tray.stool].position;
          fromAt.set(seat.x + REST.x, W.counterTop + 0.001, W.bowlZ + REST.z);
          const k = tray.lifted * tray.lifted * (3 - 2 * tray.lifted);
          toAt.lerpVectors(fromAt, toAt, k);
        }
        tray.group.matrix.compose(toAt, levelQ, scale.setScalar(1));
      }
      tray.group.matrixWorldNeedsUpdate = true;
      const done = guest?.hold !== "tako" || !(guest.tako > 0);
      if (done && !tray.pending.length && vendor.clock >= tray.keep) dropTray(id);
    }
    for (const id of [...trays.keys()]) if (!holding.has(id)) dropTray(id);
  }

  function updateFlying(dt) {
    for (const ball of flying) {
      ball.age += dt;
      const at = ball.path(ball.age, toAt);
      if (!at || ball.age >= ball.gone[1]) {
        ball.mesh.removeFromParent();
        flying.delete(ball);
        continue;
      }
      ball.mesh.position.copy(at);
      ball.mesh.scale.setScalar(1 - smooth(ball.age, ball.gone[0], ball.gone[1]));
      ball.mesh.visible = ball.age >= ball.shows;
    }
    for (const puff of puffs) {
      puff.left -= dt;
      puff.beat -= dt;
      if (puff.beat <= 0 && puff.left > 0.4) {
        puff.emitter.puff(1.2);
        puff.beat = 0.45;
      }
      if (puff.left <= 0) {
        puff.emitter.dispose();
        puffs.delete(puff);
      }
    }
  }

  return {
    /** A guest ordered: he says so and turns the balls faster from the snapshot on. */
    order() {
      say("order");
    },
    /** The tray goes from his hands to the guest's. `late` seconds of it are gone already. */
    handOver(id, late = 0) {
      const tray = trays.get(id) ?? (trays.set(id, makeTray()), trays.get(id));
      const actor = ctx.actorOf(id);
      const far = !actor || actor.rig.object.position.distanceTo(customer) > NEAR_STALL;
      tray.handed = far ? null : vendor.clock - late;
      if (late < VENDOR.serve.lands) {
        body?.animator.play("serve", { fade: 0.2, from: late });
        say("hand");
      }
    },
    /**
     * A ball from `id`'s tray to their own mouth along the clip that brings
     * the hand up. `shown` false: the body plays nothing, and the tray is
     * only a ball short.
     */
    eat(id, left, late, shown = true) {
      const t = BALL.eat;
      holdBack(id, left, t.leaves - late, t.gone + 0.3 - late);
      if (!shown || late >= t.mouth) return;
      const start = new THREE.Vector3();
      fly(
        (age, out) => {
          const actor = ctx.actorOf(id);
          if (!actor) return null;
          if (!slotAt(id, left, start)) actor.handPosition(start);
          actor.mouthPosition(scratch);
          const k = smooth(age, t.leaves, t.mouth);
          out.lerpVectors(start, scratch, k);
          out.y += Math.sin(Math.PI * k) * t.lift;
          return out;
        },
        { shows: t.leaves, gone: [t.mouth, t.gone] },
        late,
      );
    },
    /** A ball from the giver's tray, held out in the giver's hand and into the other's mouth. */
    feed(from, to, left, late, shown = true) {
      const t = BALL.feed;
      holdBack(from, left, t.leaves - late, t.gone + 0.3 - late);
      if (!shown || late >= t.mouth) return;
      const start = new THREE.Vector3();
      fly(
        (age, out) => {
          const giver = ctx.actorOf(from);
          const taker = ctx.actorOf(to);
          if (!giver || !taker) return null;
          // The tray is in the hand that is held out: the ball rides it until it is tossed.
          if (!slotAt(from, left, start)) giver.handPosition(start);
          taker.mouthPosition(scratch);
          const k = smooth(age, t.flies, t.mouth);
          out.lerpVectors(start, scratch, k);
          out.y += Math.sin(Math.PI * k) * t.lift;
          return out;
        },
        { shows: t.leaves, gone: [t.mouth, t.gone] },
        late,
      );
    },
    /** 앗 뜨거: the guest blows out hot breath a few times. */
    puff(id) {
      const actor = ctx.actorOf(id);
      if (!actor) return;
      const emitter = ctx.steam.emitter({ parent: actor.rig.sockets.socket_mouth, kind: "breath", rate: 0, scale: 1.2 });
      emitter.puff(1.4);
      puffs.add({ emitter, left: 1.6, beat: 0.45 });
    },
    update({ guests, dt }) {
      vendor.clock += dt;
      if (vendor.clock > VENDOR.readAfter) askForBody();
      updateVendor(dt, guests);
      updateGriddle(dt, vendor.busy);
      updateTrays(guests, dt);
      updateFlying(dt);
    },
    /** What the stall shows right now, for the browser test. */
    describe() {
      return {
        vendor: body && {
          clip: body.animator.state.shot ?? body.animator.state.base,
          busy: vendor.busy,
          said: vendor.said?.text ?? null,
          at: body.rig.object.position.toArray().map((v) => Math.round(v * 100) / 100),
          band: body.band.getWorldPosition(new THREE.Vector3()).toArray().map((v) => Math.round(v * 100) / 100),
        },
        griddle: { balls: wells.length, turned: sweep, hidden: Boolean(modelBalls && !modelBalls.visible) },
        trays: Object.fromEntries(
          [...trays].map(([id, tray]) => [
            id,
            { where: tray.where, balls: tray.shown, at: scratch.setFromMatrixPosition(tray.group.matrix).toArray().map((v) => Math.round(v * 1000) / 1000) },
          ]),
        ),
        flying: flying.size,
      };
    },
    dispose() {
      for (const id of [...trays.keys()]) dropTray(id);
      for (const ball of flying) ball.mesh.removeFromParent();
      for (const puff of puffs) puff.emitter.dispose();
      steam.dispose();
      disposed = true;
      body?.animator.dispose();
      body?.rig.dispose();
      griddle.removeFromParent();
      sauce.removeFromParent();
      steamAnchor.removeFromParent();
      if (modelBalls) modelBalls.visible = true;
      for (const item of owned) item.dispose();
    },
  };
}

/**
 * The vendor, from `body`: the model of guest_<body> once it is read,
 * until then a body that is (assets/lazy.js `bodyModel`). `rigs` is
 * actors/rig.js. He moves with the owner's clips, their turns only (the
 * bones are named alike; their lengths are his own), and wears a headband
 * on the head bone.
 */
function makeVendor(ctx, { createRig, aimHead, releaseHead }, model, owned) {
  const label = "타코야키 가게 사람";
  const rig = createRig(model, label);
  ctx.materials.upgrade(rig.object, { tint: VENDOR.scarf });
  rig.object.position.set(F.vendor.at[0], 0, F.vendor.at[2]);
  rig.object.rotation.y = F.vendor.yaw;
  const band = headband(rig);
  owned.push(band.geometry, band.material);
  ctx.scene.add(rig.object);
  const clips = ctx.models.owner.animations
    .filter((clip) => Object.hasOwn(VENDOR.clips, clip.name))
    .map((clip) => {
      const turns = clip.clone();
      turns.tracks = turns.tracks.filter((track) => track.name.endsWith(".quaternion"));
      return turns;
    });
  const animator = createAnimator(rig.model, clips, { loops: VENDOR.clips, label });
  animator.setBase("plate");
  return { rig, animator, band, model, look: { yaw: 0, pitch: 0 }, aimHead, releaseHead };
}

/**
 * The headband: a towel round the head at the brow, an oval about the skull
 * (radius times `scale` across and front to back), `height` metres up the
 * head bone and `ahead` toward the face, its knot and tails at the back.
 */
const HEADBAND = { radius: 0.1, tube: 0.015, height: 0.095, ahead: -0.005, scale: [0.96, 1, 1.14] };

/**
 * A white towel tied round his head (hachimaki). It rides the head bone,
 * whose frame the contract does not fix: the upright is the way to the crown
 * socket and the face the way to the mouth socket.
 */
function headband(rig) {
  const head = rig.bones.Head;
  const crown = rig.sockets.socket_head_top.position;
  const mouth = rig.sockets.socket_mouth.position;
  const upright = crown.clone().normalize();
  const face = mouth.clone().addScaledVector(upright, -mouth.dot(upright)).normalize();
  const side = new THREE.Vector3().crossVectors(upright, face).normalize();
  const { radius, tube } = HEADBAND;
  const band = new THREE.TorusGeometry(radius, tube, 6, 28).rotateX(Math.PI / 2);
  const knot = new THREE.SphereGeometry(tube * 1.7, 8, 6).translate(0, 0, -radius - tube);
  const tails = [-1, 1].map((s) =>
    new THREE.BoxGeometry(0.022, 0.07, 0.004).rotateZ(s * 0.35).translate(s * 0.014, -0.035, -radius - tube * 1.5),
  );
  const geometry = mergeGeometries([band, knot, ...tails].map((part) => (part.index ? part.toNonIndexed() : part)));
  const material = new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 0.9 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "takoyaki_headband";
  mesh.castShadow = true;
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, upright, face));
  mesh.position.copy(upright).multiplyScalar(HEADBAND.height).addScaledVector(face, HEADBAND.ahead);
  mesh.scale.set(...HEADBAND.scale);
  head.add(mesh);
  return mesh;
}
