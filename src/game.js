import * as THREE from "three";
import { affiliationLabel } from "../shared/festival.js";
import { fieldsOf, plays } from "../shared/play.js";
import { firstPlayKinds } from "../shared/protocol.js";
import { LINE, calledSpot, lineSlot } from "../shared/line.js";
import { CALLS, paceIn, playing } from "../shared/game.js";
import { KANKERI } from "../shared/kankeri.js";
import { spawnSpots } from "../shared/room-core.js";
import { placeAt } from "../shared/street.js";
import { readPin, weatherAt, weatherLine, weatherSound } from "../shared/weather.js";
import { AVATAR, bodies, contract, dishIds, fullBowl, scarfColors, world as W } from "./config.js";
import { createGuestActor } from "./actors/guest.js";
import { createLabels } from "./actors/labels.js";
import { createOwnerActor } from "./actors/owner.js";
import { createRig } from "./actors/rig.js";
import { bodyModel } from "./assets/lazy.js";
import { createBowls } from "./bowls/bowls.js";
import { createDirector } from "./camera/director.js";
import { createEnvironment } from "./engine/environment.js";
import { createControls } from "./input/controls.js";
import { createMenuBoard } from "./menu/board.js";
import { createFestival } from "./festival/index.js";
import { createFireworks } from "./festival/fireworks.js";
import { BOOK_TOOL, createRally } from "./rally/index.js";
import { createDemae } from "./demae/index.js";
import { sealedIds, wearsSeal } from "./rally/book.js";
import { readFestAct } from "./festival/places.js";
import { helpWith, readPlayAct } from "./play/bar.js";
import { interactables, pickFocus } from "./play/focus.js";
import { createFx } from "./play/fx.js";
import {
  helpOffers,
  mount as mountPlays,
  offers,
  places,
  playLine,
  promptFor,
  requestPrompt,
  stage as stagePlay,
  kinds,
} from "./play/index.js";
import { LEARNT_STORE, learn, readLearnt } from "./play/guide.js";
import { aimOf, aimsOf, banner as gameBanner, chantOf, contactsOf, guideCard, heldBy, hidesFrom, inPen, markOf, marksOf, newsOf, placedBy, postOf, turnOf, whereOf } from "./play/playground.js";
import { meeting } from "./play/meet.js";
import { BODY_REACH, TAG_REACH, biteWaits, onePrompt, tapAction } from "./play/pick.js";
import { createProps } from "./play/props.js";
import { BITE_WAITS, playRefusal } from "./play/words.js";
import { createLocomotion } from "./player/locomotion.js";
import { defaultTuning } from "./net/room-client.js";
import {
  BITE_TIMING,
  REFUSAL,
  SEATED,
  actionBar,
  ambience,
  announce,
  bowlFor,
  cameraMode,
  cartSheet,
  FIRST_PERSON,
  footSplash,
  greetingFor,
  hushed,
  leftBowl,
  lineHold,
  lineOf,
  nameBadge,
  ownerVoice,
} from "./present/tables.js";
import { gazeToSteps, glances } from "./present/gaze.js";
import { LIGHTS, SKY_FILL, VFX } from "./present/look.js";
import { peopleIn } from "./present/tags.js";
import { ate, isFull, loadRegular, saveRegular, stampCard, visit } from "./regular.js";
import { RECEIPT, drawReceipt, receiptName, receiptOf, receiptRows } from "./receipt.js";
import { receiptEvent } from "./analytics.js";
import { WAYS, handOff, pasteKeys, wayFor } from "./handoff.js";
import { createFootSplash } from "./vfx/footsplash.js";
import { sceneLights } from "./vfx/lights.js";
import { createDistricts } from "./world/districts.js";
import { createLitter } from "./world/litter.js";
import { createGameFx } from "./vfx/gamefx.js";
import { createGameMarks } from "./vfx/gamemarks.js";
import { createTops } from "./vfx/tops.js";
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
/** Seconds from a bowl's last bite to its stamp card: the sip is down and the sigh is out. */
const STAMP_AFTER = 3.6;
/** A free stool within this many metres of the tap's line is the stool tapped. */
const STOOL_REACH = 0.34;
/** Metres beyond which a guest is too far to pick with a tap, and a picked guest lets go of the focus. */
const PICK_FAR = 16;
/** Metres over a guest's head where a request bubble's point is, clear of the name tag. */
const ASK_OVER = 0.42;
/** 놀이터 놀이: how long the band of a player says why their feet stopped at the edge of the game's ground, in ms after they last walked into it. */
const FENCED_MS = 2500;
/** 놀이 방법: how long the band says a guest was just let out, how long a line said for the first time stays up, and how long one has to have been up to count as read (page ms). */
const FREED_MS = 4000;
const FIRST_MS = 6500;
const FIRST_READ_MS = 2000;
/** 놀이터 놀이: the knock the camera of a guest takes when their body meets another (camera/director.js `knock`): metres and seconds, and of the one that ends a game. */
const HIT_KNOCK = { size: 0.07, seconds: 0.26, big: 0.13, long: 0.42 };
/** Seconds a mark of a clip may already be past and still be played, for an event that came a moment late. */
const MARK_GRACE = 0.12;
/** Metres as centimetres to a millimetre, for what the browser test reads. */
const cm = (metres) => Math.round(metres * 1000) / 10;
/** Read out after a request's own line, for a guest who does not see the prompt. */
const ASK_KEYS = "받으려면 Y, 거절하려면 N을 누르세요.";
/** The same after an offer's line, with the words of its two buttons. */
const offerKeys = (offer) => `${offer.yes}는 Y, ${offer.no}는 N을 누르세요.`;
/** Where on a guest a sound of the play round is heard: the right hand, the head, or the stool under them. */
const SOUND_AT = {
  hand: (actor, out) => actor.handPosition(out),
  head: (actor, out) => actor.headPosition(out),
  seat: (actor, out) => out.copy(actor.rig.object.position).setY(W.seatHeight),
};
/** 장난 받지 않기, said to the guest who switched it. */
const CALM_LINE = { true: "이제 장난을 받지 않아요.", false: "다시 장난을 받아요." };
/** Events whose sentence is shown to the guest they are about, over the scene, as well as read out. */
const TOLD = ["refused", "moved", "cleared", "unwaited", "went", "noted"];
/** The fields of the play table that keep a guest where a kind put them (a seat of the bench): absent from a snapshot unless set. */
const SPOT_FIELDS = fieldsOf(plays)
  .filter((field) => field.life === "spot")
  .map((field) => field.name);
const onSpot = (guest) => SPOT_FIELDS.some((name) => guest?.[name] != null);
/** Metres from the camera within which a thing of the alley can be tapped, and from the tap's line when its spot names no reach. */
const PLACE_TAP = { far: 14, reach: 0.3 };
/** 깡통차기: how high the eyes a sight line starts at are, and the chest it ends at. Low things (a bench, the tyres) hide nobody who stands. */
const SIGHT = { eye: 1.45, chest: 1.15 };
/** 놀이터 놀이: a guest the game keeps where they are asks for no step. */
const NO_STEP = { x: 0, z: 0, run: false };
/** A second tap this soon after "줄 서기" is the same press: "줄에서 나가기" takes that button's place under the finger. */
const SAME_PRESS_MS = 700;
/** Milliseconds between two reminders that a guest in the line stays in their place. */
const LINE_HINT_MS = 4000;
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hit = new THREE.Vector3();
const scratch = new THREE.Vector3();
const feet = new THREE.Vector3();
const crown = new THREE.Vector3();
/** A sight line's own two: it is asked from inside loops that use the others. */
const sightFrom = new THREE.Vector3();
const sightAlong = new THREE.Vector3();
const onLine = new THREE.Vector3();

/**
 * Game: the room client (truth), the presentation built from it, and the
 * local input that is not game state (predicted street pose, camera glance,
 * menu hover). `snapshot` is whatever the room last sent; nothing here edits it.
 */
