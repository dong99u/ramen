import * as THREE from "three";
import { SIDES } from "../play/session.js";
import { BUBBLE, bubbleLines, wrapText } from "../present/speech.js";
import { TAG_GAP, layTags } from "../present/tags.js";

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

/** 놀이터 놀이: how much larger than a passer-by's the tag of a guest in a game is drawn, and how far off it is still read (metres). */
const PLAYER_TAG = { grow: 1.3, far: 36 };
/** How far off any other tag is read, in metres. */
const TAG_FAR = 15;

/**
 * `badge` is a short word in a lit plate at the head of the tag: a guest's
 * number in the line. `aff` is the guest's 소속 ("서울 3반") in a quiet plate
 * after the name, and `mark` a short word in an outlined plate after that:
 * 단골 for a guest the server seats itself. `side` (a row of play/session.js
 * `SIDES`) is the side of a guest in a game: the plate takes its colour and
 * the whole tag is drawn larger; `dim` fades the plate, for a guest whose
 * game is over and who did not win it. `seal` puts a small red seal (印)
 * after the name: the guest's 고슈인초 is full. `pixel` is how many canvas pixels a CSS pixel is.
 */
function drawTag(text, dot, pixel, badge = null, aff = null, mark = null, side = null, dim = false, seal = false) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const plateOf = side ? SIDES[side] : null;
  const scale = pixel * (plateOf ? PLAYER_TAG.grow : 1);
  const size = 15 * scale;
  const font = `600 ${size}px ${FONT}`;
  const badgeFont = `700 ${13 * scale}px ${FONT}`;
  context.font = font;
  const textWidth = Math.ceil(context.measureText(text).width);
  const pad = 9 * scale;
  const dotSize = dot ? 8 * scale : 0;
  const gap = dot ? 6 * scale : 0;
  canvas.height = Math.ceil(size * 1.75);
  const plateHeight = canvas.height - 8 * scale;
  context.font = badgeFont;
  const plate = badge
    ? Math.max(plateHeight, Math.ceil(context.measureText(badge).width) + 12 * scale)
    : 0;
  const lead = badge ? 4 * scale + plate + 6 * scale : pad;
  const markWidth = mark ? Math.ceil(context.measureText(mark).width) + 12 * scale : 0;
  const affFont = `600 ${11.5 * scale}px ${FONT}`;
  context.font = affFont;
  const affWidth = aff ? Math.ceil(context.measureText(aff).width) + 12 * scale : 0;
  const affGap = aff ? 6 * scale : 0;
  const markGap = mark ? 6 * scale : 0;
  const tail = aff || mark ? 4 * scale : pad;
  const sealSize = seal ? plateHeight - 2 * scale : 0;
  const sealGap = seal ? 5 * scale : 0;
  canvas.width = lead + dotSize + gap + textWidth + sealGap + sealSize + affGap + affWidth + markGap + markWidth + tail;
  roundRect(context, 0, 0, canvas.width, canvas.height, canvas.height / 2);
  context.fillStyle = "rgba(14,16,24,0.62)";
  context.fill();
  context.textBaseline = "middle";
  if (badge) {
    roundRect(context, 4 * scale, 4 * scale, plate, plateHeight, plateHeight / 2);
    context.fillStyle = plateOf?.colour ?? "#ffb267";
    context.globalAlpha = dim ? 0.5 : 1;
    context.fill();
    context.globalAlpha = 1;
    context.font = badgeFont;
    context.fillStyle = plateOf?.ink ?? "#2a1206";
    context.textAlign = "center";
    context.fillText(badge, 4 * scale + plate / 2, canvas.height / 2 + scale);
    context.textAlign = "left";
  }
  if (dot) {
    context.beginPath();
    context.arc(lead + dotSize / 2, canvas.height / 2, dotSize / 2, 0, Math.PI * 2);
    context.fillStyle = dot;
    context.fill();
  }
  context.font = font;
  context.fillStyle = "#f6efe3";
  context.fillText(text, lead + dotSize + gap, canvas.height / 2 + scale);
  if (seal) {
    // 고슈인: a square of red ink with 印 cut out of it, set a little askew as a hand would press it.
    const left = lead + dotSize + gap + textWidth + sealGap;
    const top = (canvas.height - sealSize) / 2;
    context.save();
    context.translate(left + sealSize / 2, top + sealSize / 2);
    context.rotate(-0.09);
    roundRect(context, -sealSize / 2, -sealSize / 2, sealSize, sealSize, 3 * scale);
    context.fillStyle = "#d2392b";
    context.fill();
    context.font = `800 ${sealSize * 0.74}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif KR", "AppleMyungjo", serif`;
    context.fillStyle = "#fff4e6";
    context.textAlign = "center";
    context.fillText("印", 0, scale * 0.6);
    context.restore();
    context.textAlign = "left";
    context.font = font;
  }
  if (aff) {
    const left = lead + dotSize + gap + textWidth + sealGap + sealSize + affGap;
    roundRect(context, left, 4 * scale, affWidth, plateHeight, plateHeight / 2);
    context.fillStyle = "rgba(255, 226, 190, 0.16)";
    context.fill();
    context.font = affFont;
    context.fillStyle = "#ffd9ad";
    context.textAlign = "center";
    context.fillText(aff, left + affWidth / 2, canvas.height / 2 + scale);
    context.textAlign = "left";
  }
  if (mark) {
    const x = lead + dotSize + gap + textWidth + sealGap + sealSize + affGap + affWidth + markGap;
    roundRect(context, x, 4 * scale + scale / 2, markWidth, plateHeight - scale, (plateHeight - scale) / 2);
    context.strokeStyle = "#e3c98f";
    context.lineWidth = scale;
    context.stroke();
    context.font = badgeFont;
    context.fillStyle = "#e3c98f";
    context.textAlign = "center";
    context.fillText(mark, x + markWidth / 2, canvas.height / 2 + scale);
    context.textAlign = "left";
  }
  return { canvas, cssHeight: canvas.height / pixel, cssWidth: canvas.width / pixel };
}

