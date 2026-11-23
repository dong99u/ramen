import * as THREE from "three";
import { world as W } from "../config.js";
import { CLOSE_GRADE, EXPOSURE_KEY, EXPOSURE_RANGE } from "../present/look.js";
import { castRay } from "../world/colliders.js";

/** Seconds to blend between camera modes. "*" is any mode. */
const BLEND = {
  "portrait>follow": 2.2,
  "follow>seat": 1.5,
  "seat>follow": 1.2,
  "seat>bowl": 1.0,
  "bowl>seat": 0.9,
  "*>glance": 0.75,
  "glance>*": 0.75,
  "*>aim": 0.7,
  "aim>*": 0.8,
  "*>*": 1.1,
};

const FOLLOW = { distance: 3.5, height: 1.42, pitch: 0.2, minPitch: -0.12, maxPitch: 0.95 };
/**
 * Behind a guest who runs the follow camera holds on tighter (`grip`, 1/s
 * against 9 at a walk), comes round behind them sooner (`swing` against 0.9)
 * and opens its lens by `fov` degrees, so the alley goes by faster.
 */
const RUN = { grip: 14, swing: 1.7, fov: 4 };
/** How fast the follow camera swings round when a play asks it to (`turnTo`), 1/s: most of a quarter turn in half a second. */
const SWING = 5;
/**
 * Walking up to the cart the follow camera drops below the noren hem and
 * slides off the guest's shoulder, so the owner's face and wave are in view
 * instead of hidden behind the cloth and the guest's own head.
 */
const APPROACH = { farZ: 8, nearZ: 3.4, drop: 0.25, pitch: 0.22, shoulder: 0.55, tallShoulder: 0.32 };
/**
 * On a wide screen, while a guest reads the menu the seated view leans toward
 * the plaque of the dish in hand: `weight` of the way, and never more than
 * `reach` metres to either side of the stool.
 */
const SEAT_LEAN = { weight: 0.15, reach: 0.9 };
/**
 * A tall screen is too narrow for the whole counter, so the seated view turns
 * to hold the sample bowl, the owner's head and the plaque in hand together.
 * Half-widths in metres of what must fit, how far ahead of his feet the
 * owner's head is, and the margin in radians kept at the screen edge.
 */
const SEAT_FIT = { bowl: 0.12, head: 0.15, plaque: 0.11, headLean: 0.38, margin: 0.02, ownerReach: 0.75 };
/**
 * The seated view: eye height, metres behind the stool, the height it aims at
 * on the back wall, and field of view. `reading` is the wide-screen view while
 * a plaque is in hand: lower and closer, which is the largest the sample bowl
 * gets with the plaque tops and the bowl both clear of the controls.
 * The tall view sits low and aims high: the bare counter front keeps to the
 * bottom of the screen, and the bulb that hangs over the middle of the counter stays
 * above the frame however far the view turns, because a lamp that close fills
 * the screen with bloom.
 */
const SEAT = {
  wide: { eye: 1.46, back: 0.24, aim: 0.92, fov: 58 },
  reading: { eye: 1.34, back: 0.03, aim: 0.93, fov: 51 },
  tall: { eye: 1.3, back: 0.1, aim: 1.34, fov: 76 },
};
/**
 * The eating close-up: eye height, metres in front of the stool, how far above
 * the bowl it aims, field of view, and the height it looks to during the sip.
 * The wide view gets close by moving in, not by narrowing the lens, because
 * the guest's own hand and chopsticks are placed in camera space.
 */
const BOWL = {
  wide: { eye: 1.285, forward: 0.345, aim: 0.105, fov: 41, sip: 1.18 },
  tall: { eye: 1.39, forward: 0.265, aim: 0.125, fov: 56, sip: 1.18 },
};
/**
 * 하늘 보기: the guest looks up the strip of sky over the alley at the show.
 * From a stool the view leans out past the eave (`out` metres beyond the
 * canopy's front), so the noren and the roof are behind it; on foot it is the
 * guest's own eyes, never under the roof. It aims at `aim`, its x following
 * the guest by `follow`, at least `ahead` metres down the alley. Fields of
 * view on a wide and a tall screen, and how far up the head tilts for the others.
 */
