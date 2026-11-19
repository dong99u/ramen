import * as THREE from "three";

const FONT =
  '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

function roundRect(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function wrap(context, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? line + " " + word : word;
    if (line && context.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function drawTag(text, dot, scale) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const size = 15 * scale;
  context.font = `600 ${size}px ${FONT}`;
  const textWidth = Math.ceil(context.measureText(text).width);
  const pad = 9 * scale;
  const dotSize = dot ? 8 * scale : 0;
  const gap = dot ? 6 * scale : 0;
  canvas.width = textWidth + pad * 2 + dotSize + gap;
  canvas.height = Math.ceil(size * 1.75);
  context.font = `600 ${size}px ${FONT}`;
  roundRect(context, 0, 0, canvas.width, canvas.height, canvas.height / 2);
  context.fillStyle = "rgba(14,16,24,0.62)";
  context.fill();
  if (dot) {
    context.beginPath();
    context.arc(pad + dotSize / 2, canvas.height / 2, dotSize / 2, 0, Math.PI * 2);
    context.fillStyle = dot;
    context.fill();
  }
  context.fillStyle = "#f6efe3";
  context.textBaseline = "middle";
  context.fillText(text, pad + dotSize + gap, canvas.height / 2 + scale);
  return { canvas, cssHeight: canvas.height / scale, cssWidth: canvas.width / scale };
}

function drawBubble(text, tone, scale) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const size = (tone === "owner" ? 17 : 16) * scale;
  const font = `600 ${size}px ${FONT}`;
  context.font = font;
  const lines = wrap(context, text, 190 * scale);
  const width = Math.max(...lines.map((line) => context.measureText(line).width));
  const padX = 14 * scale;
  const padY = 10 * scale;
  const lineHeight = size * 1.36;
  const tail = 9 * scale;
  canvas.width = Math.ceil(width + padX * 2) + 4 * scale;
  canvas.height = Math.ceil(lines.length * lineHeight + padY * 2 + tail) + 4 * scale;
  context.font = font;
  const w = canvas.width - 4 * scale;
  const h = canvas.height - tail - 4 * scale;
  context.translate(2 * scale, 2 * scale);
  roundRect(context, 0, 0, w, h, 14 * scale);
  context.moveTo(w / 2 - tail, h - 1);
  context.lineTo(w / 2, h + tail);
  context.lineTo(w / 2 + tail, h - 1);
  context.fillStyle = tone === "owner" ? "#fff3dc" : "#fbf7ee";
  context.strokeStyle = tone === "owner" ? "rgba(150,70,30,0.55)" : "rgba(40,44,60,0.4)";
  context.lineWidth = 1.5 * scale;
  context.fill();
  context.stroke();
  roundRect(context, 0, 0, w, h, 14 * scale);
  context.fill();
  context.fillStyle = tone === "owner" ? "#4a2412" : "#23262f";
  context.textBaseline = "middle";
  lines.forEach((line, i) => {
    const lw = context.measureText(line).width;
    context.fillText(line, (w - lw) / 2, padY + lineHeight * (i + 0.5) + scale);
  });
  return { canvas, cssHeight: canvas.height / scale, cssWidth: canvas.width / scale };
}

/**
 * Name tags and speech bubbles drawn as sprites in the overlay scene, placed at
 * a socket's world position each frame and sized in CSS pixels.
 */
export function createLabels({ overlay, camera, engine }) {
  const items = new Set();
  const world = new THREE.Vector3();
  const view = new THREE.Vector3();

  function make(drawn, anchor, options) {
    const texture = new THREE.CanvasTexture(drawn.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
      toneMapped: false,
      fog: false,
      opacity: 0,
    });
    const sprite = new THREE.Sprite(material);
    sprite.center.set(0.5, 0);
    sprite.renderOrder = options.order ?? 1;
    overlay.add(sprite);
    const item = {
      sprite,
      anchor,
      drawn,
      visible: true,
      opacity: 0,
      life: options.life ?? Infinity,
      age: 0,
      lift: options.lift ?? 0,
      near: options.near ?? 1,
      far: options.far ?? 16,
      minScale: options.minScale ?? 0.6,
      clamp: options.clamp ?? null,
      dispose() {
        overlay.remove(sprite);
        texture.dispose();
        material.dispose();
        items.delete(item);
      },
    };
    items.add(item);
    return item;
  }

  const bubbles = new Map();

  return {
    nameTag(anchor, text, dot) {
      const item = make(drawTag(text, dot, engine.settings.labelScale), anchor, {
        near: 0.9,
        far: 15,
        minScale: 0.62,
      });
      return {
        setVisible(value) {
          item.visible = value;
        },
        dispose: item.dispose,
      };
    },
    bubble(anchor, text, { seconds = 3.6, tone = "guest", key = anchor } = {}) {
      bubbles.get(key)?.dispose();
      const item = make(drawBubble(text, tone, engine.settings.labelScale), anchor, {
        life: seconds,
        lift: 30,
        order: 2,
        near: 0.4,
        far: 22,
        minScale: 0.72,
        clamp: { top: 112 },
      });
      bubbles.set(key, item);
      const dispose = item.dispose;
      item.dispose = () => {
        dispose();
        if (bubbles.get(key) === item) bubbles.delete(key);
      };
      return item;
    },
    get bubbleCount() {
      return bubbles.size;
    },
    update(dt) {
      const { height } = engine.size;
      const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height;
      for (const item of items) {
        item.age += dt;
        if (item.age > item.life) {
          item.dispose();
          continue;
        }
        item.anchor.getWorldPosition(world);
        view.copy(world).applyMatrix4(camera.matrixWorldInverse);
        const distance = -view.z;
        const inRange = distance > item.near && distance < item.far;
        const ending = item.life - item.age < 0.3;
        const target = item.visible && inRange && !ending ? 1 : 0;
        item.opacity += (target - item.opacity) * Math.min(1, dt * 10);
        item.sprite.material.opacity = item.opacity;
        item.sprite.visible = item.opacity > 0.01;
        if (!item.sprite.visible) continue;
        const shrink = THREE.MathUtils.clamp(3.2 / Math.max(distance, 0.1), item.minScale, 1);
        const pop = item.life === Infinity ? 1 : Math.min(1, 0.8 + item.age * 2);
        const k = pixel * shrink * pop;
        item.sprite.scale.set(item.drawn.cssWidth * k, item.drawn.cssHeight * k, 1);
        item.sprite.position.copy(world);
        let lift = item.lift;
        let slide = 0;
        if (item.clamp) {
          const { width } = engine.size;
          view.copy(world).project(camera);
          const w = item.drawn.cssWidth * shrink * pop;
          const h = item.drawn.cssHeight * shrink * pop;
          const x = ((view.x + 1) / 2) * width;
          const y = ((1 - view.y) / 2) * height;
          const top = y - lift - h;
          if (top < item.clamp.top) lift -= item.clamp.top - top;
          slide = Math.max(8 - (x - w / 2), 0) + Math.min(width - 8 - (x + w / 2), 0);
          item.sprite.center.x = 0.5 - slide / w;
          item.sprite.center.y = -lift / h;
        } else item.sprite.center.y = -lift / (item.drawn.cssHeight * shrink * pop);
      }
    },
    dispose() {
      for (const item of [...items]) item.dispose();
    },
  };
}
