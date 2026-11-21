import * as THREE from "three";
import { contract } from "../config.js";
import {
  CLEARING,
  OWNER_CLIPS,
  OWNER_LINE,
  OWNER_MODE,
  OWNER_SPEECH,
  OWNER_STAGE,
  OWNER_STERN_GAP,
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
/**
 * 사장님의 국자. The rap clips bring the ladle down on one point ahead of his
 * root (the contract's `aim`), and the four guest bodies sit with their crowns
 * up to 8 cm above and 3 cm below it. So his body is carried the difference,
 * measured on the head he is about to rap: in over `lift` seconds before the
 * first hit, held to the last, out over `settle` seconds after it, and never
 * further than `most` metres, of which at most `into` toward the counter his
 * belly is at. Each hit is measured on the head as it is, until `past` seconds
 * after its mark: between two hits, where the head ducks from the first, he
 * follows it at `follow` a second and has it exactly for the last `sure`
 * seconds before the mark.
 */
const AIM = { lift: 0.4, settle: 0.5, most: 0.16, into: 0.07, past: 0.02, sure: 0.08, follow: 12 };
/** How far he turns from facing the stools to glare at a guest out in the alley, in radians. */
const GLARE_TURN = 1.25;
/** Of the ladle's length from its grip, the far share that is the cup. */
const CUP_SHARE = 0.78;
const target = new THREE.Vector3();
const stoolSpot = new THREE.Vector3();
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const smoothstep = THREE.MathUtils.smoothstep;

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
 * has been said. And while he is at his ladle or scolds, whatever else he has
 * to say waits until that is over: see `stern`.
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
  /** The moment of the frame clock until which a line he said with his ladle in hand stands alone. */
  let sternUntil = 0;
  const talk = { from: 0, until: 0, to: null };
  /**
   * A clip of the play round he is to play: { clip, mode, to, at, aim, marks }
   * with `at` the moment of the frame clock it starts, `mode` and `to` the
   * step of the snapshot it belongs to, `aim` and `marks` the contract's for
   * a clip that hits.
   */
  let cue = null;
  let aiming = true;
  const carried = new THREE.Vector3();
  /** His ladle: the skinned parts of Prop_ladle, the bone that carries them, and where on it the cup is. */
  const ladle = { parts: [], bone: rig.model.getObjectByName("Propladle") ?? null, cup: null };
  rig.model.getObjectByName("Prop_ladle")?.traverse((node) => {
    if (node.isSkinnedMesh) ladle.parts.push(node);
  });

  /**
   * The middle of the ladle's cup in the frame of the bone that carries it,
   * read once from the mesh while the ladle is out: the mean of its vertices
   * in the far part of its length from the grip.
   */
  function findCup() {
    const { parts, bone } = ladle;
    if (!parts.length || !bone) return null;
    const points = [];
    let far = 0;
    bone.updateWorldMatrix(true, false);
    for (const mesh of parts) {
      mesh.updateWorldMatrix(true, false);
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        const point = bone.worldToLocal(mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
        far = Math.max(far, point.length());
        points.push(point);
      }
    }
    const cup = new THREE.Vector3();
    let used = 0;
    for (const point of points)
      if (point.length() > far * CUP_SHARE) {
        cup.add(point);
        used += 1;
      }
    return used ? cup.divideScalar(used) : null;
  }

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
    if (OWNER_MODE[kind]?.stern) sternUntil = clock + OWNER_STERN_GAP;
    talk.from = clock;
    talk.until = clock + speakingTime(line, seconds);
    talk.to = event?.id ?? null;
    view.said = { kind, text: line };
    ctx.onOwnerLine?.(kind, line, rig.sockets.socket_mouth, event);
  }

  /**
   * He is at a clip of the play round, or has just said its line. Nothing else
   * of his is said or played over that: a line for anything else waits in
   * `turns` until it is over, so the ladle is not put down for a newcomer and
   * its bubble is not replaced by "네, 금방 해 드릴게요!".
   */
  const stern = () => Boolean(cue) || clock < sternUntil;
  const waitsForStern = (kind) => stern() && !OWNER_MODE[kind]?.stern;
  /** The place in `turns` of the line he says next: the first that does not wait for his ladle, or -1. */
  const nextTurn = () => turns.findIndex((turn) => !waitsForStern(turn.kind));

  /** The clips that go with a line, each when his body is free for it. */
  const LINE_SHOT = {
    greet: () => !view.stage && animator.play("greet", { fade: 0.2 }),
    bow: () => view.mode === "idle" && animator.play("bow", { fade: 0.25 }),
  };

  /** Says a turn's line, with the clip that goes with it. */
  function sayTurn({ kind, event, shot = null }) {
    LINE_SHOT[shot]?.();
    say(kind, event);
  }

  /** Says a line of OWNER_TURN now, or once he has finished the line he is saying. */
  function inTurn(kind, event) {
    if (!OWNER_LINE[kind]?.(event)) return;
    if (clock < talk.until || nextTurn() >= 0 || waitsForStern(kind)) turns.push({ kind, event, age: 0 });
    else say(kind, event);
  }

  /** A line that answers what a guest just did: said at once, with `shot`, unless he is at his ladle. */
  function reply(kind, event, shot = null) {
    if (waitsForStern(kind)) turns.push({ kind, event, age: 0, shot });
    else sayTurn({ kind, event, shot });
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
      const left = (owner.until - serverNow) / 1000;
      const position = rig.object.position;
      view.mode = owner.mode;
      clock = t;
      /** Seconds into the cued clip, negative while he is still on his way. */
      const into = cue ? clock - cue.at : 0;
      // A cued clip runs on the frame clock, so on a page that draws slowly it outlasts the step of
      // the room it belongs to, and it is played out all the same. It is dropped when its guest has
      // left the cart, when an order needs his hands, and when the room has him at his ladle elsewhere.
      if (cue) {
        const gone = !guests.some((item) => item.id === cue.to);
        const order = owner.mode === "cooking" || owner.mode === "serving";
        const elsewhere = Boolean(OWNER_MODE[owner.mode]?.stern) && (owner.mode !== cue.mode || owner.guestId !== cue.to);
        if (gone || order || elsewhere) {
          animator.stopShot(cue.clip);
          cue = null;
        }
      }
      if (cue && !cue.begun && into >= 0) {
        cue.begun = true;
        if (into < cue.length) animator.play(cue.clip, { fade: 0.15, from: into });
      }
      if (cue?.begun && animator.state.shot !== cue.clip) cue = null;
      // While a cued clip has him he is at the step it was cued for, with the guest it is about.
      const rule = OWNER_MODE[cue ? cue.mode : owner.mode] ?? OWNER_MODE.idle;
      const guest = guests.find((item) => item.id === (cue ? cue.to : owner.guestId)) ?? null;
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
        const next = clock >= talk.until ? nextTurn() : -1;
        if (next >= 0) sayTurn(turns.splice(next, 1)[0]);
      }
      const talking = clock < talk.until;
      view.talkingTo = talking ? talk.to : null;
      view.clearing = chore ? chore.stool : null;

      let stage = null;
      const atStool = Boolean(guest) && guest.stool !== null && guest.stool !== undefined;
      if (atStool) {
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

      // A step at a guest's stool whose guest has stood up is finished where he stands.
      const spot = stage ? OWNER_STAGE[stage].spot : rule.spot === "stool" && !atStool ? "stay" : rule.spot;
      let face = idle.yaw;
      if (spot === "cook") {
        target.set(cook.position.x, floorY, cook.position.z);
        face = cook.yaw;
      } else if (spot === "stool") target.copy(stoolSpot);
      else if (spot === "stay") {
        target.copy(position);
        const actor = rule.turn && guest ? ctx.actorOf(guest.id) : null;
        if (actor) {
          const to = actor.rig.object.position;
          const bearing = Math.atan2(to.x - position.x, to.z - position.z) - idle.yaw;
          const turn = Math.atan2(Math.sin(bearing), Math.cos(bearing));
          face = idle.yaw + THREE.MathUtils.clamp(turn, -GLARE_TURN, GLARE_TURN);
        }
      } else {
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
        // He is at the stool when his clip starts, as the carry is there for the serve.
        else if (cue) pace = cue.begun ? 3 : Math.max(pace, distance / Math.max(0.1, -into));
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
      // The frame a hit falls in shows the hit itself, however long the frame was: a slow page would
      // otherwise draw the ladle on its way down and on its way up, and never on the head.
      /** Seconds into the cued clip as it is drawn on this frame. */
      let drawn = into;
      if (cue?.begun) {
        const hit = cue.marks.find((mark) => cue.shown < mark && into >= mark);
        if (hit !== undefined) animator.seekShot(cue.clip, (drawn = hit));
        cue.shown = into;
      }
      let lookAt = null;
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
      // A cued clip looks at its guest by itself: the body is turned to them and the head is the clip's.
      const busy =
        stage === "plate" || stage === "serve" || stage === "cook" || base === "wipe" || Boolean(cue?.begun);
      aimHead(rig, look, busy ? null : lookAt, dt, 0.85);

      // 국자: his body is carried so that the point the clip strikes is the crown of this guest.
      let share = 0;
      if (cue?.aim && cue.begun) {
        const { marks } = cue;
        const last = marks[marks.length - 1];
        share =
          smoothstep(into, marks[0] - AIM.lift, marks[0] - 0.05) *
          (1 - smoothstep(into, last + 0.12, last + 0.12 + AIM.settle));
        // The hit that comes next is measured on the head as it is now, up to the frame it lands.
        const next = marks.findIndex((mark) => drawn <= mark + AIM.past);
        const head = aiming && next >= 0 && atStool ? ctx.actorOf(cue.to) : null;
        if (head) {
          const [left, up, ahead] = cue.aim[next];
          const sin = Math.sin(yaw);
          const cos = Math.cos(yaw);
          head.crownPosition(c);
          c.x -= position.x + left * cos + ahead * sin;
          c.y -= position.y + up;
          c.z -= position.z - left * sin + ahead * cos;
          c.set(c.x * cos - c.z * sin, c.y, Math.min(AIM.into, c.x * sin + c.z * cos)).clampLength(0, AIM.most);
          // Between two hits the head is ducking: he goes over to where it now is, and is there for the last moment.
          const settled = next === 0 || drawn > marks[next] - AIM.sure;
          if (!cue.reach) cue.reach = c.clone();
          else cue.reach.lerp(c, settled ? 1 : Math.min(1, dt * AIM.follow));
        }
      }
      if (cue?.reach) carried.copy(cue.reach).multiplyScalar(share);
      else carried.multiplyScalar(Math.max(0, 1 - dt * 8));
      rig.model.position.copy(carried);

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

      const friendly = rule.stern
        ? 0
        : owner.mode === "greeting" ||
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
        const kind = event.greeting ?? "greeted";
        if (!waitsForStern(kind) && clock < talk.until && OWNER_TURN[view.said?.kind]) return;
        reply(kind, event, "greet");
      } else if (event.kind === "called") inTurn("called", event);
      else if (event.kind === "asked") inTurn("asked", event);
      else if (event.kind === "stood" && event.by === "owner") say("stoodUp", event);
      else if (event.kind === "ordered") reply("ordered", event);
      else if (event.kind === "served") {
        animator.play("bow", { fade: 0.25, queue: true });
        say("served", event);
      } else if (event.kind === "stood" && event.fed) reply("goodbye", event, "bow");
      else if (event.kind === "cleared" && stoolX[event.stool] !== undefined) {
        chore = { stool: event.stool, by: event.by, age: 0, wiped: 0 };
        if (event.by === "sit") reply("clearing", event);
      } else if (event.kind === "news" && OWNER_LINE.news(event)) {
        if (clock >= quietAt && view.mode === "idle" && !chore) say("news", event);
        else news = { event, age: 0 };
      }
    },
    /** A line of his for something of the play round (a row of OWNER_LINE), said in turn like his lines about the line. */
    speak(kind, event) {
      inTurn(kind, event);
    },
    /**
     * A clip of the play round, begun `wait` seconds from now, or now and
     * `from` seconds in for one whose start is already past. It runs on the
     * frame clock, as the marks a kind times against it do. It belongs to the
     * step { mode, to } of the snapshot's owner and goes with it. `aim` and
     * `marks` are the contract's for a clip that strikes a guest's head: see
     * AIM. False when the clip is already over.
     */
    cueClip({ clip, mode, to, wait = 0, from = 0, aim = null, marks = [] }) {
      const length = contract.clips.owner[clip]?.duration;
      if (!length || from >= length) return false;
      cue = { clip, mode, to, at: clock + wait - from, aim, marks, length, begun: false, reach: null, shown: from };
      return true;
    },
    /** Takes the cued clip back: he does not go on with it. */
    uncue() {
      if (cue) animator.stopShot(cue.clip);
      cue = null;
    },
    /** False leaves the rap where the clip strikes, whoever sits there: for measuring what AIM corrects. */
    set aiming(value) {
      aiming = Boolean(value);
    },
    /** The cued clip he is playing now, or null. */
    get cued() {
      return cue?.begun ? cue.clip : null;
    },
    /** The guest his cued clip is at while it plays, or null: that guest is not looking up at him then. */
    get cuedAt() {
      return cue?.begun ? cue.to : null;
    },
    /** World position of the middle of the ladle's cup, or null when the model has no ladle to measure. */
    cupPosition(out) {
      ladle.cup ??= findCup();
      return ladle.cup ? ladle.bone.localToWorld(out.copy(ladle.cup)) : null;
    },
    /** Forgets what he was saying and doing: the viewer now stands before another cart's owner. */
    forget() {
      if (cue) animator.stopShot(cue.clip);
      cue = null;
      turns = [];
      news = null;
      chore = null;
      talk.until = 0;
      talk.to = null;
      sternUntil = 0;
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