const SKY = { eye: 1.3, out: 0.35, aim: [0, 27, 30], follow: 0.3, ahead: 10, fov: 70, tallFov: 84, tilt: 0.6 };
/** Z the neighbour view aims at: between the faces and the bowls on a tall screen. */
const GLANCE_AIM_Z = { wide: W.stoolZ - 0.24, tall: W.stoolZ - 0.43 };
const LOOK_SPEED = 0.0052;
/** How a knock rings: radians a second of its bounce, its sideways share, and radians of roll per metre. */
const JOLT = { beat: 38, side: 0.5, roll: 0.9 };

const offset = new THREE.Vector3();
const direction = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const up = new THREE.Vector3(0, 1, 0);

function blendSeconds(from, to) {
  return (
    BLEND[`${from}>${to}`] ?? BLEND[`*>${to}`] ?? BLEND[`${from}>*`] ?? BLEND["*>*"]
  );
}

function smoother(k) {
  return k * k * k * (k * (k * 6 - 15) + 10);
}

/**
 * The only writer of the camera. Each mode proposes a Shot
 * { position, target, fov }; mode changes blend from the live camera pose.
 *
 * update(dt, t, scene) where scene is:
 *   { mode, avatar:{position,yaw}, head:Vector3, seat, bowl:Vector3,
 *     neighbours:Vector3[], owner:Vector3, look:{dx,dy}, moving, running, biteDip,
 *     ground }
 * `ground` is the height of what the guest stands on (점프: the top of a bench
 * or a crate). The follow camera rises onto it slowly, and never follows the
 * feet through a jump: the arc is the body's, the view stays steady.
 */
