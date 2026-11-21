import * as THREE from "three";
import { CAT, catAt, meowAt, perches } from "../../shared/cat.js";
import contract from "../../shared/contract.json" with { type: "json" };

const { lookRadius } = contract.world.play.cat;
const rad = THREE.MathUtils.degToRad;
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * How far the head turns on top of its clip, from the model's notes: 60
 * degrees each way, nose up to 25 and down to 20, and 40% of a turn is the
 * neck's. `eye` is how high its eyes are over the perch, `face` where a
 * standing guest's face is, `ease` how fast it follows (1/s).
 */
export const HEAD = { yaw: rad(60), up: rad(25), down: rad(20), neck: 0.4, eye: 0.27, face: 1.5, ease: 4.5 };

/**
 * Where the cat goes when it leaves a perch and comes from when it arrives,
 * as metres from the perch's own spot (`by`), how high the hop lifts it on
 * the way (`rise`), and whether it springs away slowly and lands fast
 * (`ease` 2) or goes at one pace (1). It cannot walk, so it never crosses
 * open ground; each of these was measured against the alley's own meshes.
 *
 *   bench    into the house wall it sits against, under the lattice window:
 *            no ray from eye height anywhere in the pocket reaches that spot
 *   lantern  off the air conditioner into the wall right behind it, the same
 *   crate    it sits in the open crate with its head over the rim (0.28 m),
 *            so it ducks down inside: the crate's own walls hide it
 *   bucket   nothing near that perch hides a cat, so it hops over the rim of
 *            the wooden bucket beside it (0.3 m high, its middle 0.48 m off)
 *            and down inside. It is over the bucket's middle by `across` of
 *            the hop and only goes down from there, so no part of it passes
 *            through the staves, and from `hide` it is under the rim
 *
 * In the crate and the bucket it flattens itself (`squash`: what is left of
 * its height, 0.36 m sitting) until it is under the rim, and is not drawn
 * from then on: a guest would have to look straight down into them to see
 * that, and the camera that follows a guest never looks that steeply. It
 * never goes under the ground, where the wet paving's mirror would show it.
 *
 * None of the four has anything a whole cat can get behind, so on the second
 * half of the way out the cat also gets small (`SMALL`): what the wall cuts,
 * what shows between the slats of the crate and what is left in the bucket
 * when it stops being drawn is then a fraction of a cat, for a fifth of a
 * second.
 */
export const EXITS = {
  bench: { by: [0.62, 0.05, -0.12], rise: 0.16, ease: 2, squash: 1 },
  lantern: { by: [0.05, -0.05, 0.6], rise: 0.12, ease: 2, squash: 1 },
  crate: { by: [0, 0, 0], rise: 0, ease: 1, squash: 0.25 },
  bucket: { by: [0, 0.02, -0.48], rise: 0.5, ease: 1, squash: 0.3, across: 0.8, hide: 0.82 },
};
const NO_EXIT = { by: [0, 0, 0], rise: 0, ease: 1, squash: 0.2 };
/** How small the cat gets on its way out of sight: from `from` of the hop on, down to `to` of its size at the end. */
export const SMALL = { from: 0.45, to: 0.3 };

/** A meow of its own accord: at most one every `everyMs`, and only in the windows `meowAt` picks. */
export const MEOW = { everyMs: 30000, volume: 0.4 };
const PURR = { volume: 0.35, fade: 0.3 };
const HEART = { seconds: 1.7, from: 0.34, rise: 0.3 };

/**
 * Where the head turns: toward the nearest guest within `lookRadius` of the
 * perch, as a turn on top of the clip in the cat's own frame (yaw positive to
 * its left, pitch positive nose down), inside what the neck allows. Null when
 * nobody is near.
 *
 *   perch   { at: [x, y, z], yaw }
 *   guests  [{ x, z, low? }] where they are drawn; `low` for one crouched beside it
 */
export function catLook(perch, guests) {
  let nearest = null;
  let best = lookRadius;
  for (const guest of guests) {
    const distance = Math.hypot(guest.x - perch.at[0], guest.z - perch.at[2]);
    if (distance <= best) {
      best = distance;
      nearest = guest;
    }
  }
  if (!nearest) return null;
  const yaw = wrap(Math.atan2(nearest.x - perch.at[0], nearest.z - perch.at[2]) - perch.yaw);
  const height = (nearest.low ? HEAD.face * 0.5 : HEAD.face) - (perch.at[1] + HEAD.eye);
  const pitch = -Math.atan2(height, Math.max(best, 0.2));
  return {
    yaw: THREE.MathUtils.clamp(yaw, -HEAD.yaw, HEAD.yaw),
    pitch: THREE.MathUtils.clamp(pitch, -HEAD.up, HEAD.down),
    distance: best,
  };
}

