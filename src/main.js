import "./style.css";
import { loadModels } from "./assets/load.js";
import { modules } from "./assets/modules.js";
import { createAudio } from "./audio/audio.js";
import { DEFAULT_ROOM } from "./config.js";
import { installDebug } from "./debug.js";
import { createEngine } from "./engine/renderer.js";
import {
  TIERS,
  benchmark,
  createGovernor,
  guessTier,
  readChoice,
  storeChoice,
} from "./engine/quality.js";
import { createGame } from "./game.js";
import { createHud } from "./hud/hud.js";

const params = new URLSearchParams(location.search);
const base = import.meta.env.BASE_URL ?? "/";
const audio = createAudio({ base });
let game = null;
let muted = false;
try {
  muted = localStorage.getItem("ramen-muted") === "yes";
} catch {}
if (muted) audio.setMuted(true);

const room = (params.get("room") || DEFAULT_ROOM).slice(0, 40);
const boot = { stage: "loading", error: null };

const hud = createHud({
  onLook(look) {
    game?.setPreview(look);
  },
  async onStart({ name, look }) {
    if (!muted) audio.unlock().then(renderSound);
    game.start({ name, look, room, url: params.get("server") ?? undefined });
    boot.stage = "play";
    renderSound();
  },
  onAction(id) {
    game?.act(id);
  },
  onSay(index) {
    game?.say(index);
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
    try {
      await navigator.clipboard.writeText(link.href);
      hud.toast("초대 링크를 복사했어요. 친구에게 보내 보세요.");
    } catch {
      hud.toast(link.href);
    }
  },
});

function renderSound() {
  hud.setSound(audio.running);
}
renderSound();

const engine = createEngine(document.getElementById("world"));
let frames = 0;
let fpsTime = 0;
let fps = 0;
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
    if (choice !== "auto") {
      engine.setTier(choice);
      game.world.lights.applySettings(engine.settings);
      hud.toast("화질을 바꿨어요. 비와 김 효과는 다음 방문부터 바뀌어요.");
    }
    governor.reset();
  },
};
hud.setQuality(quality.choice);

const governor = createGovernor({
  onDrop(tier) {
    engine.setTier(tier);
    game.world.lights.applySettings(engine.settings);
    hud.toast("화면이 끊겨 화질을 한 단계 낮췄어요.");
  },
});

const debug = installDebug({ engine, getGame: () => game, quality, audio, boot });

function megabytes(bytes) {
  return (bytes / 1e6).toFixed(1);
}

async function main() {
  hud.setLoading(0, "골목을 짓는 중…");
  const models = await loadModels({
      base,
      onProgress({ fraction, loadedBytes, totalBytes, stage }) {
        hud.setLoading(
          fraction * 0.92,
          stage === "parse" ? "포장마차를 세우는 중…" : "골목을 짓는 중…",
          `${Math.round(fraction * 92)}% · ${megabytes(loadedBytes)} / ${megabytes(totalBytes)} MB`,
        );
      },
  });

  const start = quality.choice === "auto" ? guessTier(engine.renderer) : quality.choice;
  engine.setTier(start);
  hud.setLoading(0.94, "등불을 켜는 중…");
  await new Promise((resolve) => setTimeout(resolve, 0));
  game = createGame({ engine, hud, audio, models, modules, quality: start });
  game.setPreview(hud.look);
  game.frame(1 / 60, 0);

  hud.setLoading(0.96, "국물을 데우는 중…");
  try {
    await engine.renderer.compileAsync(engine.scene, engine.camera);
  } catch {}
  if (quality.choice === "auto" && !params.has("nobench")) {
    const result = benchmark({
      start,
      gl: engine.renderer.getContext(),
      apply: (tier) => engine.setTier(tier),
      renderFrame: () => game.frame(1 / 60, 0),
    });
    quality.report = result.report;
    if (result.tier !== engine.tier) engine.setTier(result.tier);
    game.world.lights.applySettings(engine.settings);
  }
  hud.setLoading(1, "어서 오세요.");
  hud.showStart();
  boot.stage = "start";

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
  });

  if (params.has("auto"))
    document.getElementById("start").requestSubmit();
}

main().catch((error) => {
  console.error(error);
  boot.stage = "error";
  boot.error = String(error?.message ?? error);
  hud.showError(
    "골목을 불러오지 못했어요.\n" + boot.error + "\n\n새로고침해 다시 시도해 주세요.",
  );
});
