import { JUMP } from "../../shared/jump.js";

/** Seconds of one physics step. The world only ever moves in whole steps. */
const STEP = 1 / 60;
/** How tall a guest is to a wall: a box that starts higher than this above the feet is walked under. */
const TALL = 1.7;
/** A top lower than this is neither a wall nor a floor: it is walked over. */
const LOW = 0.12;
/** The gap Rapier's character controller keeps to a wall. The capsule is this much thinner, so the gap is not added to the guest's radius. */
const SKIN = 0.01;
/**
 * How much narrower than the guest a gap may be and still let them through.
 * The push-out this replaces let a guest squeeze between the cart's corner
 * posts and the end stools, 0.531 m for a guest 0.54 m across, so the guest
 * is this much thinner to a wall than their radius says.
 */
const SQUEEZE = 0.006;
/** A guest this far into a wall is in it, not merely against it. */
const DEEP = 0.004;
/** A walk that starts further than this from where the guest last was is a teleport: the feet are put there, not swept there. */
const TELEPORT = 0.5;
/** The feet as loose things feel them: a drum from this far under the soles to this far above, so what it meets is pushed aside, never down or up. */
const KICK = { below: 0.3, above: 0.5 };
/** How a loose thing slides, bounces and comes to rest. */
const LOOSE = { friction: 0.6, restitution: 0.25, linearDamping: 0.4, angularDamping: 1.2 };
/** How near, in metres, the feet or a moving thing come to a held thing before the step in which they would touch it. */
const TOUCH = 0.005;
/** A thing slower than this, in metres a second, is lying, not moving: what lies against a held thing does not set it going. */
const SLOW = 0.05;
/** A loose thing under this height has fallen out of the world. */
const PIT = -1;

/** Who is who (the upper 16 bits of a Rapier interaction group) and whom they touch (the lower 16). */
const WALL = 1;
const GROUND = 2;
const PROP = 4;
const FEET = 8;
const groups = (is, touches) => (is << 16) | touches;
/** What a walk, a floor and the camera's ray ask about: the col_ boxes, never the ground or a loose thing. */
const WALLS_ONLY = groups(0xffff, WALL);

const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
const still = { x: 0, y: 0, z: 0 };
const vector = ([x, y, z]) => ({ x, y, z });
const quaternion = ([x, y, z, w]) => ({ x, y, z, w });

/**
 * The alley's collision on Rapier. It owns the static boxes and the loose
 * things; the guest's pose stays with locomotion.js and the height of the
 * feet with shared/jump.js, and both only ask here.
 *
 * `colliders` is the list colliders.js reads from the col_ boxes: upright
 * oriented boxes { name, cx, cz, ax:[x,z], az:[x,z], hx, hz, minY, maxY }.
 *
 * To a walking guest a box is a wall from its top down to the ground, as it
 * always was: one whose top is at or under the feet (`JUMP.step`) is passed
 * over, one that starts above the head is passed under. The guest is a
 * capsule whose straight part runs from the feet to the head, so every wall
 * meets it at the same radius.
 */
