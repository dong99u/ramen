import * as THREE from "three";
import { affiliationLabel } from "../../shared/festival.js";
import { JUMP, heightAt } from "../../shared/jump.js";
import { AVATAR, contract, fullBowl, world as W } from "../config.js";
import {
  GAZE,
  bodyGoal,
  emptiesHand,
  followLook,
  gazeTurn,
  holdsHead,
  neckTurn,
  springTo,
  steering,
} from "../present/gaze.js";
import { speechSeconds } from "../present/speech.js";
import { SIDES } from "../play/session.js";
import { regularMark } from "../present/tags.js";
import { BITE_TIMING, GUEST_EVENT_CLIP, SEATED, guestBaseClip } from "../present/tables.js";
import { createAnimator } from "./animator.js";
import { createRig, headBearing, releaseHead, turnHead } from "./rig.js";

const SEAT_BLEND_SECONDS = 0.75;
/** How much of the way to the owner a guest's head goes, seated and standing. */
const OWNER_LOOK = { seated: 0.8, standing: 0.5 };
/** Metres above the bowl's foot that a glance at a bowl lands on. */
const BOWL_RIM = 0.06;
/** Metres the head-top socket sits above the crown (the contract's socket_head_top). */
const CROWN = 0.12;
/** Seconds a body takes to turn to someone for a clip they play together, and to turn back. */
const FACING = { in: 0.22, out: 0.3 };
/** Seconds a body takes to slide onto a spot it is settled at (a bench seat, beside the cat), and back off it. */
const SETTLE = { in: 0.45, out: 0.35 };
/**
 * 놀이터 놀이: the ring on the ground under the feet of a guest in a game, in
 * the colour of their side (play/session.js `SIDES`). Metres; `seconds` is
 * how long it takes to open and to close, and `beat` how long one beat of
 * it lasts and how much wider it gets (`pulse`).
 */
const RING = { inner: 0.4, outer: 0.54, lift: 0.03, seconds: 0.22, beat: { seconds: 0.5, grow: 0.6 } };
let ringShape = null;
const ringPaints = new Map();
/**
 * One ring for every guest, and one paint a side: unlit, so it reads the same under a lamp and in the dark, and
 * behind a wall it is not seen. A `dim` one is faint: the side of a guest whose game is over and who did not win it.
 */
function ringPaint(side, dim = false) {
  const key = dim ? `${side}:dim` : side;
  if (!ringPaints.has(key))
    ringPaints.set(key, new THREE.MeshBasicMaterial({ color: SIDES[side].colour, transparent: true, opacity: dim ? 0.34 : 0.92, depthWrite: false, fog: false, toneMapped: false }));
  return ringPaints.get(key);
}
let lessMotion = null;
/** Whether the guest of this page asked for less motion: the ring is then there or not, with no opening. */
const stillRing = () => (lessMotion ??= matchMedia("(prefers-reduced-motion: reduce)")).matches;
function createRing() {
  ringShape ??= new THREE.RingGeometry(RING.inner, RING.outer, 48).rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringShape, ringPaint("wait"));
  ring.position.y = RING.lift;
  ring.renderOrder = 2;
  ring.visible = false;
  return ring;
}
const seatPosition = new THREE.Vector3();
const glancePoint = new THREE.Vector3();
const footL = new THREE.Vector3();
const footR = new THREE.Vector3();
const bearing = { yaw: 0, pitch: 0 };
const CLIPS = contract.clips.guest;

function angleLerp(a, b, k) {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * k;
}

/**
 * One guest drawn from the Guest shape. The local player, remote players and
 * the start-card preview all come through here.
 *
 * sync(guest, pose, dt, t, env) every frame:
 *   pose { x, z, yaw, moving, ... }  live street pose: the guest's own page's
 *        prediction, which has the feet's height in `y` (player/locomotion.js),
 *        or a net sample, which has the `floor` they stand on and is lifted
 *        here along the jumps `leap` was told of
 *   env  { cover, firstPerson, camera, lookTarget, hideTag, hideLift, badge, mark, hideMark, staged, now }
 *        badge is what the name tag carries about the line (present/tables.js lineBadge),
 *        mark { badge, side, dim } what a guest in a 놀이터 놀이 wears (play/playground.js markOf): the
 *        word and its colour on the tag, and a ring of that colour under the feet, which
 *        hideMark takes away with the tag (a hider the 술래 does not see),
 *        staged { lift, spin, wide, tall, fade } how an effect of the game has the body this frame
 *        (play/staging.js bodyAt), drawn at `pose` to the frame, or null,
 *        now the room's clock as the net samples are drawn
 * leap(arc) a jump of a guest drawn from net samples: { at, held } (play/jump.js).
 *   A take-off plays `jump`, the air `jump_air` and a landing `jump_land`;
 *   both feet moments are reported through ctx.onHop.
 * onEvent(event, env) for events that name this guest.
 * glanceAt(glance) turns the head to a Glance from present/gaze.js; the actor
 * reports the two moments only it can see through ctx.onGuestMoment.
 * guest.gaze, the look a seated guest sent to the room, turns the head too.
 * perform(clip) plays a layered clip of the play round and faceTo() turns the
 * body for one; what plays when several things want the body is `bodyGoal`.
 * Each step on the street is reported through ctx.onFootfall.
 */
