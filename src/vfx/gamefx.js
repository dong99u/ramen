import * as THREE from "three";
import { SIDES } from "../play/session.js";
import { BODY, beatsOf, bodyAt } from "../play/staging.js";

/** Stars: how many a burst throws, how fast (m/s), how big (m) and for how long (s). `trail` is the one a whisked body leaves behind every `every` seconds. */
const STARS = { count: 14, speed: 3.4, size: 0.34, seconds: 0.75, gravity: 7.5, trail: { size: 0.3, seconds: 0.4, every: 0.04 } };
/** A ring that spreads on the ground: from and to which radius (m), for how long (s), and how high it lies. */
const RIPPLE = { from: 0.3, to: 1.9, seconds: 0.6, lift: 0.045 };
/** How big the ring of each beat is, in the radius it spreads to. */
const REACH = { burst: 2.1, stomp: 1.9, land: 1.4, cheer: 1.1, hit: 1.2, slam: 3.1, puff: 0.7 };
/** The ring that fills round a guest someone keeps their eyes on: its radius (m), how high it lies, and how many pieces it fills by. */
const AIM = { inner: 0.62, outer: 0.78, lift: 0.06, pieces: 48 };
/** A pointer over a place or a guest: how high it hangs (m), how big it is drawn (a share of the screen's height: it is the same size from across the field), how far it bobs (m), how long it takes to go, and how often the ring under it beats (s). */
const MARK = { over: 2.5, size: 0.075, bob: 0.14, fade: 0.35, beat: 0.7, reach: 1.7 };
/** The streak of a dash: how often it leaves a star behind (s), and how big and how long each is. */
const STREAK = { every: 0.028, size: 0.5, seconds: 0.34, reach: 1.1 };
/** Metres over the ground a body's stars come from: about its middle. */
const WAIST = 0.9;

let starPaint = null;
/** A four-pointed star with a soft middle, white: the sprite's paint tints it. */
function starTexture() {
  if (starPaint) return starPaint;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d");
  context.translate(32, 32);
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, 30);
  glow.addColorStop(0, "rgba(255,255,255,0.9)");
  glow.addColorStop(0.35, "rgba(255,255,255,0.28)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = glow;
  context.fillRect(-32, -32, 64, 64);
  context.fillStyle = "#fff";
  context.beginPath();
  for (let n = 0; n < 8; n += 1) {
    const reach = n % 2 ? 7 : 30;
    context.lineTo(Math.sin((n * Math.PI) / 4) * reach, -Math.cos((n * Math.PI) / 4) * reach);
  }
  context.fill();
  starPaint = new THREE.CanvasTexture(canvas);
  starPaint.colorSpace = THREE.SRGBColorSpace;
  return starPaint;
}
let rippleShape = null;
let pointerPaint = null;
/** A pointer that points down, white with a dark edge: the sprite's paint tints it. */
function pointerTexture() {
  if (pointerPaint) return pointerPaint;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d");
  context.beginPath();
  context.moveTo(32, 60);
  context.lineTo(8, 22);
  context.lineTo(22, 22);
  context.lineTo(22, 5);
  context.lineTo(42, 5);
  context.lineTo(42, 22);
  context.lineTo(56, 22);
  context.closePath();
  context.lineJoin = "round";
  context.lineWidth = 7;
  context.strokeStyle = "rgba(10,12,20,0.85)";
  context.stroke();
  context.fillStyle = "#fff";
  context.fill();
  pointerPaint = new THREE.CanvasTexture(canvas);
  pointerPaint.colorSpace = THREE.SRGBColorSpace;
  return pointerPaint;
}

/**
 * 놀이터 놀이: the stage of a game's event (play/session.js `EFFECTS`), played
 * in the world. game.js hands every stage to `play` and knows no effect by
 * name: a row of the table inside is one effect.
 *
 *   actors      the guests' actors by id (actors/guest.js)
 *   unseen(id)  whether this page's guest is not to read where that guest is: no effect is played on them
 *   bang(id)    puts a "!" over that guest's head
 *   press(thing) squashes a loose thing of the alley (world/litter.js)
 *   flash(mark, side)
 *               flashes the game's mark on the ground of that name (vfx/gamemarks.js)
 *   sound(name, at, by)
 *               a stinger (audio/stingers.js) at [x, y, z], the listener's own when it is `by` them
 *   knock(ids, big)
 *               bodies met: the camera of a guest who is one of `ids` takes a knock, a harder one when `big`
 *   still       the guest asked for less motion: bodies fade from place to place, and nothing flies
 *
 * An effect that has a guest's body (play/staging.js `BODY`) is drawn by the
 * frame loop: `bodyOf(id, pose)` answers where that body is this frame and
 * how it is squashed, over the pose the room has it at.
 */
