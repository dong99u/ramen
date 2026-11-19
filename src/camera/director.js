import * as THREE from "three";
import { world as W } from "../config.js";
import { EXPOSURE_KEY, EXPOSURE_RANGE } from "../present/look.js";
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
  "*>*": 1.1,
};

const FOLLOW = { distance: 3.5, height: 1.42, pitch: 0.2, minPitch: -0.12, maxPitch: 0.95 };
/**
 * Walking up to the cart the follow camera drops below the noren hem and
 * slides off the guest's shoulder, so the owner's face and wave are in view
 * instead of hidden behind the cloth and the guest's own head.
 */
const APPROACH = { farZ: 8, nearZ: 3.4, drop: 0.25, pitch: 0.22, shoulder: 0.55, tallShoulder: 0.32 };
/**
 * While a guest reads the menu the seated view leans toward the plaque of the
 * dish in hand: `weight` of the way, and never more than `reach` metres to
 * either side of the stool so the sample bowl stays in frame.
 */
const SEAT_LEAN = { wide: { weight: 0.15, reach: 0.9 }, tall: { weight: 0.4, reach: 0.36 } };
const LOOK_SPEED = 0.0052;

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
 *     neighbours:Vector3[], owner:Vector3, look:{dx,dy}, moving, biteDip }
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
  let orbitPitch = FOLLOW.pitch;
  let distance = FOLLOW.distance;
  let peekYaw = 0;
  let peekPitch = 0;
  let exposure = 1;
  let sinceLook = 10;
  let first = true;
  let insetLeft = 0;
  let insetBottom = 0;
  let browseX = 0;
  let approach = 0;
  let shoulder = 0;
  let shoulderSide = 1;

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
    if (scene.moving && sinceLook > 1.6) {
      const behind = avatar.yaw + Math.PI;
      const delta = Math.atan2(Math.sin(behind - orbitYaw), Math.cos(behind - orbitYaw));
      if (Math.abs(delta) < 2.4) orbitYaw += delta * Math.min(1, dt * 0.9);
    }
    pivot.x += (avatar.position.x - pivot.x) * Math.min(1, dt * 9);
    pivot.z += (avatar.position.z - pivot.z) * Math.min(1, dt * 9);
    const facingCart = THREE.MathUtils.smoothstep(Math.cos(orbitYaw), 0.2, 0.8);
    const inPocket = Math.abs(avatar.position.x) < W.pocket.maxX ? 1 : 0;
    const wantApproach =
      (1 - THREE.MathUtils.smoothstep(avatar.position.z, APPROACH.nearZ, APPROACH.farZ)) *
      facingCart *
      inPocket;
    approach += (wantApproach - approach) * Math.min(1, dt * 2.2);
    if (avatar.position.x > 0.2) shoulderSide = -1;
    else if (avatar.position.x < -0.2) shoulderSide = 1;
    const wantShoulder =
      shoulderSide * approach * (portrait() ? APPROACH.tallShoulder : APPROACH.shoulder);
    shoulder += (wantShoulder - shoulder) * Math.min(1, dt * 2.2);
    pivot.y = FOLLOW.height - APPROACH.drop * approach;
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
    shot.fov = portrait() ? 64 : 54;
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

  function seat(dt, scene) {
    const frame = seatFrame(scene);
    const tall = portrait();
    frame.place(0, 1.46, 0.24, shot.position);
    const menu = scene.menu;
    const pull = scene.attention ? 0.45 : 0;
    const centre = THREE.MathUtils.lerp(scene.seat.position.x, menu.x, 0.55);
    const lean = tall ? SEAT_LEAN.tall : SEAT_LEAN.wide;
    const reading = scene.plaque
      ? THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(centre, scene.plaque.x, lean.weight),
          scene.seat.position.x - lean.reach,
          scene.seat.position.x + lean.reach,
        )
      : centre;
    browseX += (reading - browseX) * (blend < 1 ? 1 : Math.min(1, dt * 3.5));
    shot.target.set(
      THREE.MathUtils.lerp(browseX, scene.attention?.x ?? 0, pull),
      tall ? 0.98 : 0.92,
      menu.z,
    );
    shot.fov = tall ? 76 : 58;
    peek(dt, scene, 1.2, 0.35, 0.5);
  }

  function bowl(dt, t, scene) {
    const frame = seatFrame(scene);
    const tall = portrait();
    frame.place(0, 1.34 - 0.03 * scene.biteDip, -0.2 - 0.03 * scene.biteDip, shot.position);
    shot.target.copy(scene.bowl);
    shot.target.y += tall ? 0.085 : 0.035;
    if (scene.sip > 0) {
      frame.place(0, 1.12, -1.0, offset);
      shot.target.lerp(offset, scene.sip);
    }
    if (!reduced) {
      shot.position.x += Math.sin(t * 0.7) * 0.004;
      shot.position.y += Math.sin(t * 0.9 + 1) * 0.003;
    }
    shot.fov = tall ? 58 : 38;
    peek(dt, scene, 0.7, 0.75, 0.1);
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
        W.stoolZ - 0.24,
      );
    else shot.target.set(scene.seat.position.x + side, 1.1, W.stoolZ - 0.24);
    shot.fov = tall ? 72 : 52;
    peek(dt, scene, 0.5, 0.3, 0.3);
  }

  function propose(dt, t, scene) {
    if (scene.mode === "portrait") portraitShot(scene);
    else if (scene.mode === "follow") follow(dt, scene);
    else if (scene.mode === "seat") seat(dt, scene);
    else if (scene.mode === "bowl") bowl(dt, t, scene);
    else if (scene.mode === "glance") glance(dt, scene);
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
    /** Puts the follow camera behind an avatar that faces `yaw`. */
    faceAlong(yaw) {
      orbitYaw = yaw + Math.PI;
      orbitPitch = FOLLOW.pitch;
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
    },
  };
}
