import { TICK_MS, standing, tickFeet } from "../../shared/jump.js";
import { AVATAR } from "../config.js";
import { clampToStreet } from "../world/colliders.js";

/** Asks for no jump. */
const STILL = Object.freeze({ presses: 0, held: false, may: false });

function turnToward(from, to, maxStep) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-maxStep, Math.min(maxStep, delta));
}

/**
 * The local guest's predicted street pose { x, z, yaw, moving, running, y,
 * floor, airborne, leaps }. It is input integration only: the room snapshot
 * still decides stools, phases and everything other guests see. `route` is a
 * list of {x,z} waypoints from a tap or the walk-to-cart button. Only the
 * guest's own hand runs: a route is always walked.
 *
 * 점프 (shared/jump.js): `y` is the height of the feet, `floor` the height
 * of what is under them now (the ground, or the top of something low), and
 * `leaps` counts take-offs. The height runs on the jump's own fixed tick,
 * counting coyote time and the jump buffer in whole ticks, and is drawn
 * blended between the last two ticks. `onJump({ held, from })` is told once
 * a jump's `held` is known: that is when the room hears of it.
 *
 * 대시 (shared/game.js `PACE`): `dash` sends the guest off along one heading
 * at a speed of its own for a moment. Nothing steers it and nothing but a
 * wall stops it: it is a commitment, which is what makes a sidestep work.
 * `pose.dashing` says so while it lasts.
 */
export function createLocomotion({ world, onJump = null }) {
  const pose = { x: 0, z: 20, yaw: Math.PI, moving: false, running: false, y: 0, floor: 0, airborne: false, leaps: 0, dashing: false };
  /** 대시: the seconds it still lasts, and its velocity. */
  const burst = { left: 0, vx: 0, vz: 0 };
  let route = [];
  let stuck = 0;
  let onArrive = null;
  /** The heading the guest turns to once a walk is over, or null: a place in the line faces the cart. */
  let facing = null;
  /** 점프: the feet on the jump's own tick (shared/jump.js `tickFeet`), the time left over, and presses kept between two ticks. */
  let feet = standing();
  let spare = 0;
  let pending = 0;
  const floorAt = (y) => world.physics.floorUnder(pose.x, pose.z, y);

  function stop() {
    route = [];
    onArrive = null;
    stuck = 0;
    facing = null;
  }

  return {
    pose,
    get routing() {
      return route.length > 0;
    },
    place({ x, z, yaw }) {
      pose.x = x;
      pose.z = z;
      if (Number.isFinite(yaw)) pose.yaw = yaw;
      pose.moving = pose.running = false;
      // Wherever the room puts a guest, it puts them on the ground.
      feet = { ...standing(), leaps: feet.leaps };
      pose.y = pose.floor = 0;
      pose.airborne = false;
      burst.left = 0;
      pose.dashing = false;
      stop();
      // The loose things of the alley are told where the guest now stands.
      world.physics.slide(pose, 0, 0, AVATAR.radius, 0);
    },
    /** `face` is a heading to turn to when the walk is over. */
    walkTo(points, arrive, face = null) {
      route = points.map((point) => ({ x: point.x, z: point.z }));
      onArrive = arrive ?? null;
      stuck = 0;
      facing = Number.isFinite(face) ? face : null;
    },
    stop,
    /** 대시: off along `yaw` at `speed` m/s for `seconds`, whatever the hand asks for meanwhile. A walk that was under way is over. */
    dash(yaw, speed, seconds) {
      stop();
      Object.assign(burst, { left: seconds, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed });
      pose.yaw = yaw;
    },
    /**
     * intent { x, z, run } camera-relative, cameraYaw the heading the camera
     * looks along, jump { presses, held, may }: presses of the jump button
     * since the last frame, whether it is down now, and whether the guest may
     * jump at all (a press when they may not is dropped, not kept).
     */
    update(dt, intent, cameraYaw, jump = STILL) {
      let vx = 0;
      let vz = 0;
      const manual = Math.hypot(intent.x, intent.z);
      const dashing = burst.left > 0;
      const run = dashing || (manual > 0.05 && Boolean(intent.run));
      if (dashing) {
        // The last frame of a dash goes only as far as the dash has left.
        const share = Math.min(1, burst.left / Math.max(dt, 1e-6));
        burst.left -= dt;
        vx = burst.vx * share;
        vz = burst.vz * share;
      } else if (manual > 0.05) {
        stop();
        const sin = Math.sin(cameraYaw);
        const cos = Math.cos(cameraYaw);
        // A run is at full pace whichever way the stick leans.
        const pace = run ? AVATAR.runSpeed / manual : AVATAR.walkSpeed;
        vx = (-intent.x * cos + intent.z * sin) * pace;
        vz = (intent.x * sin + intent.z * cos) * pace;
      } else if (route.length) {
        const next = route[0];
        const dx = next.x - pose.x;
        const dz = next.z - pose.z;
        const distance = Math.hypot(dx, dz);
        if (distance < 0.12) {
          route.shift();
          if (!route.length) {
            const done = onArrive;
            const face = facing;
            stop();
            facing = face;
            done?.();
          }
        } else {
          const speed = Math.min(AVATAR.walkSpeed, distance / Math.max(dt, 1e-3));
          vx = (dx / distance) * speed;
          vz = (dz / distance) * speed;
        }
      }
      const speed = Math.hypot(vx, vz);
      if (speed <= 0.01 && !route.length && facing !== null) {
        pose.yaw = turnToward(pose.yaw, facing, AVATAR.turnRate * dt);
        if (Math.abs(Math.atan2(Math.sin(facing - pose.yaw), Math.cos(facing - pose.yaw))) < 1e-3) facing = null;
      }
      const before = { x: pose.x, z: pose.z };
      // A guest who stands still takes no step, and the walls are not asked.
      const stride = speed > 0.01 ? dt : 0;
      world.physics.slide(pose, vx * stride, vz * stride, AVATAR.radius, feet.y);
      if (speed > 0.01) {
        clampToStreet(pose, AVATAR.radius);
        pose.yaw = turnToward(pose.yaw, Math.atan2(vx, vz), AVATAR.turnRate * dt);
      }
      pending = jump.may ? pending + jump.presses : 0;
      // A long stall (a tab in the background) is not caught up tick by tick.
      for (spare += Math.min(dt, 0.25) * 1000; spare >= TICK_MS; spare -= TICK_MS) {
        const { told } = tickFeet(feet, { floorAt, pressed: pending > 0, held: jump.held, may: jump.may });
        pending = 0;
        if (told) onJump?.(told);
      }
      pose.y = feet.before + (feet.y - feet.before) * (spare / TICK_MS);
      pose.airborne = feet.body !== null;
      pose.floor = feet.body ? floorAt(feet.y) : feet.y;
      pose.leaps = feet.leaps;
      const travelled = Math.hypot(pose.x - before.x, pose.z - before.z);
      pose.moving = travelled > speed * dt * 0.25 && speed > 0.05;
      pose.running = run && pose.moving;
      pose.dashing = dashing;
      if (route.length) {
        stuck = travelled < speed * dt * 0.2 ? stuck + dt : 0;
        // A walk that cannot get any closer ends where it is, turned the way it was to end.
        if (stuck > 0.9) {
          const face = facing;
          stop();
          facing = face;
        }
      }
      return pose;
    },
  };
}