/**
 * Where the cat is drawn at a moment of the shared clock: { shown, at, yaw,
 * hop, tip, squash, size, clip, since }. `hop` is 0 on the perch and 1 out of sight,
 * `tip` the pitch of the body in the air (positive nose down), `squash` what
 * is left of its height as it flattens itself to hide, `size` what is left of
 * the whole of it as it goes out of sight, `clip` the
 * clip that plays ("sit_idle" or "stretch") and `since` the seconds it has
 * played. Coming, it is the hop back in for the first `CAT.hopMs` and sits
 * for the rest of the arrival.
 */
export function catPose(cat, ms) {
  const { perch, phase, since } = cat;
  const age = Number.isFinite(since) ? (ms - since) / 1000 : 0;
  const hopS = CAT.hopMs / 1000;
  let hop = 0;
  let clip = "sit_idle";
  if (phase === "away") hop = 1;
  else if (phase === "arriving") hop = Math.max(0, 1 - age / hopS);
  else if (phase === "leaving") {
    const stretch = CAT.stretchMs / 1000;
    clip = "stretch";
    hop = Math.min(1, Math.max(0, (age - stretch) / hopS));
  }
  const exit = EXITS[perch.id] ?? NO_EXIT;
  const k = Math.min(1, hop / (exit.across ?? 1)) ** exit.ease;
  const at = [
    perch.at[0] + exit.by[0] * k,
    // Up over whatever is in the way first; the drop to where it hides comes at the end.
    Math.max(
      perch.at[1] + Math.min(0, exit.by[1]),
      perch.at[1] + exit.rise * Math.sin(Math.PI * Math.min(1, hop * 1.15)) + exit.by[1] * hop ** 3,
    ),
    perch.at[2] + exit.by[2] * k,
  ];
  // Going, it turns to where it jumps; coming, it lands facing the way it came and turns to sit.
  // A cat that only ducks where it sits keeps facing the way it sat.
  const jumps = Math.hypot(exit.by[0], exit.by[2]) > 0.1;
  const away = Math.atan2(exit.by[0], exit.by[2]);
  const turned = phase === "arriving" ? away + Math.PI : away;
  const yaw = perch.yaw + (jumps ? wrap(turned - perch.yaw) * THREE.MathUtils.smoothstep(hop, 0, 0.35) : 0);
  // Nose up as it springs and down as it comes to ground, whichever way it goes.
  const along = phase === "arriving" ? 1 - hop : hop;
  const tip = jumps && hop > 0 && hop < 1 ? -0.5 * Math.sin(2 * Math.PI * along) : 0;
  const squash = 1 - (1 - exit.squash) * THREE.MathUtils.smoothstep(hop, 0.4, 1);
  const size = 1 - (1 - SMALL.to) * THREE.MathUtils.smoothstep(hop, SMALL.from, 1);
  return { shown: hop < (exit.hide ?? 1), at, yaw, hop, tip, squash, size, clip, since: age };
}

const turn = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const point = new THREE.Vector3();

/**
 * The alley cat, one per cart: a copy of the `cat` of props.glb on the perch
 * the shared clock gives (shared/cat.js), so every guest sees it in the same
 * place. It breathes and moves its tail by its clip, blinks, flicks an ear,
 * turns its head to the nearest guest, and now and then looks about or meows.
 * `purr()` is a stroke: the purr clip with its eyes shut, a small heart.
 *
 * update({ now, rules, bodies, dt, t, camera }) every frame: `bodies` are
 * [{ id, x, z, low }], the guests where they are drawn.
 */
