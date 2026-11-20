import * as THREE from "three";
import { contract } from "../config.js";
import {
  CLEARING,
  OWNER_CLIPS,
  OWNER_LINE,
  OWNER_MODE,
  OWNER_SPEECH,
  OWNER_STAGE,
  OWNER_TURN,
  OWNER_TURN_PATIENCE,
  clearingX,
  ownerRestX,
  ownerStage,
  speakingTime,
} from "../present/tables.js";
import { VFX } from "../present/look.js";
import { createAnimator } from "./animator.js";
import { aimHead, createRig, releaseHead } from "./rig.js";

const WALK_SPEED = 1.3;
/** Ground speed his walk clips cover at rate 1, and his side-step clips. */
const WALK_CLIP_SPEED = 1.0;
const SIDESTEP_SPEED = 0.6;
const SIDESTEP_REACH = 1.2;
/**
 * A move along the counter this short is made leaning on it, hands where they
 * are: the side-step clips drop his arms, which reads as a flinch every time a
 * guest turns to the next plaque.
 */
const LEAN_REACH = 0.45;
/**
 * How far behind owner_idle he rests. On the line itself his fingertips reach
 * z 0.41, under the rim of a bowl at bowlZ, and he fills the seated view.
 * From here his fingers lie on the counter's inner edge and stop 8 cm short
 * of a bowl. Serving happens from the owner_idle line, where the serve clip
 * expects him.
 */
const OWNER_REST_BACK = 0.1;
const target = new THREE.Vector3();
const stoolSpot = new THREE.Vector3();
const a = new THREE.Vector3();
const b = new THREE.Vector3();

function angleLerp(from, to, k) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * k;
}

/**
 * His talk gesture. owner.glb has no talking clip, and its mouth_open morph
 * only opens a sliver of the mouth card, so he speaks with his head: his gaze
 * dips `drop` metres at the listener as he starts a line and half as far once
 * more `again` seconds in.
 */
const NOD = { drop: 0.22, seconds: 0.6, again: 1.2 };
const dip = (seconds) => Math.sin(Math.min(1, Math.max(0, seconds / NOD.seconds)) * Math.PI);
const nod = (seconds) => dip(seconds) + 0.5 * dip(seconds - NOD.again);

/**
 * The owner, driven by snapshot.owner { mode, guestId, dish, until } and events.
 * `view` is what the presentation made of it:
 *   { mode, stage, spot, arrived, clip, holding: guestId|null,
 *     said: { kind, text }|null, talkingTo: guestId|null, clearing: stool|null }
 * `stage` comes from ownerStage() and decides where the bowl is.
 *
 * While he says a line he turns to the guest it is for and nods.
 * A `news` line never cuts another bubble short: it waits for its turn.
 * So do his lines about the line (OWNER_TURN), each until the one before it
 * has been said.
 */