export function createPhysics(RAPIER, colliders) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;

  /** The box of each static collider, by Rapier handle. */
  const boxes = new Map();
  /** Stands one col_ box in the static world and answers its Rapier collider, or null for a box with no size. */
  function stand(box) {
    const hy = (box.maxY - box.minY) / 2;
    if (!(box.hx > 0 && hy > 0 && box.hz > 0)) return null;
    const half = Math.atan2(-box.ax[1], box.ax[0]) / 2;
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(box.hx, hy, box.hz)
        .setTranslation(box.cx, box.minY + hy, box.cz)
        .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
        .setFriction(0.8)
        .setCollisionGroups(groups(WALL, PROP)),
    );
    boxes.set(collider.handle, box);
    return collider;
  }
  colliders.forEach(stand);
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(500, 0.5, 500).setTranslation(0, -0.5, 0).setFriction(0.8).setCollisionGroups(groups(GROUND, PROP)),
  );

  const controller = world.createCharacterController(SKIN);
  controller.setUp({ x: 0, y: 1, z: 0 });
  /** The guest as walls meet them. It touches nothing in the simulation: it is only asked about. */
  let walker = null;
  /** The same guest as tall as the world, so the shortest way out of a box is always sideways. */
  let column = null;
  /** The guest's feet as loose things meet them, carried to wherever the guest is. */
  let kicker = null;
  let fitted = 0;
  function fit(radius) {
    if (radius === fitted) return;
    if (walker) world.removeCollider(walker, false);
    if (kicker) world.removeRigidBody(kicker);
    walker = world.createCollider(
      RAPIER.ColliderDesc.capsule(TALL / 2, radius - SQUEEZE - SKIN).setSensor(true).setCollisionGroups(groups(0, 0)),
    );
    column = new RAPIER.Capsule(100, radius - SQUEEZE);
    kicker = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -100, 0));
    world.createCollider(
      RAPIER.ColliderDesc.cylinder((KICK.below + KICK.above) / 2, radius).setFriction(0.3).setCollisionGroups(groups(FEET, PROP)),
      kicker,
    );
    drum = new RAPIER.Cylinder((KICK.below + KICK.above) / 2, radius);
    feetAt = null;
    fitted = radius;
  }

  /** How high the feet of the guest being asked about are. */
  let feet = 0;
  const isWall = (collider) => {
    const box = boxes.get(collider.handle);
    return !(box.minY > feet + TALL || box.maxY < LOW || box.maxY <= feet + JUMP.step);
  };

  const at = { x: 0, y: 0, z: 0 };
  const stride = { x: 0, y: 0, z: 0 };
  let inside = false;
  /** Whether the column at `at` stands in this wall by more than the controller's own slack. Stops at the first that it does. */
  const standsIn = (collider) => {
    const contact = collider.contactShape(column, at, UPRIGHT, 0);
    inside = contact !== null && contact.distance < -DEEP;
    return !inside;
  };
  let moved = false;
  /** Moves `at` out of one wall the column stands in. */
  const leave = (collider) => {
    const contact = collider.contactShape(column, at, UPRIGHT, 0);
    if (contact && contact.distance < -1e-6) {
      const flat = Math.hypot(contact.normal1.x, contact.normal1.z);
      if (flat > 1e-6) {
        at.x -= (contact.normal1.x / flat) * contact.distance;
        at.z -= (contact.normal1.z / flat) * contact.distance;
        moved = true;
      }
    }
    return true;
  };

  let floor = 0;
  /** The part of the world a floor is looked for in: `JUMP.footing` around the middle of the feet, from the ground up to `JUMP.reach`. */
  const sole = new RAPIER.Cylinder(JUMP.reach / 2, JUMP.footing);
  const soleAt = { x: 0, y: JUMP.reach / 2, z: 0 };
  const holds = (collider) => {
    const top = boxes.get(collider.handle).maxY;
    if (top > floor && top >= LOW && top <= JUMP.reach && top <= feet + JUMP.step) floor = top;
    return true;
  };

  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });

  /**
   * The loose things: { object, body, collider, form, span, home, inside, held, led }.
   * Each is one of three to the simulation. A `held` one is a fixed body
   * where it was laid: nothing moves it, whatever it leans on, until this
   * guest's feet or a thing that is already moving reaches it, and then it
   * is let go. A `led` one is carried where another page moves it and
   * touches nothing. Any other is simulated. `form` is its shape, for asking
   * what reaches it, and `span` how far its ends are from its middle.
   */
  const props = [];
  let spare = 0;
  /** The drum of the feet, where its middle was last told to be, and whether that has changed since the last step. A guest who stands still reaches nothing. */
  let drum = null;
  let feetAt = null;
  let strode = false;
  /** The places the drum passes on the way to `feetAt` in the coming step, the last of them `feetAt`. */
  let path = [];

  /** Draws a loose thing where its body is. */
  function show(prop) {
    const t = prop.body.translation();
    const r = prop.body.rotation();
    prop.object.position.set(t.x, t.y, t.z);
    prop.object.quaternion.set(r.x, r.y, r.z, r.w);
  }

  /** Whether the feet, on their way this step, or a thing that is moving comes to touch held thing `prop` in the coming step. */
  function reached(prop) {
    const at = prop.body.translation();
    const turn = prop.body.rotation();
    if (strode && path.some((spot) => prop.form.contactShape(at, turn, drum, spot, UPRIGHT, TOUCH) !== null)) return true;
    return props.some((other) => {
      if (other.held || other.led || other.body.isSleeping()) return false;
      const v = other.body.linvel();
      const w = other.body.angvel();
      const speed = Math.hypot(v.x, v.y, v.z) + Math.hypot(w.x, w.y, w.z) * other.span;
      if (speed < SLOW) return false;
      const far = speed * STEP + TOUCH;
      return prop.form.contactShape(at, turn, other.form, other.body.translation(), other.body.rotation(), far) !== null;
    });
  }

  /** Lets go of every held thing that is reached: from this step on it is simulated, and what reached it pushes it as it would any other. */
  function letGo() {
    for (const prop of props) {
      if (!prop.held || !reached(prop)) continue;
      prop.held = false;
      prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    }
  }

  /** Puts a loose thing somewhere without a push. */
  function place(prop, at, rot) {
    prop.body.setTranslation(vector(at), true);
    prop.body.setRotation(quaternion(rot), true);
    show(prop);
  }

  /** Holds a thing that is not led at a place, as it is put there. */
  function hold(prop, at, rot) {
    // It is let go as still as it is held.
    prop.body.setLinvel(still, false);
    prop.body.setAngvel(still, false);
    prop.held = true;
    prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
    place(prop, at, rot);
  }

  // What is asked of the world before its first step is answered from the boxes as they were added.
  world.step();

  return {
    /**
     * Walks the guest at `pose` { x, z } by (dx, dz) as far as the walls let
     * them, sliding along what they meet, and writes where they end up into
     * `pose`. `feetY` is how high the feet are. A guest who starts inside a
     * wall (they dropped off a crate beside it, or got up from a seat that is
     * inside its box) is not held there by the controller, which will not
     * move a shape deeper into what it is already in: they take their step
     * and are put outside the wall, the nearest way out. With no step to
     * take it only tells the loose things where the guest stands.
     */
    slide(pose, dx, dz, radius, feetY) {
      fit(radius);
      if (dx !== 0 || dz !== 0) {
        feet = feetY;
        at.x = pose.x;
        at.z = pose.z;
        inside = false;
        world.intersectionsWithShape(at, UPRIGHT, column, standsIn, undefined, WALLS_ONLY, undefined, undefined, isWall);
        if (inside) {
          at.x += dx;
          at.z += dz;
          for (let pass = 0; pass < 2; pass++) {
            moved = false;
            world.intersectionsWithShape(at, UPRIGHT, column, leave, undefined, WALLS_ONLY, undefined, undefined, isWall);
            if (!moved) break;
          }
          pose.x = at.x;
          pose.z = at.z;
        } else {
          walker.setTranslation({ x: pose.x, y: feetY + TALL / 2, z: pose.z });
          stride.x = dx;
          stride.z = dz;
          controller.computeColliderMovement(walker, stride, undefined, WALLS_ONLY, isWall);
          const went = controller.computedMovement();
          pose.x += went.x;
          pose.z += went.z;
        }
      }
      const to = { x: pose.x, y: feetY + (KICK.above - KICK.below) / 2, z: pose.z };
      const from = kicker.translation();
      const far = Math.hypot(to.x - from.x, to.z - from.z);
      if (far > TELEPORT) kicker.setTranslation(to, true);
      else kicker.setNextKinematicTranslation(to);
      if (!feetAt || to.x !== feetAt.x || to.y !== feetAt.y || to.z !== feetAt.z) {
        strode = true;
        // A stride is swept, a teleport is not: the drum is wider than the gap between two of these.
        const stops = far > TELEPORT ? 1 : Math.max(1, Math.ceil(far / radius));
        path = Array.from({ length: stops }, (_, n) => {
          const part = (n + 1) / stops;
          return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, z: from.z + (to.z - from.z) * part };
        });
        path[stops - 1] = to;
      }
      feetAt = to;
      return pose;
    },
    /**
     * 점프: the height of what holds feet at `feetY` over (x, z): the highest
     * top of a box that is low enough to stand on (`JUMP.reach`), not above
     * the feet, and within `JUMP.footing` of the middle of the feet. The
     * ground (0) when there is none.
     */
    floorUnder(x, z, feetY) {
      feet = feetY;
      floor = 0;
      soleAt.x = x;
      soleAt.z = z;
      world.intersectionsWithShape(soleAt, UPRIGHT, sole, holds, undefined, WALLS_ONLY);
      return floor;
    },
    /**
     * Distance along a ray (origin, unit direction, max length) to the first
     * wall, or `length` when the way is clear. Used to keep the camera out of
     * walls without hiding them.
     */
    castRay(origin, direction, length) {
      ray.origin.x = origin.x;
      ray.origin.y = origin.y;
      ray.origin.z = origin.z;
      ray.dir.x = direction.x;
      ray.dir.y = direction.y;
      ray.dir.z = direction.z;
      const hit = world.castRay(ray, length, true, undefined, WALLS_ONLY);
      return hit ? Math.min(length, hit.timeOfImpact) : length;
    },
    /**
     * Makes `object` (an Object3D in world space, its origin at its middle)
     * a loose thing the guest's feet knock about. `shape` is
     * { capsule: [radius, halfLength] } lying along its Y, or
     * { box: [hx, hy, hz] }; `mass` kilograms. A can is a capsule: Rapier's
     * cylinder never comes to rest on its side at this size. Its place is written back to
     * the object after every step. One that falls out of the world, or that
     * `inside(x, z)` says has left where it may be, goes back to where it was
     * added and is held there. Answers { resting, at, rot }: whether it lies still, and where and
     * how it lies, [x, y, z] and a quaternion [x, y, z, w].
     *
     * A thing another page moves is led instead: `follow(at, rot)` takes it
     * out of the simulation (it touches nothing, nothing moves it, and it is
     * not put back) and carries it to that place over the next step.
     * `lay(at, rot)` holds it there, as it is put: it is not simulated, so
     * it does not settle, slide or fall from that place, until the guest's
     * moving feet or a thing that is moving reaches it. `resting` is that it
     * is held or lies asleep.
     */
    addProp(object, { shape, mass, inside = null }) {
      const position = { x: object.position.x, y: object.position.y, z: object.position.z };
      const rotation = { x: object.quaternion.x, y: object.quaternion.y, z: object.quaternion.z, w: object.quaternion.w };
      const home = { at: [position.x, position.y, position.z], rot: [rotation.x, rotation.y, rotation.z, rotation.w] };
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(position.x, position.y, position.z)
          .setRotation(rotation)
          .setLinearDamping(LOOSE.linearDamping)
          .setAngularDamping(LOOSE.angularDamping)
          .setCcdEnabled(true),
      );
      const form = shape.capsule
        ? RAPIER.ColliderDesc.capsule(shape.capsule[1] - shape.capsule[0], shape.capsule[0])
        : RAPIER.ColliderDesc.cuboid(...shape.box);
      const collider = world.createCollider(
        form
          .setMass(mass)
          .setFriction(LOOSE.friction)
          .setRestitution(LOOSE.restitution)
          .setCollisionGroups(groups(PROP, WALL | GROUND | PROP | FEET)),
        body,
      );
      const prop = {
        object,
        body,
        collider,
        form: shape.capsule ? new RAPIER.Capsule(shape.capsule[1] - shape.capsule[0], shape.capsule[0]) : new RAPIER.Cuboid(...shape.box),
        span: shape.capsule ? shape.capsule[1] : Math.hypot(...shape.box),
        home,
        inside,
        held: false,
        led: false,
      };
      props.push(prop);
      return {
        get resting() {
          return prop.held || body.isSleeping();
        },
        get at() {
          const t = body.translation();
          return [t.x, t.y, t.z];
        },
        get rot() {
          const r = body.rotation();
          return [r.x, r.y, r.z, r.w];
        },
        follow(at, rot) {
          if (prop.led) {
            body.setNextKinematicTranslation(vector(at));
            body.setNextKinematicRotation(quaternion(rot));
            return;
          }
          prop.led = true;
          prop.held = false;
          body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
          collider.setCollisionGroups(groups(PROP, 0));
          place(prop, at, rot);
        },
        lay(at, rot) {
          if (prop.led) {
            prop.led = false;
            collider.setCollisionGroups(groups(PROP, WALL | GROUND | PROP | FEET));
          }
          hold(prop, at, rot);
        },
      };
    },
    /**
     * Stands a set of col_ boxes in the static world: a district's, as its
     * model comes in. Walks, floors and rays meet them from the next step on;
     * a guest who is inside one by then is put outside it by their next
     * step, as `slide` does for any wall. Answers the set, for `removeBoxes`.
     */
    addBoxes(list) {
      return list.map(stand).filter(Boolean);
    },
    /** Takes a set `addBoxes` answered out of the world again, at once. A loose thing that leaned on one of them is woken. */
    removeBoxes(set) {
      for (const collider of set) {
        boxes.delete(collider.handle);
        world.removeCollider(collider, true);
      }
      set.length = 0;
    },
    /** Moves the loose things on by `dt` seconds, in whole steps of a sixtieth, and writes them to their objects. */
    step(dt) {
      let stepped = false;
      // A long stall (a tab in the background) is not caught up step by step.
      for (spare += Math.min(dt, 0.25); spare >= STEP; spare -= STEP) {
        letGo();
        world.step();
        strode = false;
        stepped = true;
      }
      if (!stepped) return;
      for (const prop of props) {
        if (prop.held) continue;
        const t = prop.body.translation();
        if (!prop.led && (!(t.y > PIT) || (prop.inside && !prop.inside(t.x, t.z)))) hold(prop, prop.home.at, prop.home.rot);
        else if (!prop.led && prop.body.isSleeping()) continue;
        else show(prop);
      }
    },
    dispose() {
      world.removeCharacterController(controller);
      world.free();
    },
  };
}
