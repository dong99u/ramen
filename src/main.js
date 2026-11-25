import "./style.css";
import { createAnalytics, isTeam, wantsTracking, whenHuman } from "./analytics.js";
import { PUBLIC_ROOM, roomFor } from "../shared/carts.js";
import { roomCodeFor } from "../shared/protocol.js";
import { firstModels } from "./assets/lazy.js";
import { disposeModel, loadModels } from "./assets/load.js";
import { modules } from "./assets/modules.js";
import { createAudio } from "./audio/audio.js";
import { contract } from "./config.js";
import { installDebug } from "./debug.js";
import { createEngine } from "./engine/renderer.js";
import {
  TIERS,
  benchmark,
  createGovernor,
  guessTier,
  isPhone,
  readChoice,
  storeChoice,
} from "./engine/quality.js";
import { createGame } from "./game.js";
import { createHud } from "./hud/hud.js";
import { doorLine, turnedAway } from "./present/tables.js";

const bootAt = performance.now();
const params = new URLSearchParams(location.search);
const analytics = createAnalytics({
  canvas: !isPhone(),
  team: isTeam({ search: location.search, store: () => localStorage }),
  human: () => whenHuman({ win: window, doc: document, store: () => localStorage }),
  enabled: wantsTracking({
    search: location.search,
    hostname: location.hostname,
    prod: import.meta.env.PROD,
    webdriver: navigator.webdriver,
  }),
});
analytics.load();
const bootNote = analytics.trackBoot({ store: () => localStorage, phone: isPhone() });
const base = import.meta.env.BASE_URL ?? "/";
const audio = createAudio({ base, onState: () => renderSound() });
let game = null;
let models = null;
let muted = false;
try {
  muted = localStorage.getItem("ramen-muted") === "yes";
} catch {}
if (muted) audio.setMuted(true);

/**
 * The room the address leads to. A typed name becomes the same code the room
 * server makes of it, so friends who type the same name meet however they
 * typed it; no name is the public room.
 */
const room = roomFor(roomCodeFor(params.get("room")));
/** The private cart an invite link leads to, or null in the public room. */
const invite = room === PUBLIC_ROOM ? null : room;
const boot = { stage: "loading", error: null };

/** An HTTP path of the room server (/carts, /festival): the page's own, or the one `?server=` points at. */
function serverAddress(path) {
  const server = params.get("server");
  const url = new URL(server ?? path, location.href);
  if (!server) return url.href;
  url.protocol = { "wss:": "https:", "ws:": "http:" }[url.protocol] ?? url.protocol;
  url.pathname = path;
  url.search = "";
  return url.href;
}

/** The start card's line about the door and the sky behind the card, asked for every few seconds while the card is up. */
const DOOR_EVERY_MS = 3000;
let doorTimer = null;
let lobbyWeather = "rain";
async function refreshDoor() {
  let world = null;
  try {
    const response = await fetch(serverAddress("/carts"), { cache: "no-store" });
    if (response.ok) {
      const listing = await response.json();
      world = listing.world ?? null;
      lobbyWeather = listing.weather;
    }
  } catch {}
  hud.setDoor(doorLine({ world, invite }));
}
function watchDoor(on) {
  clearInterval(doorTimer);
  doorTimer = null;
  if (!on) return;
  refreshDoor();
  doorTimer = setInterval(refreshDoor, DOOR_EVERY_MS);
}