export function createOwnerActor({ model, ctx }) {
  const rig = createRig(model, "owner.glb");
  ctx.materials.upgrade(rig.object);
  ctx.scene.add(rig.object);
  const animator = createAnimator(rig.model, model.animations, {
    loops: contract.clips.owner,
    label: "owner.glb",
  });
  const stoolX = ctx.world.seats.map((seat) => seat.position.x);
  const plaqueX = Object.fromEntries(
    Object.entries(ctx.world.plaques).map(([dish, node]) => [dish, node.getWorldPosition(new THREE.Vector3()).x]),
  );
  const idle = ctx.world.ownerIdle;
  const cook = ctx.world.ownerCook;
  const floorY = idle.position.y;
  const restZ = idle.position.z - OWNER_REST_BACK;
  rig.object.position.set(idle.position.x, floorY, restZ);
  rig.object.rotation.y = idle.yaw;
  animator.setBase("idle");

  const carry = new THREE.Object3D();
  carry.name = "owner-carry";
  ctx.scene.add(carry);
  carry.position.copy(rig.object.position).setY(1.1);

  const pots = ctx.world.potSteam.map((node, i) =>
    ctx.steam.emitter({ parent: node, kind: "pot", scale: i === 0 ? 1 : 0.85 }),
  );
  const bursts = ctx.world.potSteam.map((node) =>
    ctx.steam.emitter({ parent: node, kind: "burst", rate: 0 }),
  );
  const kettle = ctx.steam.emitter({ parent: ctx.world.kettleSteam, kind: "kettle" });

  const look = { yaw: 0, pitch: 0 };
  const view = {
    mode: "idle",
    stage: null,
    spot: "idle",
    arrived: true,
    clip: "idle",
    holding: null,
    said: null,
    talkingTo: null,
    clearing: null,
  };
  let yaw = idle.yaw;
  let burstTimer = 0;
  let wipeTimer = 9;
  let stageKey = "";
  let smile = 0.25;
  let blinkTimer = 2;
  let blink = 0;
  let potLevel = VFX.potIdle;
  let trip = 0;
  let clock = 0;
  let quietAt = 0;
  let news = null;
  let chore = null;
  let turns = [];
  const talk = { from: 0, until: 0, to: null };

  function say(kind, event) {
    const line = OWNER_LINE[kind]?.(event);
    if (!line) return;
    const seconds = OWNER_SPEECH.seconds[kind] ?? OWNER_SPEECH.bubble;
    ctx.labels.bubble(rig.sockets.socket_head_top, line, {
      seconds,
      tone: "owner",
      key: "owner",
    });
    quietAt = clock + seconds;
    talk.from = clock;
    talk.until = clock + speakingTime(line, seconds);
    talk.to = event?.id ?? null;
    view.said = { kind, text: line };
    ctx.onOwnerLine?.(kind, line, rig.sockets.socket_mouth);
  }

  /** Says a line of OWNER_TURN now, or once he has finished the line he is saying. */
  function inTurn(kind, event) {
    if (!OWNER_LINE[kind]?.(event)) return;
    if (clock < talk.until || turns.length) turns.push({ kind, event, age: 0 });
    else say(kind, event);
  }

  function enterStage(stage, guest) {
    const rule = OWNER_STAGE[stage];
    if (rule.shot) animator.play(rule.shot, { fade: 0.2 });
    if (stage === "cook") burstTimer = 0.5;
    if (stage === "carry") bursts[1].puff(0.6);
    ctx.onOwnerStage?.(stage, guest);
  }

  return {
    rig,
    animator,
    view,
    carry,
    position: rig.object.position,
    sync(owner, guests, dt, t, serverNow) {
      const guest = guests.find((item) => item.id === owner.guestId) ?? null;
      const left = (owner.until - serverNow) / 1000;
      const position = rig.object.position;
      view.mode = owner.mode;
      clock = t;
      if (chore) {
        chore.age += dt;
        const done = chore.age >= CLEARING.seconds && chore.wiped >= CLEARING.least;
        const order = owner.mode === "cooking" || owner.mode === "serving";
        if (done || chore.age > CLEARING.longest || order) chore = null;
      }
      if (news) {
        news.age += dt;
        if (news.age > OWNER_SPEECH.patience) news = null;
        else if (clock >= quietAt && owner.mode === "idle" && !chore) {
          const held = news.event;
          news = null;
          say("news", held);
        }
      }
      if (turns.length) {
        for (const turn of turns) turn.age += dt;
        turns = turns.filter((turn) => turn.age <= OWNER_TURN_PATIENCE);
        if (turns.length && clock >= talk.until) {
          const next = turns.shift();
          say(next.kind, next.event);
        }
      }
      const talking = clock < talk.until;
      view.talkingTo = talking ? talk.to : null;
      view.clearing = chore ? chore.stool : null;

      let stage = null;
      if (guest && guest.stool !== null && guest.stool !== undefined) {
        ctx.world.bowls[guest.stool].getWorldPosition(stoolSpot);
        stoolSpot.set(stoolSpot.x, floorY, idle.position.z);
        const walk =
          Math.hypot(stoolSpot.x - cook.position.x, stoolSpot.z - cook.position.z) /
          WALK_SPEED;
        stage = ownerStage(owner, left, walk);
      }
      const key = stage ? `${owner.guestId}:${stage}` : "";
      if (key !== stageKey) {
        if (stage) enterStage(stage, guest);
        stageKey = key;
      }
      view.stage = stage;
      view.holding = stage && OWNER_STAGE[stage].holds ? owner.guestId : null;

      const spot = stage
        ? OWNER_STAGE[stage].spot
        : (OWNER_MODE[owner.mode]?.spot ?? "idle");
      let face = idle.yaw;
      if (spot === "cook") {
        target.set(cook.position.x, floorY, cook.position.z);
        face = cook.yaw;
      } else if (spot === "stool") target.copy(stoolSpot);
      else {
        const rest = ownerRestX(guests, stoolX, idle.position.x, plaqueX);
        target.set(chore ? clearingX(rest, stoolX[chore.stool], chore.by) : rest, floorY, restZ);
      }
      view.spot = spot;

      const dx = target.x - position.x;
      const dz = target.z - position.z;
      const distance = Math.hypot(dx, dz);
      const arrived = distance < 0.04;
      view.arrived = arrived;
      trip = arrived ? 0 : Math.max(trip, distance);
      const lean = !view.holding && spot === "idle" && trip <= LEAN_REACH;
      const moving = !arrived && distance > 0.1 && !lean;
      const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const shuffle =
        moving && distance <= SIDESTEP_REACH && Math.abs(across) > Math.abs(along);
      let pace = shuffle || lean ? SIDESTEP_SPEED : WALK_SPEED;
      if (!arrived) {
        if (stage === "carry") {
          const deadline = owner.mode === "cooking" ? left : left - OWNER_CLIPS.serve;
          pace = Math.max(pace * 0.75, distance / Math.max(0.1, deadline));
        } else if (stage === "serve" || stage === "set") pace = 3;
        const stride = Math.min(distance, Math.min(pace, 3) * dt);
        position.x += (dx / distance) * stride;
        position.z += (dz / distance) * stride;
        if (distance > SIDESTEP_REACH) face = angleLerp(face, Math.atan2(dx, dz), 0.55);
      }
      yaw = angleLerp(yaw, face, Math.min(1, dt * 7));
      rig.object.rotation.y = yaw;

      let base = "idle";
      if (shuffle)
        base = (view.holding ? "sidestep" : "sidestep_free") + (across > 0 ? "_L" : "_R");
      else if (moving) base = view.holding ? "walk" : "walk_free";
      else if (stage && OWNER_STAGE[stage].base) base = OWNER_STAGE[stage].base;
      else if (chore) {
        base = "wipe";
        chore.wiped += dt;
      } else if (owner.mode === "idle" && talking) wipeTimer = Math.max(wipeTimer, 3);
      else if (owner.mode === "idle") {
        wipeTimer -= dt;
        if (wipeTimer < 0 && arrived) base = "wipe";
        if (wipeTimer < -4.5) wipeTimer = 10 + Math.random() * 8;
      } else wipeTimer = Math.max(wipeTimer, 6);
      animator.setBase(base, shuffle ? 0.2 : 0.35);
      if (moving)
        animator.setSpeed(
          THREE.MathUtils.clamp(pace / (shuffle ? SIDESTEP_SPEED : WALK_CLIP_SPEED), 0.7, 1.8),
        );
      view.clip = animator.state.shot ?? animator.state.base;

      releaseHead(rig, look);
      animator.update(dt);
      let lookAt = null;
      const rule = OWNER_MODE[owner.mode] ?? OWNER_MODE.idle;
      if ((rule.look === "guest" || stage === "carry" || stage === "set") && guest) {
        const actor = ctx.actorOf(guest.id);
        if (actor) lookAt = actor.headPosition(a);
      } else if (rule.look === "nearest") {
        let best = 6;
        for (const item of guests) {
          const actor = ctx.actorOf(item.id);
          if (!actor) continue;
          const d = actor.rig.object.position.distanceTo(position);
          if (d < best) {
            best = d;
            lookAt = actor.headPosition(a);
          }
        }
      }
      if (talking && talk.to && !stage) {
        const actor = ctx.actorOf(talk.to);
        if (actor) {
          lookAt = actor.headPosition(a);
          lookAt.y -= NOD.drop * nod(clock - talk.from);
        }
      }
      const busy =
        stage === "plate" || stage === "serve" || stage === "cook" || base === "wipe";
      aimHead(rig, look, busy ? null : lookAt, dt, 0.85);

      rig.object.updateWorldMatrix(true, true);
      rig.sockets.socket_hand_L.getWorldPosition(a);
      rig.sockets.socket_hand_R.getWorldPosition(b);
      if (a.distanceTo(b) < 0.36) a.add(b).multiplyScalar(0.5);
      a.y -= 0.03;
      carry.position.lerp(a, Math.min(1, dt * 24));
      carry.rotation.y = yaw;

      const boiling = stage === "cook" || stage === "plate" ? 1 : VFX.potIdle;
      potLevel += (boiling - potLevel) * Math.min(1, dt * 1.5);
      for (const pot of pots) pot.setRate(potLevel);

      if (stage === "cook" && arrived) {
        burstTimer -= dt;
        if (burstTimer <= 0) {
          burstTimer = 1.6;
          bursts[1].puff(1);
          if (Math.random() < 0.4) bursts[0].puff(0.7);
        }
      }

      const friendly =
        owner.mode === "greeting" ||
        stage === "serve" ||
        stage === "set" ||
        animator.state.shot === "bow"
          ? 1
          : talking
            ? 0.6
            : 0.25;
      smile += (friendly - smile) * Math.min(1, dt * 5);
      rig.setMorph("smile", smile);
      blinkTimer -= dt;
      if (blinkTimer < 0) {
        blinkTimer = 2.5 + Math.random() * 3;
        blink = 0.16;
      }
      blink = Math.max(0, blink - dt);
      rig.setMorph("blink", blink > 0 ? Math.sin((blink / 0.16) * Math.PI) : 0);
    },
    onEvent(event) {
      if (event.kind === "greeted") {
        if (clock < talk.until && OWNER_TURN[view.said?.kind]) return;
        if (!view.stage) animator.play("greet", { fade: 0.2 });
        say(event.greeting ?? "greeted", event);
      } else if (event.kind === "called") inTurn("called", event);
      else if (event.kind === "asked") inTurn("asked", event);
      else if (event.kind === "stood" && event.by === "owner") say("stoodUp", event);
      else if (event.kind === "ordered") say("ordered", event);
      else if (event.kind === "served") {
        animator.play("bow", { fade: 0.25, queue: true });
        say("served", event);
      } else if (event.kind === "stood" && event.fed) {
        if (view.mode === "idle") animator.play("bow", { fade: 0.25 });
        say("goodbye", event);
      } else if (event.kind === "cleared" && stoolX[event.stool] !== undefined) {
        chore = { stool: event.stool, by: event.by, age: 0, wiped: 0 };
        if (event.by === "sit") say("clearing", event);
      } else if (event.kind === "news" && OWNER_LINE.news(event)) {
        if (clock >= quietAt && view.mode === "idle" && !chore) say("news", event);
        else news = { event, age: 0 };
      }
    },
    /** Forgets what he was saying and doing: the viewer now stands before another cart's owner. */
    forget() {
      turns = [];
      news = null;
      chore = null;
      talk.until = 0;
      talk.to = null;
      quietAt = 0;
      view.said = null;
    },
    dispose() {
      for (const emitter of [...pots, ...bursts, kettle]) emitter.dispose();
      ctx.scene.remove(carry);
      animator.dispose();
      rig.dispose();
    },
  };
}