export function createGameFx({ scene, actors, unseen, bang, press, flash, sound, knock = () => {}, still = false }) {
  /** The bodies an effect has: id → { fx, age, from, side, at, thing, trail }. */
  const acts = new Map();
  /** The stars in the air, a burst an entry: { paints, stars: [{ sprite, vx, vy, vz, size }], age, seconds, gravity }. */
  const bursts = [];
  /** The rings spreading on the ground: { mesh, age, to }. */
  const ripples = [];
  /** The effects that hold off (`wait`): { effect, left }, `left` the seconds until each is played. */
  const waiting = [];
  /** The pointers that hang over a place or a guest: { sprite, id, at, age, seconds, ring, side, beat }. */
  const marks = [];
  /** The guests who leave a streak behind them: id → { left, trail }. */
  const streaks = new Map();
  /** The effects played so far, for the browser test: the last forty by name, and how many there have been. */
  const played = [];
  let staged = 0;
  const seen = (id) => actors.has(id) && !unseen(id);
  const feet = (id) => actors.get(id).rig.object.position;

  function paint(colour) {
    return new THREE.SpriteMaterial({ map: starTexture(), color: colour, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  }

  /** Stars fly from [x, y, z]: `count` of them, half in the colour of `side` and half white. */
  function stars([x, y, z], side, { count = STARS.count, speed = STARS.speed, size = STARS.size, seconds = STARS.seconds, gravity = STARS.gravity } = {}) {
    if (still) return;
    const paints = [paint(SIDES[side].colour), paint("#ffffff")];
    const burst = { paints, stars: [], age: 0, seconds, gravity };
    for (let n = 0; n < count; n += 1) {
      const sprite = new THREE.Sprite(paints[n % 2]);
      const around = (n / count) * Math.PI * 2 + Math.random() * 0.5;
      const out = speed * (0.45 + Math.random() * 0.55);
      sprite.position.set(x, y, z);
      sprite.renderOrder = 3;
      scene.add(sprite);
      burst.stars.push({ sprite, vx: Math.sin(around) * out, vy: speed * (0.5 + Math.random() * 0.7), vz: Math.cos(around) * out, size: size * (0.6 + Math.random() * 0.6) });
    }
    bursts.push(burst);
  }

  /** A ring of `side` spreads on the ground from { x, z } to `to` metres. */
  function ripple({ x, z }, y, side, to) {
    rippleShape ??= new THREE.RingGeometry(0.87, 1, 56).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(rippleShape, new THREE.MeshBasicMaterial({ color: SIDES[side].colour, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    mesh.position.set(x, y + RIPPLE.lift, z);
    mesh.renderOrder = 2;
    scene.add(mesh);
    ripples.push({ mesh, age: 0, to });
  }

  /** The effect `fx` takes guest `id`'s body, from where it is drawn now. */
  function take(id, fx, more = null) {
    const { x, y, z } = feet(id);
    acts.set(id, { fx, age: 0, from: { x, y, z, yaw: actors.get(id).rig.object.rotation.y }, trail: 0, ...more });
  }

  /** What each effect of a stage does when it is played. */
  const PLAY = {
    whisk: ({ ids, side }) => {
      for (const id of ids.filter((one) => actors.has(one))) {
        take(id, "whisk", { side });
        sound("whisk", feet(id).toArray(), id);
      }
    },
    stomp: ({ id, at, thing }) => actors.has(id) && take(id, "stomp", { at, thing }),
    hop: ({ ids }) => ids.filter(seen).forEach((id) => take(id, "hop")),
    burst: ({ at, side }) => {
      stars([at.x, 0.25, at.z], side, { count: STARS.count + 6, speed: STARS.speed * 1.25 });
      ripple(at, 0, side, REACH.burst);
      sound("pop", [at.x, 0.3, at.z], null);
    },
    bang: ({ ids }) => ids.filter(seen).forEach(bang),
    pulse: ({ ids }) => ids.filter(seen).forEach((id) => actors.get(id).pulse()),
    cheer: ({ ids }) => ids.filter(seen).forEach((id) => take(id, "cheer")),
    flash: ({ mark, side }) => flash(mark, side),
    hit: ({ ids, side, big = false }) => {
      const bodies = ids.filter((id) => actors.has(id));
      if (!bodies.length) return;
      // Between the bodies that met, at the height of a hand.
      const at = bodies.map(feet).reduce((sum, one) => ({ x: sum.x + one.x / bodies.length, y: sum.y + one.y / bodies.length, z: sum.z + one.z / bodies.length }), { x: 0, y: 0, z: 0 });
      for (const id of bodies) take(id, "hit");
      // One big star where they met, there for the frames the bodies stand still, and the small ones that fly from it.
      stars([at.x, at.y + WAIST, at.z], side, { count: 1, speed: 0, size: big ? 1.9 : 1.3, seconds: 0.16, gravity: 0 });
      stars([at.x, at.y + WAIST, at.z], side, big ? { count: 22, speed: STARS.speed * 1.2 } : { count: 10, speed: STARS.speed * 0.8, size: STARS.size * 0.8 });
      ripple(at, at.y, side, big ? REACH.burst : REACH.hit);
      sound("smack", [at.x, WAIST, at.z], bodies[0]);
      knock(bodies, big);
    },
    slam: ({ id, at, thing }) => {
      if (actors.has(id)) take(id, "slam");
      stars([at.x, 0.3, at.z], "alert", { count: 1, speed: 0, size: 2, seconds: 0.2, gravity: 0 });
      stars([at.x, 0.2, at.z], "it", { count: 26, speed: STARS.speed * 1.3 });
      stars([at.x, 0.2, at.z], "alert", { count: 10, speed: STARS.speed * 0.7, size: STARS.size * 0.7 });
      ripple(at, 0, "it", REACH.slam);
      ripple(at, 0, "alert", REACH.stomp);
      if (thing) press(thing);
      sound("slam", [at.x, 0.2, at.z], id);
      knock([id], true);
    },
    streak: ({ ids, seconds }) => {
      for (const id of ids.filter(seen)) {
        streaks.set(id, { left: seconds, trail: 0 });
        ripple(feet(id), feet(id).y, "wait", STREAK.reach);
      }
    },
    wave: ({ ids }) => ids.filter(seen).forEach((id) => actors.get(id).perform("wave", {})),
    clap: ({ ids }) => ids.filter(seen).forEach((id) => actors.get(id).perform("clap", {})),
    mark: ({ at = null, id = null, side, seconds, ring = false }) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: pointerTexture(), color: SIDES[side].colour, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, sizeAttenuation: false }));
      sprite.scale.setScalar(MARK.size);
      sprite.renderOrder = 6;
      scene.add(sprite);
      marks.push({ sprite, id, at, age: 0, seconds, ring, side, beat: 0 });
    },
    sound: ({ name, at, by }) => sound(name, [at.x, 1.3, at.z], by),
    puff: ({ at }) => {
      stars([at.x, 0.12, at.z], "out", { count: 5, speed: STARS.speed * 0.3, size: STARS.size * 0.6, seconds: 0.4, gravity: 1.5 });
      ripple(at, 0, "out", REACH.puff);
    },
  };

  /** The ring round a guest someone keeps their eyes on: one mesh, drawn as far round as it has filled. */
  let aimRing = null;
  function drawAim(aim) {
    if (!aim || !seen(aim.id)) {
      if (aimRing) aimRing.visible = false;
      return;
    }
    if (!aimRing) {
      const shape = new THREE.RingGeometry(AIM.inner, AIM.outer, AIM.pieces, 1, Math.PI / 2, -Math.PI * 2).rotateX(-Math.PI / 2);
      aimRing = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: SIDES.alert.colour, transparent: true, opacity: 0.95, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
      aimRing.renderOrder = 2;
      scene.add(aimRing);
    }
    const { x, y, z } = feet(aim.id);
    aimRing.position.set(x, y + AIM.lift, z);
    // Two triangles a piece: the ring is drawn as far round as the look has lasted. For a guest who asked for less motion it is whole, and only brightens.
    aimRing.geometry.setDrawRange(0, still ? AIM.pieces * 6 : Math.max(1, Math.ceil(aim.fill * AIM.pieces)) * 6);
    aimRing.material.opacity = still ? 0.25 + 0.7 * aim.fill : 0.95;
    aimRing.visible = true;
  }

  /** Plays one effect now. */
  function stage(effect) {
    PLAY[effect.fx](effect);
    staged += 1;
    played.push(effect.fx);
    if (played.length > 40) played.splice(0, played.length - 40);
  }

  /** What a body's effect sets off as its feet leave the ground ("off") and come back down ("down"). */
  const BEATS = {
    whisk: {
      off: (act) => stars([act.from.x, act.from.y + 0.3, act.from.z], "alert"),
      down(act, at) {
        ripple(at, at.y, act.side, REACH.land);
        stars([at.x, at.y + 0.2, at.z], act.side, { count: 8, speed: STARS.speed * 0.6, size: STARS.size * 0.7 });
        sound("pop", [at.x, 0.3, at.z], null);
      },
    },
    stomp: {
      off() {},
      down(act, at, id) {
        ripple(act.at, at.y, "it", REACH.stomp);
        stars([act.at.x, at.y + 0.15, act.at.z], "it", { count: 8, speed: STARS.speed * 0.7, size: STARS.size * 0.7 });
        if (act.thing) press(act.thing);
        sound("thud", [act.at.x, 0.2, act.at.z], id);
      },
    },
    hop: { off() {}, down() {} },
    cheer: {
      off(act, at) {
        stars([at.x, at.y + WAIST, at.z], "win", { count: 12, speed: STARS.speed * 0.85 });
        sound("pop", [at.x, 0.3, at.z], null);
      },
      down: (act, at) => ripple(at, at.y, "win", REACH.cheer),
    },
  };

  return {
    /** Plays the stage of an event: a list of effects, each a row of play/session.js `EFFECTS`; one that says `wait` is played that many seconds on. */
    play(effects) {
      for (const effect of effects) {
        if (effect.wait > 0) waiting.push({ effect, left: effect.wait });
        else stage(effect);
      }
    },
    /**
     * Where guest `id`'s body is this frame while an effect has it, over the
     * `pose` the room has them at: { pose, body } or null. `pose` is where
     * they are drawn ({ x, z }, null for an effect that carries them nowhere)
     * and `body` how (play/staging.js `bodyAt`).
     */
    bodyOf(id, pose) {
      const act = acts.get(id);
      const body = act ? bodyAt(act.fx, act.age, { still }) : null;
      if (!body) return null;
      return { pose: BODY[act.fx].carries ? { x: act.from.x + (pose.x - act.from.x) * body.along, z: act.from.z + (pose.z - act.from.z) * body.along } : null, body };
    },
    /** Whether an effect is carrying guest `id` somewhere: their own page holds their feet meanwhile. */
    carries(id) {
      return Boolean(BODY[acts.get(id)?.fx]?.carries);
    },
    /** The guest someone keeps their eyes on this frame, { id, fill } with `fill` 0..1, or null: the ring round their feet. Called once a frame, after the bodies are drawn. */
    aim: drawAim,
    /** Once a frame, before the bodies are drawn. */
    update(dt) {
      for (const held of waiting.splice(0)) {
        if ((held.left -= dt) > 0) waiting.push(held);
        else stage(held.effect);
      }
      for (const [id, act] of acts) {
        const before = act.age;
        act.age += dt;
        const actor = actors.get(id);
        if (!actor || act.age >= BODY[act.fx].seconds) {
          acts.delete(id);
          continue;
        }
        const at = feet(id);
        for (const beat of beatsOf(act.fx, before, act.age)) BEATS[act.fx][beat](act, at, id);
        // A whisked body leaves stars behind it while it is in the air.
        const body = bodyAt(act.fx, act.age);
        if (act.fx === "whisk" && body?.lift > 0.05 && (act.trail -= dt) <= 0) {
          act.trail = STARS.trail.every;
          stars([at.x, at.y + WAIST * 0.6, at.z], act.side === "out" ? "alert" : act.side, { count: 1, speed: 0.25, size: STARS.trail.size, seconds: STARS.trail.seconds, gravity: 0 });
        }
      }
      for (const [id, streak] of streaks) {
        if (!actors.has(id) || (streak.left -= dt) <= 0) {
          streaks.delete(id);
          continue;
        }
        if ((streak.trail -= dt) > 0) continue;
        streak.trail = STREAK.every;
        const at = feet(id);
        stars([at.x, at.y + WAIST * 0.75, at.z], "wait", { count: 1, speed: 0.15, size: STREAK.size, seconds: STREAK.seconds, gravity: 0 });
      }
      for (let n = marks.length - 1; n >= 0; n -= 1) {
        const mark = marks[n];
        mark.age += dt;
        if (mark.age >= mark.seconds) {
          mark.sprite.removeFromParent();
          mark.sprite.material.dispose();
          marks.splice(n, 1);
          continue;
        }
        // Over the guest it follows while this page has them, else over where the room said they were.
        const at = mark.id && actors.has(mark.id) && !unseen(mark.id) ? feet(mark.id) : mark.at;
        if (!at) continue;
        mark.sprite.position.set(at.x, (at.y ?? 0) + MARK.over + (still ? 0 : MARK.bob * Math.sin(mark.age * 7)), at.z);
        mark.sprite.material.opacity = Math.min(1, (mark.seconds - mark.age) / MARK.fade);
        if (mark.ring && (mark.beat -= dt) <= 0) {
          mark.beat = MARK.beat;
          ripple(at, at.y ?? 0, mark.side, MARK.reach);
        }
      }
      for (let n = bursts.length - 1; n >= 0; n -= 1) {
        const burst = bursts[n];
        burst.age += dt;
        const k = burst.age / burst.seconds;
        if (k >= 1) {
          for (const { sprite } of burst.stars) sprite.removeFromParent();
          for (const one of burst.paints) one.dispose();
          bursts.splice(n, 1);
          continue;
        }
        for (const one of burst.paints) one.opacity = 1 - k * k;
        for (const star of burst.stars) {
          star.vy -= burst.gravity * dt;
          star.sprite.position.x += star.vx * dt;
          star.sprite.position.y = Math.max(0.05, star.sprite.position.y + star.vy * dt);
          star.sprite.position.z += star.vz * dt;
          star.sprite.scale.setScalar(star.size * (1 - 0.55 * k));
        }
      }
      for (let n = ripples.length - 1; n >= 0; n -= 1) {
        const one = ripples[n];
        one.age += dt;
        const k = one.age / RIPPLE.seconds;
        if (k >= 1) {
          one.mesh.removeFromParent();
          one.mesh.material.dispose();
          ripples.splice(n, 1);
          continue;
        }
        // It spreads fast and slows; a guest who asked for less motion sees it lie where it ends, and go.
        const spread = still ? 1 : 1 - (1 - k) * (1 - k);
        one.mesh.scale.setScalar(RIPPLE.from + (one.to - RIPPLE.from) * spread);
        one.mesh.material.opacity = 0.95 * (1 - k);
      }
    },
    /** What is being played, for the browser test: the bodies effects have, what is in the air and on the ground, the last effects by name and how many have been played in all. */
    describe() {
      return { marks: marks.map((mark) => ({ id: mark.id, at: mark.at, side: mark.side })), streaks: [...streaks.keys()], aim: aimRing?.visible ? Math.round((aimRing.geometry.drawRange.count / (AIM.pieces * 6)) * 100) / 100 : null, acts: [...acts].map(([id, act]) => ({ id, fx: act.fx, age: Math.round(act.age * 100) / 100 })), stars: bursts.reduce((sum, burst) => sum + burst.stars.length, 0), ripples: ripples.length, played: [...played], count: staged };
    },
    dispose() {
      for (const burst of bursts.splice(0)) {
        for (const { sprite } of burst.stars) sprite.removeFromParent();
        for (const one of burst.paints) one.dispose();
      }
      for (const one of ripples.splice(0)) {
        one.mesh.removeFromParent();
        one.mesh.material.dispose();
      }
      for (const mark of marks.splice(0)) {
        mark.sprite.removeFromParent();
        mark.sprite.material.dispose();
      }
      streaks.clear();
      acts.clear();
      waiting.length = 0;
      if (aimRing) {
        aimRing.removeFromParent();
        aimRing.geometry.dispose();
        aimRing.material.dispose();
        aimRing = null;
      }
    },
  };
}
