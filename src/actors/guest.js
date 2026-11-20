import * as THREE from "three";
import { AVATAR, contract, fullBowl, world as W } from "../config.js";
import { GAZE, followLook, gazeTurn, headGoal, neckTurn, springTo, steering } from "../present/gaze.js";
import { speechSeconds } from "../present/speech.js";
import { BITE_TIMING, GUEST_EVENT_CLIP, SEATED, guestBaseClip } from "../present/tables.js";
import { createAnimator } from "./animator.js";
import { createRig, headBearing, releaseHead, turnHead } from "./rig.js";

const SEAT_BLEND_SECONDS = 0.75;
/** How much of the way to the owner a guest's head goes, seated and standing. */
const OWNER_LOOK = { seated: 0.8, standing: 0.5 };
/** Metres above the bowl's foot that a glance at a bowl lands on. */
const BOWL_RIM = 0.06;
const seatPosition = new THREE.Vector3();
const glancePoint = new THREE.Vector3();
const bearing = { yaw: 0, pitch: 0 };

function angleLerp(a, b, k) {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * k;
}

/**
 * One guest drawn from the Guest shape. The local player, remote players and
 * the start-card preview all come through here.
 *
 * sync(guest, pose, dt, t, env) every frame:
 *   pose { x, z, yaw, moving }  live street pose (own prediction or net sample)
 *   env  { cover, firstPerson, camera, lookTarget, hideTag, hideLift, badge }
 *        badge is what the name tag carries about the line (present/tables.js lineBadge)
 * onEvent(event, env) for events that name this guest.
 * glanceAt(glance) turns the head to a Glance from present/gaze.js; the actor
 * reports the two moments only it can see through ctx.onGuestMoment.
 * guest.gaze, the look a seated guest sent to the room, turns the head too.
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
  const tag = ctx.labels.nameTag(rig.sockets.socket_head_top, guest.name, guest.look.scarf);
  const breath = ctx.steam.emitter({
    parent: rig.sockets.socket_mouth,
    kind: "breath",
  });
  breath.setActive(false);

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
  let mouthOpen = 0;
  let smile = 0;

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
      return { eating: bite !== null, busy: animator.state.shot !== null, sinceGlance };
    },
    /** Radians the neck and head are turned right now on top of the clip. */
    get headTurn() {
      return { yaw: look.yaw, pitch: look.pitch };
    },
    glanceAt({ target, delay, duration }) {
      glance = { target, age: -delay, duration, side: 0 };
      sinceGlance = -delay;
    },
    /** Rate the walk clip plays at, 0 while standing or seated. */
    get stride() {
      return stride;
    },
    get seatBlend() {
      return seat;
    },
    /** What the name tag carries about the line right now, or null. */
    get badge() {
      return tag.badge;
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
    sync(guestNow, pose, dt, t, env) {
      const seated = SEATED(guestNow);
      if (seated) seatIndex = guestNow.stool;
      if (pose) {
        const jumped = Math.hypot(pose.x - street.x, pose.z - street.z) > 4;
        const snap = jumped ? 1 : Math.min(1, dt * 14);
        const before = { x: street.x, z: street.z };
        street.x += (pose.x - street.x) * snap;
        street.z += (pose.z - street.z) * snap;
        street.yaw = angleLerp(street.yaw, pose.yaw, Math.min(1, dt * 10));
        const moved = Math.hypot(street.x - before.x, street.z - before.z) / Math.max(dt, 1e-4);
        speed += (moved - speed) * Math.min(1, dt * 8);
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
          0,
          THREE.MathUtils.lerp(street.z, seatPosition.z, ease),
        );
        rig.object.rotation.y = angleLerp(street.yaw, anchor.yaw, ease);
      } else {
        rig.object.position.set(street.x, 0, street.z);
        rig.object.rotation.y = street.yaw;
      }

      animator.setBase(guestBaseClip(guestNow, pose, env.cover));
      stride =
        animator.state.base === "walk"
          ? THREE.MathUtils.clamp(speed / AVATAR.strideSpeed, 0.5, 1.8)
          : 0;
      if (stride) animator.setSpeed(stride);

      releaseHead(rig, look);
      animator.update(dt);
      const shot = animator.state.shot;
      if (shot === "satisfied" && shotBefore !== shot && seated)
        ctx.onGuestMoment?.({ kind: "finished", id: guest.id });
      shotBefore = shot;

      // The eat, sip and one-shot clips own the head: while one runs the goal
      // is the clip's own pose and the turn eases off before the head dips.
      const free = !bite && shot === null;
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
      const goal = headGoal({ free, look: own, glance: glimpse, listen });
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
      } else mouthOpen += (0 - mouthOpen) * Math.min(1, dt * 12);
      rig.setMorph("mouth_open", mouthOpen);
      const happy = animator.state.shot === "satisfied" || animator.state.shot === null && guestNow.visit.phase === "finished" ? 1 : 0;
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
      lift?.setHeld?.(guestNow.visit.phase === "served" || bite !== null);
      lift?.update(dt, t);
      if (lift && env.hideLift && !bite) lift.object.visible = false;

      if (env.firstPerson !== firstPerson) {
        firstPerson = Boolean(env.firstPerson);
        rig.setBodyVisible(!firstPerson);
        rig.shadow.visible = !firstPerson;
        tag.setVisible(!firstPerson && !env.hideTag);
      }
      rig.shadow.material.opacity = 0.5 - 0.2 * seat;
      tag.setBadge(env.badge ?? null);
    },
    onEvent(event, env = {}) {
      const map = GUEST_EVENT_CLIP[event.kind];
      if (map) {
        const { clip, ...options } = map(event);
        animator.play(clip, options);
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
    /** Takes this guest's words off the screen at once. */
    hush() {
      ctx.labels.hush(rig.sockets.socket_head_top);
    },
    dispose() {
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