function copyByHand(text) {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;left:0;top:0;opacity:0";
  document.body.append(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {}
  field.remove();
  hud.focusWorld();
  return copied;
}

const hud = createHud({
  onLook(look) {
    game?.setPreview(look);
  },
  async onStart({ name, look, aff = null, affBefore = null }) {
    if (!muted) audio.unlock().then(renderSound);
    watchDoor(false);
    game.start({
      name,
      look,
      room,
      url: params.get("server") ?? undefined,
      calm: hud.calm,
      aff,
      // The room filled up before the guest got to its door: back to the card, which says so.
      onFull() {
        boot.stage = "start";
        hud.showStart({ message: turnedAway(invite) });
        watchDoor(true);
      },
    });
    analytics.watch(game.client, game);
    // `cart` is what the counts of the three public rooms were kept by: the public room is still its 1.
    analytics.capture("entered", { invited: params.has("room"), cart: invite ? "private" : 1, calm: hud.calm, affiliated: Boolean(aff) });
    if (aff && (aff.campus !== affBefore?.campus || aff.cls !== affBefore?.cls))
      analytics.capture("affiliation_set", { campus: aff.campus });
    boot.stage = "play";
    renderSound();
  },
  onAction(id) {
    game?.act(id);
  },
  onSay(said) {
    return game?.say(said) ?? false;
  },
  onHide(guestId) {
    game?.hide(guestId);
  },
  onGo(choice) {
    game?.go(choice);
  },
  onPlay(kind, guestId, pick = null) {
    game?.play(kind, guestId, pick);
  },
  onUse() {
    game?.use();
  },
  onWheel({ self }) {
    return game?.wheel({ self }) ?? null;
  },
  onWheelOpened({ guest, via }) {
    analytics.capture("wheel_opened", { for: guest ? "guest" : "self", via });
  },
  onAnswer(n, yes) {
    game?.answer(n, yes);
  },
  onCalm(on) {
    game?.calm(on);
  },
  onUnfocus() {
    game?.unfocus();
  },
  onLeaveGame() {
    game?.leaveGame();
  },
  onHostGame(action) {
    game?.hostGame(action);
  },
  onDash() {
    game?.dash();
  },
  onCall(what) {
    game?.call(what);
  },
  onGuide(kind) {
    game?.openGuide(kind);
  },
  async onMute() {
    muted = audio.running;
    await audio.setMuted(muted);
    try {
      localStorage.setItem("ramen-muted", muted ? "yes" : "no");
    } catch {}
    renderSound();
    if (!muted && !audio.running) hud.toast("소리를 켤 수 없어요. 다시 눌러 주세요.");
  },
  onQuality(choice) {
    quality.set(choice);
  },
  async onInvite() {
    const link = new URL(location.href);
    link.search = "";
    link.searchParams.set("room", game?.snapshot?.room ?? room);
    let copied = false;
    try {
      await navigator.clipboard.writeText(link.href);
      copied = true;
    } catch {
      copied = copyByHand(link.href);
    }
    analytics.capture("invite_copied", { copied });
    if (copied) hud.toast("초대 링크를 복사했어요. 친구에게 보내 보세요.");
    else hud.toast(link.href, { pick: true });
  },
});

function renderSound() {
  hud.setSound(audio.running);
}
renderSound();

const engine = createEngine(document.getElementById("world"), {
  keepFrame: analytics.recordsCanvas,
  onContext(lost) {
    hud.setNotice(
      lost ? "화면을 다시 그리는 중이에요.\n잠시 뒤에도 그대로면 새로고침해 주세요." : null,
    );
  },
});
let frames = 0;
let fpsTime = 0;
let fps = 0;

/**
 * Moves a running visit to another tier. The programs the new tier needs are
 * linked first while the old tier keeps drawing, then resolution, shadows and
 * lamps change in one frame. Rain, steam and surface detail keep the tier the
 * visit was built with.
 */
let tierChange = Promise.resolve();
function changeTier(tier) {
  tierChange = tierChange.then(async () => {
    if (tier === engine.tier) return;
    const lights = game.world.lights;
    await engine.prepareTier(tier, lights.shape);
    engine.setTier(tier);
    lights.applySettings(engine.settings);
    governor.reset();
  });
  return tierChange;
}

const quality = {
  choice: readChoice(),
  report: [],
  fps: () => fps,
  set(choice) {
    if (choice !== "auto" && !TIERS[choice]) return;
    quality.choice = choice;
    storeChoice(choice);
    hud.setQuality(choice);
    if (!game?.started) {
      const next = new URL(location.href);
      next.searchParams.delete("quality");
      location.replace(next);
      return;
    }
    if (choice !== "auto" && choice !== engine.tier) {
      changeTier(choice);
      hud.toast("화질을 바꿨어요. 비와 김, 표면의 결은 다음 방문부터 바뀌어요.");
    }
    governor.reset();
  },
};
hud.setQuality(quality.choice);

const governor = createGovernor({
  canTrim: () => engine.antialiased,
  onDrop(tier) {
    if (tier === engine.tier) engine.setLean();
    else changeTier(tier);
    hud.toast("화면이 끊겨 화질을 한 단계 낮췄어요.");
  },
});

const debug = installDebug({ engine, getGame: () => game, quality, audio, boot });

function megabytes(bytes) {
  return (bytes / 1e6).toFixed(1);
}

/**
 * Rapier, the physics the alley's walls stand on (src/world/physics.js). It
 * is a chunk of its own, off the one that paints the start card, and is read
 * and started while the models download.
 */
let rapier = null;
const loadRapier = () =>
  import("@dimforge/rapier3d-compat").then(async ({ default: RAPIER }) => {
    await RAPIER.init();
    return RAPIER;
  });

/** The props of the play round: read when something first needs one, never while the loading bar is up. */
const loadProps = () =>
  loadModels({ base, tier: engine.tier, only: ["props"] }).then((loaded) => loaded.props);

/**
 * A model the first screen did not wait for, read when something first needs
 * it (a guest's body as they come into the room or are picked on the card)
 * and kept in `models`. Each is in flight once.
 */
const reading = new Map();
function loadModel(name) {
  if (models[name]) return Promise.resolve(models[name]);
  if (!reading.has(name))
    reading.set(
      name,
      loadModels({ base, tier: filesFor(engine.tier), only: [name] }).then(
        (loaded) => {
          reading.delete(name);
          models[name] = loaded[name];
          return loaded[name];
        },
        (error) => {
          reading.delete(name);
          throw error;
        },
      ),
    );
  return reading.get(name);
}

/** Builds the whole presentation for one tier and puts its shaders and textures on the GPU. */
async function build(tier) {
  engine.setTier(tier);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const built = createGame({
    engine,
    hud,
    audio,
    models,
    modules,
    rapier,
    quality: tier,
    loadProps,
    loadModel,
    festivalAddress: serverAddress("/festival"),
    lobbyWeather: () => lobbyWeather,
    track: (name, props) => analytics.capture(name, props),
  });
  built.setPreview(hud.look);
  built.frame(1 / 60, 0);
  const warming = performance.now();
  await built.warm();
  performance.measure("warm", { start: warming });
  return built;
}

/**
 * The set of model files a tier reads. A phone-sized screen left on automatic
 * takes the light files (people, and the alley, cart and ramen with small
 * textures) on every tier, so a step down after the boot benchmark never
 * downloads anything twice, and a phone's memory holds the visit.
 */
function filesFor(tier) {
  return quality.choice === "auto" && isPhone() ? "low" : tier;
}

async function main() {
  // The card is up at once: the guest names themselves and picks a look while the alley loads behind it.
  hud.showStart();
  watchDoor(true);
  const formAt = performance.now();
  hud.setLoading(0, "골목을 짓는 중…");
  const start = quality.choice === "auto" ? guessTier(engine.renderer) : quality.choice;
  const physics = loadRapier();
  // A model that fails first is the error the guest reads: this one is not left unhandled behind it.
  physics.catch(() => {});
  models = await loadModels({
    base,
    tier: filesFor(start),
    only: firstModels(Object.keys(contract.models), hud.look.body),
    onProgress({ fraction, loadedBytes, totalBytes, stage }) {
      bootNote.progress(fraction);
      hud.setLoading(
        fraction * 0.92,
        stage === "parse" ? "포장마차를 세우는 중…" : "골목을 짓는 중…",
        `${Math.round(fraction * 92)}% · ${megabytes(loadedBytes)} / ${megabytes(totalBytes)} MB`,
      );
    },
  });

  rapier = await physics;
  hud.setLoading(0.94, "등불을 켜는 중…");
  const building = performance.now();
  game = await build(start);
  performance.measure("build", { start: building });

  hud.setLoading(0.96, "국물을 데우는 중…");
  if (quality.choice === "auto") {
    const result = benchmark({
      start,
      gl: engine.renderer.getContext(),
      apply(tier) {
        engine.setTier(tier);
        game.world.lights.applySettings(engine.settings);
      },
      renderFrame: () => game.frame(1 / 60, 0),
    });
    quality.report = result.report;
    if (result.tier !== start) {
      hud.setLoading(0.97, "화면을 기기에 맞추는 중…");
      game.dispose();
      const loaded = models;
      models = await loadModels({
        base,
        tier: filesFor(result.tier),
        have: loaded,
        only: Object.keys(loaded),
      });
      for (const name of Object.keys(loaded))
        if (models[name] !== loaded[name]) disposeModel(loaded[name]);
      game = await build(result.tier);
    }
  }
  performance.measure("ready", { start: building });
  hud.setLoading(1, "어서 오세요.");
  hud.setReady();
  boot.stage = "start";
  bootNote.finish();
  analytics.loaded({
    startedAt: bootAt,
    formAt,
    tier: engine.tier,
    firstTier: start,
    phone: isPhone(),
    gl: engine.renderer.getContext(),
  });
  analytics.sampleFps({ fps: () => fps, tier: () => engine.tier, playing: () => game.started });

  let last = performance.now();
  let time = 0;
  function tick() {
    requestAnimationFrame(tick);
    const now = performance.now();
    const raw = Math.max(0, (now - last) / 1000);
    last = now;
    if (document.hidden || debug.paused) return;
    const dt = Math.min(raw, 1 / 20);
    time += dt;
    game.frame(dt, time);
    frames++;
    fpsTime += raw;
    if (fpsTime >= 1) {
      fps = Math.round(frames / fpsTime);
      frames = 0;
      fpsTime = 0;
    }
    if (game.started) governor.sample(raw, engine.tier, quality.choice === "auto");
  }
  requestAnimationFrame(tick);
  document.addEventListener("visibilitychange", () => {
    last = performance.now();
    governor.reset();
    if (document.hidden) audio.suspend();
    else if (game.started && !muted) audio.unlock().then(renderSound);
  });
}

main().catch((error) => {
  console.error(error);
  boot.stage = "error";
  boot.error = String(error?.message ?? error);
  bootNote.finish();
  analytics.failed(error);
  hud.showError(
    "골목을 불러오지 못했어요.\n" + boot.error + "\n\n새로고침해 다시 시도해 주세요.",
  );
});
