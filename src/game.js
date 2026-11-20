import * as THREE from "three";
import { spawnSpots } from "../shared/room-core.js";
import { readPin, weatherAt, weatherLine, weatherSound } from "../shared/weather.js";
import { AVATAR, bodies, dishIds, fullBowl, scarfColors, world as W } from "./config.js";
import { createGuestActor } from "./actors/guest.js";
import { createLabels } from "./actors/labels.js";
import { createOwnerActor } from "./actors/owner.js";
import { createRig } from "./actors/rig.js";
import { createBowls } from "./bowls/bowls.js";
import { createDirector } from "./camera/director.js";
import { createEnvironment } from "./engine/environment.js";
import { createControls } from "./input/controls.js";
import { createMenuBoard } from "./menu/board.js";
import { createLocomotion } from "./player/locomotion.js";
import {
  BITE_TIMING,
  OWNER_VOICE,
  REFUSAL,
  SEATED,
  actionBar,
  ambience,
  announce,
  bowlFor,
  cameraMode,
  cartSheet,
  FIRST_PERSON,
  greetingFor,
  hushed,
  leftBowl,
  lineBadge,
  lineOf,
  lineSpot,
} from "./present/tables.js";
import { gazeToSteps, glances } from "./present/gaze.js";
import { LIGHTS, SKY_FILL, VFX } from "./present/look.js";
import { assembleWorld } from "./world/world.js";

const IDLE_OWNER = { mode: "idle", guestId: null, dish: null, until: 0 };
const MIRROR_OFF = { seat: true, bowl: true, glance: true };
/**
 * The wet-ground mirror per live tier: drawn every Nth frame at this share of
 * the drawing buffer. On low it leaves out the people and everything smaller
 * than a stool, so what it costs is the buildings, the cart and the lamps
 * once every third frame.
 */
const MIRROR = {
  low: { every: 3, scale: 0.25, lean: true },
  medium: { every: 2, scale: 0.35, lean: false },
  high: { every: 1, scale: 0.5, lean: false },
};
/**
 * On a portrait screen a neighbour never fits beside the guest's own bowl, so
 * the camera turns to a neighbour for `seconds` when one is served, takes a
 * first bite or says something, at most once every `rest` seconds.
 */
const PEEK = { seconds: 2.5, rest: 9 };
/**
 * The largest texture, in pixels, that is put on the GPU while the loading bar
 * is up. Anything larger waits until it is first drawn, because warming every
 * guest body at once would otherwise take more memory than a phone has.
 */
const WARM_TEXTURE_PIXELS = { low: 1024 * 1024, medium: 2048 * 2048, high: 2048 * 2048 };
const TEXTURE_SLOTS = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"];
/**
 * The guest's own body is drawn until the camera is this close to the head on
 * its way into the seat, and stays hidden until it is this far out again.
 */
const OWN_BODY = { hideWithin: 0.85, showBeyond: 0.5 };
const BITE_ANSWER_MS = 700;
/** Events whose sentence is shown to the guest they are about, over the scene, as well as read out. */
const TOLD = ["refused", "moved", "cleared", "unwaited", "went"];
/** A second tap this soon after "줄 서기" is the same press: "줄에서 나가기" takes that button's place under the finger. */
const SAME_PRESS_MS = 700;
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hit = new THREE.Vector3();
const scratch = new THREE.Vector3();

/**
 * Game: the room client (truth), the presentation built from it, and the
 * local input that is not game state (predicted street pose, camera glance,
 * menu hover). `snapshot` is whatever the room last sent; nothing here edits it.
 */