export function createCat(ctx) {
  const root = new THREE.Group();
  root.visible = false;
  ctx.scene.add(root);
  let body = null;
  let mixer = null;
  let lids = null;
  let heart = null;
  const actions = {};
  const bones = {};
  const saved = new Map();
  let playing = null;
  const look = { yaw: 0, pitch: 0 };
  const view = { perch: null, next: null, phase: "away", shown: false, hop: 1, clip: null, near: null, blink: 0, purring: false, purr: null, heart: false, meows: 0 };
  let blinkIn = 2 + Math.random() * 3;
  let blink = 0;
  let earIn = 3 + Math.random() * 4;
  let ear = null;
  let glanceIn = 6 + Math.random() * 8;
  let tailPhase = Math.random() * 6;
  let lastSlot = null;
  /** The stroke that is on, in server ms: { from, until, meow, by }. */
  let stroke = null;
  let hearted = null;
  let disposed = false;

  ctx.props
    .take("cat", { clips: true })
    .then(({ object, animations }) => {
      if (disposed) return;
      body = object;
      body.traverse((node) => {
        if (!node.isMesh) return;
        node.frustumCulled = false;
        node.castShadow = true;
        node.receiveShadow = true;
      });
      for (const name of contract.nodes.props.bones) {
        const bone = body.getObjectByName(name.replace(/\./g, ""));
        if (bone) bones[name] = bone;
      }
      lids = body.getObjectByName("cat_lids");
      mixer = new THREE.AnimationMixer(body);
      for (const [name, rule] of Object.entries(contract.nodes.props.clips)) {
        const clip = animations.find((item) => item.name === name);
        if (!clip) continue;
        const action = mixer.clipAction(clip);
        action.setLoop(rule.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        action.clampWhenFinished = !rule.loop;
        actions[name] = action;
      }
      mixer.addEventListener("finished", (event) => {
        if (event.action === actions.look) show("sit_idle");
      });
      root.add(body);
    })
    .catch(() => {});
  ctx.props
    .take("fx_heart")
    .then((object) => {
      if (disposed) return;
      heart = object;
      heart.visible = false;
      ctx.scene.add(heart);
    })
    .catch(() => {});

  function show(name, from = 0) {
    const next = actions[name];
    if (!next || playing === name) return;
    next.reset();
    next.time = from;
    next.play();
    if (playing) actions[playing].crossFadeTo(next, 0.3, false);
    playing = name;
  }

  /** Adds a turn to a bone on top of the clip; `restore` takes every such turn off again before the next mixer step. */
  function add(name, x, y, z) {
    const bone = bones[name];
    if (!bone) return;
    if (!saved.has(bone)) saved.set(bone, new THREE.Quaternion());
    saved.get(bone).copy(bone.quaternion);
    bone.quaternion.multiply(turn.setFromEuler(euler.set(x, y, z)));
  }
  function restore() {
    for (const [bone, quaternion] of saved) bone.quaternion.copy(quaternion);
  }

  return {
    /** A stroke from server ms `from` for `seconds`: the purr, the shut eyes, the heart, and a meow at its end when `meow`. */
    purr(from, seconds, { by = null, meow = false } = {}) {
      stroke = { from, until: from + seconds * 1000, by, meow, sounded: false };
    },
    update({ now, rules, bodies, dt, t, camera }) {
      const cat = catAt(now, rules ?? {});
      const pose = catPose(cat, now);
      view.perch = cat.perch.id;
      view.next = perches[cat.next].id;
      view.phase = cat.phase;
      view.hop = pose.hop;
      view.shown = Boolean(body) && pose.shown;
      root.visible = view.shown;
      if (!body) return;
      root.position.fromArray(pose.at);
      // In the air it stretches out along the jump.
      const air = pose.tip === 0 ? 0 : Math.sin(Math.PI * pose.hop);
      root.rotation.set(pose.tip, pose.yaw, 0, "YXZ");
      root.scale.set(pose.size, (1 - 0.14 * air) * pose.squash * pose.size, (1 + 0.24 * air) * pose.size);

      const sitting = cat.phase === "sitting" || (cat.phase === "arriving" && pose.hop === 0);
      const stroked = Boolean(stroke) && sitting && now >= stroke.from && now < stroke.until;
      if (stroke && now >= stroke.until) {
        if (stroke.meow && sitting) {
          ctx.soundAt("catMeow", pose.at, { by: stroke.by, volume: MEOW.volume });
          view.meows += 1;
        }
        stroke = null;
      }
      if (stroked && !stroke.sounded) {
        stroke.sounded = true;
        hearted = now;
        view.purr = ctx.soundAt("catPurr", pose.at, {
          by: stroke.by,
          volume: PURR.volume,
          seconds: (stroke.until - now) / 1000 + PURR.fade,
          fade: PURR.fade,
        });
      }
      view.purring = stroked;

      const near = sitting ? catLook({ at: pose.at, yaw: pose.yaw }, bodies) : null;
      view.near = near ? Math.round(near.distance * 100) / 100 : null;

      // A meow of its own accord: when the clock's window turns, a guest is near and the hash says so.
      const slot = Math.floor(now / MEOW.everyMs);
      if (lastSlot !== null && slot !== lastSlot && sitting && near && !stroked && meowAt(slot * MEOW.everyMs)) {
        ctx.soundAt("catMeow", pose.at, { volume: MEOW.volume });
        view.meows += 1;
      }
      lastSlot = slot;

      if (pose.clip === "stretch") show("stretch", Math.min(pose.since, CAT.stretchMs / 1000));
      else if (stroked) show("purr");
      else if (playing !== "look" || near) show("sit_idle");
      if (playing === "sit_idle" && !near && sitting && (glanceIn -= dt) <= 0) {
        glanceIn = 9 + Math.random() * 12;
        show("look");
      }
      view.clip = playing;

      restore();
      mixer.update(dt);

      const goal = stroked ? { yaw: 0, pitch: -0.18 } : (near ?? { yaw: 0, pitch: 0 });
      const ease = 1 - Math.exp(-dt * HEAD.ease);
      look.yaw += (goal.yaw - look.yaw) * ease;
      look.pitch += (goal.pitch - look.pitch) * ease;
      add("Neck", look.pitch * HEAD.neck, look.yaw * HEAD.neck, 0);
      add("Head", look.pitch * (1 - HEAD.neck), look.yaw * (1 - HEAD.neck), 0);

      // The tail tip keeps moving over the clip's own slow sweep, quicker while a guest has its eye.
      tailPhase += dt * (near ? 2.6 : 1.4);
      const swish = Math.sin(tailPhase) * 0.1 + Math.sin(tailPhase * 2.3 + 1) * 0.05;
      add("Tail.3", 0, swish, 0);
      add("Tail.4", 0, swish * 1.6, 0);
      if ((earIn -= dt) <= 0) {
        earIn = 2.5 + Math.random() * 5;
        ear = { name: Math.random() < 0.5 ? "Ear.L" : "Ear.R", age: 0 };
      }
      if (ear) {
        ear.age += dt;
        const flick = Math.sin(Math.min(1, ear.age / 0.22) * Math.PI) * 0.42;
        add(ear.name, 0, 0, ear.name === "Ear.L" ? flick : -flick);
        if (ear.age >= 0.22) ear = null;
      }

      if ((blinkIn -= dt) <= 0) {
        blinkIn = 3 + Math.random() * 3;
        blink = 0.15;
      }
      blink = Math.max(0, blink - dt);
      view.blink = stroked ? 1 : blink > 0 ? Math.sin((blink / 0.15) * Math.PI) : 0;
      if (lids?.morphTargetInfluences) lids.morphTargetInfluences[0] = view.blink;

      const age = hearted === null ? Infinity : (now - hearted) / 1000;
      view.heart = Boolean(heart) && age >= 0 && age < HEART.seconds && view.shown;
      if (heart) {
        heart.visible = view.heart;
        if (view.heart) {
          const k = age / HEART.seconds;
          const size = Math.min(1, k / 0.15) * (1 - THREE.MathUtils.smoothstep(k, 0.75, 1));
          heart.position.set(pose.at[0], pose.at[1] + HEART.from + HEART.rise * k, pose.at[2]);
          heart.position.x += Math.sin(t * 3) * 0.015;
          heart.scale.setScalar(1.6 * size);
          heart.rotation.y = camera
            ? Math.atan2(camera.position.x - heart.position.x, camera.position.z - heart.position.z)
            : 0;
        }
      }
    },
    /** What is drawn of the cat right now, for the browser test and the pictures. */
    describe() {
      return {
        ...view,
        loaded: Boolean(body),
        at: root.position.toArray().map((v) => Math.round(v * 1000) / 1000),
        yaw: Math.round(root.rotation.y * 1000) / 1000,
        look: { yaw: Math.round(look.yaw * 1000) / 1000, pitch: Math.round(look.pitch * 1000) / 1000 },
        head: bones.Head ? bones.Head.getWorldPosition(point).toArray().map((v) => Math.round(v * 1000) / 1000) : null,
      };
    },
    dispose() {
      disposed = true;
      mixer?.stopAllAction();
      root.removeFromParent();
      heart?.removeFromParent();
    },
  };
}
