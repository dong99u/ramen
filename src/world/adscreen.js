import * as THREE from "three";
import { TITLE_FONT } from "../menu/board.js";
import { adSlot } from "../present/ads.js";
import { AD_SCREEN_GLOW } from "../present/look.js";

/** Seconds each ad stays on the TV, and the cross-fade into the next one. */
export const AD_SCREEN = { seconds: 8, fadeSeconds: 0.6 };

const CANVAS = { width: 1024, height: 768 };

function loadAd(file, base) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      console.warn(`광고 이미지를 불러오지 못해 건너뜁니다: ${file}`);
      resolve(null);
    };
    image.src = `${base}ads/${encodeURIComponent(file)}`;
  });
}

function drawCover(context, image) {
  const scale = Math.max(CANVAS.width / image.width, CANVAS.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.drawImage(image, (CANVAS.width - width) / 2, (CANVAS.height - height) / 2, width, height);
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
  context.font = `800 150px ${TITLE_FONT}`;
  context.fillText("밤비 라멘", width / 2, height * 0.44);
  context.globalAlpha = 0.6;
  context.font = `600 52px ${TITLE_FONT}`;
  context.fillText("광고 문의 환영", width / 2, height * 0.68);
  context.globalAlpha = 1;
}

/**
 * Plays the ads on the picture of the cart TV, the `tv_screen` mesh of
 * yatai.glb. `files` are names under `<base>ads/`, played in the given order.
 * `update(nowMs)` takes the wall clock so every guest in a room sees the same
 * ad, and touches the texture only when the picture changes. `dispose` gives
 * the mesh back its own material.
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

  const loaded = [];
  let dirty = true;
  files.forEach(async (file, order) => {
    const image = await loadAd(file, base);
    if (!image) return;
    loaded.push({ order, image });
    loaded.sort((a, b) => a.order - b.order);
    dirty = true;
  });
  document.fonts?.ready.then(() => {
    dirty = true;
  });

  let showing = null;
  let painted = false;
  let lastBlend = 1;

  function paint(slot) {
    context.globalAlpha = 1;
    if (!slot) {
      drawHouseCard(context);
    } else {
      drawCover(context, loaded[slot.previous].image);
      context.globalAlpha = slot.blend;
      drawCover(context, loaded[slot.index].image);
      context.globalAlpha = 1;
    }
    texture.needsUpdate = true;
  }

  return {
    get state() {
      return { ads: loaded.length, showing };
    },
    update(nowMs) {
      const slot = adSlot(nowMs, loaded.length, AD_SCREEN.seconds, AD_SCREEN.fadeSeconds);
      const index = slot ? slot.index : null;
      const fading = slot !== null && (slot.blend < 1 || lastBlend < 1);
      if (painted && !dirty && index === showing && !fading) return;
      painted = true;
      dirty = false;
      showing = index;
      lastBlend = slot ? slot.blend : 1;
      paint(slot);
    },
    dispose() {
      screen.material = original;
      material.dispose();
      texture.dispose();
    },
  };
}
