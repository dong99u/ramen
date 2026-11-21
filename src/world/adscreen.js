import * as THREE from "three";
import { TITLE_FONT } from "../menu/board.js";
import { adSlot } from "../present/ads.js";
import { AD_SCREEN_GLOW } from "../present/look.js";

export const AD_SCREEN = { seconds: 3.7, fadeSeconds: 0.6 };

const CANVAS = { width: 1024, height: 768 };

function drawVideo(context, video) {
  const scale = Math.min(CANVAS.width / video.videoWidth, CANVAS.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  const x = (CANVAS.width - width) / 2;
  const y = (CANVAS.height - height) / 2;

  context.fillStyle = "#000";
  context.fillRect(0, 0, CANVAS.width, y);
  context.fillRect(0, y + height, CANVAS.width, y);
  context.fillRect(0, y, x, height);
  context.fillRect(x + width, y, x, height);
  context.drawImage(video, x, y, width, height);
}

function drawHouseCard(context) {
  const { width, height } = CANVAS;
  const glow = context.createRadialGradient(width / 2, height / 2, 40, width / 2, height / 2, width * 0.7);
  glow.addColorStop(0, "#2a170d");
  glow.addColorStop(1, "#0f0805");
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#f3e6c8";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.save();
  context.globalAlpha *= 0.6;
  context.font = `600 72px ${TITLE_FONT}`;
  context.fillText("밤비 라멘", width / 2, height * 0.34);
  context.restore();
  context.font = `800 116px ${TITLE_FONT}`;
  context.fillText("광고 문의 환영", width / 2, height * 0.58, width * 0.92);
}

function canDraw(slide) {
  if (slide.kind !== "video") return true;
  const video = slide.element;
  return !video.seeking && video.readyState >= video.HAVE_CURRENT_DATA;
}

/**
 * Plays the videos from `<base>ads/` in the given order, then the contact card.
 * Until `wake()` it shows the card alone and reads nothing, so the videos do
 * not share the line with the alley while it loads.
 * `update(nowMs)` takes the wall clock so every guest sees the same ad.
 * `dispose` releases the media and restores the mesh's material.
 */
export function createAdScreen({ screen, files, base = "/" }) {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS.width;
  canvas.height = CANVAS.height;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  // The screen carries glTF UVs, whose v runs down from the top of the picture.
  texture.flipY = false;
  const original = screen.material;
  const material = new THREE.MeshBasicMaterial({ map: texture });
  material.name = original.name;
  material.color.setScalar(AD_SCREEN_GLOW);
  screen.material = material;
  screen.castShadow = false;
  screen.receiveShadow = false;

  const stillMs = AD_SCREEN.seconds * 1000;
  const fadeMs = AD_SCREEN.fadeSeconds * 1000;
  const house = { kind: "house", durationMs: stillMs, draw: drawHouseCard };
  const ads = files.map((file) => ({
    file,
    kind: "video",
    element: document.createElement("video"),
    durationMs: null,
    draw: drawVideo,
  }));
  let slides = [house];
  let durationsMs = [stillMs];
  let dirty = true;
  let disposed = false;

  function refreshSlides() {
    if (ads.some((slide) => slide.durationMs === null)) return;
    slides = [...ads.filter((slide) => slide.durationMs > 0), house];
    durationsMs = slides.map((slide) => slide.durationMs);
    dirty = true;
  }

  let releaseMedia = [];
  const attach = (slide) => {
    const { element, file } = slide;

    function release() {
      element.removeEventListener("loadedmetadata", ready);
      element.removeEventListener("error", fail);
      if (!element.hasAttribute("src")) return;
      element.pause();
      element.removeAttribute("src");
      element.load();
    }

    function fail() {
      console.warn(`광고를 불러오지 못해 건너뜁니다: ${file}`);
      release();
      slide.durationMs = 0;
      refreshSlides();
    }

    function ready() {
      const durationMs = Math.round(element.duration * 1000);
      if (!Number.isFinite(durationMs) || durationMs <= 0 || !element.videoWidth) {
        fail();
        return;
      }
      slide.durationMs = durationMs;
      refreshSlides();
    }

    element.muted = true;
    element.playsInline = true;
    element.preload = "auto";
    element.addEventListener("loadedmetadata", ready, { once: true });
    element.addEventListener("error", fail);
    element.src = `${base}ads/${encodeURIComponent(file)}`;
    return release;
  };
  /** Starts reading the videos, once. */
  function wake() {
    if (disposed || releaseMedia.length || !ads.length) return;
    releaseMedia = ads.map(attach);
  }

  document.fonts?.ready.then(() => {
    if (!disposed) dirty = true;
  });

  let showing = null;
  let lastSlot = null;
  let activeVideo = null;
  let videoStartMs = null;

  function paint(current, previous, blend) {
    const hasCurrent = canDraw(current);
    if (blend < 1 || !hasCurrent) {
      const background = canDraw(previous) ? previous : house;
      background.draw(context, background.element);
      if (background === previous) context.globalAlpha = blend;
    }
    if (hasCurrent && context.globalAlpha > 0) current.draw(context, current.element);
    context.globalAlpha = 1;
    texture.needsUpdate = true;
  }

  return {
    wake,
    get state() {
      return {
        awake: releaseMedia.length > 0,
        ads: slides.length - 1,
        showing: lastSlot?.index ?? null,
        file: showing?.file ?? null,
        kind: showing?.kind ?? null,
        duration: showing ? showing.durationMs / 1000 : null,
        elapsed: lastSlot ? lastSlot.elapsedMs / 1000 : null,
        videoTime: activeVideo?.currentTime ?? null,
      };
    },
    update(nowMs) {
      if (disposed) return;
      const slot = adSlot(nowMs, durationsMs, fadeMs);
      const current = slides[slot.index];
      const video = current.kind === "video" ? current.element : null;
      if (video !== activeVideo) {
        activeVideo?.pause();
        activeVideo = video;
        videoStartMs = null;
      }
      if (video) {
        const startMs = nowMs - slot.elapsedMs;
        const entering = startMs !== videoStartMs;
        const elapsed = slot.elapsedMs / 1000;
        const tolerance = entering ? 0.04 : 1;
        if ((entering || !video.seeking) && Math.abs(video.currentTime - elapsed) > tolerance) {
          video.currentTime = elapsed;
        }
        if (entering) {
          videoStartMs = startMs;
          video.play().catch((error) => {
            if (!disposed && error.name !== "AbortError") {
              console.warn(`광고 동영상을 재생하지 못했습니다: ${current.file}`, error);
            }
          });
        }
      }

      const sameStill = !video && !dirty && current === showing && slot.blend === 1 && lastSlot?.blend === 1;
      showing = current;
      lastSlot = slot;
      if (sameStill) return;
      dirty = false;
      paint(current, slides[slot.previous], slot.blend);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseMedia.forEach((release) => release());
      activeVideo = null;
      screen.material = original;
      material.dispose();
      texture.dispose();
    },
  };
}
