import { AVATAR } from "../config.js";
import { clampToStreet, resolveCircle } from "../world/colliders.js";

function turnToward(from, to, maxStep) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-maxStep, Math.min(maxStep, delta));
}

/**
 * The local guest's predicted street pose { x, z, yaw, moving, running }.
 * It is input integration only: the room snapshot still decides stools,
 * phases and everything other guests see. `route` is a list of {x,z}
 * waypoints from a tap or the walk-to-cart button. Only the guest's own hand
 * runs: a route is always walked.
 */
export function createLocomotion({ world }) {
  const pose = { x: 0, z: 20, yaw: Math.PI, moving: false, running: false };
  let route = [];
  let stuck = 0;
  let onArrive = null;
  /** The heading the guest turns to once a walk is over, or null: a place in the line faces the cart. */
  let facing = null;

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
      stop();
    },
    /** `face` is a heading to turn to when the walk is over. */
    walkTo(points, arrive, face = null) {
      route = points.map((point) => ({ x: point.x, z: point.z }));
      onArrive = arrive ?? null;
      stuck = 0;
      facing = Number.isFinite(face) ? face : null;
    },
    stop,
    /** intent { x, z, run } camera-relative, cameraYaw the heading the camera looks along. */
    update(dt, intent, cameraYaw) {
      let vx = 0;
      let vz = 0;
      const manual = Math.hypot(intent.x, intent.z);
      const run = manual > 0.05 && Boolean(intent.run);
      if (manual > 0.05) {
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
      if (speed > 0.01) {
        pose.x += vx * dt;
        pose.z += vz * dt;
        resolveCircle(pose, AVATAR.radius, world.colliders);
        clampToStreet(pose, AVATAR.radius);
        pose.yaw = turnToward(pose.yaw, Math.atan2(vx, vz), AVATAR.turnRate * dt);
      }
      const travelled = Math.hypot(pose.x - before.x, pose.z - before.z);
      pose.moving = travelled > speed * dt * 0.25 && speed > 0.05;
      pose.running = run && pose.moving;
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