export function createGame({ engine, hud, audio, models, modules, quality }) {
  const { scene, camera } = engine;
  const environment = createEnvironment({ renderer: engine.renderer, scene });
  const materials = modules.materials.createMaterialLibrary({
    renderer: engine.renderer,
    quality,
    environment: scene.environment,
    nearLimit: LIGHTS.nearLimit,
  });
  const world = assembleWorld({ engine, models, materials });
  materials.setWetness(1);
  materials.setShelter?.(world.shelter);
  const practicals = world.lights.descriptors;
  const steam = modules.steam.createSteam({
    scene,
    camera,
    quality,
    lights: practicals,
    gain: VFX.steam,
  });
  const weather = modules.weather.createWeather({
    scene,
    camera,
    quality,
    shelter: world.shelter,
    dripPoints: world.dripPoints,
    lights: practicals,
    gain: VFX.rain,
  });
  const labels = createLabels({ overlay: engine.overlay, camera, engine });
  const ramen = models.ramen.scene;
  const unknownMaterials = [...world.unknownMaterials, ...(materials.upgrade(ramen) ?? [])];
  if (unknownMaterials.length)
    console.warn("계약에 없는 재질 이름:", [...new Set(unknownMaterials)].join(", "));

  const cameraSip = new THREE.Object3D();
  cameraSip.position.set(0, -0.125, -0.31);
  camera.add(cameraSip);

  const actors = new Map();
  const actorKeys = new Map();
  const names = new Map();
  /** Guests this viewer chose not to hear. Kept for the visit and nowhere else. */
  const hidden = new Set();
  const events = [];
  const local = { started: false, glance: null, peek: null, hover: null, browse: null, closeUp: false };
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let client = null;
  let snapshot = null;
  let status = "connecting";
  let dripTimer = 2;
  let previewGuest = null;
  let mode = "portrait";
  let barTimer = 0;
  let lastOwnStool = null;
  let joined = false;
  /** The room is a new one (first join, or back from the solo room): its stack is shown as it is, not as bowls landing. */
  let newRoom = true;

  const ctx = {
    scene,
    world,
    steam,
    labels,
    modules,
    ramen,
    materials,
    quality,
    actorOf: (id) => actors.get(id) ?? null,
    onGuestMoment: (moment) => lookAround(moment),
    onOwnerLine(kind, line, mouth) {
      const key = OWNER_VOICE[kind];
      if (key && audio.has(key)) {
        const length = audio.play(key, {
          at: mouth.getWorldPosition(new THREE.Vector3()),
          volume: 1,
          priority: 4,
        });
        if (length) audio.duck(0.55, length + 0.3);
      }
      hud.announce("사장님: " + line);
    },
    onOwnerStage(stage, guest) {
      const at = owner.rig.object.position.clone().setY(1.1);
      if (stage === "cook") audio.play("strainer", { at, volume: 0.7, delay: 1.2 });
      if (stage === "plate") audio.play("ladle", { at, volume: 0.8 });
      if (stage === "set" && guest && guest.stool !== null) {
        audio.play("bowlDown", {
          at: world.bowls[guest.stool].getWorldPosition(new THREE.Vector3()),
          volume: 0.85,
          priority: 2,
        });
        bowls.get(guest.stool)?.puff?.(1);
        lookAround({ kind: "served", id: guest.id, stool: guest.stool });
      }
    },
  };
  const owner = createOwnerActor({ model: models.owner, ctx });
  const bowls = createBowls({
    scene,
    world,
    ramen,
    modules,
    materials,
    steam,
    quality,
    labels,
    onStacked: (at) => audio.play("bowlDown", { at, volume: 0.6, rate: 1.12, priority: 1 }),
  });
  const board = createMenuBoard({ world, engine });
  const director = createDirector({ engine, world });
  const loco = createLocomotion({ world });

  const serverNow = () => (client ? client.serverNow() : Date.now());
  const skyPin = readPin(new URLSearchParams(location.search).get("weather"));
  let sky = weatherAt(serverNow(), skyPin);
  let skySound = weatherSound(sky);
  let skyLine = null;
  let snowCover = sky.dust;

  /**
   * The sky of this instant on the server's clock, handed to everything that
   * shows or sounds it. Every cart computes the same one, so nothing is sent.
   */
  function followSky(dt) {
    sky = weatherAt(serverNow(), skyPin);
    skySound = weatherSound(sky);
    snowCover += (sky.dust - snowCover) * (1 - Math.exp(-dt * 0.8));
    weather.setSky(sky);
    world.setGust(reducedMotion ? sky.gust * 0.25 : sky.gust);
    materials.setRain(sky.rain);
    materials.setSnow(snowCover);
    audio.setWeather(skySound);
    const line = weatherLine(sky);
    if (line !== skyLine) hud.setSky((skyLine = line));
  }
  const me = () => snapshot?.guests.find((guest) => guest.id === client?.id) ?? null;
  const guestsNow = () =>
    local.started ? (snapshot?.guests ?? []) : previewGuest ? [previewGuest] : [];

  function setPreview(look, name = "") {
    const spawn = spawnSpots[0];
    previewGuest = {
      id: "preview",
      preview: true,
      name,
      look,
      x: spawn.x,
      z: spawn.z,
      yaw: 0.42,
      moving: false,
      stool: null,
      visit: { phase: "street", dish: null, remaining: 0 },
    };
    reconcile();
  }

  function reconcile() {
    const list = guestsNow();
    const seen = new Set();
    for (const guest of list) {
      const key = `${guest.look.body}|${guest.look.scarf}|${guest.name}`;
      seen.add(guest.id);
      names.set(guest.id, guest.name);
      if (actors.has(guest.id) && actorKeys.get(guest.id) === key) continue;
      actors.get(guest.id)?.dispose();
      const model = models["guest_" + guest.look.body] ?? models.guest_a;
      actors.set(guest.id, createGuestActor({ guest, model, ctx }));
      actorKeys.set(guest.id, key);
    }
    for (const [id, actor] of actors) {
      if (seen.has(id)) continue;
      actor.dispose();
      actors.delete(id);
      actorKeys.delete(id);
    }
  }

  /** 시선: seated guests turn their heads toward what just happened at the counter. */
  function lookAround(moment) {
    const seats = (snapshot?.guests ?? [])
      .filter(SEATED)
      .map((guest) => ({ id: guest.id, stool: guest.stool, ...actors.get(guest.id)?.gaze }));
    for (const glance of glances(moment, seats)) actors.get(glance.guest)?.glanceAt(glance);
  }

  /** Seated neighbours' head positions on each side of a seated guest. */
  function neighbourSides(mine) {
    const sides = { left: [], right: [] };
    if (!mine || !SEATED(mine) || !snapshot) return sides;
    for (const guest of snapshot.guests) {
      if (guest.id === mine.id || !SEATED(guest)) continue;
      const actor = actors.get(guest.id);
      if (!actor) continue;
      const head = actor.headPosition(new THREE.Vector3());
      head.userData = Math.abs(guest.stool - mine.stool);
      (guest.stool < mine.stool ? sides.left : sides.right).push(head);
    }
    for (const list of Object.values(sides)) list.sort((a, b) => a.userData - b.userData);
    return sides;
  }

  /** Where this guest stands with the stools and the line, from the snapshot. */
  const myLine = () => lineOf(snapshot, client?.id);

  /**
   * The stool nearest `pose` that the room would let this guest sit on, or
   * null when none is within `reach` metres. An empty stool kept for a called
   * guest is nobody else's, and while guests wait no empty stool is.
   */
  function nearestFreeStool(pose, reach = Infinity, open = myLine().stools) {
    if (!snapshot) return null;
    let best = null;
    let bestDistance = reach;
    for (const seat of world.seats) {
      if (!open.includes(seat.index)) continue;
      const distance = Math.hypot(seat.position.x - pose.x, seat.position.z - pose.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = seat.index;
      }
    }
    return best;
  }

  /**
   * Waypoints from where the guest stands to the front of a stool. The cart is
   * open only on its right-hand side, so from behind or beside it the route
   * goes round that side and comes in from the front.
   */
  function routeToStool(stool) {
    const seat = world.seats[stool];
    const pose = loco.pose;
    const points = [];
    const mouth = W.pocket.maxZ;
    const k = W.cartBody;
    const lane = k.maxX + 1.2;
    const back = k.minZ - 0.6;
    const front = world.entry.position.z + 0.2;
    const behind = pose.z < k.minZ + 0.5 && pose.x < lane - 0.3;
    if (pose.z > mouth + 0.5) points.push({ x: pose.x * 0.35, z: mouth + 0.3 });
    if (behind) points.push({ x: pose.x, z: Math.min(pose.z, back) }, { x: lane, z: back });
    if (behind || (pose.z < k.maxZ && pose.x > k.maxX))
      points.push({ x: lane, z: front }, { x: seat.position.x * 0.6, z: front });
    else if (pose.z > front + 0.4) points.push({ x: seat.position.x * 0.6, z: front });
    // From beside the stools the straight way runs along their row and into the first of them:
    // the guest steps out behind the row, no farther out than its last stool, where a post stands.
    else if (pose.z > k.maxZ && pose.z < seat.position.z + 0.5)
      points.push({
        x: Math.min(W.stoolX.at(-1), Math.max(W.stoolX[0], pose.x)),
        z: seat.position.z + 0.62,
      });
    points.push({ x: seat.position.x, z: seat.position.z + 0.62 });
    return points;
  }

  /**
   * What ends a walk to a stool: the guest sits down. A walk to the stool a call keeps
   * can outlast the call, and the room. Alone, after the link dropped, no stool is kept
   * for anyone: a guest who sat down there would be stood up again on coming back to
   * the line, so that walk ends standing.
   */
  function sitOnArrival(stool) {
    const called = myLine().call?.stool === stool;
    return () => {
      if (!called || myLine().call?.stool === stool) client.act("sit", { stool });
    };
  }

  /** Waypoints to the `n`th place of the line outside the right-hand post, by the way a stool is walked to. */
  function routeToLine(n) {
    const spot = lineSpot(n);
    const pose = loco.pose;
    const points = [];
    const mouth = W.pocket.maxZ;
    const k = W.cartBody;
    const lane = k.maxX + 1.2;
    const back = k.minZ - 0.6;
    if (pose.z < k.minZ + 0.5 && pose.x < lane - 0.3)
      points.push({ x: pose.x, z: Math.min(pose.z, back) }, { x: lane, z: back });
    else if (pose.z > mouth + 0.5 && spot.z < mouth) points.push({ x: spot.x * 0.6, z: mouth + 0.3 });
    points.push(spot);
    return points;
  }

  /**
   * True from the moment a bite is asked for until its animation ends. The
   * room's answer takes a moment, and the snapshot can land before the bite
   * event does, so the request itself counts as chewing for a short while.
   */
  function chewing(mine) {
    if (!mine) return false;
    return (
      Boolean(actors.get(mine.id)?.eating) ||
      performance.now() - (local.biteSentAt ?? -Infinity) < BITE_ANSWER_MS
    );
  }

  function act(id, payload) {
    const mine = me();
    if (!client || !mine) return false;
    local.peek = null;
    if (id === "walk") {
      if (loco.routing) {
        loco.stop();
        return true;
      }
      const line = myLine();
      const stool = nearestFreeStool(loco.pose, Infinity, line.stools);
      // With no stool to walk to, the walk ends where a line would form.
      if (stool === null) loco.walkTo(routeToLine(line.place ? line.place - 1 : line.count));
      else loco.walkTo(routeToStool(stool));
      return true;
    }
    if (id === "wait" || id === "unwait") {
      const now = performance.now();
      if (now - (local.waitPressedAt ?? -Infinity) < SAME_PRESS_MS) return false;
      if (id === "wait") local.waitPressedAt = now;
      if (id === "unwait") loco.stop();
      client.act(id);
      return true;
    }
    if (id === "accept") {
      const { call } = myLine();
      if (!call) return false;
      // The snapshot that says "accepted" can be a moment behind the press.
      if (!call.accepted && local.accepted !== call.until) {
        local.accepted = call.until;
        client.act("accept");
      }
      loco.walkTo(routeToStool(call.stool), sitOnArrival(call.stool));
      return true;
    }
    if (id === "sit") {
      const stool = payload?.stool ?? nearestFreeStool(loco.pose, AVATAR.sitReach);
      if (stool === null || stool === undefined) return false;
      loco.stop();
      client.act("sit", { stool });
      return true;
    }
    if (id === "prev" || id === "next") {
      const browsing = local.browse && performance.now() < local.browse.until;
      const index = dishIds.indexOf(browsing ? local.browse.dish : mine.visit.dish);
      const step = id === "next" ? 1 : -1;
      const dish = dishIds[(index + step + dishIds.length) % dishIds.length];
      local.browse = { dish, until: performance.now() + 900 };
      client.act("choose", { dish });
      return true;
    }
    if (id === "choose") {
      local.browse = null;
      client.act("choose", payload);
      return true;
    }
    if (id === "glance") {
      const sides = neighbourSides(mine);
      const order = [null];
      if (sides.left.length) order.push("left");
      if (sides.right.length) order.push("right");
      local.glance = order[(order.indexOf(local.glance) + 1) % order.length] ?? null;
      return true;
    }
    if (id === "eat") {
      if (chewing(mine)) return false;
      local.biteSentAt = performance.now();
    }
    if (["order", "eat", "again", "stand"].includes(id)) {
      if (id !== "eat") local.glance = null;
      client.act(id, payload);
      return true;
    }
    return false;
  }

  function onTap(x, y) {
    const mine = me();
    local.lastTap = { x, y, mode, at: performance.now() };
    if (!local.started || !mine) return;
    if (local.peek) {
      local.peek = null;
      if (mine.visit.phase === "served") act("eat");
      return;
    }
    if (mode === "seat" && mine.visit.phase === "menu") {
      const dish = board.pick(x, y);
      if (dish) act("choose", { dish });
      return;
    }
    if (mode === "bowl") {
      act("eat");
      return;
    }
    if (mode !== "follow") return;
    const rect = engine.canvas.getBoundingClientRect();
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    let stool = null;
    let nearest = 0.34 ** 2;
    const line = myLine();
    for (const seat of world.seats) {
      if (!line.stools.includes(seat.index)) continue;
      const gap = raycaster.ray.distanceSqToPoint(seat.position);
      if (gap < nearest) {
        nearest = gap;
        stool = seat.index;
      }
    }
    const onGround = raycaster.ray.intersectPlane(ground, hit);
    if (stool === null && (!onGround || hit.distanceTo(camera.position) > 40)) return;
    const k = W.cartBody;
    const intoCart =
      onGround && hit.x > k.minX && hit.x < k.maxX && hit.z < W.stoolZ + 0.3 && hit.z > k.minZ - 2;
    if (stool === null && intoCart) stool = nearestFreeStool({ x: hit.x, z: W.stoolZ }, Infinity, line.stools);
    local.lastTap.stool = stool;
    if (stool !== null) {
      loco.walkTo(routeToStool(stool), sitOnArrival(stool));
      return;
    }
    loco.walkTo([{ x: hit.x, z: hit.z }]);
  }

  const controls = createControls({
    canvas: engine.canvas,
    stick: hud.stick,
    onTap,
    onHover(x, y) {
      local.hover = mode === "seat" ? board.pick(x, y) : null;
      engine.canvas.style.cursor = local.hover ? "pointer" : "";
    },
    isTyping: hud.isTyping,
  });

  function onState(state) {
    const first = !joined;
    snapshot = state;
    const mine = me();
    if (mine && first) {
      joined = true;
      loco.place(mine);
      lastOwnStool = mine.stool;
    }
    if (mine && lastOwnStool !== null && mine.stool === null) loco.place(mine);
    if (mine) lastOwnStool = mine.stool;
    reconcile();
    hud.setGuests(state.guests.length, status);
    hud.setLine(lineOf(state, client?.id).count);
  }

  /**
   * The guest chose another cart and stands at its alley mouth now. Their body
   * is built again there, so it does not slide off a stool of the cart they left,
   * and what was being said in that cart is not heard in this one.
   */
  function arrive() {
    labels.hushAll();
    owner.forget();
    actors.get(client.id)?.dispose();
    actors.delete(client.id);
    actorKeys.delete(client.id);
    reconcile();
    const pose = client.sample(client.id) ?? me();
    if (pose) {
      loco.place(pose);
      director.cutTo(pose);
    }
    lastOwnStool = null;
    newRoom = true;
    local.glance = local.peek = null;
    local.insideNoren = undefined;
    hud.closeCarts();
  }

  function fedBeforeStanding(id) {
    for (let i = events.length - 1; i >= 0; i--) {
      const event = events[i];
      if (event.id !== id) continue;
      if (event.kind === "finished") return true;
      if (event.kind === "sat") return false;
    }
    return false;
  }

  /** Turns a portrait viewer toward the neighbour an event is about, when that neighbour is next to them. */
  function peekAt(event) {
    const own = me();
    if (!director.tall || reducedMotion || !own || !SEATED(own) || local.glance) return;
    if (!["cooking", "served", "finished"].includes(own.visit.phase) || chewing(own)) return;
    const now = performance.now();
    if (now < (local.peekRest ?? 0)) return;
    const firstBite = event.kind === "bite" && event.remaining === fullBowl - 1;
    if (event.kind !== "served" && event.kind !== "said" && !firstBite) return;
    const guest = snapshot?.guests.find((item) => item.id === event.id);
    if (!guest || !SEATED(guest)) return;
    const side = guest.stool < own.stool ? "left" : "right";
    const nearest = snapshot.guests
      .filter((item) => item.id !== own.id && SEATED(item) && item.stool < own.stool === (side === "left"))
      .sort((a, b) => Math.abs(a.stool - own.stool) - Math.abs(b.stool - own.stool))[0];
    if (nearest?.id !== guest.id) return;
    local.peek = { side, until: now + PEEK.seconds * 1000 };
    local.peekRest = now + PEEK.rest * 1000;
  }

  function onEvent(event) {
    const mine = event.id === client.id;
    if (event.kind === "stood") event = { ...event, fed: fedBeforeStanding(event.id) };
    if (event.kind === "greeted") event = { ...event, greeting: greetingFor(snapshot, event.id) };
    if (event.kind === "went" && mine) arrive();
    // The walk to a stool that is no longer kept for the guest would end in a refused sit.
    if (["unwaited", "uncalled"].includes(event.kind) && mine) loco.stop();
    if (event.kind === "called" && mine) {
      hud.closeCarts();
      audio.chime();
    }
    if (event.kind === "asked" && mine) local.asked = { why: event.why, until: event.until };
    if (["sat", "stood", "ordered", "went"].includes(event.kind) && mine) local.asked = null;
    // A hidden guest still waves; only the words are left out.
    if (event.kind === "said" && hidden.has(event.id)) event = { ...event, text: null };
    events.push({ ...event, seen: Date.now() });
    if (events.length > 300) events.shift();
    const actor = actors.get(event.id);
    const guest = snapshot?.guests.find((item) => item.id === event.id);
    const stool = event.stool ?? guest?.stool;
    actor?.onEvent(event, {
      bowl: stool !== null && stool !== undefined ? bowls.get(stool) : null,
      sipTarget: mine ? cameraSip : null,
    });
    owner.onEvent(event);
    if (event.kind === "cleared") bowls.clear(event);
    if (event.kind === "said") lookAround(event);
    if (!mine && !hidden.has(event.id)) peekAt(event);
    const line = announce(event, { myId: client.id, names });
    if (event.kind === "said" && event.text)
      hud.addLine({
        id: event.id,
        name: mine ? "나" : (names.get(event.id) ?? "손님"),
        text: event.text,
        mine,
      });
    if (event.kind === "refused" && event.action === "line" && mine) hud.restoreLine();
    if (event.kind === "bite") {
      const timing = event.sip ? BITE_TIMING.sip : BITE_TIMING.eat;
      const at = mine || !actor ? null : actor.headPosition(new THREE.Vector3());
      audio.bite({ at, sip: Boolean(event.sip), timing });
    }
    if ((event.kind === "sat" || event.kind === "stood") && actor)
      audio.play("stool", {
        at: mine ? null : actor.rig.object.position.clone().setY(0.4),
        volume: 0.5,
      });
    if (event.kind === "finished")
      audio.play("sigh", {
        at: mine || !actor ? null : actor.headPosition(new THREE.Vector3()),
        volume: 0.6,
        delay: 3.3,
      });
    if (event.kind === "sat" && mine) local.glance = null;
    const told = event.kind === "stood" ? event.by === "owner" : TOLD.includes(event.kind);
    if (told && mine && line) hud.toast(line);
    if (line && event.kind !== "greeted") hud.announce(line);
    if (line && !mine && ["joined", "left"].includes(event.kind)) hud.toast(line);
    if (event.kind === "left") names.delete(event.id);
  }

  function start({ name, look, room, url }) {
    const connect = modules.net.connectRoom;
    client = connect({ name, look, room, url });
    client.on("status", (next) => {
      if (next === "online") newRoom = true;
      status = next;
      hud.setGuests(snapshot?.guests.length ?? 1, status);
    });
    client.on("state", onState);
    client.on("event", onEvent);
    client.on("alley", hud.setAlley);
    hud.setAlley(client.alley ?? null);
    status = client.status ?? "connecting";
    if (client.state) onState(client.state);
    local.started = true;
    previewGuest = null;
    hud.setChips(client.phrases);
    hud.showGame();
    reconcile();
  }

  function bowlSpecs() {
    const specs = new Array(W.stoolCount).fill(null);
    if (!local.started || !snapshot) return specs;
    for (const guest of snapshot.guests) {
      if (!SEATED(guest)) continue;
      specs[guest.stool] = bowlFor(
        guest,
        snapshot.owner,
        guest.id === client.id,
        owner.view.stage,
      );
    }
    for (const entry of snapshot.left ?? [])
      if (snapshot.stools[entry.stool] === null) specs[entry.stool] = leftBowl(entry);
    return specs;
  }

  const sceneView = {
    mode: "portrait",
    avatar: { position: new THREE.Vector3(), yaw: 0 },
    head: new THREE.Vector3(),
    seat: null,
    bowl: new THREE.Vector3(),
    neighbours: [],
    owner: owner.position,
    look: { dx: 0, dy: 0 },
    moving: false,
    biteDip: 0,
    sip: 0,
    attention: null,
    menu: new THREE.Vector3(),
    plaque: null,
    insets: { left: 0, bottom: 0 },
  };
  const plaqueAt = Object.fromEntries(
    Object.entries(world.plaques).map(([dish, node]) => [dish, node.getWorldPosition(new THREE.Vector3())]),
  );
  let insetTimer = 0;
  for (const plaque of Object.values(world.plaques))
    sceneView.menu.add(plaque.getWorldPosition(new THREE.Vector3()));
  sceneView.menu.divideScalar(Object.keys(world.plaques).length);

  let mirrorTick = 0;
  /**
   * The wet-ground mirror is a second pass over the scene. It is skipped while
   * the camera sits at the counter looking at the cart and the bowl, drawn on
   * alternate frames below the high tier, and never includes the small props.
   */
  function mirror() {
    if (MIRROR_OFF[mode] && !director.blending) return;
    const rule = MIRROR[engine.tier];
    if (++mirrorTick % rule.every) return;
    const skip = rule.lean ? world.mirrorSkipLow : world.mirrorSkip;
    for (let i = 0; i < skip.length; i++) skip[i].layers.disable(0);
    bowls.setLayer(false);
    if (rule.lean) {
      owner.rig.object.visible = false;
      for (const actor of actors.values()) actor.rig.object.visible = false;
    }
    materials.renderReflection(scene, camera, { scale: rule.scale });
    if (rule.lean) {
      owner.rig.object.visible = true;
      for (const actor of actors.values()) actor.rig.object.visible = true;
    }
    for (let i = 0; i < skip.length; i++) skip[i].layers.enable(0);
    bowls.setLayer(true);
  }

  /**
   * Puts on the GPU what a later moment of the visit would otherwise stall on:
   * the shaders of everything in the scene, every guest body and every dish,
   * and their textures. Resolves when the driver has linked the programs.
   */
  async function warm() {
    const stage = new THREE.Group();
    const rigs = bodies.map((body) => {
      const rig = createRig(models["guest_" + body], `guest_${body}.glb`);
      materials.upgrade(rig.object, { tint: scarfColors[0] });
      stage.add(rig.object);
      return rig;
    });
    const dishes = dishIds.map((dishId) => {
      const bowl = modules.bowl.createBowl({ ramen, materials, steam, dishId });
      stage.add(bowl.object);
      return bowl;
    });
    const limit = WARM_TEXTURE_PIXELS[quality] ?? WARM_TEXTURE_PIXELS.high;
    const textures = new Set();
    for (const root of [stage, ramen])
      root.traverse((node) => {
        for (const material of [node.material].flat())
          for (const slot of TEXTURE_SLOTS) {
            const image = material?.[slot]?.image;
            if (image && image.width * image.height <= limit) textures.add(material[slot]);
          }
      });
    for (const texture of textures) engine.renderer.initTexture(texture);
    stage.updateMatrixWorld(true);
    const ready = Promise.all([engine.compile(scene), engine.compile(stage), engine.compile(ramen)]);
    for (const rig of rigs) rig.dispose();
    for (const bowl of dishes) bowl.dispose();
    await ready;
  }

  function frame(dt, t) {
    const mine = local.started ? me() : null;
    const look = controls.takeLook();
    const intent = controls.move();
    const seated = mine ? SEATED(mine) : false;
    controls.setArrowsMove(!seated);

    if (mine && !seated) {
      loco.update(dt, intent, director.heading);
      client.move({
        x: loco.pose.x,
        z: loco.pose.z,
        yaw: loco.pose.yaw,
        moving: loco.pose.moving,
      });
    }

    if (local.peek && (performance.now() > local.peek.until || !seated)) local.peek = null;
    const glance = local.glance ?? local.peek?.side ?? null;
    mode = cameraMode({
      started: local.started,
      me: mine,
      glance: Boolean(glance),
      eating: Boolean(mine && actors.get(mine.id)?.eating),
    });
    const headGap = camera.position.distanceTo(sceneView.head);
    const moving = director.blending || director.mode !== mode;
    const firstPerson = FIRST_PERSON[mode]
      ? !(moving && headGap > OWN_BODY.hideWithin)
      : moving && headGap < OWN_BODY.showBeyond;

    const list = guestsNow();
    const now = performance.now();
    for (const guest of list) {
      const actor = actors.get(guest.id);
      if (!actor) continue;
      const own = mine && guest.id === mine.id;
      const pose = own ? loco.pose : (client?.sample?.(guest.id, now) ?? guest);
      const position = actor.rig.object.position;
      let lookTarget = null;
      if (SEATED(guest) && (snapshot?.owner?.guestId === guest.id || owner.view.talkingTo === guest.id))
        lookTarget = owner.rig.bones.Head.getWorldPosition(scratch);
      actor.sync(guest, pose, dt, t, {
        cover: world.coverAt(position.x, position.z),
        firstPerson: own && firstPerson,
        camera,
        lookTarget,
        hideTag: Boolean(guest.preview),
        hideLift: own && mode !== "bowl",
        badge: lineBadge(snapshot, guest.id),
      });
    }
    owner.sync(snapshot?.owner ?? IDLE_OWNER, local.started ? list : [], dt, t, serverNow());
    scene.updateMatrixWorld();

    const specs = bowlSpecs();
    bowls.sync(
      specs,
      (stool) => {
        const id = snapshot?.stools[stool];
        const guest = snapshot?.guests.find((item) => item.id === id);
        const actor = id ? actors.get(id) : null;
        if (!guest || !actor) return { carry: owner.carry };
        return {
          carry: owner.carry,
          shown: actor.shownRemaining(guest),
          sipping: actor.sipping,
        };
      },
      dt,
      {
        now: serverNow(),
        stack: joined && !newRoom ? (snapshot.stack ?? 0) : null,
        owner: owner.position,
        camera,
        closeUp: mode === "bowl" && mine ? mine.stool : null,
      },
    );

    if (joined) newRoom = false;
    if (seated) bowls.get(mine.stool)?.setSteam?.(mode !== "glance");
    if ((mode === "bowl") !== local.closeUp) hud.setCloseUp((local.closeUp = mode === "bowl"));
    board.setActive(mode === "seat" && mine?.visit.phase === "menu");
    board.setHover(local.hover);
    board.setSelected(mine && mine.visit.phase !== "street" ? mine.visit.dish : null);
    board.update(dt, t);

    const focusActor = mine ? actors.get(mine.id) : actors.get("preview");
    sceneView.mode = mode;
    sceneView.look = look;
    if (focusActor) {
      sceneView.avatar.position.copy(focusActor.rig.object.position);
      sceneView.avatar.yaw = mine ? loco.pose.yaw : focusActor.rig.object.rotation.y;
      focusActor.headPosition(sceneView.head);
      sceneView.biteDip = focusActor.biteDip();
      sceneView.sip = focusActor.sipLift();
    }
    sceneView.moving = Boolean(mine && loco.pose.moving);
    if (seated) {
      sceneView.seat = world.seats[mine.stool];
      world.bowls[mine.stool].getWorldPosition(sceneView.bowl);
      const sides = neighbourSides(mine);
      if (local.glance && !sides[local.glance].length) local.glance = null;
      if (local.peek && !sides[local.peek.side].length) local.peek = null;
      sceneView.neighbours = glance ? sides[glance] : [];
      sceneView.glanceSide = glance === "left" ? -1 : 1;
      local.sides = sides;
      sceneView.attention = owner.view.stage ? owner.position : null;
      sceneView.plaque = mine.visit.phase === "menu" ? (plaqueAt[mine.visit.dish] ?? null) : null;
    }
    insetTimer -= dt;
    if (insetTimer <= 0) {
      insetTimer = 0.2;
      sceneView.insets = hud.insets();
    }
    director.update(dt, t, sceneView);
    if (seated && director.look) client.gaze(gazeToSteps(director.look));

    const focus = sceneView.avatar.position;
    followSky(dt);
    world.update(dt, t, focus, mode === "bowl" ? sceneView.bowl : null);
    materials.update(dt, t);
    weather.update(dt, t);
    steam.update(dt, t);
    environment.follow(camera);
    environment.hemi.intensity = SKY_FILL[engine.tier] ?? SKY_FILL.high;
    labels.update(dt);

    const cover = world.coverAt(focus.x, focus.z);
    steam.setGain?.(THREE.MathUtils.lerp(VFX.steamStreet, VFX.steam, world.coverAt(camera.position.x, camera.position.z)));
    audio.setListener(camera);
    audio.setAmbience(
      ambience({
        cover,
        cooking: owner.view.stage === "cook" || owner.view.stage === "plate" ? 1 : 0,
        stoveDistance: camera.position.distanceTo(world.ownerCook.position),
        kettleDistance: camera.position.distanceTo(world.kettleSteam.getWorldPosition(scratch)),
        walking: Boolean(mine && !seated && loco.pose.moving),
        stride: (mine && actors.get(mine.id)?.stride) || 1,
      }),
    );
    if (local.started) audio.setRadio({ now: serverNow() });
    dripTimer -= dt * skySound.drips;
    if (dripTimer <= 0 && world.dripPoints.length) {
      dripTimer = 0.9 + Math.random() * 2.6;
      const point = world.dripPoints[Math.floor(Math.random() * world.dripPoints.length)];
      if (point.distanceTo(camera.position) < 7)
        audio.play(["dripA", "dripB", "dripC"][Math.floor(Math.random() * 3)], {
          at: scratch.set(point.x, 0.05, point.z).clone(),
          volume: 0.5,
          rate: 0.9 + Math.random() * 0.25,
          priority: 0,
        });
    }
    if (mine && !seated) {
      const z = loco.pose.z;
      const inside = z < W.norenZ;
      if (inside !== local.insideNoren) {
        if (local.insideNoren !== undefined && Math.abs(loco.pose.x) < W.canopy.maxX)
          audio.play("noren", { volume: 0.55 });
        local.insideNoren = inside;
      }
    }

    barTimer -= dt;
    if (barTimer <= 0 && local.started) {
      barTimer = 0.1;
      const others = snapshot?.guests.some((guest) => guest.id !== mine?.id && SEATED(guest)) ?? false;
      let ahead = 0;
      if (mine && snapshot) {
        const index = snapshot.queue?.indexOf?.(mine.id) ?? -1;
        const busy =
          snapshot.owner.guestId && snapshot.owner.guestId !== mine.id &&
          (snapshot.owner.mode === "cooking" || snapshot.owner.mode === "serving");
        ahead = index >= 0 ? index + (busy ? 1 : 0) : 0;
      }
      const line = myLine();
      hud.setCarts(cartSheet({ alley: client?.alley ?? null, me: mine, line }));
      hud.setBar(
        actionBar({
          me: mine,
          nearStool: mine && !seated ? nearestFreeStool(loco.pose, AVATAR.sitReach, line.stools) : null,
          line,
          callSeconds: line.call ? Math.ceil((line.call.until - serverNow()) / 1000) : 0,
          asked: local.asked && {
            why: local.asked.why,
            seconds: Math.ceil((local.asked.until - serverNow()) / 1000),
          },
          cartDistance: Math.hypot(loco.pose.x - world.entry.position.x, loco.pose.z - world.entry.position.z),
          autoWalking: loco.routing,
          eating: chewing(mine),
          glance: local.glance,
          neighbours: others,
          moreSides: Boolean(
            local.glance === "left" && local.sides?.right.length,
          ),
          queueAhead: ahead,
          ownerStage: mine && snapshot?.owner.guestId === mine.id ? owner.view.stage : null,
        }),
      );
      hud.setStick(Boolean(mine && !seated) && matchMedia("(pointer: coarse)").matches);
    }

    engine.begin();
    mirror();
    engine.render(t);
  }

  function onContextRestored() {
    materials.rebake();
    materials.setEnvironment(environment.rebake());
  }
  engine.canvas.addEventListener("webglcontextrestored", onContextRestored);

  return {
    frame,
    warm,
    start,
    act,
    setPreview,
    /** Says a greeting by number or a typed line. False when it could not be sent. */
    say(said) {
      const sent = client?.say(said) ?? false;
      if (!sent) hud.toast(REFUSAL.connecting);
      return sent;
    },
    /** Asks for another cart of the chain: `{ cart }` by its number, or `{ open: true }`. The answer is an event. */
    go(choice) {
      client?.go(choice);
    },
    /** Stops showing what a guest says, for this viewer, until the page is left. */
    hide(guestId) {
      if (!guestId || guestId === client?.id || hidden.has(guestId)) return;
      hidden.add(guestId);
      actors.get(guestId)?.hush();
      hud.dropLines(guestId);
      const line = hushed(names.get(guestId));
      hud.toast(line);
      hud.announce(line);
    },
    world,
    materials,
    owner,
    bowls,
    board,
    director,
    loco,
    routeToStool,
    actors,
    events,
    labels,
    get client() {
      return client;
    },
    get snapshot() {
      return snapshot;
    },
    get me() {
      return me();
    },
    get status() {
      return status;
    },
    get mode() {
      return mode;
    },
    get started() {
      return local.started;
    },
    get local() {
      return local;
    },
    serverNow,
    /** The sky as it is shown now, with what is falling against the tier's particle budget. */
    get sky() {
      return { ...sky, cover: snowCover, line: skyLine, falling: weather.counts };
    },
    get radio() {
      return audio.radio;
    },
    dispose() {
      client?.close();
      engine.canvas.removeEventListener("webglcontextrestored", onContextRestored);
      camera.remove(cameraSip);
      controls.dispose();
      for (const actor of actors.values()) actor.dispose();
      owner.dispose();
      bowls.dispose();
      board.dispose();
      labels.dispose();
      weather.dispose();
      steam.dispose();
      materials.dispose();
      world.dispose();
      environment.dispose();
    },
  };
}