export function createDirector({ engine, world }) {
  const camera = engine.camera;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shot = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 55 };
  const pivot = new THREE.Vector3(0, FOLLOW.height, 20);
  const smoothTarget = new THREE.Vector3();
  const fromPosition = new THREE.Vector3();
  const fromQuaternion = new THREE.Quaternion();
  const toQuaternion = new THREE.Quaternion();
  let fromFov = 55;
  let mode = null;
  let blend = 1;
  let blendTime = 1;
  let orbitYaw = 0;
  /** The orbit yaw the follow camera is swinging round to (`turnTo`), or null. */
  let swing = null;
  /** True from `turnTo` until its seconds are over or the guest looks round or takes a step: the view is on what they do, not on the cart. */
  let watching = false;
  let watchLeft = 0;
  /** The height the view centres on meanwhile, and 0..1 how far it has come down (or up) to it. */
  let watchHeight = FOLLOW.height;
  let watch = 0;
  let orbitPitch = FOLLOW.pitch;
  let distance = FOLLOW.distance;
  /** 0..1 how much of a run the follow camera is in. */
  let rush = 0;
  /** Metres the follow camera is lifted by what the guest stands on, on its way to `scene.ground`. */
  let lift = 0;
  let peekYaw = 0;
  let peekPitch = 0;
  let exposure = 1;
  let sinceLook = 10;
  let first = true;
  let insetLeft = 0;
  let insetBottom = 0;
  let browseX = 0;
  let reading = 0;
  let approach = 0;
  let shoulder = 0;
  let shoulderSide = 1;
  let closeUp = 0;
  const look = { yaw: 0, pitch: 0 };
  let looking = false;
  /** A knock to the camera that dies away: metres at its start, seconds it lasts, seconds since it began. */
  const jolt = { size: 0, seconds: 0, age: 0 };

  function portrait() {
    return camera.aspect < 0.8;
  }

  function follow(dt, scene) {
    const { avatar, look } = scene;
    if (look.dx || look.dy) sinceLook = 0;
    else sinceLook += dt;
    orbitYaw -= look.dx * LOOK_SPEED;
    orbitPitch = THREE.MathUtils.clamp(
      orbitPitch + look.dy * LOOK_SPEED,
      FOLLOW.minPitch,
      FOLLOW.maxPitch,
    );
    rush += ((scene.running ? 1 : 0) - rush) * Math.min(1, dt * 3);
    // A look or a step of the guest's own takes the camera back.
    if (watching && (look.dx || scene.moving)) {
      watching = false;
      swing = null;
    }
    if (watching && (watchLeft -= dt) <= 0) watching = false;
    if (swing !== null) {
      const left = Math.atan2(Math.sin(swing - orbitYaw), Math.cos(swing - orbitYaw));
      orbitYaw += left * Math.min(1, dt * SWING);
      if (Math.abs(left) < 0.01) swing = null;
    }
    if (scene.moving && sinceLook > 1.6) {
      const behind = avatar.yaw + Math.PI;
      const delta = Math.atan2(Math.sin(behind - orbitYaw), Math.cos(behind - orbitYaw));
      if (Math.abs(delta) < 2.4)
        orbitYaw += delta * Math.min(1, dt * THREE.MathUtils.lerp(0.9, RUN.swing, rush));
    }
    const grip = Math.min(1, dt * THREE.MathUtils.lerp(9, RUN.grip, rush));
    pivot.x += (avatar.position.x - pivot.x) * grip;
    pivot.z += (avatar.position.z - pivot.z) * grip;
    const facingCart = THREE.MathUtils.smoothstep(Math.cos(orbitYaw), 0.2, 0.8);
    const inPocket = Math.abs(avatar.position.x) < W.pocket.maxX ? 1 : 0;
    const wantApproach = watching
      ? 0
      : (1 - THREE.MathUtils.smoothstep(avatar.position.z, APPROACH.nearZ, APPROACH.farZ)) *
        facingCart *
        inPocket;
    approach += (wantApproach - approach) * Math.min(1, dt * 2.2);
    if (avatar.position.x > 0.2) shoulderSide = -1;
    else if (avatar.position.x < -0.2) shoulderSide = 1;
    const wantShoulder =
      shoulderSide * approach * (portrait() ? APPROACH.tallShoulder : APPROACH.shoulder);
    shoulder += (wantShoulder - shoulder) * Math.min(1, dt * 2.2);
    watch += ((watching ? 1 : 0) - watch) * Math.min(1, dt * 3);
    lift += ((scene.ground ?? 0) - lift) * Math.min(1, dt * 3);
    pivot.y = THREE.MathUtils.lerp(FOLLOW.height - APPROACH.drop * approach, watchHeight, watch) + lift;
    const reach = portrait() ? FOLLOW.distance * 1.12 : FOLLOW.distance;
    const pitch = orbitPitch - APPROACH.pitch * approach;
    direction.set(
      Math.sin(orbitYaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(orbitYaw) * Math.cos(pitch),
    );
    const clear = castRay(pivot, direction, reach + 0.3, world.colliders) - 0.3;
    const wanted = THREE.MathUtils.clamp(clear, 0.7, reach);
    distance += (wanted - distance) * Math.min(1, dt * (wanted < distance ? 18 : 3.5));
    shot.position.copy(pivot).addScaledVector(direction, distance);
    const k = W.canopy;
    const under =
      shot.position.x > k.minX - 0.3 &&
      shot.position.x < k.maxX + 0.3 &&
      shot.position.z > k.minZ - 0.3 &&
      shot.position.z < k.maxZ + 0.3;
    if (under) shot.position.y = Math.min(shot.position.y, k.eaveY - 0.22);
    shot.position.y = Math.max(0.35, shot.position.y);
    shot.target.copy(pivot);
    shot.target.y += 0.08;
    const rightX = Math.cos(orbitYaw) * shoulder;
    const rightZ = -Math.sin(orbitYaw) * shoulder;
    shot.position.x += rightX;
    shot.position.z += rightZ;
    shot.target.x += rightX;
    shot.target.z += rightZ;
    shot.fov = (portrait() ? 64 : 54) + (reduced ? 0 : RUN.fov * rush);
  }

  function portraitShot(scene) {
    const { avatar } = scene;
    const tall = portrait();
    shot.position.set(
      avatar.position.x + (tall ? 0.55 : 1.1),
      1.42,
      avatar.position.z + (tall ? 3.4 : 3.0),
    );
    shot.target.set(avatar.position.x, tall ? 0.98 : 1.02, avatar.position.z);
    shot.fov = tall ? 50 : 40;
  }

  function seatFrame(scene) {
    const anchor = scene.seat;
    const sin = Math.sin(anchor.yaw);
    const cos = Math.cos(anchor.yaw);
    return {
      place(right, height, back, out) {
        return out.set(
          anchor.position.x - cos * right - sin * back,
          height,
          anchor.position.z + sin * right - cos * back,
        );
      },
    };
  }

  function peek(dt, scene, limitYaw, limitPitchUp, limitPitchDown) {
    peekYaw = THREE.MathUtils.clamp(peekYaw + scene.look.dx * LOOK_SPEED * 0.7, -limitYaw, limitYaw);
    peekPitch = THREE.MathUtils.clamp(
      peekPitch + scene.look.dy * LOOK_SPEED * 0.7,
      -limitPitchDown,
      limitPitchUp,
    );
    offset.copy(shot.target).sub(shot.position);
    const length = offset.length();
    const yaw = Math.atan2(offset.x, offset.z) + peekYaw;
    const pitch = Math.asin(THREE.MathUtils.clamp(offset.y / length, -1, 1)) + peekPitch;
    shot.target.set(
      shot.position.x + Math.sin(yaw) * Math.cos(pitch) * length,
      shot.position.y + Math.sin(pitch) * length,
      shot.position.z + Math.cos(yaw) * Math.cos(pitch) * length,
    );
  }

  /**
   * The x on the back wall a tall seated view aims at so that the bowl, the
   * owner's head when he is near and the plaque in hand share the frame. The
   * bowl wins when they cannot all fit.
   */
  function fitTall(scene, fov) {
    const eye = shot.position;
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * camera.aspect) - SEAT_FIT.margin;
    let low = Infinity;
    let high = -Infinity;
    const cover = (x, z, width) => {
      const depth = Math.max(0.2, eye.z - z);
      low = Math.min(low, Math.atan((x - width - eye.x) / depth));
      high = Math.max(high, Math.atan((x + width - eye.x) / depth));
    };
    cover(scene.bowl.x, scene.bowl.z, SEAT_FIT.bowl);
    const bowlLow = low;
    const bowlHigh = high;
    if (Math.abs(scene.owner.x - scene.seat.position.x) < SEAT_FIT.ownerReach)
      cover(scene.owner.x, scene.owner.z + SEAT_FIT.headLean, SEAT_FIT.head);
    if (scene.plaque) cover(scene.plaque.x, scene.plaque.z, SEAT_FIT.plaque);
    const pan = THREE.MathUtils.clamp((low + high) / 2, bowlHigh - half, bowlLow + half);
    return eye.x + Math.tan(pan) * (eye.z - scene.menu.z);
  }

  function seat(dt, scene) {
    const frame = seatFrame(scene);
    const tall = portrait();
    reading += ((scene.plaque ? 1 : 0) - reading) * (blend < 1 ? 1 : Math.min(1, dt * 3));
    const from = tall ? SEAT.tall : SEAT.wide;
    const to = tall ? SEAT.tall : SEAT.reading;
    const mix = (key) => THREE.MathUtils.lerp(from[key], to[key], reading);
    frame.place(0, mix("eye"), mix("back"), shot.position);
    const menu = scene.menu;
    const pull = scene.attention ? 0.45 : 0;
    const centre = THREE.MathUtils.lerp(scene.seat.position.x, menu.x, 0.55);
    let wanted = centre;
    if (tall) wanted = fitTall(scene, mix("fov"));
    else if (scene.plaque)
      wanted = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(centre, scene.plaque.x, SEAT_LEAN.weight),
        scene.seat.position.x - SEAT_LEAN.reach,
        scene.seat.position.x + SEAT_LEAN.reach,
      );
    browseX += (wanted - browseX) * (blend < 1 ? 1 : Math.min(1, dt * 3.5));
    shot.target.set(
      THREE.MathUtils.lerp(browseX, scene.attention?.x ?? 0, pull),
      mix("aim"),
      menu.z,
    );
    shot.fov = mix("fov");
    peek(dt, scene, 1.2, 0.35, 0.5);
  }

  function bowl(dt, t, scene) {
    const frame = seatFrame(scene);
    const view = portrait() ? BOWL.tall : BOWL.wide;
    frame.place(
      0,
      view.eye - 0.03 * scene.biteDip,
      -view.forward - 0.03 * scene.biteDip,
      shot.position,
    );
    shot.target.copy(scene.bowl);
    shot.target.y += view.aim;
    if (scene.sip > 0) {
      frame.place(0, view.sip, -1.0, offset);
      shot.target.lerp(offset, scene.sip);
    }
    if (!reduced) {
      shot.position.x += Math.sin(t * 0.7) * 0.004;
      shot.position.y += Math.sin(t * 0.9 + 1) * 0.003;
    }
    shot.fov = view.fov;
    peek(dt, scene, 0.7, 0.75, 0.1);
  }

  function skyShot(dt, scene) {
    if (scene.seated) shot.position.set(scene.seat.position.x, SKY.eye, W.canopy.maxZ + SKY.out);
    else {
      shot.position.copy(scene.head);
      if (Math.abs(shot.position.x) < W.canopy.maxX) shot.position.z = Math.max(shot.position.z, W.canopy.maxZ + SKY.out);
    }
    shot.target.set(shot.position.x * SKY.follow + SKY.aim[0], SKY.aim[1], Math.max(SKY.aim[2], shot.position.z + SKY.ahead));
    shot.fov = portrait() ? SKY.tallFov : SKY.fov;
    peek(dt, scene, 0.9, 0.3, 0.4);
  }

  /**
   * 사격: over the shooter's shoulder at the shelves. The round works the shot
   * out itself (festival/shooting.js `aimShot`), because where the crosshair
   * lands depends on it: `scene.aim` is { position, target, fov }.
   */
  function aimShot(scene) {
    shot.position.copy(scene.aim.position);
    shot.target.copy(scene.aim.target);
    shot.fov = scene.aim.fov;
  }

  function glance(dt, scene) {
    const tall = portrait();
    const side = scene.glanceSide;
    const nearest = scene.neighbours[0];
    const farthest = scene.neighbours[scene.neighbours.length - 1] ?? nearest;
    shot.position.set(scene.seat.position.x - side * 0.42, 1.42, W.counter.maxZ - 0.16);
    if (nearest)
      shot.target.set(
        THREE.MathUtils.lerp(nearest.x, farthest.x, 0.3),
        nearest.y - 0.2,
        tall ? GLANCE_AIM_Z.tall : GLANCE_AIM_Z.wide,
      );
    else shot.target.set(scene.seat.position.x + side, 1.1, GLANCE_AIM_Z.wide);
    shot.fov = tall ? 72 : 52;
    peek(dt, scene, 0.5, 0.3, 0.3);
  }

  /**
   * 시선: what the view from a stool says about where the guest looks. What a
   * view frames by itself (the menu, the owner, the bowl) is straight ahead.
   * The look is what the guest adds to it: the drag, and in the neighbour view
   * the turn from the stool toward what that view aims at. A neighbour's face
   * is level with the guest's own, so up and down is the drag there too. The
   * close-up already looks down into the bowl and its drag only lifts the view
   * back to level, so there only the turn to the side counts.
   */
  function readLook(scene) {
    looking = scene.mode === "seat" || scene.mode === "bowl" || scene.mode === "glance" || scene.mode === "sky";
    if (!looking) return;
    look.yaw = peekYaw;
    look.pitch = scene.mode === "bowl" ? 0 : scene.mode === "sky" ? -SKY.tilt - peekPitch : -peekPitch;
    if (scene.mode !== "glance") return;
    const anchor = scene.seat;
    const bearing =
      Math.atan2(shot.target.x - anchor.position.x, shot.target.z - anchor.position.z) - anchor.yaw;
    look.yaw = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  }

  function propose(dt, t, scene) {
    if (scene.mode === "portrait") portraitShot(scene);
    else if (scene.mode === "follow") follow(dt, scene);
    else if (scene.mode === "seat") seat(dt, scene);
    else if (scene.mode === "bowl") bowl(dt, t, scene);
    else if (scene.mode === "glance") glance(dt, scene);
    else if (scene.mode === "sky") skyShot(dt, scene);
    else if (scene.mode === "aim") aimShot(scene);
  }

  return {
    get mode() {
      return mode;
    },
    get heading() {
      return orbitYaw + Math.PI;
    },
    get blending() {
      return blend < 1;
    },
    /**
     * Where the seated guest looks, as a turn of the head from facing the
     * counter: radians, yaw toward the guest's left and pitch down. Null in a
     * view that is not from a stool.
     */
    get look() {
      return looking ? look : null;
    },
    /** True on a portrait screen, where neighbours never fit beside the guest's own bowl. */
    get tall() {
      return portrait();
    },
    /**
     * Knocks the camera `size` metres down and lets it ring out over
     * `seconds`: the ladle on the guest's own head, a shout in their ear.
     * A viewer who asked for less motion gets none.
     */
    knock(size, seconds = 0.35) {
      if (reduced || size <= jolt.size * (1 - jolt.age / (jolt.seconds || 1)) ** 2) return false;
      Object.assign(jolt, { size, seconds, age: 0 });
      return true;
    },
    /** Puts the follow camera behind an avatar that faces `yaw`. */
    faceAlong(yaw) {
      orbitYaw = yaw + Math.PI;
      orbitPitch = FOLLOW.pitch;
      swing = null;
      watching = false;
    },
    /**
     * Swings the follow camera round to look the way an avatar facing `yaw`
     * looks, for something the guest does standing still that the view from
     * behind would hide. For `seconds` it keeps them in the middle of the view
     * (no drop below the noren, no slide off the shoulder), centred `height`
     * metres up; a look round or a step of theirs ends that sooner. The turn
     * is at once for a guest who asked for less motion.
     */
    turnTo(yaw, height = FOLLOW.height, seconds = Infinity) {
      if (reduced) this.faceAlong(yaw);
      else swing = yaw + Math.PI;
      watching = true;
      watchLeft = seconds;
      watchHeight = height;
    },
    /** The page was not drawn for `seconds`: that much of the time `turnTo` keeps the view for has gone by. */
    away(seconds) {
      watchLeft -= seconds;
    },
    /** Puts the follow camera on an avatar that was placed somewhere else, with no glide from where it was. */
    cutTo({ x, z, yaw }) {
      pivot.set(x, FOLLOW.height, z);
      if (Number.isFinite(yaw)) this.faceAlong(yaw);
      approach = 0;
      shoulder = 0;
    },
    update(dt, t, scene) {
      if (scene.mode !== mode) {
        fromPosition.copy(camera.position);
        fromQuaternion.copy(camera.quaternion);
        fromFov = camera.fov;
        blendTime = first || reduced ? 0.001 : blendSeconds(mode, scene.mode);
        blend = first ? 1 : 0;
        if (scene.mode === "follow") {
          this.faceAlong(scene.avatar.yaw);
          pivot.set(scene.avatar.position.x, FOLLOW.height, scene.avatar.position.z);
          distance = FOLLOW.distance;
          approach = 0;
          shoulder = 0;
        }
        peekYaw = peekPitch = 0;
        mode = scene.mode;
        first = false;
      }
      propose(dt, t, scene);
      readLook(scene);
      if (blend >= 1) smoothTarget.lerp(shot.target, Math.min(1, dt * 12));
      else smoothTarget.copy(shot.target);
      matrix.lookAt(shot.position, smoothTarget, up);
      toQuaternion.setFromRotationMatrix(matrix);
      if (blend < 1) {
        blend = Math.min(1, blend + dt / blendTime);
        const k = smoother(blend);
        camera.position.lerpVectors(fromPosition, shot.position, k);
        camera.quaternion.slerpQuaternions(fromQuaternion, toQuaternion, k);
        camera.fov = THREE.MathUtils.lerp(fromFov, shot.fov, k);
      } else {
        camera.position.copy(shot.position);
        camera.quaternion.copy(toQuaternion);
        camera.fov = shot.fov;
      }
      if (jolt.size > 0) {
        jolt.age += dt;
        const left = 1 - jolt.age / jolt.seconds;
        if (left <= 0) jolt.size = 0;
        else {
          const swing = jolt.size * left * left;
          camera.position.y -= swing * Math.cos(jolt.age * JOLT.beat);
          camera.position.x += swing * JOLT.side * Math.sin(jolt.age * JOLT.beat * 1.3);
          camera.rotateZ(swing * JOLT.roll * Math.sin(jolt.age * JOLT.beat * 0.8));
        }
      }
      const insets = scene.insets ?? { left: 0, bottom: 0 };
      const ease = insetLeft === 0 && insetBottom === 0 ? 1 : Math.min(1, dt * 4);
      insetLeft += (insets.left - insetLeft) * ease;
      insetBottom += (insets.bottom - insetBottom) * ease;
      const { width, height } = engine.size;
      if (width && height)
        camera.setViewOffset(width, height, -insetLeft / 2, insetBottom / 2, width, height);
      else camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const wanted = THREE.MathUtils.clamp(
        (EXPOSURE_KEY[mode] ?? 0.08) / Math.max(engine.luminance, 1e-4),
        EXPOSURE_RANGE[0],
        EXPOSURE_RANGE[1],
      );
      exposure += (wanted - exposure) * Math.min(1, dt * (wanted < exposure ? 2.2 : 1.1));
      engine.setExposure(exposure);
      const step = reduced ? 1 : dt / CLOSE_GRADE.seconds;
      closeUp = THREE.MathUtils.clamp(closeUp + (mode === "bowl" ? step : -step), 0, 1);
      engine.setCloseUp(smoother(closeUp));
    },
  };
}