export function createGuestActor({ guest, model, ctx }) {
  const label = `guest_${guest.look.body}.glb`;
  const rig = createRig(model, label);
  ctx.materials.upgrade(rig.object, { tint: guest.look.scarf });
  ctx.scene.add(rig.object);
  const animator = createAnimator(rig.model, model.animations, {
    loops: contract.clips.guest,
    label,
  });
  const tag = ctx.labels.nameTag(rig.sockets.socket_head_top, guest.name, guest.look.scarf, affiliationLabel(guest.aff), regularMark(guest));
  const breath = ctx.steam.emitter({
    parent: rig.sockets.socket_mouth,
    kind: "breath",
  });
  breath.setActive(false);
  const ring = createRing();
  rig.object.add(ring);
  /** How far open the ring is, 0 to 1, and the paint it was last given. */
  let ringOpen = 0;
  let ringSide = null;
  let ringFloor = 0;
  /** How much of a beat of the ring is left, 1 to 0. */
  let ringBeat = 0;
  const shadowLift = rig.shadow.position.y;
  /** While the body is faded: each of its meshes with the paint its own see-through copy stands in for. */
  let faded = null;

  const street = { x: guest.x, z: guest.z, yaw: guest.yaw };
  const look = { yaw: 0, pitch: 0 };
  const turn = { yaw: { value: 0, speed: 0 }, pitch: { value: 0, speed: 0 } };
  const steer = steering();
  let glance = null;
  let sinceGlance = Infinity;
  let underNoren = null;
  let shotBefore = null;
  let seat = SEATED(guest) ? 1 : 0;
  let seatIndex = guest.stool;
  let breathing = false;
  let blinkTimer = 1 + Math.random() * 4;
  let blink = 0;
  let lift = null;
  let liftOnCamera = false;
  let bite = null;
  let speed = 0;
  let stride = 0;
  let firstPerson = false;
  /** Whether the name tag is down: in a first-person view, or while `env.hideTag` asks (a preview, aiming at the gallery). */
  let tagHidden = false;
  let mouthOpen = 0;
  let smile = 0;
  /** What the face does while a layered clip plays: { clip, smile, mouth }. */
  let face = null;
  /** The body turned and moved for a clip two guests play together: { yaw, x, z, left, k }. */
  let facing = null;
  /** The body drawn where it does not stand, in a looping clip of its own: on the bench, crouched by the cat. */
  let settled = null;
  /** The layered clips of something carried in the right hand, { standing, seated }, or null. */
  let carried = null;
  /** Seconds left of `brace`: the body is taken meanwhile, as by a whole-body clip. */
  let braced = 0;
  let walked = 0;
  const lengthOf = (name) => model.animations.find((clip) => clip.name === name)?.duration ?? 1;
  /** Metres one step covers: half of what the clip's cycle covers at the speed it was made for. */
  const step = {
    walk: (lengthOf("walk") * AVATAR.strideSpeed) / 2,
    run: (lengthOf("run") * AVATAR.runSpeed) / 2,
  };

  /** A whole-body clip of the play round that waits for the mouthful to end: { clip, face, left, seated }. */
  let waiting = null;
  /**
   * 점프: the feet's height and whether they are off the floor on the last
   * frame, the take-offs of the guest's own page seen so far, and the arc a
   * net-drawn guest is on: { at, held, launch, from } on the room's clock,
   * `from` taken from where the body is drawn when the arc begins.
   */
  const air = { y: 0, airborne: false, leaps: 0, arc: null };

  /**
   * Where the feet are on this frame, { y, airborne, took }: `took` on the
   * frame a jump leaves the floor. The guest's own page knows; for anyone
   * else it is the arc of the jump they were told of, or a fall onto a floor
   * that is lower now, or a quick rise onto one that is higher.
   */
  function feetOf(pose, now, dt) {
    if (pose.y !== undefined) {
      const took = (pose.leaps ?? 0) !== air.leaps;
      air.leaps = pose.leaps ?? 0;
      return { y: pose.y, airborne: Boolean(pose.airborne), took };
    }
    const floor = pose.floor ?? 0;
    let took = false;
    if (!air.arc && air.y > floor + JUMP.step) air.arc = { at: now, held: JUMP.holdTicks, launch: false, from: null };
    if (air.arc && now >= air.arc.at) {
      if (air.arc.from === null) {
        air.arc.from = air.y;
        took = air.arc.launch;
      }
      const { y, airborne } = heightAt(now - air.arc.at, { ...air.arc, to: floor });
      if (!airborne) air.arc = null;
      return { y, airborne, took };
    }
    const y = floor > air.y ? Math.min(floor, air.y + (floor - air.y) * Math.min(1, dt * 12) + 0.01) : floor;
    return { y, airborne: false, took };
  }

  /** How much of the body is there, 0 to 1 (an effect of a game fades it from place to place): faded, it wears paints of its own. */
  function fadeTo(amount) {
    if (amount >= 1) {
      if (!faded) return;
      for (const [mesh, paint] of faded) {
        mesh.material.dispose();
        mesh.material = paint;
      }
      faded = null;
      return;
    }
    if (!faded) {
      faded = new Map();
      rig.model.traverse((node) => {
        if (!node.isMesh || Array.isArray(node.material)) return;
        faded.set(node, node.material);
        node.material = node.material.clone();
        node.material.transparent = true;
      });
    }
    for (const mesh of faded.keys()) mesh.material.opacity = amount;
  }

  /** Plays a clip unless `bodyGoal` gives the body to something else. True when it began. */
  function playClip(clip, options = {}) {
    if (!options.layer) {
      animator.play(clip, options);
      return true;
    }
    const full = bite !== null || animator.state.shot !== null || braced > 0;
    if (!bodyGoal({ full, layer: CLIPS[clip]?.layer ?? null }).layer) return false;
    animator.play(clip, options);
    return animator.state.layer === clip;
  }

  /** A whole-body clip of the play round, unless a mouthful has the body. True when it began. */
  function playWhole(clip, from, expression) {
    const full = bite !== null || animator.state.shot !== null;
    if (!bodyGoal({ full, bite: bite !== null }).whole) return false;
    animator.stopLayer();
    animator.play(clip, { from, fade: 0.12 });
    face = expression;
    return true;
  }

  /** Lets a settled body back: with its clip on the way out, or at once when the guest walks off or sits. */
  function unsettle(atOnce = false) {
    settled.out = true;
    if (settled.leave && !atOnce) animator.play(settled.leave, { fade: 0.12 });
    else settled.leave = null;
  }

  rig.object.position.set(street.x, 0, street.z);
  rig.object.rotation.y = street.yaw;
  if (seat) {
    const anchor = ctx.world.seats[seatIndex];
    rig.object.position.set(anchor.position.x, 0, anchor.position.z);
    rig.object.rotation.y = anchor.yaw;
  }

  function ensureLift(env) {
    const wantCamera = Boolean(env.firstPerson && env.camera);
    if (!lift) {
      lift = ctx.modules.eating.createNoodleLift({
        ramen: ctx.ramen,
        materials: ctx.materials,
        scene: ctx.scene,
        steam: ctx.steam,
        quality: ctx.quality,
      });
      liftOnCamera = !wantCamera;
    }
    if (wantCamera !== liftOnCamera && !bite) {
      liftOnCamera = wantCamera;
      if (wantCamera) lift.attachToCamera(env.camera);
      else lift.attach(rig.sockets.socket_hand_R);
    }
  }

  function pointOf(target) {
    if (target.bowl === undefined)
      return ctx.actorOf?.(target.head)?.headPosition(glancePoint) ?? null;
    ctx.world.bowls[target.bowl].getWorldPosition(glancePoint);
    glancePoint.y += BOWL_RIM;
    return glancePoint;
  }

  const actor = {
    id: guest.id,
    rig,
    animator,
    /** The Seat fields of present/gaze.js that only the actor knows. */
    get gaze() {
      const layer = CLIPS[animator.state.layer]?.layer;
      return {
        eating: bite !== null,
        busy: animator.state.shot !== null || holdsHead(layer),
        sinceGlance,
      };
    },
    /** Radians the neck and head are turned right now on top of the clip. */
    get headTurn() {
      return { yaw: look.yaw, pitch: look.pitch };
    },
    glanceAt({ target, delay, duration }) {
      glance = { target, age: -delay, duration, side: 0 };
      sinceGlance = -delay;
    },
    /** Rate the walk or run clip plays at, 0 while standing or seated. */
    get stride() {
      return stride;
    },
    get running() {
      return animator.state.base === "run";
    },
    /** Metres a second the body is drawn moving at. */
    get speed() {
      return speed;
    },
    /**
     * A clip of the play round, `from` seconds in. `smile` and `mouth` (0..1)
     * are what the face does meanwhile. False when it did not begin: a layered
     * clip never interrupts a bite or a whole-body clip, and a whole-body clip
     * (the contract gives it no `layer`) never interrupts a bite.
     */
    perform(clip, { from = 0, smile: grin = 0, mouth = 0, wait = 0 } = {}) {
      const expression = grin || mouth ? { clip, smile: grin, mouth } : null;
      if (CLIPS[clip]?.layer) {
        if (!playClip(clip, { layer: true, from })) return false;
        face = expression;
        return true;
      }
      // A clip of the whole body. In a mouthful it waits up to `wait` seconds
      // for the mouthful to end, and is not played at all after that.
      if (playWhole(clip, from, expression)) return true;
      if (wait > 0) waiting = { clip, face: expression, left: wait, seated: seat > 0.5 };
      return false;
    },
    /**
     * Turns the drawn body to `yaw` and moves it by { x, z } metres for
     * `seconds`, then lets it back: two guests facing each other for a clip
     * they play together. It is drawing only; a guest who walks off has their
     * body back at once. `clip` names a whole-body clip the turn goes with;
     * any other whole-body clip takes the body back.
     */
    faceTo({ yaw, x = 0, z = 0, seconds, clip = null }) {
      facing = { yaw, x, z, left: seconds, clip, k: facing?.k ?? 0 };
    },
    /**
     * Takes the body for `seconds` for something that is about to land on it
     * (the owner's ladle, aimed at a head that sits as the looping clip has
     * it). It is `full` for `bodyGoal` as under a whole-body clip: a layered
     * clip stops and none begins, the head comes back to straight ahead, and
     * a turn of the body is let back. What is carried stays in the hand, and
     * a mouthful goes on.
     */
    brace(seconds) {
      braced = seconds;
    },
    /** World position of the right hand, where a clap or a slap sounds. */
    handPosition(out) {
      return rig.sockets.socket_hand_R.getWorldPosition(out);
    },
    /** World position of the lips. */
    mouthPosition(out) {
      return rig.sockets.socket_mouth.getWorldPosition(out);
    },
    /** World position of the top of the skull: the socket above the head sits `CROWN` metres over it. */
    crownPosition(out) {
      rig.sockets.socket_head_top.updateWorldMatrix(true, false);
      const m = rig.sockets.socket_head_top.matrixWorld.elements;
      const height = Math.hypot(m[4], m[5], m[6]) || 1;
      return out.set(
        m[12] - (m[4] / height) * CROWN,
        m[13] - (m[5] / height) * CROWN,
        m[14] - (m[6] / height) * CROWN,
      );
    },
    /** The socket a name tag hangs from: where a thing shown over the head is put. */
    get headTop() {
      return rig.sockets.socket_head_top;
    },
    get seatBlend() {
      return seat;
    },
    /** The name tag's box on the canvas in CSS pixels, or null while it is not shown. */
    get tagBox() {
      return tag.box;
    },
    /** Whether the name tag carries the red seal of a full 고슈인초. */
    get seal() {
      return tag.seal;
    },
    /** What the name tag carries about the line or the game right now, or null. */
    get badge() {
      return tag.badge;
    },
    /** 놀이터 놀이: the side this guest is marked as, on the tag and by the ring under their feet, { side, ring }, or null. */
    get mark() {
      return tag.side ? { side: tag.side, ring: ring.visible } : null;
    },
    get eating() {
      return bite !== null;
    },
    /** Seconds into the running bite, 0 when not eating. */
    get biteTime() {
      return bite ? bite.time : 0;
    },
    /** Bites shown in the bowl: the snapshot count, held one higher until the noodles leave. */
    shownRemaining(guestNow) {
      if (bite && bite.time < bite.timing.bowlChanges)
        return Math.min(fullBowl, bite.remaining + 1);
      return guestNow.visit.remaining;
    },
    /** True while the noodle lift holds this guest's bowl up for a sip. */
    get sipping() {
      return Boolean(bite?.sip && lift?.busy !== false);
    },
    /** 0..1 head dip over a bite, for the close-up camera. */
    biteDip() {
      if (!bite) return 0;
      const k = Math.min(1, bite.time / bite.timing.duration);
      return Math.sin(Math.PI * k) ** 2;
    },
    /** 0..1 while the bowl is at the lips during a sip, for the close-up camera. */
    sipLift() {
      if (!bite?.sip) return 0;
      const { dip, mouth, swallow, duration } = bite.timing;
      const rise = THREE.MathUtils.smoothstep(bite.time, dip * 0.25, mouth - 0.15);
      const fall = THREE.MathUtils.smoothstep(bite.time, swallow - 0.25, duration - 0.15);
      return rise * (1 - fall);
    },
    headPosition(out) {
      return rig.bones.Head.getWorldPosition(out);
    },
    /** 점프: a jump of this guest, drawn on its arc from `at` on the room's clock (see `feetOf`). */
    leap({ at, held }) {
      air.arc = { at, held, launch: true, from: null };
    },
    /** True while the feet are off the floor. */
    get airborne() {
      return air.airborne;
    },
    /**
     * Draws the body at a spot in a looping clip of its own, or lets it back
     * with null: { x, z, yaw, clip, enter, leave, seconds, from, hands }.
     * `enter` and `leave` are one-shot clips on the way in and out, `seconds`
     * how long the looping clip is held before `leave` (absent: until it is
     * let back), `from` the seconds of all that already gone, `hands` whether
     * the clip needs the hands empty. The guest stands where they stood all
     * the while: it is drawing only, and walking off takes the body back.
     */
    settle(spot) {
      if (!spot) {
        if (settled && !settled.out) unsettle();
        return;
      }
      const from = spot.from ?? 0;
      const entering = spot.enter ? lengthOf(spot.enter) : 0;
      settled = {
        ...spot,
        k: settled?.k ?? 0,
        out: false,
        left: spot.seconds === undefined ? Infinity : entering + spot.seconds - from,
      };
      if (spot.enter && from < entering) animator.play(spot.enter, { fade: 0.12, from });
    },
    /**
     * The page was not drawn for `seconds`, and the clock of `sync` stood
     * still: a spot the body was settled at for a time has that much less of
     * it, and one whose time ran out meanwhile, or that it was already
     * leaving, is given up at once with no clip on the way out. A spot held
     * until it is let back (a bench seat) is the snapshot's to end.
     */
    away(seconds) {
      if (!settled) return;
      if (!settled.out && (settled.left -= seconds) > 0) return;
      for (const clip of [settled.enter, settled.leave]) if (clip) animator.stopShot(clip);
      settled = null;
    },
    /** The looping clip the body is settled in, or null. */
    get settledIn() {
      return settled && !settled.out ? settled.clip : null;
    },
    /** True while a clip the body is settled in has the hands: what they carry is put away. */
    get handsBusy() {
      return Boolean(settled?.hands);
    },
    /**
     * Something in the right hand: `{ standing, seated }` name the looping
     * layered clips that hold it, null takes it away. The arm keeps that pose
     * under the walk and between one-shot clips of the same arm, and gives it
     * up for a bite and for any clip of the whole body.
     */
    carry(clips) {
      carried = clips;
    },
    /** The socket in the right fist: what is carried hangs here. */
    get grip() {
      return rig.sockets.socket_grip_R;
    },
    sync(guestNow, pose, dt, t, env) {
      const seated = SEATED(guestNow);
      if (seated) seatIndex = guestNow.stool;
      let feet = { y: 0, airborne: false, took: false };
      if (pose) {
        const jumped = Math.hypot(pose.x - street.x, pose.z - street.z) > 4;
        // A guest the room put somewhere else is put down there, not dropped onto it.
        if (jumped) Object.assign(air, { y: pose.y ?? pose.floor ?? 0, arc: null });
        if (!seated) feet = feetOf(pose, env.now ?? 0, dt);
        // A body an effect of a game carries is drawn where the effect has it, to the frame, and is not walking there.
        const snap = jumped || env.staged ? 1 : Math.min(1, dt * 14);
        const before = { x: street.x, z: street.z };
        street.x += (pose.x - street.x) * snap;
        street.z += (pose.z - street.z) * snap;
        street.yaw = angleLerp(street.yaw, pose.yaw, Math.min(1, dt * 10));
        const travelled = env.staged ? 0 : Math.hypot(street.x - before.x, street.z - before.z);
        const moved = travelled / Math.max(dt, 1e-4);
        speed += (moved - speed) * Math.min(1, dt * 8);
        walked = jumped || seated ? 0 : walked + travelled;
        // A jump is the room placing the guest, not the guest walking in.
        const under = street.z < W.norenZ;
        const walkedIn = under && underNoren === false && !jumped && !seated;
        underNoren = under;
        if (walkedIn && Math.abs(street.x) < W.canopy.maxX)
          ctx.onGuestMoment?.({ kind: "entered", id: guest.id, x: street.x });
      }
      seat = THREE.MathUtils.clamp(
        seat + ((seated ? 1 : -1) * dt) / SEAT_BLEND_SECONDS,
        0,
        1,
      );
      const ease = seat * seat * (3 - 2 * seat);
      if (seatIndex !== null && seatIndex !== undefined && ease > 0) {
        const anchor = ctx.world.seats[seatIndex];
        seatPosition.set(anchor.position.x, 0, anchor.position.z);
        rig.object.position.set(
          THREE.MathUtils.lerp(street.x, seatPosition.x, ease),
          feet.y * (1 - ease),
          THREE.MathUtils.lerp(street.z, seatPosition.z, ease),
        );
        rig.object.rotation.y = angleLerp(street.yaw, anchor.yaw, ease);
      } else {
        rig.object.position.set(street.x, feet.y, street.z);
        rig.object.rotation.y = street.yaw;
      }
      // 놀이터 놀이: an effect of the game has the body (vfx/gamefx.js): lifted, turned, squashed and faded as it says, its shadow left on the ground.
      const { lift: lifted = 0, spin = 0, wide = 1, tall = 1, fade = 1 } = env.staged ?? {};
      rig.object.position.y += lifted;
      rig.object.rotation.y += spin;
      rig.object.scale.set(wide, tall, wide);
      rig.shadow.position.y = (shadowLift - lifted) / tall;
      fadeTo(fade);
      const landed = air.airborne && !feet.airborne;
      Object.assign(air, { y: feet.y, airborne: feet.airborne });
      if (feet.took) {
        animator.play("jump", { fade: 0.08 });
        ctx.onHop?.({ id: guest.id, x: street.x, y: feet.y, z: street.z, landed: false });
      }
      if (landed) {
        // On the move the legs go straight back to the walk; standing, the knees take the weight.
        if (!pose?.moving) animator.play("jump_land", { fade: 0.05 });
        ctx.onHop?.({ id: guest.id, x: street.x, y: feet.y, z: street.z, landed: true });
      }

      braced = Math.max(0, braced - dt);
      if (settled) {
        if (!settled.out && (settled.left -= dt) <= 0) unsettle();
        if (!settled.out && (seated || pose?.moving)) unsettle(true);
        // The body keeps the spot until the clip on the way out is over, then goes back to where it stands.
        const rising = settled.out && settled.leave && animator.state.shot === settled.leave;
        const toward = settled.out && !rising ? -dt / SETTLE.out : dt / SETTLE.in;
        settled.k = THREE.MathUtils.clamp(settled.k + toward, 0, 1);
        const there = settled.k * settled.k * (3 - 2 * settled.k);
        rig.object.position.x = THREE.MathUtils.lerp(rig.object.position.x, settled.x, there);
        rig.object.position.y *= 1 - there;
        rig.object.position.z = THREE.MathUtils.lerp(rig.object.position.z, settled.z, there);
        rig.object.rotation.y = angleLerp(rig.object.rotation.y, settled.yaw, there);
        if (settled.out && settled.k === 0) settled = null;
      }

      if (facing) {
        facing.left -= dt;
        // The turn belongs to the layered clip: a bite or a whole-body clip that takes the body takes it back.
        const shot = animator.state.shot;
        const held =
          facing.left > FACING.out &&
          !(pose?.moving && !seated) &&
          bite === null &&
          braced === 0 &&
          (shot === null || shot === facing.clip);
        facing.k = THREE.MathUtils.clamp(
          facing.k + (held ? dt / FACING.in : -dt / FACING.out),
          0,
          1,
        );
        const turned = facing.k * facing.k * (3 - 2 * facing.k);
        rig.object.rotation.y = angleLerp(rig.object.rotation.y, facing.yaw, turned);
        rig.object.position.x += facing.x * turned;
        rig.object.position.z += facing.z * turned;
        if (!held && facing.k === 0) facing = null;
      }

      if (settled && !settled.out) animator.setBase(settled.clip, SETTLE.in);
      else animator.setBase(guestBaseClip(guestNow, pose && { ...pose, airborne: feet.airborne }, env.cover));
      const base = animator.state.base;
      stride =
        base === "walk"
          ? THREE.MathUtils.clamp(speed / AVATAR.strideSpeed, 0.5, 1.8)
          : base === "run"
            ? THREE.MathUtils.clamp(speed / AVATAR.runSpeed, 0.6, 1.3)
            : 0;
      if (stride) animator.setSpeed(stride);
      const pace = step[base];
      if (!pace) walked = 0;
      else if (walked >= pace) {
        walked %= pace;
        // The foot that is down is the lower one.
        rig.bones["Foot.L"].getWorldPosition(footL);
        rig.bones["Foot.R"].getWorldPosition(footR);
        const down = footL.y < footR.y ? footL : footR;
        ctx.onFootfall?.({ id: guest.id, x: down.x, z: down.z, running: base === "run" });
      }

      releaseHead(rig, look);
      animator.update(dt);
      const shot = animator.state.shot;
      if (shot === "satisfied" && shotBefore !== shot && seated)
        ctx.onGuestMoment?.({ kind: "finished", id: guest.id });
      shotBefore = shot;

      // The eat, sip and one-shot clips own the head: while one runs the goal
      // is the clip's own pose and the turn eases off before the head dips.
      const free = !bite && shot === null && braced === 0;
      const layer = CLIPS[animator.state.layer]?.layer ?? null;
      let listen = null;
      if (free && env.lookTarget) {
        const weight = seated ? OWNER_LOOK.seated : OWNER_LOOK.standing;
        const toward = neckTurn(headBearing(rig, env.lookTarget, bearing));
        listen = { yaw: toward.yaw * weight, pitch: toward.pitch * weight };
      }
      sinceGlance += dt;
      let glimpse = null;
      if (glance && (glance.age += dt) >= 0) {
        const point =
          glance.age < glance.duration && free && seated ? pointOf(glance.target) : null;
        if (!point) glance = null;
        // The guest's own head is the first-person camera's anchor, so it only
        // turns while the body is drawn.
        else if (!env.firstPerson) {
          glimpse = neckTurn(headBearing(rig, point, bearing), glance.side);
          glance.side = glimpse.side;
        }
      }
      // 시선: the guest's own look comes from the room, the same for the guest's
      // own body as for everyone watching it.
      const own = followLook(steer, gazeTurn(seated ? guestNow.gaze : null), look, dt);
      const { layer: layered, head: goal } = bodyGoal({
        full: !free,
        layer,
        look: own,
        glance: glimpse,
        listen,
      });
      if (layer !== null && !layered) animator.stopLayer();
      if (face && animator.state.layer !== face.clip && shot !== face.clip) face = null;
      if (waiting && (waiting.left -= dt) <= 0) waiting = null;
      // The pose the clip was made for is the one the guest had when it was asked for.
      if (waiting && seated !== waiting.seated) waiting = null;
      if (waiting && playWhole(waiting.clip, 0, waiting.face)) waiting = null;
      const { neck } = GAZE;
      look.yaw = THREE.MathUtils.clamp(springTo(turn.yaw, goal.yaw, dt).value, -neck.yaw, neck.yaw);
      look.pitch = THREE.MathUtils.clamp(springTo(turn.pitch, goal.pitch, dt).value, -neck.up, neck.down);
      turnHead(rig, look);

      if (bite) {
        bite.time += dt;
        const { timing } = bite;
        const open =
          bite.time > timing.mouth - 0.25 && bite.time < timing.swallow - 0.3 ? 1 : 0;
        mouthOpen += (open - mouthOpen) * Math.min(1, dt * 12);
        if (bite.time >= timing.duration) bite = null;
      } else mouthOpen += ((face?.mouth ?? 0) - mouthOpen) * Math.min(1, dt * 12);
      rig.setMorph("mouth_open", mouthOpen);
      const content =
        animator.state.shot === "satisfied" ||
        (animator.state.shot === null && guestNow.visit.phase === "finished");
      const happy = Math.max(content ? 1 : 0, face?.smile ?? 0);
      smile += (happy - smile) * Math.min(1, dt * 4);
      rig.setMorph("smile", smile);

      blinkTimer -= dt;
      if (blinkTimer < 0) {
        blinkTimer = 2.2 + Math.random() * 3.5;
        blink = 0.16;
      }
      blink = Math.max(0, blink - dt);
      rig.setMorph("blink", blink > 0 ? Math.sin((blink / 0.16) * Math.PI) : 0);

      const wantBreath = env.cover < 0.5 && !env.firstPerson;
      if (wantBreath !== breathing) {
        breathing = wantBreath;
        breath.setActive(breathing);
      }

      if (seated && seat > 0.6) ensureLift(env);
      else if (!seated && lift) {
        lift.dispose();
        lift = null;
      }
      const over = animator.state.layer;
      // What is carried has the hand, so the chopsticks are down; a bite and a clip of the whole body take the arm.
      const holding = carried !== null && bite === null && animator.state.shot === null && !settled?.hands;
      animator.setHold(holding ? (seat > 0.5 ? carried.seated : carried.standing) : null, over === null);
      lift?.setHeld?.(
        (guestNow.visit.phase === "served" && !carried && !emptiesHand(over, CLIPS[over]?.layer)) || bite !== null,
      );
      lift?.update(dt, t);
      if (lift && env.hideLift && !bite) lift.object.visible = false;

      if (env.firstPerson !== firstPerson) {
        firstPerson = Boolean(env.firstPerson);
        rig.setBodyVisible(!firstPerson);
        rig.shadow.visible = !firstPerson;
      }
      const hideTag = firstPerson || Boolean(env.hideTag);
      if (hideTag !== tagHidden) {
        tagHidden = hideTag;
        tag.setVisible(!hideTag);
      }
      rig.shadow.material.opacity = 0.5 - 0.2 * seat;
      tag.setBadge(env.mark?.badge ?? env.badge ?? null, env.mark?.side ?? null, Boolean(env.mark?.dim));
      // The ring opens and closes; a guest who asked for less motion has it there or not.
      const marked = env.mark && !env.hideMark && !firstPerson ? env.mark.side : null;
      const paint = marked ? ringPaint(marked, Boolean(env.mark.dim)) : null;
      if (paint && paint !== ringSide) {
        ringSide = paint;
        ring.material = paint;
      }
      ringOpen = stillRing() ? (marked ? 1 : 0) : Math.min(1, Math.max(0, ringOpen + (marked ? dt : -dt) / RING.seconds));
      ring.visible = ringOpen > 0.01;
      // It lies on the ground the guest stands on, and stays there under a jump.
      ringBeat = stillRing() ? 0 : Math.max(0, ringBeat - dt / RING.beat.seconds);
      if (ring.visible) {
        ring.scale.setScalar(((0.55 + 0.45 * ringOpen * (2 - ringOpen)) * (1 + RING.beat.grow * Math.sin(ringBeat * Math.PI))) / wide);
        if (!air.airborne) ringFloor = rig.object.position.y - lifted;
        ring.position.y = (RING.lift + ringFloor - rig.object.position.y) / tall;
      }
      // 고슈인: the mark of a full book is part of the look, and may come while the guest is here.
      tag.setSeal(guestNow.look?.seal === true);
    },
    onEvent(event, env = {}) {
      const map = GUEST_EVENT_CLIP[event.kind];
      if (map) {
        const { clip, ...options } = map(event);
        playClip(clip, options);
      }
      if (event.kind === "bite") {
        const timing = event.sip ? BITE_TIMING.sip : BITE_TIMING.eat;
        bite = { time: 0, timing, remaining: event.remaining, sip: Boolean(event.sip) };
        if (lift && env.bowl) {
          Promise.resolve(
            lift.play({
              from: env.bowl.noodleAnchor,
              to: liftOnCamera
                ? ((bite.sip ? env.sipTarget : null) ?? null)
                : rig.sockets.socket_mouth,
              duration: timing.duration,
              sip: bite.sip,
              bowl: env.bowl,
            }),
          ).catch(() => {});
        }
      }
      if (event.kind === "said" && event.text)
        ctx.labels.bubble(rig.sockets.socket_head_top, event.text, {
          seconds: speechSeconds(event.text),
          aside: false,
        });
      if (event.kind === "stood") bite = null;
    },
    /** 놀이터 놀이: the ring under this guest's feet beats once. */
    pulse() {
      ringBeat = 1;
    },
    /** Takes this guest's words off the screen at once. */
    hush() {
      ctx.labels.hush(rig.sockets.socket_head_top);
    },
    dispose() {
      fadeTo(1);
      tag.dispose();
      breath.dispose();
      lift?.dispose();
      animator.dispose();
      rig.dispose();
    },
  };
  tag.setVisible(!guest.preview);
  return actor;
}