const BUBBLE_PAD_X = 14;
/** How each tone of bubble is drawn: letter size and weight in CSS pixels, paper, outline and ink. */
const TONES = {
  guest: { size: 16, weight: 600, paper: "#fbf7ee", line: "rgba(40,44,60,0.4)", ink: "#23262f", stroke: 1.5 },
  owner: { size: 17, weight: 600, paper: "#fff3dc", line: "rgba(150,70,30,0.55)", ink: "#4a2412", stroke: 1.5 },
  // A shout: heavy red letters in a bubble whose edge is all points, `spike` pixels long.
  shout: { size: 20, weight: 800, paper: "#fff1c9", line: "#c9301c", ink: "#a8200d", stroke: 2.5, spike: 8 },
  // 놀이터 놀이: the "!" over a guest the game has just called out, in the colour of a guest who is found (play/session.js `SIDES.alert`).
  bang: { size: 38, weight: 900, paper: "#ffd84d", line: "#2b2100", ink: "#2b2100", stroke: 3, spike: 9 },
};

/** A box whose edge runs in and out in points, `spike` deep, about `step` apart: the outline of a shout. */
function spikedRect(context, w, h, spike, step) {
  const across = Math.max(3, Math.round(w / step));
  const down = Math.max(2, Math.round(h / step));
  const points = [];
  const side = (count, at) => {
    for (let i = 0; i < count; i++) {
      points.push(at(i / count, 0));
      points.push(at((i + 0.5) / count, spike));
    }
  };
  side(across, (k, out) => [w * k, -out]);
  side(down, (k, out) => [w + out, h * k]);
  side(across, (k, out) => [w * (1 - k), h + out]);
  side(down, (k, out) => [-out, h * (1 - k)]);
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.closePath();
}

/** `most` is the widest the text may run, in CSS pixels; only a guest's bubble grows toward it. */
function drawBubble(text, tone, scale, most, tailed = true) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const look = TONES[tone] ?? TONES.guest;
  const size = look.size * scale;
  const font = `${look.weight} ${size}px ${FONT}`;
  context.font = font;
  const measure = (part) => context.measureText(part).width / scale;
  const lines =
    tone === "owner" ? wrapText(text, BUBBLE.column, measure) : bubbleLines(text, measure, most);
  const width = Math.max(...lines.map((line) => context.measureText(line).width));
  const padX = BUBBLE_PAD_X * scale;
  const padY = 10 * scale;
  const lineHeight = size * 1.36;
  const tail = 9 * scale;
  const spike = (look.spike ?? 0) * scale;
  const edge = 2 * scale + spike;
  canvas.width = Math.ceil(width + padX * 2) + 2 * edge;
  canvas.height = Math.ceil(lines.length * lineHeight + padY * 2 + tail) + 2 * edge;
  context.font = font;
  const w = canvas.width - 2 * edge;
  const h = canvas.height - tail - 2 * edge;
  context.translate(edge, edge);
  const outline = () => (spike ? spikedRect(context, w, h, spike, 22 * scale) : roundRect(context, 0, 0, w, h, 14 * scale));
  outline();
  if (tailed && !spike) {
    context.moveTo(w / 2 - tail, h - 1);
    context.lineTo(w / 2, h + tail);
    context.lineTo(w / 2 + tail, h - 1);
  }
  context.fillStyle = look.paper;
  context.strokeStyle = look.line;
  context.lineJoin = "round";
  context.lineWidth = look.stroke * scale;
  context.fill();
  context.stroke();
  outline();
  context.fill();
  context.fillStyle = look.ink;
  context.textBaseline = "middle";
  lines.forEach((line, i) => {
    const lw = context.measureText(line).width;
    context.fillText(line, (w - lw) / 2, padY + lineHeight * (i + 0.5) + scale);
  });
  return { canvas, cssHeight: canvas.height / scale, cssWidth: canvas.width / scale };
}

function spriteTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

const EDGE = 8;
/** Metres from the head-top socket down to just under the chin. */
const CHIN = 0.44;

/**
 * Name tags and speech bubbles drawn as sprites in the overlay scene, placed at
 * a socket's world position each frame and sized in CSS pixels.
 *
 * A bubble stays inside the frame: when the speaker is out of view it slides to
 * the nearest edge and loses its tail, so it reads as a caption, and when the
 * speaker's head is at the top of the frame it sits under the chin instead of
 * over the face. A bubble made with `aside: false` is not shown at all while
 * its speaker is out of view; a guest's words are in the HUD's log then. A name tag
 * stays inside too while its guest is in view, fades when the guest is not,
 * and gives way to bubbles and to nearer tags by the rule of present/tags.js.
 */
export function createLabels({ overlay, camera, engine }) {
  const items = new Set();
  const world = new THREE.Vector3();
  const view = new THREE.Vector3();
  const shown = [];
  const shownBubbles = [];

  function make(drawn, anchor, options) {
    const texture = spriteTexture(drawn.canvas);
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
      texture,
      caption: null,
      drawCaption: options.drawCaption ?? null,
      tag: Boolean(options.tag),
      aside: options.aside ?? true,
      visible: true,
      opacity: 0,
      want: 0,
      raise: 0,
      rect: { left: 0, right: 0, top: 0, bottom: 0 },
      life: options.life ?? Infinity,
      age: 0,
      lift: options.lift ?? 0,
      near: options.near ?? 1,
      far: options.far ?? 16,
      minScale: options.minScale ?? 0.6,
      top: options.top ?? 0,
      dispose() {
        overlay.remove(sprite);
        item.texture.dispose();
        item.caption?.dispose();
        material.dispose();
        items.delete(item);
      },
    };
    items.add(item);
    return item;
  }

  const bubbles = new Map();

  return {
    nameTag(anchor, text, dot, aff = null, mark = null) {
      const item = make(drawTag(text, dot, engine.settings.labelScale, null, aff, mark), anchor, {
        tag: true,
        near: 0.9,
        far: TAG_FAR,
        minScale: 0.85,
        top: 64,
      });
      let badge = null;
      let side = null;
      let faded = false;
      let seal = false;
      const redraw = () => {
        item.drawn = drawTag(text, dot, engine.settings.labelScale, badge, aff, mark, side, faded, seal);
        item.texture.dispose();
        item.texture = spriteTexture(item.drawn.canvas);
        item.sprite.material.map = item.texture;
      };
      return {
        setVisible(value) {
          item.visible = value;
        },
        /**
         * Puts a short word at the head of the tag, or takes it off with null. With `of`, the side of a guest in a
         * game, the plate is that side's colour and the tag is drawn larger and read from across the field; `dim`
         * fades that plate.
         */
        setBadge(value, of = null, dim = false) {
          if (value === badge && of === side && dim === faded) return;
          badge = value;
          side = of;
          faded = dim;
          item.far = side ? PLAYER_TAG.far : TAG_FAR;
          redraw();
        },
        /** 고슈인: puts the red seal of a full 고슈인초 after the name, or takes it off. */
        setSeal(value) {
          if (Boolean(value) === seal) return;
          seal = Boolean(value);
          redraw();
        },
        get seal() {
          return seal;
        },
        get badge() {
          return badge;
        },
        get side() {
          return side;
        },
        /**
         * The tag as it is drawn now, in CSS pixels of the canvas:
         * { left, right, top, bottom }, or null while it is not shown.
         */
        get box() {
          if (item.opacity < 0.5) return null;
          const { left, right, top, bottom } = item.rect;
          return { left, right, top: top - item.raise, bottom: bottom - item.raise };
        },
        dispose: () => item.dispose(),
      };
    },
    /** A quiet line over a thing in the world. It starts hidden; `setVisible` fades it in and out. */
    caption(anchor, text) {
      const item = make(drawTag(text, null, engine.settings.labelScale), anchor, {
        tag: true,
        near: 0.35,
        far: 9,
        minScale: 0.85,
        top: 64,
      });
      item.visible = false;
      return {
        setVisible(value) {
          item.visible = value;
        },
        dispose: item.dispose,
      };
    },
    bubble(anchor, text, { seconds = 3.6, tone = "guest", key = anchor, aside = true } = {}) {
      bubbles.get(key)?.dispose();
      const scale = engine.settings.labelScale;
      const most = Math.min(BUBBLE.most, engine.size.width - 2 * (EDGE + BUBBLE_PAD_X + 2));
      const item = make(drawBubble(text, tone, scale, most), anchor, {
        drawCaption: () => drawBubble(text, tone, scale, most, false),
        life: seconds,
        aside,
        lift: 30,
        order: 2,
        near: 0.4,
        far: 22,
        minScale: 0.72,
        top: 112,
      });
      bubbles.set(key, item);
      const dispose = item.dispose;
      item.dispose = () => {
        dispose();
        if (bubbles.get(key) === item) bubbles.delete(key);
      };
      return item;
    },
    /** Takes down the bubble at `key` now, if one is up. */
    hush(key) {
      bubbles.get(key)?.dispose();
    },
    /** Takes down every bubble: the guest has left for another cart, and nobody here said them. */
    hushAll() {
      for (const item of [...bubbles.values()]) item.dispose();
    },
    get bubbleCount() {
      return bubbles.size;
    },
    update(dt) {
      const { width, height } = engine.size;
      const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height;
      shown.length = 0;
      for (const item of items) {
        item.age += dt;
        if (item.age > item.life) {
          item.dispose();
          continue;
        }
        item.anchor.getWorldPosition(world);
        item.sprite.position.copy(world);
        view.copy(world).applyMatrix4(camera.matrixWorldInverse);
        const distance = -view.z;
        const shrink = THREE.MathUtils.clamp(3.2 / Math.max(distance, 0.1), item.minScale, 1);
        const pop = item.life === Infinity ? 1 : Math.min(1, 0.8 + item.age * 2);
        const w = item.drawn.cssWidth * shrink * pop;
        const h = item.drawn.cssHeight * shrink * pop;
        view.copy(world).project(camera);
        const x = ((view.x + 1) / 2) * width;
        const y = ((1 - view.y) / 2) * height;
        const chin = CHIN / Math.max(distance * pixel, 1e-6);
        const outside = x < 0 || x > width || y > height || y < (item.tag ? -h * 4 : -chin);
        let lift = item.lift;
        let plain = outside;
        const push = item.top - (y - lift - h);
        if (push > h / 2 && !item.tag && !outside) {
          lift = -chin - h;
          plain = true;
        } else if (push > 0) lift -= push;
        if (y - lift > height - EDGE) lift += y - lift - (height - EDGE);
        const slide = Math.max(EDGE - (x - w / 2), 0) + Math.min(width - EDGE - (x + w / 2), 0);
        item.distance = distance;
        item.scale = pixel * shrink * pop;
        item.w = w;
        item.h = h;
        item.lifted = lift;
        item.slide = slide;
        item.rect.left = x + slide - w / 2;
        item.rect.right = x + slide + w / 2;
        item.rect.bottom = y - lift;
        item.rect.top = y - lift - h;
        item.step = 0;
        const inRange = distance > item.near && distance < item.far;
        const ending = item.life - item.age < 0.3;
        const hidden = outside && (item.tag || !item.aside);
        item.want = item.visible && inRange && !ending && !hidden ? 1 : 0;
        if (item.drawCaption && plain !== (item.sprite.material.map === item.caption)) {
          item.caption ??= spriteTexture(item.drawCaption().canvas);
          item.sprite.material.map = plain ? item.caption : item.texture;
        }
        if (item.want) shown.push(item);
      }

      shown.sort((a, b) => a.distance - b.distance);
      shownBubbles.length = 0;
      let tags = 0;
      for (const item of shown) {
        if (item.tag) shown[tags++] = item;
        else shownBubbles.push(item.rect);
      }
      shown.length = tags;
      const laid = layTags(
        shown.map((tag) => tag.rect),
        shownBubbles,
        TAG_GAP,
      );
      for (let i = 0; i < shown.length; i++) {
        if (!laid[i].show) shown[i].want = 0;
        shown[i].step = laid[i].rise;
      }

      for (const item of items) {
        item.opacity += (item.want - item.opacity) * Math.min(1, dt * 10);
        item.sprite.material.opacity = item.opacity;
        item.sprite.visible = item.opacity > 0.01;
        if (!item.sprite.visible) continue;
        item.raise += (item.step - item.raise) * Math.min(1, dt * 10);
        item.sprite.scale.set(item.drawn.cssWidth * item.scale, item.drawn.cssHeight * item.scale, 1);
        item.sprite.center.x = 0.5 - item.slide / item.w;
        item.sprite.center.y = -(item.lifted + item.raise) / item.h;
      }
    },
    dispose() {
      for (const item of [...items]) item.dispose();
    },
  };
}