export function createGame({
  engine,
  hud,
  audio,
  models,
  modules,
  rapier,
  quality,
  loadProps,
  loadModel = null,
  festivalAddress = null,
  lobbyWeather = () => "rain",
  track = () => {},
}) {
  const { scene, camera } = engine;
  const environment = createEnvironment({ renderer: engine.renderer, scene });
  const materials = modules.materials.createMaterialLibrary({
    renderer: engine.renderer,
    quality,
    environment: scene.environment,
    nearLimit: LIGHTS.nearLimit,
  });
  const world = assembleWorld({ engine, models, materials, rapier });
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
    shelter: world.roofs,
    dripPoints: world.dripPoints,
    lights: practicals,
    gain: VFX.rain,
  });
  const splashes = createFootSplash({ scene, quality });
  /** 구역: the park and what comes after it, in while this guest is near (world/districts.js). */
  const districts = createDistricts({
    world,
    loadModel,
    // The rain and the steam are lit by the lamps that stand now, and drip where the eaves now are.
    onChange() {
      const lighting = sceneLights(scene);
      lighting.setLights(world.lights.descriptors);
      lighting.release();
      weather.setDripPoints(world.dripPoints);
    },
  });
  const props = createProps({ load: loadProps, materials });
  const litter = createLitter({ scene, physics: world.physics, props });
  const fx = createFx({ scene, props });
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
  /** The guests who stand in a district this page has not read, by id: they are not drawn. */
  const offMap = new Set();
  const events = [];
  const local = { started: false, glance: null, peek: null, hover: null, browse: null, closeUp: false, linePlace: -1 };
  /**
   * 몸으로 하는 판정, as this page keeps it: `touched` { [contact]: the page ms until which it is not said again },
   * `inside` the things it was within reach of last frame that have to be run into (play/session.js `touching`),
   * `aims` what the last frame's look came to (play/playground.js `aimsOf`), and whether the feet were in the
   * air last frame and when they came down (page ms).
   */
  const body = { touched: {}, inside: {}, aims: [], airborne: false, landedAt: -Infinity };
  /**
   * 놀이 방법 (play/guide.js): what this guest has read, as the browser keeps it (the cards that came up by
   * themselves, the lines said once), and the line the band is saying for the first time now: its key and the
   * page ms since which. `freedUntil` is the page ms until which the guest reads that they were just let out.
   */
  let learnt = null;
  const known = () => (learnt ??= readLearnt(storage()?.getItem(LEARNT_STORE) ?? null));
  const teaching = { key: null, since: 0, freedUntil: 0 };
  function remember(what) {
    const next = learn(known(), what);
    if (next.cards === learnt.cards && next.firsts === learnt.firsts) return;
    learnt = next;
    try {
      storage()?.setItem(LEARNT_STORE, JSON.stringify(learnt));
    } catch {}
  }
  /** 놀이 방법: opens the card of game `kind`, for this room's rules and the device in hand. A card that was opened is one that was read: it does not come up by itself again. */
  function openGuide(kind) {
    const card = guideCard(kind, { rules: client?.rules ?? null, touch: matchMedia("(pointer: coarse)").matches });
    if (!card) return false;
    hud.showGuide({ ...card, touch: matchMedia("(pointer: coarse)").matches });
    remember({ card: kind });
    return true;
  }
  /** 외침: the server ms from which this guest may shout each again (shared/game.js `CALLS`), as this page counts it and the room corrects it. */
  const called = {};
  /**
   * 단골 도장 (src/regular.js): this browser's record, and what it remembered
   * when the visit began (`memory`: visits with this one counted and the dish
   * of an earlier visit), which the owner's line on sitting down reads once a
   * visit (`greeted`).
   */
  const regular = { record: null, before: null, memory: null, greeted: false };
  /**
   * 영수증 카드 (src/receipt.js): what this guest did on the stool they sit
   * on, from their own `sat`: the dishes served, the bites taken and the names
   * of the guests seated alongside meanwhile. `open` is true while the receipt
   * is the picture card.
   */
  const sitting = { bowls: [], bites: 0, neighbours: new Set(), open: false };
  const storage = () => {
    try {
      return localStorage;
    } catch {
      return null;
    }
  };
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let client = null;
  /** 고슈인: this guest's 고슈인초 and the seal landing on its page (src/rally/index.js), from the start of the visit. */
  let rally = null;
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
  /**
   * 놀이, as this guest has it: the interactable in focus (play/focus.js) and
   * the guest picked by a tap, who has the focus while in view, the request
   * waiting for their answer, a kind offered to them as a prompt, their own
   * request that is out, when each kind may be done again and until when a
   * clip of two has this guest's body (server ms). `staged` keeps what was
   * last shown, with the moment each mark fell, for the browser test.
   */
  const play = { focus: null, picked: null, request: null, offer: null, asking: null, cooling: {}, pairUntil: 0, staged: [] };
  /** The interactable in focus, as `interactables` built it this frame, or null. */
  let focused = null;
  /** The body is spoken for until the room has answered what was just sent: a request, or a yes to one. */
  const holdForPair = () => {
    play.pairUntil = Math.max(play.pairUntil, serverNow() + BITE_ANSWER_MS);
  };
  /** Things to do at a later moment of the frame clock, in seconds: the marks of a clip. */
  const timeline = [];
  /**
   * Things to do every frame for a while: { age, seconds, tick, done }.
   * `tick(age)` answering true ends one early; `done` runs when its seconds are up.
   */
  const tickers = [];
  let frameTime = 0;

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
    onFootfall({ x, z, running }) {
      const splash = footSplash({ running, cover: world.coverAt(x, z), snow: snowCover });
      if (splash) splashes.spawn({ x, z, ...splash });
    },
    /**
     * 점프: the push-off is a light step; on landing both feet come down at
     * once, a run's splash under each on the wet ground and one heavy step.
     */
    onHop({ id, x, y, z, landed }) {
      const splash = landed && y < 0.05 ? footSplash({ running: true, cover: world.coverAt(x, z), snow: snowCover }) : null;
      if (splash) for (const side of [-0.11, 0.11]) splashes.spawn({ x: x + side, z, ...splash });
      const own = id === client?.id;
      const at = own ? null : new THREE.Vector3(x, y, z);
      audio.step(landed ? { at, volume: own ? 0.9 : 0.7, rate: 0.8 } : { at, volume: own ? 0.4 : 0.3, rate: 1.15 });
    },
    onOwnerLine(kind, line, mouth, event) {
      const key = ownerVoice(kind, event);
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
  const loco = createLocomotion({ world, onJump: tellJump });

  const serverNow = () => (client ? client.serverNow() : Date.now());

  /** The parts of the scene the play kinds keep (play/index.js `mount`): there from the start of the visit. */
  let mounted = null;
  /** A recording heard at a point of the scene, [x, y, z], or as the listener's own when it is `by` this guest. */
  function soundAt(key, at, { by = null, volume = 1, rate = 1, seconds, fade } = {}) {
    const own = by !== null && by === client?.id;
    const point = new THREE.Vector3().fromArray(at);
    const length = audio.play(key, { at: own ? null : point, volume, rate, seconds, fade, priority: own ? 3 : 2 });
    return { key, at, own, heard: length > 0 };
  }
  /** What a kind may do to the whole screen: the camera's countdown, its flash, the frame it takes. */
  const screen = {
    get touch() {
      return matchMedia("(pointer: coarse)").matches;
    },
    /** Takes the controls and the name tags out of the frame, or puts them back. */
    curtain(on) {
      hud.setShooting(on);
      engine.overlay.visible = !on;
    },
    count: (text) => hud.setCount(text),
    flash: () => hud.flash(),
    capture: () => engine.capture(frameTime),
    picture: (model) => hud.showPicture(model),
  };
  const skyPin = readPin(new URLSearchParams(location.search).get("weather"));
  const currentSky = () => weatherAt(serverNow(), {
    observed: snapshot?.room ? snapshot.weather : lobbyWeather(),
    pin: skyPin,
  });
  let sky = currentSky();
  let skySound = weatherSound(sky);
  let skyLine = null;
  let snowCover = sky.dust;

  function followSky(dt) {
    sky = currentSky();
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
  /** 데마에: this guest's own delivery, its strip and its card, and tonight's board at the cart (demae/index.js). */
  const demae = createDemae({ scene, hud, me, client: () => client, play: (kind) => doPlay(kind), serverNow });
  /** 축제: the boards of the alley and the sheets its places open (festival/index.js). */
  const festival = createFestival({
    scene,
    hud,
    address: festivalAddress,
    track,
    me,
    client: () => client,
    play: (kind, pick = null) => doPlay(kind, null, pick),
    serverNow,
    sound: (key, how) => audio.play(key, { priority: 3, ...how }),
    stall: () => mounted?.parts.shoot ?? null,
    camera,
    canvas: engine.canvas,
    // 데마에's board is one of tonight's: it follows the same room and the same GET /festival.
    boards: { demae },
  });
  /** 불꽃놀이: the shows over the alley and a guest's own firework (festival/fireworks.js). */
  const fireworks = createFireworks({
    scene,
    hud,
    audio,
    quality,
    camera,
    moon: environment.moon,
    serverNow,
    address: festivalAddress,
    track,
    client: () => client,
    me,
  });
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
      const model = bodyModel(models, guest.look.body);
      if (!models["guest_" + guest.look.body]) askForBody(guest.look.body);
      const key = `${guest.look.body}|${guest.look.scarf}|${guest.name}|${affiliationLabel(guest.aff) ?? ""}|${model.path}`;
      seen.add(guest.id);
      names.set(guest.id, guest.name);
      if (actors.has(guest.id) && actorKeys.get(guest.id) === key) continue;
      actors.get(guest.id)?.dispose();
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

  /**
   * A body nobody here wore yet is read now; until it is in, its guest wears
   * another one (assets/lazy.js `bodyModel`) and is dressed again on arrival.
   */
  const askedBodies = new Set();
  let disposed = false;
  function askForBody(body) {
    if (!loadModel || askedBodies.has(body)) return;
    askedBodies.add(body);
    loadModel("guest_" + body).then(
      () => disposed || reconcile(),
      (error) => console.warn(`guest_${body} 몸을 불러오지 못해 다른 몸으로 보입니다:`, error),
    );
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
  const myLine = () => lineOf(snapshot, client?.id, client?.rules?.lineMax);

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

  /**
   * Waypoints to place `n` of the line (shared/line.js), which runs from outside the
   * right-hand post back down the right side of the alley: round the cart from behind it,
   * through the alley's mouth from the pocket, straight along the alley from in it.
   */
  function routeToLine(n) {
    const [x, , z] = lineSlot(n).at;
    const spot = { x, z };
    const pose = loco.pose;
    const points = [];
    const mouth = W.pocket.maxZ;
    const k = W.cartBody;
    const lane = k.maxX + 1.2;
    const back = k.minZ - 0.6;
    if (pose.z < k.minZ + 0.5 && pose.x < lane - 0.3)
      points.push({ x: pose.x, z: Math.min(pose.z, back) }, { x: lane, z: back }, { x: lane, z: k.maxZ + 1.6 });
    else if (pose.z > mouth + 0.5 && spot.z < mouth) points.push({ x: spot.x * 0.6, z: mouth + 0.3 });
    else if (pose.z < mouth && spot.z > mouth && Math.abs(pose.x) > 2)
      points.push({ x: Math.sign(pose.x) * 1.8, z: mouth - 0.4 });
    points.push(spot);
    return points;
  }

  /**
   * 줄: a guest in the line walks to their place in it whenever it changes, and back to it
   * when they are not there (a page that came back, a teleport of the test), and turns to
   * face the cart. A guest who is called steps out of the line to just outside the noren,
   * in front of the stool kept for them, so the guest behind can move up.
   */
  function keepPlace(line) {
    const place = line.place - 1;
    if (place < 0) {
      local.linePlace = -1;
      const { call } = line;
      if (call && !call.accepted && local.steppedFor !== call.until) {
        local.steppedFor = call.until;
        const spot = calledSpot(call.stool);
        loco.walkTo([...routeToStool(call.stool).slice(0, -1), { x: spot.at[0], z: spot.at[2] }], null, spot.yaw);
      }
      return;
    }
    const slot = lineSlot(place);
    const away = Math.hypot(loco.pose.x - slot.at[0], loco.pose.z - slot.at[2]);
    if (local.linePlace === place && (loco.routing || away <= LINE.reach)) return;
    local.linePlace = place;
    loco.walkTo(routeToLine(place), null, slot.yaw);
  }

  /** Movement asked of a guest who stands in the line: none, with a word now and then on how to leave it. */
  function holdStill(intent, touch) {
    if (local.linePlace < 0 || Math.hypot(intent.x, intent.z) <= 0.05) return intent;
    remindOfLine(touch);
    return { x: 0, z: 0, run: false };
  }

  function remindOfLine(touch = matchMedia("(pointer: coarse)").matches) {
    const now = performance.now();
    if (now - (local.lineHintAt ?? -Infinity) < LINE_HINT_MS) return;
    local.lineHintAt = now;
    const line = lineHold(touch);
    hud.toast(line);
    hud.announce(line);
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
    // 놀이 방법 at a game's place, before a guest is in it (the help box's key).
    if (String(id).startsWith("guide:")) return openGuide(String(id).slice(6));
    const mine = me();
    if (!client || !mine) return false;
    local.peek = null;
    const place = readFestAct(id);
    if (place) return festival.open(place);
    if (id === "review") return festival.open("review", { write: true });
    const offered = readPlayAct(id);
    if (offered) return doPlay(offered.kind, payload?.target ?? null, offered.pick);
    if (id === "walk") {
      const line = myLine();
      if (line.place) return remindOfLine(), false;
      if (loco.routing) {
        loco.stop();
        return true;
      }
      const stool = nearestFreeStool(loco.pose, Infinity, line.stools);
      // With no stool to walk to, the walk ends at the back of the line.
      if (stool === null) loco.walkTo(routeToLine(line.waiting), null, lineSlot(line.waiting).yaw);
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
      const waits = biteWaits({ now: serverNow(), asking: play.asking, pairUntil: play.pairUntil });
      if (waits) {
        hud.toast(BITE_WAITS[waits]);
        hud.announce(BITE_WAITS[waits]);
        return false;
      }
      local.biteSentAt = performance.now();
    }
    if (["order", "eat", "again", "stand"].includes(id)) {
      if (id !== "eat") local.glance = null;
      client.act(id, payload);
      return true;
    }
    return false;
  }

  /** What this guest and the room look like to the play table right now (play/emote.js `allowed`). */
  function playView() {
    const mine = me();
    const now = serverNow();
    // On their feet the guest is where this page has them: the room hears the pose with the play.
    const afoot = mine && !SEATED(mine) && !onSpot(mine);
    return {
      now,
      sky: snapshot?.weather ?? "rain",
      me: afoot ? { ...mine, x: loco.pose.x, z: loco.pose.z } : mine,
      eating: chewing(mine),
      asking: Boolean(play.asking && play.asking.until > now),
      cooling: play.cooling,
      rules: client?.rules ?? null,
      cart: snapshot,
      kinds: client?.rules?.kinds ?? firstPlayKinds,
      staged: play.staged,
      touch: matchMedia("(pointer: coarse)").matches,
      // 깡통차기: whether nothing stands between this guest and another (play/kankeri.js `find`).
      sees: inSight,
    };
  }

  /**
   * Whether this guest, from where they stand, has a clear line to another
   * guest: from the eyes to the chest, past every wall of the world. The
   * room has no walls, so this is the page's to check (shared/kankeri.js).
   */
  function inSight(guest) {
    const at = actors.get(guest.id)?.rig.object.position ?? guest;
    sightFrom.set(loco.pose.x, SIGHT.eye, loco.pose.z);
    sightAlong.set(at.x - sightFrom.x, SIGHT.chest - SIGHT.eye, at.z - sightFrom.z);
    const length = sightAlong.length();
    return length < 0.05 || world.physics.castRay(sightFrom, sightAlong.normalize(), length) >= length - 0.01;
  }

  /** 놀이터 놀이: whether this page's guest is not to read where `guest` is: the game hides them, and nothing of the world shows them. */
  function unseen(guest) {
    const mine = me();
    return Boolean(mine && guest && guest.id !== mine.id && hidesFrom(snapshot?.game, mine.id, guest.id) && !inSight(guest));
  }
  /** 놀이터 놀이: where this page's guest is to the game that is on (play/playground.js `whereOf`). */
  function whereInGame() {
    const mine = local.started ? me() : null;
    return whereOf(snapshot?.game ?? null, mine?.id ?? null, Boolean(mine) && !SEATED(mine) && placeAt(loco.pose.x, loco.pose.z) === "park");
  }
  /** A stinger of a 놀이터 놀이 (audio/stingers.js): heard at [x, y, z] of the scene, or as the listener's own when it has no place or is `by` them. */
  function sting(name, at = null, by = null) {
    audio.sting(name, { at: at && by !== client?.id ? new THREE.Vector3().fromArray(at) : null });
  }
  /** 놀이터 놀이: the game's chalk lit on the ground while one is on (play/playground.js `marksOf`), where this page has the ground. */
  const gamemarks = createGameMarks({ scene, shown: (x, z) => !districts.unread(x, z), still: reducedMotion });
  /** ベーゴマ: the tops the room steps, drawn for anyone who can see the park. */
  const tops = createTops({ scene, shown: (x, z) => !districts.unread(x, z) });
  /** 놀이터 놀이: what the world does about a game's event (play/session.js `EFFECTS`). */
  const gamefx = createGameFx({
    scene,
    actors,
    unseen: (id) => hidden.has(id) || unseen(snapshot?.guests.find((guest) => guest.id === id)),
    bang: (id) => labels.bubble(actors.get(id).headTop, "!", { seconds: 1.3, tone: "bang" }),
    press: (thing) => litter.press(thing),
    flash: (mark, side) => gamemarks.flash(mark, side),
    sound: sting,
    // The hit-stop is on the bodies; the camera of a guest who is one of them takes the knock.
    knock: (ids, big) => ids.includes(client?.id) && director.knock(big ? HIT_KNOCK.big : HIT_KNOCK.size, big ? HIT_KNOCK.long : HIT_KNOCK.seconds),
    still: reducedMotion,
  });

  /**
   * 놀이터 놀이: what this guest's body and eyes do in the game by themselves, once a frame. No key does a
   * game's acts: the page says a contact the moment its guest touches (play/playground.js `contactsOf`), and
   * whom they look at and the call that comes of holding it (`aimsOf`). The room judges each as it judges a
   * key (shared/game.js `TOUCH`), and what it turns down is nobody's news.
   */
  function bodyPlays(mine) {
    const clock = performance.now();
    if (!loco.pose.airborne && body.airborne) body.landedAt = clock;
    body.airborne = loco.pose.airborne;
    const game = snapshot?.game ?? null;
    if (!playing(game, mine.id)) {
      body.aims = [];
      body.inside = {};
      return;
    }
    const view = { ...playView(), clock, touched: body.touched, inside: body.inside, feet: { airborne: body.airborne, landedMs: clock - body.landedAt } };
    const contact = contactsOf(game, view);
    body.inside = contact.inside;
    for (const { kind, key, restMs, target, pick } of contact.sends) {
      body.touched[key] = clock + restMs;
      client.play(kind, target || pick !== undefined ? { target, pick } : undefined);
    }
    body.aims = aimsOf(game, body.aims, view, { yaw: loco.pose.yaw, cameraYaw: director.heading }, clock);
    for (const { sends } of body.aims) for (const { kind, target } of sends) client.play(kind, target ? { target } : undefined);
  }

  /**
   * The thing of the alley under the tap (`raycaster` is set), out of the
   * spots the kinds offer right now: the one the tap's line passes nearest,
   * within its reach. Null when there is none.
   */
  function placeUnder(view) {
    let best = null;
    let nearest = Infinity;
    for (const spot of places(view)) {
      scratch.fromArray(spot.at);
      if (scratch.distanceTo(camera.position) > PLACE_TAP.far) continue;
      const miss = Math.sqrt(raycaster.ray.distanceSqToPoint(scratch));
      if (miss > (spot.reach ?? PLACE_TAP.reach) || miss >= nearest) continue;
      nearest = miss;
      best = spot;
    }
    return best;
  }

  /**
   * Uses a thing of the alley: at once from where it is used, after walking up
   * to it from anywhere else. A place of the festival opens its sheet.
   */
  function usePlace(spot) {
    const use = () => (spot.place ? festival.open(spot.place) : doPlay(spot.kind, null, spot.pick));
    if (spot.off?.reason === "far" && spot.stand) loco.walkTo([spot.stand], use);
    else use();
  }

  /**
   * The other guest under a point of the canvas (CSS pixels), by their name
   * tag or their body, as { id, depth, tag, off }: metres from the camera and
   * how far off the middle of the body the tap is, 0..1. `raycaster` is set.
   */
  function guestUnder(cx, cy) {
    const coarse = matchMedia("(pointer: coarse)").matches;
    const reach = coarse ? BODY_REACH.coarse : BODY_REACH.fine;
    const pad = coarse ? TAG_REACH.coarse : TAG_REACH.fine;
    let best = null;
    for (const guest of snapshot?.guests ?? []) {
      if (guest.id === client.id) continue;
      const actor = actors.get(guest.id);
      if (!actor) continue;
      const box = actor.tagBox;
      if (box && cx >= box.left - pad && cx <= box.right + pad && cy >= box.top - pad && cy <= box.bottom + pad) {
        const depth = actor.headPosition(scratch).distanceTo(camera.position);
        if (!best?.tag || depth < best.depth) best = { id: guest.id, depth, tag: true, off: 0 };
        continue;
      }
      if (best?.tag) continue;
      feet.copy(actor.rig.object.position).setY(0.15);
      actor.headPosition(crown).y += 0.14;
      const miss = Math.sqrt(raycaster.ray.distanceSqToSegment(feet, crown, onLine));
      const depth = onLine.distanceTo(camera.position);
      if (miss > reach || depth > PICK_FAR) continue;
      if (!best || depth < best.depth) best = { id: guest.id, depth, tag: false, off: miss / reach };
    }
    return best;
  }

  /**
   * Where a point of the world is on the canvas, in CSS pixels: null behind
   * the camera, and off the screen too, unless `clamp`: the HUD then keeps it
   * at the edge, or docks it with no point behind the camera. `point` is a
   * scratch vector and is spent.
   */
  function onScreen(point, { clamp = false } = {}) {
    point.project(camera);
    // Behind the camera a kept point waits docked at the top of the screen (hud.js `float`): what E does is still said.
    if (point.z >= 1) return clamp ? { x: null, y: null } : null;
    if (!clamp && (Math.abs(point.x) > 1 || Math.abs(point.y) > 1)) return null;
    return { x: ((point.x + 1) / 2) * engine.size.width, y: ((1 - point.y) / 2) * engine.size.height };
  }

  /** Gives a guest the focus, so their prompt is up over them, or lets go when they have it already. */
  function pick(id) {
    play.picked = play.picked === id ? null : id;
    return play.picked !== null;
  }

  /**
   * What the things of the alley are to this guest right now (play/focus.js
   * `interactables`): the free stools and the back of the line while they
   * are on their feet, the places, and the other guests in view.
   */
  function focusables(mine, seated, view) {
    const line = myLine();
    const afoot = !seated && !onSpot(mine) && !line.place && !line.call;
    const stools = afoot
      ? world.seats
          .filter((seat) => line.stools.includes(seat.index))
          .map((seat) => ({ index: seat.index, at: seat.position.toArray() }))
      : [];
    const wait = afoot && line.mayWait && !line.full ? { at: lineSlot(line.waiting).at, front: lineSlot(0).at } : null;
    const guests = [];
    for (const guest of snapshot?.guests ?? []) {
      const actor = guest.id === mine.id ? null : actors.get(guest.id);
      if (!actor) continue;
      actor.headPosition(scratch);
      if (scratch.distanceTo(camera.position) > PICK_FAR) continue;
      scratch.y = (scratch.y + actor.rig.object.position.y) / 2 + 0.2;
      guests.push({ guest, at: scratch.toArray() });
    }
    return interactables({ view, stools, wait, guests });
  }

  /** The interactable the guest has in focus this frame: a guest picked by a tap while in view, else the one they are turned to. */
  function findFocus(mine, seated, view) {
    const items = focusables(mine, seated, view);
    const picked = play.picked && items.find((item) => item.id === `guest:${play.picked}`);
    if (play.picked && !picked) play.picked = null;
    if (picked) return picked;
    const seat = seated ? world.seats[mine.stool]?.position : null;
    camera.getWorldDirection(scratch);
    const look = Math.atan2(scratch.x, scratch.z);
    const pose = seat ? { x: seat.x, z: seat.z, yaw: look, seated: true } : loco.pose;
    return pickFocus(pose, look, items, play.focus);
  }

  /**
   * What E, or a press on the prompt, does to the interactable in focus, by
   * its type. Each goes the one way the thing is done anyway: a stool is
   * walked to and sat on as a tap on it is, the line is joined as its button
   * did, a place is used as a tap on it is (`usePlace`), and a guest gets the
   * play the prompt names, or its choices on the wheel.
   */
  const USE = {
    stool: ({ stool }) => {
      const seat = world.seats[stool].position;
      if (Math.hypot(seat.x - loco.pose.x, seat.z - loco.pose.z) <= AVATAR.sitReach) return act("sit", { stool });
      loco.walkTo(routeToStool(stool), sitOnArrival(stool));
      return true;
    },
    wait: () => act("wait"),
    place: ({ spot }) => (usePlace(spot), true),
    guest: ({ guestId }, verb) => {
      if (!verb.picks || verb.off) return doPlay(verb.kind, guestId);
      hud.openWheel(wheelFor(guestId), { expand: verb.kind, via: "prompt" });
      return true;
    },
  };
  function useFocus() {
    if (!focused) return false;
    local.lastUse = { id: focused.id, at: performance.now() };
    return USE[focused.type](focused, focused.verbs[0]);
  }

  /**
   * The action wheel's model (hud.js `openWheel`): every play for a guest, or
   * the guest's own emotes when `guestId` is null. { title, target, items }.
   */
  function wheelFor(guestId) {
    const view = playView();
    const guest = guestId ? snapshot?.guests.find((item) => item.id === guestId) : null;
    if (guest) return { title: `${guest.name || "손님"} 님`, target: guest.id, items: offers("guest", view, guest) };
    return { title: null, target: null, items: offers("emote", view) };
  }

  function onTap(x, y) {
    const mine = me();
    local.lastTap = { x, y, mode, at: performance.now() };
    if (!local.started || !mine) return;
    const peek = Boolean(local.peek);
    local.peek = null;
    const phase = mine.visit.phase;
    const rect = engine.canvas.getBoundingClientRect();
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const dish = mode === "seat" && phase === "menu" ? board.pick(x, y) : null;
    const guest = peek || mode === "bowl" ? null : guestUnder(x - rect.left, y - rect.top);
    const place = mode === "follow" ? placeUnder(playView()) : null;
    let stool = null;
    let direct = false;
    let onGround = false;
    if (mode === "follow") {
      let nearest = STOOL_REACH ** 2;
      const line = myLine();
      for (const seat of world.seats) {
        if (!line.stools.includes(seat.index)) continue;
        const gap = raycaster.ray.distanceSqToPoint(seat.position);
        if (gap < nearest) {
          nearest = gap;
          stool = seat.index;
          direct = true;
        }
      }
      onGround = Boolean(raycaster.ray.intersectPlane(ground, hit)) && hit.distanceTo(camera.position) <= 40;
      const k = W.cartBody;
      const intoCart =
        onGround && hit.x > k.minX && hit.x < k.maxX && hit.z < W.stoolZ + 0.3 && hit.z > k.minZ - 2;
      if (stool === null && intoCart) stool = nearestFreeStool({ x: hit.x, z: W.stoolZ }, Infinity, line.stools);
    }
    const action = tapAction({
      mode,
      phase,
      peek,
      dish,
      guest,
      stool:
        stool === null
          ? null
          : {
              depth: world.seats[stool].position.distanceTo(camera.position),
              direct,
              off: direct ? Math.sqrt(raycaster.ray.distanceSqToPoint(world.seats[stool].position)) / STOOL_REACH : 1,
            },
      ground: onGround,
      place: Boolean(place),
    });
    local.lastTap.did = action;
    if (action === "pick") {
      pick(guest.id);
      return;
    }
    play.picked = null;
    if (action === "place") {
      local.lastTap.place = place.kind;
      usePlace(place);
      return;
    }
    if (action === "eat") act("eat");
    else if (action === "choose") act("choose", { dish });
    else if (action === "sit") {
      local.lastTap.stool = stool;
      loco.walkTo(routeToStool(stool), sitOnArrival(stool));
    } else if (action === "walk") {
      local.lastTap.stool = null;
      if (local.linePlace >= 0) remindOfLine();
      else loco.walkTo([{ x: hit.x, z: hit.z }]);
    }
  }

  const controls = createControls({
    canvas: engine.canvas,
    stick: hud.stick,
    jump: hud.jumpButton,
    onTap,
    onHover(x, y) {
      local.hover = mode === "seat" ? board.pick(x, y) : null;
      engine.canvas.style.cursor = local.hover ? "pointer" : "";
    },
    isTyping: hud.isTyping,
    wantsJump: () => Boolean(local.started && me() && !SEATED(me()) && !hud.wheelOpen),
    onLongPress(x, y) {
      if (!local.started || !me() || mode === "bowl") return;
      const rect = engine.canvas.getBoundingClientRect();
      pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const guest = guestUnder(x - rect.left, y - rect.top);
      if (guest) hud.openWheel(wheelFor(guest.id), { via: "press" });
    },
  });

  /**
   * 대시 (shared/game.js `PACE`): C, or the round button over the jump button. This guest's own body goes at once,
   * the way their hand or their feet were heading, and the room is told: it judges how often, and believes only
   * a dash it took. For a player the game lets run about (not one it holds at a post or in its box).
   */
  function dash() {
    const mine = me();
    if (!client || !mine || local.gameHold !== "ground" || gamefx.carries(mine.id) || kinds.dash.available(playView())) return false;
    const { runSpeed, dashMs, dashTimes, dashRestMs } = paceIn(client.rules);
    const intent = controls.move();
    const [sin, cos] = [Math.sin(director.heading), Math.cos(director.heading)];
    const yaw = Math.hypot(intent.x, intent.z) > 0.05 ? Math.atan2(-intent.x * cos + intent.z * sin, intent.x * sin + intent.z * cos) : loco.pose.yaw;
    loco.dash(yaw, runSpeed * dashTimes, dashMs / 1000);
    client.play("dash");
    play.cooling.dash = serverNow() + dashRestMs;
    gamefx.play([{ fx: "streak", ids: [mine.id], seconds: dashMs / 1000 }]);
    sting("dash");
    hud.dashed();
    return true;
  }

  /** 외침 (shared/game.js `CALLS`): 1 and 2, or its button. The room judges whose it is and how often, and tells everyone of one it takes. */
  function call(what) {
    if (!client || !Object.hasOwn(CALLS, what)) return false;
    const wait = (called[what] ?? 0) - serverNow();
    if (wait > 0) return false;
    if (!client.callGame(what)) return hud.toast(REFUSAL.connecting), false;
    called[what] = serverNow() + CALLS[what].restMs;
    return true;
  }

  /** 점프: whether a press now makes the guest's own body jump (play/jump.js `available`, the check the room runs). */
  function mayJump() {
    return Boolean(client) && kinds.jump.available(playView()) === null;
  }

  /** 점프: the room hears of the guest's own jump once the page knows how long the button was held. */
  function tellJump({ held }) {
    if (mayJump()) client.play("jump", { pick: held });
  }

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
    // A kind put the guest on a spot (a seat of the bench): this page has them stand where the room does.
    const spotted = Boolean(mine && onSpot(mine));
    if (spotted && !local.onSpot) loco.place(mine);
    local.onSpot = spotted;
    // 놀이터 놀이: the game put this guest somewhere (the 술래 at the can or the post, a caught guest in the pen). One it only keeps on its ground is put nowhere.
    const kept = mine ? heldBy(state.game ?? null, mine.id) : null;
    if (kept && kept !== local.gameHold && kept !== "ground") loco.place((kept === "post" && postOf(state.game)) || mine);
    local.gameHold = kept;
    // A 술래 the game turns to the field looks out over it: the camera goes round with them, once.
    const watch = Boolean(mine && turnOf(state.game ?? null, mine.id)?.watch);
    if (watch && !local.gameWatch) director.faceAlong(turnOf(state.game, mine.id).yaw);
    local.gameWatch = watch;
    reconcile();
    hud.setGuests(peopleIn(state.guests), status);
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
    play.focus = play.picked = play.request = play.offer = play.asking = null;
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

  /**
   * The calls a kind's `stage` shows a `played` event through (play/index.js).
   * The event's `t` is the moment it happened on the room's clock: a clip
   * starts as far in as the news of it is late, so its marks fall at the same
   * instant in every browser.
   *
   *   perform(id, clip, face)   a clip the guest plays of their own doing, layered
   *                             or of the whole body; false when they do not show it
   *   leap(id, { at, held })    the jump of another guest, on its arc from `at`
   *                             (play/jump.js); the page's own guest is its own
   *   react(id, clip, { wait }) a whole-body clip that something does to the
   *                             guest: in a mouthful it waits up to `wait`
   *                             seconds for the swallow. Shown of a guest the
   *                             viewer hid too: it is not that guest's doing
   *   seated(id), eating(id)    drawn on a stool now; in a mouthful now
   *   brace(id, seconds)        holds the guest's body still for what is about
   *                             to land on it: a layered clip and a turn stop,
   *                             and none begins for that long
   *   meet(a, b, how)           turns two guests to each other (play/meet.js)
   *   turn(id, to, { swivel, seconds, clip })
   *                             turns one guest to another: all the way on their
   *                             feet, `swivel` radians on a stool; `clip` is the
   *                             whole-body clip the turn goes with
   *   glance(id, at, seconds)   turns a seated guest's head to another guest
   *   mark(second, name, run)   runs `run` at that second of the clip, if every
   *                             body that began a clip here still plays it
   *   after(seconds, run)       runs `run` that many seconds from now
   *   each(seconds, tick, done) runs `tick(age)` every frame for that long, then `done`
   *   settled(id, wait, run)    runs `run` once the guest is out of a mouthful,
   *                             if that is within `wait` seconds: at once when
   *                             they are not in one
   *   sound(key, { among, part, volume, rate })
   *                             a recording at the hands (or `part`: "head",
   *                             "seat") of the guests `among`, or at the
   *                             listener when the listener is one of them
   *   shout(id, text, seconds, tone)
   *                             a bubble over the guest's head, by default in
   *                             the tone of a shout
   *   over(id, prop, { seconds, motion, wait })
   *                             a prop of props.glb over the guest's head
   *                             (play/fx.js); with `wait` it is `settled` first
   *   knock(id, size, seconds)  knocks the camera when that guest is the viewer
   *   hand(node, id, how, done) carries a thing of the scene to the guest's hand
   *                             and on with it: see `carryTo`
   *   report(about)             says the line of `about`, the event or the event
   *                             as it turned out, now: in the live region, and
   *                             as a toast to the guests it is about. For a
   *                             kind that is `later`
   *   stool(id), bowl(id)       the stool and the bowl of a seated guest, or null
   *   owner.says(kind)          his line for this event, a row of OWNER_LINE
   *   owner.plays(clip, { at, to, aim, marks })
   *                             his clip, `at` seconds after the event
   *   owner.reach(id)           how near his ladle is to that guest's crown now
   *   owner.stops()             he takes his clip back and does not go on with it
   *   note(more)                writes into the record of the mark that is
   *                             running, or of the staging, for the browser test
   *   rules                     the room's rules as the room client has them
   *   props                     the small models of the round (play/props.js)
   */
  function stageOf(event) {
    const late = Math.max(0, (serverNow() - event.t) / 1000);
    const record = { play: event.play, id: event.id, to: event.to ?? null, t: event.t, late, marks: [], notes: {} };
    play.staged.push(record);
    if (play.staged.length > 40) play.staged.shift();
    let marking = null;
    /** What began a clip for this event: each answers whether that clip still plays. */
    const playing = [];
    const shown = (id) => (hidden.has(id) ? null : (actors.get(id) ?? null));
    const drawn = (actor) => ({
      x: actor.rig.object.position.x,
      z: actor.rig.object.position.z,
      yaw: actor.rig.object.rotation.y,
      // A body settled on a spot (a bench seat) keeps it as one on a stool does: it turns, and is not slid off.
      seated: actor.seatBlend > 0.5 || Boolean(actor.settledIn),
    });
    const stoolOf = (id) => {
      const guest = snapshot?.guests.find((item) => item.id === id);
      return guest && SEATED(guest) ? guest.stool : null;
    };
    const stage = {
      late,
      props,
      rules: client.rules ?? {},
      perform(id, clip, face) {
        const rule = contract.clips.guest[clip];
        if (late >= (rule?.duration ?? Infinity)) return false;
        const actor = shown(id);
        if (!actor?.perform(clip, { ...face, from: late })) return false;
        playing.push(
          rule?.layer ? () => actor.animator.state.layer === clip : () => actor.animator.state.shot === clip,
        );
        return true;
      },
      react(id, clip, { wait = 0 } = {}) {
        actors.get(id)?.perform(clip, { wait });
      },
      /** 대시 of another guest: the streak behind them. The page's own guest dashed already. */
      dashed(id) {
        if (id === client.id || document.hidden) return;
        gamefx.play([{ fx: "streak", ids: [id], seconds: paceIn(client.rules).dashMs / 1000 }]);
        const at = actors.get(id)?.rig.object.position;
        if (at) sting("dash", [at.x, 1, at.z], id);
      },
      /** 점프 of another guest, on its arc from `at` on the room's clock. The page's own guest jumped already. */
      leap(id, arc) {
        if (id !== client.id) actors.get(id)?.leap(arc);
      },
      seated: (id) => stoolOf(id) !== null && (actors.get(id)?.seatBlend ?? 0) > 0.5,
      eating: (id) => Boolean(actors.get(id)?.eating),
      brace: (id, seconds) => actors.get(id)?.brace(seconds),
      meet(a, b, { gap, swivel, seconds }) {
        const pair = [shown(a), shown(b)];
        if (!pair[0] || !pair[1] || late >= seconds) return;
        meeting(drawn(pair[0]), drawn(pair[1]), { gap, swivel }).forEach((place, i) =>
          pair[i].faceTo({ ...place, seconds: seconds - late }),
        );
      },
      /** Turns `id` toward `to` for `seconds`; `away` radians more turns them that far off it instead. */
      turn(id, to, { swivel = 0, seconds, clip = null, away = 0 }) {
        const [actor, other] = [shown(id), actors.get(to)];
        if (!actor || !other || late >= seconds) return;
        const [from, at] = [drawn(actor), drawn(other)];
        const [place] = meeting(from, at, { gap: Math.hypot(at.x - from.x, at.z - from.z), swivel });
        actor.faceTo({ yaw: place.yaw + away, seconds: seconds - late, clip });
        (record.notes.turned ??= {})[id] = place.yaw + away;
      },
      glance(id, at, seconds) {
        if (late < seconds) shown(id)?.glanceAt({ target: { head: at }, delay: 0, duration: seconds - late });
      },
      mark(second, name, run) {
        const wait = second - late;
        if (wait < -MARK_GRACE) return;
        timeline.push({
          at: frameTime + Math.max(0, wait),
          run() {
            // A bite or a whole-body clip that has taken one of the bodies since took the rest of the clip with it.
            if (playing.some((still) => !still())) return;
            marking = { name, at: serverNow(), sound: null };
            record.marks.push(marking);
            run();
            marking = null;
          },
        });
      },
      after(seconds, run) {
        timeline.push({ at: frameTime + Math.max(0, seconds), run });
      },
      each(seconds, tick, done = null) {
        tickers.push({ age: 0, seconds, tick, done });
      },
      settled(id, wait, run) {
        const actor = actors.get(id);
        if (!actor?.eating) return run();
        tickers.push({ age: 0, seconds: wait, tick: () => !actor.eating && (run(), true), done: null });
      },
      sound(key, { among, part = "hand", volume = 1, rate = 1 }) {
        const point = new THREE.Vector3();
        const sources = among.map((id) => actors.get(id)).filter(Boolean);
        if (!sources.length) return;
        const where = SOUND_AT[part];
        for (const actor of sources) point.add(where(actor, scratch));
        point.divideScalar(sources.length);
        // How far the sources are from the point they are heard at: half the space between two palms.
        const spread = Math.max(...sources.map((actor) => where(actor, scratch).distanceTo(point)));
        const own = among.includes(client.id);
        const length = audio.play(key, { at: own ? null : point, volume, rate, priority: own ? 3 : 2 });
        const sound = { key, at: point.toArray(), spread, own, heard: length > 0 };
        if (marking) marking.sound = sound;
        else (record.notes.sounds ??= []).push(sound);
      },
      /** `aside` false keeps it to the guests who see the one it is over: out of their view it is not shown at the screen's edge. */
      shout(id, text, seconds, tone = "shout", { aside = true } = {}) {
        const actor = shown(id);
        if (actor) labels.bubble(actor.headTop, text, { seconds, tone, aside });
        record.notes.said = { text, tone };
      },
      over(id, prop, { seconds, motion, wait = 0 }) {
        const actor = actors.get(id);
        const show = () => {
          // Nothing hangs before the viewer's own eyes: on a stool their head is the camera.
          if (id === client.id && FIRST_PERSON[mode]) return;
          fx.show(prop, {
            anchor: (out) => (actors.get(id) === actor ? actor.headTop.getWorldPosition(out) : null),
            seconds,
            motion,
          });
        };
        if (!actor) return;
        if (wait > 0) stage.settled(id, wait, show);
        else show();
        (record.notes.over ??= []).push(prop);
      },
      knock(id, size, seconds) {
        if (id === client.id && director.knock(size, seconds)) record.notes.knocked = (record.notes.knocked ?? 0) + 1;
      },
      hand(node, id, how, done) {
        carryTo(node, actors.get(id) ?? null, how, late, done, (record.notes.carried = {}));
      },
      report(about) {
        const line = playLine(about, { myId: client.id, names });
        if (!line) return;
        if (about.id === client.id || about.to === client.id) hud.toast(line);
        hud.announce(line);
        record.notes.reported = line;
      },
      stool(id) {
        const stool = stoolOf(id);
        return stool === null ? null : { rock: (angle) => world.rockStool(stool, angle) };
      },
      bowl(id) {
        const stool = stoolOf(id);
        const bowl = stool === null ? null : bowls.get(stool);
        if (!bowl) return null;
        return {
          take: (topping) => bowl.take(topping),
          release: (piece) => bowl.release([piece]),
          /** A ring on the broth `reach` metres to one side of its middle: the broth going to that rim. */
          slosh(side, { strength, reach }) {
            bowl.object.getWorldPosition(scratch).x += side * reach;
            bowl.disturb(strength, scratch);
          },
        };
      },
      owner: {
        says: (kind) => owner.speak(kind, event),
        plays(clip, { at = 0, to = event.id, aim = null, marks = [] } = {}) {
          // The snapshot's owner is at a step named after the kind for as long as the clip runs.
          const cue = { clip, mode: event.play, to, wait: Math.max(0, at - late), from: Math.max(0, late - at), aim, marks };
          if (!owner.cueClip(cue)) return false;
          playing.push(() => owner.cued === clip);
          return true;
        },
        stops: () => owner.uncue(),
        reach(id) {
          const actor = actors.get(id);
          const cup = owner.cupPosition(scratch);
          if (!actor || !cup) return null;
          const crown = actor.crownPosition(feet);
          const root = owner.rig.object;
          const [sin, cos] = [Math.sin(root.rotation.y), Math.cos(root.rotation.y)];
          const [dx, dz] = [cup.x - root.position.x, cup.z - root.position.z];
          return {
            gap: cm(cup.distanceTo(crown)),
            up: cm(cup.y - crown.y),
            flat: cm(Math.hypot(cup.x - crown.x, cup.z - crown.z)),
            // The cup from his root as the contract's `aim` writes it, and the crown the same way: [left, up, ahead] in cm.
            cup: [cm(dx * cos - dz * sin), cm(cup.y - root.position.y), cm(dx * sin + dz * cos)],
            crown: [
              cm((crown.x - root.position.x) * cos - (crown.z - root.position.z) * sin),
              cm(crown.y - root.position.y),
              cm((crown.x - root.position.x) * sin + (crown.z - root.position.z) * cos),
            ],
          };
        },
      },
      note(more) {
        Object.assign(marking ?? record.notes, more);
      },
      // 골목: what the kinds of the alley round stage with beside the calls above.
      //   me, parts                 this guest's id, the kinds' own parts of the scene
      //   nameOf(id), apart(id)     a guest's name, and the metres from this guest to them
      //   toast(line)               a line over the scene
      //   face(id, yaw, seconds)    turns a body to face something for a while
      //   settle(id, spot)          draws a body at a spot in a clip of its own (actors/guest.js `settle`);
      //                             `spot.view` { yaw, height, seconds } is the way this guest's own camera
      //                             swings round to look, how high up its middle is, and for how long
      //   soundAt(key, at, how)     a recording at a point of the scene; `how.by` is the guest whose it is
      //   screen                    the countdown, the flash and the frame of a picture
      me: client.id,
      parts: mounted?.parts ?? {},
      screen,
      nameOf: (id) => names.get(id) ?? "손님",
      apart(id) {
        const [mine, theirs] = [actors.get(client.id), actors.get(id)];
        return mine && theirs ? mine.rig.object.position.distanceTo(theirs.rig.object.position) : Infinity;
      },
      toast: (line) => hud.toast(line),
      face(id, yaw, seconds) {
        if (late < seconds) shown(id)?.faceTo({ yaw, seconds: seconds - late });
      },
      settle(id, { view, ...spot }) {
        if (id === client.id) {
          loco.stop();
          if (view) director.turnTo(view.yaw, view.height, (view.seconds ?? Infinity) - late);
        }
        shown(id)?.settle({ ...spot, from: late });
      },
      soundAt(key, at, how) {
        const heard = soundAt(key, at, how);
        (record.sounds ??= []).push(heard);
        if (marking) marking.sound = heard;
      },
    };
    return stage;
  }

  /**
   * Carries `node`, a thing of the scene, to a guest's right hand and on with
   * it. `leap` is [from, to] seconds of the clip in which it comes up to the
   * hand on an arc `lift` metres high, and `gone` [from, to] the seconds in
   * which it shrinks away in that hand. `late` is how far into the clip the
   * news came. `done` runs when it is gone, or at once when there is no guest.
   * `seen` is written as it is drawn, in cm, for the browser test: `moved` from
   * where it lay to where the leap ended, and `mouth` how far from the guest's
   * lips it began to shrink.
   */
  function carryTo(node, actor, { leap, lift, gone }, late, done, seen = {}) {
    if (!actor) return done?.();
    scene.attach(node);
    const from = node.position.clone();
    const size = node.scale.clone();
    const hand = new THREE.Vector3();
    tickers.push({
      age: 0,
      seconds: Math.max(0.01, gone[1] - late),
      tick(age) {
        const at = age + late;
        actor.handPosition(hand);
        const k = THREE.MathUtils.smoothstep(at, leap[0], leap[1]);
        node.position.lerpVectors(from, hand, k);
        node.position.y += Math.sin(Math.PI * k) * lift;
        node.scale.copy(size).multiplyScalar(1 - THREE.MathUtils.smoothstep(at, gone[0], gone[1]));
        if (k === 1) seen.moved ??= cm(node.position.distanceTo(from));
        if (at >= gone[0]) seen.mouth ??= cm(node.position.distanceTo(actor.mouthPosition(scratch)));
        return actors.get(actor.id) !== actor && (done?.(), true);
      },
      done,
    });
  }

  /** `played`, `requested` and `declined`: what they change for this guest, and what is shown of them. */
  function onPlayEvent(event) {
    const mine = event.id === client.id;
    const toMe = event.to === client.id;
    const rule = plays[event.play];
    // What a guest this viewer hid does is not shown; what the owner does to them is his, and is.
    const unseen = hiddenDoer(event);
    if (event.kind === "requested") {
      if (mine) {
        play.asking = { n: event.n, to: event.to, until: event.until };
        if (rule) play.cooling[event.play] = event.t + rule.cooldownMs;
        play.picked = null;
      } else if (toMe) {
        // A guest this viewer chose not to hear does not get to ask them anything either.
        if (hidden.has(event.id)) client.answer(event.n, false);
        else play.request = requestPrompt(event, names);
        if (play.request) hud.announce(`${play.request.line}. ${ASK_KEYS}`);
      }
    } else {
      if (play.asking && (event.n === play.asking.n || (mine && event.to === play.asking.to))) play.asking = null;
      if (play.request && (event.n === play.request.n || (toMe && event.id === play.request.id))) play.request = null;
    }
    if (event.kind === "played") {
      if (mine && !event.by && rule?.cooldownMs && !rule.consent) play.cooling[event.play] = event.t + rule.cooldownMs;
      if (event.to && (mine || toMe)) play.pairUntil = event.t + (kinds[event.play]?.seconds ?? 0) * 1000;
      // Nor is anything shown on a page nobody looks at: its frames stand still, and it would all play at once on return.
      if (!unseen && !document.hidden) {
        if (kinds[event.play]?.props) props.warm();
        stagePlay(stageOf(event), event);
      }
      // 고슈인: the room took this guest's press. The book is kept whether or not anyone is looking at the page.
      if (mine && event.play === "goshuin" && rally?.pressed(event)) {
        client.book?.({ seals: rally.sealed, worn: rally.worn });
        if (event.full) audio.chime();
      }
      if (mine && event.play === play.offer?.kind) play.offer = null;
      // What a kind offers this guest after what happened is theirs to answer whoever did it.
      const offer = promptFor(event, { myId: client.id, names, rules: client.rules ?? {} });
      if (offer) {
        play.offer = offer;
        hud.announce(`${offer.line}. ${offerKeys(offer)}`);
      }
    }
    // The two of a request are told how it went, and so is a guest something was done to; what one guest did alone is there to see.
    const told = event.kind !== "played" || Boolean(event.to) || Boolean(event.by);
    const line = told && (mine || toMe) && !unseen && !saidLater(event) ? playLine(event, { myId: client.id, names }) : null;
    if (line) hud.toast(line);
  }

  const refusals = new Set();
  /** Tells who listens (`onRefused`) what the page turned down before sending it, as the room's `refused` would, with its `detail` (`wait`, `of`, `held`…). */
  function refusedHere(action, reason, kind = null, detail = null) {
    const event = { ...detail, kind: "refused", id: client?.id, action, reason, ...(kind ? { play: kind } : null), page: true };
    for (const listener of refusals) listener(event);
  }

  /** True for a play event done by a guest this viewer chose not to hear. */
  const hiddenDoer = (event) => !event.by && hidden.has(event.id);
  /** True for a `played` whose kind says its line itself, when what it tells of has happened (`report` of its stage). */
  const saidLater = (event) => event.kind === "played" && Boolean(kinds[event.play]?.later);

  /**
   * Does a kind from the play table, at a guest when it has a target and with
   * `pick` when it has a choice. A kind the guest cannot do right now says why
   * and is not sent.
   */
  function doPlay(kind, targetId = null, pick = null) {
    // 고슈인초 is the page's own book: its button opens it, and nothing is sent.
    if (kind === BOOK_TOOL) return Boolean(rally?.toggle("button"));
    const entry = kinds[kind];
    if (!client || !entry?.available) return false;
    const target = targetId ? (snapshot?.guests.find((guest) => guest.id === targetId) ?? null) : null;
    const off = entry.available(playView(), target, pick ?? undefined);
    if (off) {
      const { reason, ...detail } = off;
      refusedHere("play", reason, kind, detail);
      const line = playRefusal({ ...off, play: kind });
      hud.toast(line);
      hud.announce(line);
      return false;
    }
    // 데마에: the bowl is handed over with what this page has left in it, and the room judges that (demae/index.js).
    if (kind === "demae_done") {
      loco.stop();
      return demae.handOver();
    }
    // A thing of the alley is used standing still.
    if (entry.offer === "place") loco.stop();
    const detail = { ...(targetId ? { target: targetId } : null), ...(pick === null ? null : { pick }) };
    client.play(kind, Object.keys(detail).length ? detail : undefined);
    if (plays[kind]?.consent) holdForPair();
    if (targetId) play.picked = null;
    return true;
  }

  /**
   * 놀이터 놀이: something happened in the game on the field. Its sentence
   * is read out, its moment is the card over the middle of the screen (or,
   * with none, the sentence is shown), the guest it is about calls it out
   * over their head, and the world plays its stage.
   */
  function onGameEvent(event) {
    const news = newsOf(event, { myId: client.id, names, game: snapshot?.game ?? null, touch: matchMedia("(pointer: coarse)").matches, where: whereInGame() });
    // The room stood this guest somewhere (on the start line, back on the park's ground): their own page stands them there too.
    const stood = placedBy(event, client.id, loco.pose);
    if (stood) loco.place(stood);
    // 놀이 방법: the first time this guest opens or joins a game its card comes up by itself: the gathering waits for its host, so there is time to read.
    if ((event.what === "gather" || event.what === "join") && event.id === client.id && !known().cards.includes(event.game)) openGuide(event.game);
    // The round begins: the card is put away, so nothing but the game is on the screen. The band's key opens it again.
    if (event.what === "start") hud.showGuide(null);
    // Let out of the game's box: the band says so for a moment (and, the first time, what to do about it).
    if (event.freed?.includes(client.id)) teaching.freedUntil = performance.now() + FREED_MS;
    if (!news) return;
    if (news.toast) hud.toast(news.line);
    if (news.line) hud.announce(news.line);
    const caller = news.shout && !hidden.has(news.shout.id) && !document.hidden ? actors.get(news.shout.id) : null;
    if (caller) labels.bubble(caller.headTop, news.shout.text, { seconds: 2.6, tone: "shout" });
    if (news.moment) {
      hud.moment(news.moment);
      if (news.moment.sound) sting(news.moment.sound);
    }
    // A page nobody looks at draws no frames: its stage would play late, when they come back.
    if (!document.hidden) gamefx.play(news.stage);
    if (event.what === "kicked") soundAt("canClink", [KANKERI.circle.x, 0.2, KANKERI.circle.z], { by: event.id, volume: 0.9, rate: 0.7 });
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
    if (["played", "requested", "declined"].includes(event.kind)) onPlayEvent(event);
    // 외침: the room knows how long this guest waits for the same shout.
    if (event.kind === "refused" && event.action === "game" && mine && event.call && event.wait > 0) called[event.call] = event.t + event.wait;
    if (event.kind === "refused" && event.action === "play" && mine) {
      // The room knows how long the kind is closed to this guest: the button dims until then.
      // A guest who is left alone for a while (`rest`) says nothing about the others: the kind stays open.
      if (event.wait > 0 && event.reason !== "rest") play.cooling[event.play] = event.t + event.wait;
      if (event.play === play.offer?.kind) play.offer = null;
    }
    if (["sat", "stood", "ordered", "went"].includes(event.kind) && mine) local.asked = null;
    // A hidden guest still waves; only the words are left out.
    if (event.kind === "said" && hidden.has(event.id)) event = { ...event, text: null };
    events.push({ ...event, seen: Date.now() });
    if (events.length > 300) events.shift();
    // 몸으로 하는 판정: a touch or a look the room did not take was said by the page, not pressed by the guest. Nothing is read out;
    // a touch that fell short is a puff of dust, and a look starts over.
    if (event.kind === "refused" && event.action === "play" && kinds[event.play]?.offer === "touch") {
      if (!mine) return;
      if (event.reason === "far" && !document.hidden) gamefx.play([{ fx: "puff", at: { x: loco.pose.x, z: loco.pose.z } }]);
      else if (event.reason !== "tooSoon") body.aims = [];
      return;
    }
    // 외침: a shout the room did not take is nothing to read: its button already shows how long it rests.
    if (event.kind === "refused" && event.action === "game") return;
    demae.onEvent(event);
    if (event.kind === "game") return onGameEvent(event);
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
    const line =
      event.kind === "played" && (hiddenDoer(event) || saidLater(event)) ? null : announce(event, { myId: client.id, names });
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
    if (event.kind === "sat" && mine && !regular.greeted && regular.memory) {
      regular.greeted = true;
      owner.speak("regular", { id: event.id, ...regular.memory });
    }
    if (event.kind === "finished" && mine && regular.record) stamp(event);
    noteSitting(event, mine);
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

  /** 영수증 카드: keeps the sitting up to date, and hands its receipt to a guest who ate as they stand up. */
  function noteSitting(event, mine) {
    const own = me();
    const nameOf = (id) => (id !== client?.id && !hidden.has(id) ? names.get(id) : null);
    if (event.kind === "sat" && mine) {
      Object.assign(sitting, { bowls: [], bites: 0, neighbours: new Set() });
      for (const guest of snapshot?.guests ?? []) if (SEATED(guest) && nameOf(guest.id)) sitting.neighbours.add(nameOf(guest.id));
    } else if (event.kind === "sat" && own && SEATED(own) && nameOf(event.id)) sitting.neighbours.add(nameOf(event.id));
    if (!mine) return;
    if (event.kind === "served") sitting.bowls.push(event.dish);
    if (event.kind === "bite") sitting.bites += 1;
    if (event.kind === "stood" && sitting.bites > 0) offerReceipt();
  }

  function offerReceipt() {
    const at = new Date();
    const receipt = receiptOf({
      at,
      sky: currentSky(),
      bowls: sitting.bowls,
      bites: sitting.bites,
      neighbours: [...sitting.neighbours],
      stamps: regular.record?.stamps.length ?? 0,
    });
    Object.assign(sitting, { bowls: [], bites: 0 });
    const picture = drawReceipt(receiptRows(receipt), undefined, receipt.seed);
    picture.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], receiptName(at), { type: "image/png" });
      const url = URL.createObjectURL(blob);
      // The share sheet on a phone, the clipboard for MM on a desktop, else a download (handoff.js).
      const way = wayFor(file, { touch: screen.touch });
      const press = () =>
        handOff(way, { file, picture, title: `${RECEIPT.shop} 영수증`, text: RECEIPT.url }).then((went) => {
          if (!went) return;
          if (went === "save") hud.toast("영수증을 저장했어요.");
          else if (went === "copy") hud.toast(WAYS.copy.done(pasteKeys()));
          track(...receiptEvent("shared", { via: went === "save" ? "download" : went }));
        });
      hud.hideStamps();
      hud.showPicture({
        url,
        label: way === "share" ? "공유" : WAYS[way].label,
        alt: "오늘의 영수증",
        press,
        close: () => {
          sitting.open = false;
          URL.revokeObjectURL(url);
        },
      });
      sitting.open = true;
      track(...receiptEvent("shown", { receipt }));
    }, "image/png");
  }

  /** 단골 도장: a bowl finished. The card slides in once the last sip is down, with its stamp; a full card earns the ★. */
  function stamp(event) {
    const result = ate(regular.record, event.dish, Date.now());
    regular.record = result.record;
    saveRegular(storage(), result.record);
    const card = stampCard(result.record, result.stamped, event.dish);
    timeline.push({
      at: frameTime + STAMP_AFTER,
      run: () => {
        hud.showStamps(card);
        hud.announce(card.caption);
        if (!result.filled) return;
        owner.speak("stampFull", { id: event.id });
        client?.star?.();
      },
    });
  }

  function start({ name, look, room, url, calm = false, aff = null, onFull = null }) {
    const before = loadRegular(storage());
    const begun = visit(before, Date.now());
    regular.before = before;
    regular.record = begun.record;
    regular.memory = { visits: begun.record.visits, lastDish: begun.record.lastDish };
    regular.greeted = false;
    saveRegular(storage(), regular.record);
    if (isFull(regular.record)) look = { ...look, star: true };
    // 고슈인: the book is in the same record. The room hears which stands it has, and a book that was full keeps its mark.
    if (wearsSeal(regular.record.goshuin)) look = { ...look, seal: true };
    rally?.dispose();
    rally = createRally({
      hud,
      track,
      load: () => regular.record.goshuin,
      save(book) {
        regular.record = { ...regular.record, goshuin: book };
        saveRegular(storage(), regular.record);
      },
    });
    const connect = modules.net.connectRoom;
    client = connect({ name, look, room, url, calm, aff, seals: sealedIds(regular.record.goshuin) });
    festival.connect(client);
    fireworks.connect(client);
    client.on("status", (next) => {
      if (next === "full") return turnAway(look, onFull);
      if (next === "online") newRoom = true;
      status = next;
      hud.setGuests(snapshot ? peopleIn(snapshot.guests) : 1, status);
    });
    client.on("state", onState);
    client.on("event", onEvent);
    client.on("alley", hud.setAlley);
    hud.setAlley(client.alley ?? null);
    status = client.status ?? "connecting";
    if (client.state) onState(client.state);
    local.started = true;
    world.adScreen.wake();
    previewGuest = null;
    mounted = mountPlays({
      scene,
      world,
      steam,
      props,
      quality,
      soundAt,
      voice: (build, how) => audio.voice(build, how),
      me: () => client?.id ?? null,
      labels,
      materials,
      models,
      loadModel,
      actorOf: (id) => actors.get(id) ?? null,
      // 고슈인: a stand of a district is drawn while that district is in.
      districtIn: (name) => districts.isIn(name),
    });
    hud.setChips(client.phrases);
    hud.showGame();
    reconcile();
  }

  /**
   * The cart was full when the guest reached its door: nothing of the visit was
   * begun, so the page goes back to the start card and its preview guest.
   */
  function turnAway(look, onFull) {
    client?.close();
    client = null;
    snapshot = null;
    joined = false;
    newRoom = true;
    lastOwnStool = null;
    Object.assign(local, { started: false, linePlace: -1, steppedFor: undefined, glance: null, peek: null });
    play.focus = play.picked = play.request = play.offer = play.asking = null;
    loco.stop();
    labels.hushAll();
    hud.setAlley(null);
    setPreview(look);
    // 단골 도장: a guest turned away at the door did not visit.
    if (regular.before) saveRegular(storage(), (regular.record = regular.before));
    onFull?.();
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
    ground: 0,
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
      for (const [id, actor] of actors) actor.rig.object.visible = !offMap.has(id);
    }
    for (let i = 0; i < skip.length; i++) skip[i].layers.enable(0);
    bowls.setLayer(true);
  }

  /**
   * Puts on the GPU what a later moment of the visit would otherwise stall on:
   * the shaders of everything in the scene, every guest body read so far and every dish,
   * and their textures. Resolves when the driver has linked the programs.
   */
  async function warm() {
    const stage = new THREE.Group();
    const rigs = bodies.filter((body) => models["guest_" + body]).map((body) => {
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
    const leap = controls.takeJump();
    const seated = mine ? SEATED(mine) : false;
    controls.setArrowsMove(!seated && !hud.wheelOpen);

    // A guest picked by a tap is let go once this guest sets off: the focus is what they walk up to again.
    if (play.picked && (Math.hypot(intent.x, intent.z) > 0.1 || loco.routing)) play.picked = null;
    // 영수증 카드: it never holds a guest up. Setting off on foot puts it away.
    if (sitting.open && (Math.hypot(intent.x, intent.z) > 0.1 || loco.routing)) hud.showPicture(null);
    if (mine && !seated) {
      keepPlace(myLine());
      // 놀이터 놀이: a 술래 who counts stands still, a caught guest stays in the pen, and one the game is carrying there waits to land.
      const counting = local.gameHold === "post" || gamefx.carries(mine.id);
      if (counting) loco.stop();
      // The body of a 술래 the game turns faces where the game says, and so the room hears it.
      const turned = turnOf(snapshot?.game ?? null, mine.id);
      if (turned) loco.pose.yaw = turned.yaw;
      // A press counts only when the guest may jump, and one kept from the air only if they still may on landing.
      loco.update(dt, counting ? NO_STEP : holdStill(intent), director.heading, { ...leap, may: mayJump() && !counting });
      if (local.gameHold === "pen" || local.gameHold === "ground") {
        const kept = inPen(snapshot?.game ?? null, loco.pose, mine.id);
        // The edge of the game's ground stopped this guest's feet: the band says why for a moment (`FENCED_MS`).
        if (local.gameHold === "ground" && kept !== loco.pose) local.fencedUntil = performance.now() + FENCED_MS;
        Object.assign(loco.pose, kept);
      }
      // On a spot a kind put them on, only walking is told to the room: that is how the guest leaves it.
      if (!onSpot(mine) || loco.pose.moving)
        client.move({
          x: loco.pose.x,
          z: loco.pose.z,
          yaw: loco.pose.yaw,
          moving: loco.pose.moving,
          running: loco.pose.running,
          floor: loco.pose.floor,
        });
      if (client) bodyPlays(mine);
    }
    // 빈 캔: the cans another guest kicks keep rolling while this one sits.
    litter.update(mine && !seated ? loco.pose : null, client);
    // 데마에: the soup in this guest's own bowl is spilt by how they move, and by a kicked can that rolls into them.
    if (local.started) demae.update(dt, { pose: mine && !seated ? loco.pose : null, heading: director.heading, cans: demae.carrying ? litter.describe() : null });

    if (local.peek && (performance.now() > local.peek.until || !seated)) local.peek = null;
    const glance = local.glance ?? local.peek?.side ?? null;
    // 사격: the view over the shoulder while the guest's round is on (festival/shooting.js).
    const aim = mine && !seated ? festival.aim(dt) : null;
    mode = cameraMode({
      started: local.started,
      me: mine,
      glance: Boolean(glance),
      eating: Boolean(mine && actors.get(mine.id)?.eating),
      sky: fireworks.skyward,
      aim: Boolean(aim),
    });
    const headGap = camera.position.distanceTo(sceneView.head);
    const moving = director.blending || director.mode !== mode;
    const firstPerson = FIRST_PERSON[mode]
      ? !(moving && headGap > OWN_BODY.hideWithin)
      : moving && headGap < OWN_BODY.showBeyond;

    districts.follow(mine ? loco.pose : null);
    const list = guestsNow();
    const now = performance.now();
    // The room's clock as the other guests are drawn: their poses play this far behind it.
    const drawnAt = serverNow() - defaultTuning.delayMs;
    gamefx.update(dt);
    gamemarks.update(marksOf(snapshot?.game ?? null, serverNow()), dt, t);
    tops.update(snapshot?.game?.kind === "beigoma" ? snapshot.game.tops : null, dt);
    for (const guest of list) {
      const actor = actors.get(guest.id);
      if (!actor) continue;
      const own = mine && guest.id === mine.id;
      const sampled = own ? loco.pose : (client?.sample?.(guest.id, now) ?? guest);
      // 놀이터 놀이: a 술래 the game turns is drawn turned by the game, the same moment on every page.
      const turnedBy = own ? null : turnOf(snapshot?.game ?? null, guest.id);
      const turned = turnedBy ? { ...sampled, yaw: turnedBy.yaw } : sampled;
      // 놀이터 놀이: a body an effect of the game has (a caught guest on the way to the pen) is drawn where the effect has it.
      const staged = gamefx.bodyOf(guest.id, turned);
      const pose = staged?.pose ? { ...turned, ...staged.pose } : turned;
      const position = actor.rig.object.position;
      // 깡통차기: the 술래 reads no name over a hider they cannot see, and sees no ring under them.
      const veiled = unseen(guest);
      let lookTarget = null;
      // A guest looks up at the owner who is with them, until a clip of his is on its way down at them.
      const attended = snapshot?.owner?.guestId === guest.id || owner.view.talkingTo === guest.id;
      if (SEATED(guest) && attended && owner.cuedAt !== guest.id)
        lookTarget = owner.rig.bones.Head.getWorldPosition(scratch);
      // A body a contact stops dead (the hit-stop) is not moved on this frame: this page's clock alone, never the room's.
      actor.sync(guest, pose, staged?.body.freeze ? 0 : dt, t, {
        now: drawnAt,
        cover: world.coverAt(position.x, position.z),
        firstPerson: own && firstPerson,
        camera,
        lookTarget,
        // Over the shoulder at the shooting gallery the guest's own tag would hang beside the shelves.
        hideTag: Boolean(guest.preview) || Boolean(own && aim) || offMap.has(guest.id) || veiled,
        hideLift: own && mode !== "bowl",
        badge: nameBadge(snapshot, guest),
        // 놀이터 놀이: what a guest in the game wears, on the tag and as a ring under their feet.
        mark: markOf(snapshot?.game ?? null, guest.id, drawnAt + defaultTuning.delayMs),
        hideMark: veiled,
        staged: staged?.body ?? null,
      });
      // The camera of a guest the game is carrying goes up with them.
      if (own) local.carriedUp = staged?.body.lift ?? 0;
      // A guest in a district this page has not read is not drawn at all: there is no ground under them here.
      const unread = !own && districts.unread(position.x, position.z);
      if (unread) offMap.add(guest.id);
      else offMap.delete(guest.id);
      actor.rig.object.visible = !unread;
    }
    // 놀이터 놀이: the ring round a guest someone keeps their eyes on: this guest's own look by this page's clock, anyone else's as the room tells it.
    const eyes = body.aims.find((one) => one.aim);
    gamefx.aim(eyes ? { id: eyes.aim.id, fill: eyes.fill } : aimOf(snapshot?.game ?? null, serverNow(), client?.rules ?? null));
    // 놀이터 놀이: a chant is said a syllable at a time over the head of the guest who chants.
    const chant = chantOf(snapshot?.game ?? null, serverNow());
    if (chant && chant.n !== local.chantN && !hidden.has(chant.id) && !document.hidden) {
      // Over the same head as what that guest shouts, so the one takes the other's place.
      local.chantAt = actors.get(chant.id)?.headTop ?? null;
      if (local.chantAt) labels.bubble(local.chantAt, chant.text, { seconds: chant.seconds, tone: "shout" });
    }
    // A chant that is cut short (the game ended, the 술래 left) is not left hanging in the air.
    if (!chant && local.chantN && local.chantAt) labels.hush(local.chantAt);
    local.chantN = chant?.n ?? 0;
    owner.sync(snapshot?.owner ?? IDLE_OWNER, local.started ? list : [], dt, t, serverNow());
    scene.updateMatrixWorld();

    frameTime = t;
    timeline.sort((a, b) => a.at - b.at);
    while (timeline.length && timeline[0].at <= t) timeline.shift().run();
    for (let i = tickers.length - 1; i >= 0; i--) {
      const ticker = tickers[i];
      ticker.age += dt;
      const over = ticker.age >= ticker.seconds;
      if (ticker.tick(Math.min(ticker.age, ticker.seconds)) === true) tickers.splice(i, 1);
      else if (over) {
        tickers.splice(i, 1);
        ticker.done?.();
      }
    }
    fx.update(dt);
    if (local.started)
      mounted?.update({
        dt,
        t,
        now: serverNow(),
        rules: client?.rules ?? null,
        guests: list,
        bodies: list.flatMap((guest) => {
          const actor = actors.get(guest.id);
          if (!actor) return [];
          const { x, z } = actor.rig.object.position;
          return [{ id: guest.id, x, z, low: Boolean(actor.settledIn) }];
        }),
        camera,
      });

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
    if (seated !== local.seatedHud) hud.setSeated((local.seatedHud = seated));
    board.setActive(mode === "seat" && mine?.visit.phase === "menu");
    board.setHover(local.hover);
    board.setSelected(mine && mine.visit.phase !== "street" ? mine.visit.dish : null);
    board.update(dt, t);

    const focusActor = mine ? actors.get(mine.id) : actors.get("preview");
    sceneView.mode = mode;
    sceneView.look = look;
    sceneView.aim = aim;
    if (focusActor) {
      sceneView.avatar.position.copy(focusActor.rig.object.position);
      sceneView.avatar.yaw = mine ? loco.pose.yaw : focusActor.rig.object.rotation.y;
      focusActor.headPosition(sceneView.head);
      sceneView.biteDip = focusActor.biteDip();
      sceneView.sip = focusActor.sipLift();
    }
    sceneView.moving = Boolean(mine && loco.pose.moving);
    // 점프: the camera rises onto what the guest stands on, and not with every jump.
    if (mine && !seated && !loco.pose.airborne) sceneView.ground = loco.pose.floor + (local.carriedUp ?? 0);
    else if (!mine || seated) sceneView.ground = 0;
    sceneView.seated = Boolean(seated);
    sceneView.running = Boolean(mine && loco.pose.running);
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
    fireworks.update({ seated, started: local.started, moving: sceneView.moving });
    world.update(dt, t, focus, mode === "bowl" ? sceneView.bowl : null);
    materials.update(dt, t);
    weather.update(dt, t);
    splashes.update(dt, t);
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
        running: Boolean(mine && !seated && actors.get(mine.id)?.running),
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

    if (local.started) {
      const now = serverNow();
      if (play.request && play.request.until <= now) play.request = null;
      if (play.asking && play.asking.until <= now) play.asking = null;
      // An offer goes when its time is up, and when the guest could no longer take it: they stood up.
      if (play.offer && (play.offer.until <= now || kinds[play.offer.kind].available(playView()))) play.offer = null;
      const view = playView();
      const candidate = mine ? findFocus(mine, seated, view) : null;
      const shown = onePrompt({
        call: mine && !seated ? myLine().call : null,
        request: play.request,
        offer: play.offer,
        focus: candidate?.id ?? null,
        mode,
        now,
      });
      // Our idea of the server's clock is one trip late, so a fresh prompt would read a
      // second longer than it lasts.
      const lasts = shown.ask === play.request ? client?.rules?.askMs : shown.ask?.ms;
      const full = Math.round((lasts ?? Infinity) / 1000);
      // A request floats over the head of the guest who asks; with that head out of view it waits at the top.
      const asker = shown.ask?.id ? actors.get(shown.ask.id) : null;
      const over = asker ? onScreen(asker.headPosition(scratch).setY(scratch.y + ASK_OVER)) : null;
      hud.setAsk(
        shown.ask && {
          n: shown.ask.n ?? shown.ask.kind,
          line: shown.ask.line,
          seconds: Math.min(full, Math.ceil((shown.ask.until - now) / 1000)),
          yes: shown.ask.yes,
          no: shown.ask.no,
          x: over?.x ?? null,
          y: over?.y ?? null,
        },
      );
      play.focus = shown.focus;
      focused = shown.focus ? candidate : null;
      // A place that docks its prompt (a key with no thing in the world to float over) has it at a fixed place on the screen.
      const at = focused ? (focused.spot?.dock ? { x: null, y: null, dock: focused.spot.dock } : onScreen(scratch.fromArray(focused.anchor), { clamp: true })) : null;
      hud.setPrompt(
        at && {
          id: focused.id,
          ...at,
          beside: focused.type === "guest",
          verbs: focused.verbs.map(({ key, label, off }) => ({ key, label, off })),
          more: focused.more,
        },
      );
    }

    barTimer -= dt;
    if (barTimer <= 0 && local.started) {
      barTimer = 0.1;
      const touch = matchMedia("(pointer: coarse)").matches;
      const view = playView();
      hud.setTools([...offers("tool", view), ...(rally ? [rally.tool()] : [])]);
      const band = gameBanner(snapshot?.game ?? null, mine?.id ?? null, {
        now: serverNow(),
        names,
        where: whereInGame(),
        touch,
        fenced: performance.now() < (local.fencedUntil ?? 0),
        // 놀이 방법: the numbers a guide says are this room's, and a line a guest has read is not said again (the one being said stays up).
        rules: client?.rules ?? null,
        learnt: teaching.key ? { ...known(), firsts: known().firsts.filter((key) => key !== teaching.key) } : known(),
        freed: performance.now() < teaching.freedUntil,
        dash: Boolean(mine) && !seated && local.gameHold === "ground" && (play.cooling.dash ?? 0) <= serverNow(),
      });
      // A line said for the first time is read once it has been up long enough (`FIRST_MS`), or was up a while when its moment passed.
      const first = band?.first?.key ?? null;
      const said = performance.now() - teaching.since;
      if (first !== teaching.key) {
        if (teaching.key && said >= FIRST_READ_MS) remember({ first: teaching.key });
        Object.assign(teaching, { key: first, since: performance.now() });
      } else if (first && said >= FIRST_MS) {
        remember({ first });
        teaching.key = null;
      }
      hud.setGame(band);
      // 놀이터 놀이의 몸짓: the dash of a player the game lets run about, and the shouts of the band, each with how far it has come back.
      const back = (until, restMs) => Math.max(0, Math.min(1, 1 - (until - serverNow()) / restMs));
      hud.setMoves({
        dash: mine && !seated && local.gameHold === "ground" ? { ready: back(play.cooling.dash ?? 0, paceIn(client?.rules).dashRestMs) } : null,
        calls: (band?.calls ?? []).map((one) => ({ ...one, ready: back(called[one.what] ?? 0, CALLS[one.what].restMs) })),
      });
      // 놀이터 놀이: each of the last seconds of a gathering, and of a round, is ticked off for those who read its band.
      const tick = band?.tick ?? null;
      if (tick && tick !== local.gameTick) sting("tick");
      local.gameTick = tick;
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
      // A place in focus says what it is in the help box, as the box would have nothing better to say.
      // 놀이터 놀이: a guest who plays reads the game on its band alone, so the box says nothing of a key of it.
      const placeText = !band?.leave && focused?.type === "place" && focused.spot.status ? { status: focused.spot.status, detail: focused.spot.detail ?? "" } : null;
      const own = mine && !seated ? helpOffers(view) : null;
      // 놀이 방법: at a game's place, a guest who is not in it has the key to its card in the help box.
      const lesson = !band?.leave && focused?.type === "place" && focused.spot.guide ? [{ act: `guide:${focused.spot.guide}`, label: "놀이 방법" }] : [];
      hud.setHelp(
        helpWith(actionBar({
          me: mine,
          nearStool: mine && !seated ? nearestFreeStool(loco.pose, AVATAR.sitReach, line.stools) : null,
          line,
          callSeconds: line.call ? Math.ceil((line.call.until - serverNow()) / 1000) : 0,
          asked: local.asked && {
            why: local.asked.why,
            seconds: Math.ceil((local.asked.until - serverNow()) / 1000),
          },
          cartDistance: Math.hypot(loco.pose.x - world.entry.position.x, loco.pose.z - world.entry.position.z),
          place: placeAt(loco.pose.x, loco.pose.z),
          autoWalking: loco.routing,
          touch,
          eating: chewing(mine),
          glance: local.glance,
          neighbours: others,
          moreSides: Boolean(
            local.glance === "left" && local.sides?.right.length,
          ),
          queueAhead: ahead,
          ownerStage: mine && snapshot?.owner.guestId === mine.id ? owner.view.stage : null,
          reviewed: festival.reviewed,
        }), own ? { offers: [...lesson, ...own.offers], text: own.text ?? placeText } : {}),
      );
      festival.update();
      // 점프 is not for a guest who keeps a place in the line or sits on the bench.
      hud.setStick(Boolean(mine && !seated) && touch, Boolean(mine && !seated && touch && local.linePlace < 0 && !onSpot(mine)));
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

  /** When the page stopped being looked at, on the clock of `performance.now()`, or null while it is. */
  let unseenSince = null;
  /**
   * The frame clock stands still while the page is not looked at, so whatever
   * of the play round waited on it would all happen at the first frame back,
   * long after its moment. It is dropped: what was being carried or rocked is
   * put where it ends, what hung over a head is taken down, the owner takes
   * back a clip he had not played out, and a picture that was being counted
   * down is not taken: the controls it had put away come back. What lasts (a
   * can in a hand, a guest on the bench) is drawn from the snapshot, not from
   * what was staged, and needs nothing here. A body settled somewhere for a
   * time (crouched by the cat), and the camera that looks on, are told how
   * long nobody looked, so the guest is not drawn there after they have
   * stood up and gone.
   */
  function onVisible() {
    if (document.hidden) {
      unseenSince = performance.now();
      return;
    }
    const away = unseenSince === null ? 0 : (performance.now() - unseenSince) / 1000;
    unseenSince = null;
    for (const actor of actors.values()) actor.away(away);
    director.away(away);
    timeline.length = 0;
    for (const ticker of tickers.splice(0)) ticker.done?.();
    fx.clear();
    owner.uncue();
    screen.curtain(false);
    screen.count(null);
  }
  document.addEventListener("visibilitychange", onVisible);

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
      if (play.request?.id === guestId) {
        client.answer(play.request.n, false);
        play.request = null;
      }
      actors.get(guestId)?.hush();
      hud.dropLines(guestId);
      const line = hushed(names.get(guestId));
      hud.toast(line);
      hud.announce(line);
    },
    /** 놀이: a kind from the play table, at a guest's id when it has a target, with its choice when it has one. False when it was not sent. */
    play: doPlay,
    /** Hears each `refused` the page made itself, without asking the room. Answers how to stop. */
    onRefused(listener) {
      refusals.add(listener);
      return () => refusals.delete(listener);
    },
    /** Gives a guest the focus, or lets go of the one who has it. */
    pick,
    /** Lets go of a guest picked by a tap: the focus goes back to what the guest is turned to. */
    unfocus() {
      play.picked = null;
    },
    /** 놀이터 놀이: 나가기 on the game's banner. The room tells everyone, this guest too, what came of it. */
    leaveGame() {
      if (!client?.leaveGame()) hud.toast(REFUSAL.connecting);
    },
    /** 놀이터 놀이: the host's key on the game's banner, "start" or "regather". The room tells everyone what came of it. */
    hostGame(action) {
      if (!(action === "start" ? client?.startGame() : client?.regatherGame())) hud.toast(REFUSAL.connecting);
    },
    /** 놀이 방법: opens the card of a game, by its kind. */
    openGuide,
    /** 놀이 방법: what this guest has read, for the browser test. */
    get learnt() {
      return known();
    },
    /** 놀이터 놀이: the dash, C or its button. */
    dash,
    /** 놀이터 놀이: a shout, 1 and 2 or its button. */
    call,
    /** E, or a press on the prompt: does what the prompt over the thing in focus offers. */
    use: useFocus,
    /** The wheel to open: of the guest in focus, or the guest's own with `self` (hud.js `openWheel`). */
    wheel({ self = false } = {}) {
      return wheelFor(!self && focused?.type === "guest" ? focused.guestId : null);
    },
    /** The interactable in focus, as its prompt offers it, for the browser test. */
    get focus() {
      return focused && { id: focused.id, type: focused.type, verbs: focused.verbs, more: focused.more };
    },
    /**
     * Yes or no to request `n`. The prompt goes at once; how it ended comes as
     * an event. A yes waits for the mouthful to end, with the prompt still up:
     * the room knows nothing of bites, and the other guest would play it alone.
     */
    answer(n, yes) {
      // An offer is answered by its kind's name: yes does the kind, which says so itself when it cannot.
      if (typeof n === "string") {
        if (play.offer?.kind === n && (!yes || doPlay(n))) play.offer = null;
        return;
      }
      if (yes && chewing(me())) {
        refusedHere("answer", "bite");
        const line = playRefusal({ reason: "bite" });
        hud.toast(line);
        hud.announce(line);
        return;
      }
      if (play.request?.n === n) play.request = null;
      if (!client?.answer(n, yes)) hud.toast(REFUSAL.connecting);
      else if (yes) holdForPair();
    },
    /** 장난 받지 않기: the room then refuses pranks aimed at this guest. */
    calm(on) {
      client?.calm(on);
      hud.toast(CALM_LINE[Boolean(on)]);
      hud.announce(CALM_LINE[Boolean(on)]);
    },
    /** What this guest has of the play round right now (see `play` above). */
    get playing() {
      return play;
    },
    /** The things of the alley something is done at right now, as the guest stands to them (play/index.js `places`). */
    places: () => places(playView()),
    /** What the play kinds' own parts of the scene show right now (the cat, the cans), by kind. */
    get parts() {
      return mounted?.describe() ?? {};
    },
    festival,
    fireworks,
    /** 데마에: this guest's delivery as the page has it (src/demae/index.js). */
    demae,
    /** 고슈인: the guest's book (src/rally/index.js), or null before the visit begins. */
    get rally() {
      return rally;
    },
    splashes,
    props,
    districts,
    litter,
    fx,
    gamefx,
    gamemarks,
    tops,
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
    /** 단골 도장: this browser's record as it stands. */
    get regular() {
      return regular.record;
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
      disposed = true;
      client?.close();
      engine.canvas.removeEventListener("webglcontextrestored", onContextRestored);
      document.removeEventListener("visibilitychange", onVisible);
      camera.remove(cameraSip);
      controls.dispose();
      mounted?.dispose();
      festival.dispose();
      demae.dispose();
      fireworks.dispose();
      rally?.dispose();
      for (const actor of actors.values()) actor.dispose();
      owner.dispose();
      bowls.dispose();
      board.dispose();
      labels.dispose();
      fx.dispose();
      gamefx.dispose();
      gamemarks.dispose();
      tops.dispose();
      splashes.dispose();
      weather.dispose();
      steam.dispose();
      materials.dispose();
      litter.dispose();
      districts.dispose();
      world.dispose();
      environment.dispose();
    },
  };
}
