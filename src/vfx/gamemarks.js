import * as THREE from "three";
import { GLOWS, SIDES } from "../play/session.js";

/**
 * The stroke of a mark, in metres: a chalk line `core` wide with a glow
 * `halo` wide to either side of it, lying `lift` over the ground (under
 * the rings of the guests, actors/guest.js `RING`). `fill` is how much of
 * a box's inside is tinted, against its line.
 */
const STROKE = { core: 0.085, halo: 0.2, lift: 0.022, fill: 0.09, segments: 72 };
/** Seconds a mark takes to come up, go and change its colour; one breath of a mark that pulses, and how far down it breathes. */
const EASE = { seconds: 0.35, breath: 1.9, low: 0.5 };
/** A flash: how long it lasts, and how much of white is in its first moment. */
const FLASH = { seconds: 0.55, white: 0.65 };
/** How the stroke is laid across its width: each [metres from the middle, alpha]. The line is solid and the glow falls off to nothing. */
const ACROSS = [
  [-(STROKE.core / 2 + STROKE.halo), 0],
  [-STROKE.core / 2, 0.32],
  [-STROKE.core / 2, 1],
  [STROKE.core / 2, 1],
  [STROKE.core / 2, 0.32],
  [STROKE.core / 2 + STROKE.halo, 0],
];

let grainPaint = null;
/** The grain of chalk: the stroke is not a clean line, it is dust on packed earth. */
function grain() {
  if (grainPaint) return grainPaint;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d");
  const image = context.createImageData(64, 64);
  for (let n = 0; n < image.data.length; n += 4) {
    const value = 150 + Math.floor(Math.random() * 105) - (Math.random() < 0.08 ? 90 : 0);
    image.data[n] = image.data[n + 1] = image.data[n + 2] = value;
    image.data[n + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  grainPaint = new THREE.CanvasTexture(canvas);
  grainPaint.wrapS = grainPaint.wrapT = THREE.RepeatWrapping;
  return grainPaint;
}

/** A shape being built: positions on the ground, alpha a vertex, and the chalk's grain by where it lies. */
function sheet() {
  const position = [];
  const colour = [];
  const uv = [];
  const index = [];
  const point = (x, z, alpha) => {
    position.push(x, 0, z);
    colour.push(1, 1, 1, alpha);
    uv.push(x * 1.9, z * 1.9);
    return position.length / 3 - 1;
  };
  return {
    point,
    quad: (a, b, c, d) => index.push(a, b, c, a, c, d),
    done() {
      const shape = new THREE.BufferGeometry();
      shape.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
      shape.setAttribute("color", new THREE.Float32BufferAttribute(colour, 4));
      shape.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      shape.setIndex(index);
      return shape;
    },
  };
}

/** The stroke between two rows of points laid across it (`ACROSS`). */
function span(to, from, till) {
  for (let n = 0; n + 1 < ACROSS.length; n += 1) to.quad(from[n], till[n], till[n + 1], from[n + 1]);
}

/** The shape of a mark (play/session.js `marksIn`), in the world's metres. */
const SHAPES = {
  ring({ at, radius }) {
    const to = sheet();
    const rows = [];
    for (let n = 0; n <= STROKE.segments; n += 1) {
      const turn = (n / STROKE.segments) * Math.PI * 2;
      rows.push(ACROSS.map(([off, alpha]) => to.point(at.x + Math.sin(turn) * (radius + off), at.z + Math.cos(turn) * (radius + off), alpha)));
    }
    for (let n = 0; n < STROKE.segments; n += 1) span(to, rows[n], rows[n + 1]);
    return to.done();
  },
  box({ box }) {
    const to = sheet();
    // Each corner is laid across its diagonal, so the line and its glow turn the corner whole.
    const corners = [[box.minX, box.minZ, -1, -1], [box.maxX, box.minZ, 1, -1], [box.maxX, box.maxZ, 1, 1], [box.minX, box.maxZ, -1, 1]];
    const rows = corners.map(([x, z, outX, outZ]) => ACROSS.map(([off, alpha]) => to.point(x + outX * off, z + outZ * off, alpha)));
    rows.forEach((row, n) => span(to, row, rows[(n + 1) % 4]));
    to.quad(...corners.map(([x, z]) => to.point(x, z, STROKE.fill)));
    return to.done();
  },
  line({ from, to: end }) {
    const to = sheet();
    const length = Math.hypot(end.x - from.x, end.z - from.z);
    const side = { x: -(end.z - from.z) / length, z: (end.x - from.x) / length };
    span(to, ...[from, end].map(({ x, z }) => ACROSS.map(([off, alpha]) => to.point(x + side.x * off, z + side.z * off, alpha))));
    return to.done();
  },
};

/** What of a mark its shape is made from: a mark whose place changes is drawn anew. */
const keyOf = (mark) => JSON.stringify([mark.shape, mark.at, mark.radius, mark.box, mark.from, mark.to]);
/** Where a mark is, for whether this page has that ground: any one place of it. */
const placeOf = (mark) => mark.at ?? mark.from ?? { x: mark.box.minX, z: mark.box.minZ };

/**
 * 놀이터 놀이: the ground says a game is on. The game's chalk (its circle,
 * its box, its line) is lit over the ground in the colour of the side it
 * belongs to right now (play/session.js `marksIn`, `SIDES`), for every
 * guest who can see it, whether they play or pass by. Each mark is one
 * unlit mesh a hand's width over the earth: a grainy chalk stroke with a
 * glow to either side, read at night and through rain, hidden by whatever
 * stands in front of it. A mark keeps its mesh from phase to phase and from
 * game to game, so a game costs as many draw calls as it has marks.
 *
 *   shown(x, z)  whether this page has the ground there (a district it has read)
 *   still        the guest asked for less motion: a mark is there or not, in its colour, and does not breathe
 */
export function createGameMarks({ scene, shown = () => true, still = false }) {
  /** The marks by id: { mesh, key, colour, level, flash, flashTo }. */
  const drawn = new Map();
  const goal = new THREE.Color();
  const white = new THREE.Color("#ffffff");

  function make(mark) {
    const paint = new THREE.MeshBasicMaterial({ vertexColors: true, alphaMap: grain(), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false });
    const mesh = new THREE.Mesh(SHAPES[mark.shape](mark), paint);
    mesh.position.y = STROKE.lift;
    mesh.renderOrder = 1;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, key: keyOf(mark), colour: new THREE.Color(SIDES[mark.side].colour), level: 0, flash: 0, flashTo: new THREE.Color() };
  }

  function drop(id) {
    const one = drawn.get(id);
    one.mesh.removeFromParent();
    one.mesh.geometry.dispose();
    one.mesh.material.dispose();
    drawn.delete(id);
  }

  return {
    /** Once a frame: `marks` is what the ground says now (play/playground.js `marksOf`), `seconds` the page's clock. */
    update(marks, dt, seconds) {
      const wanted = new Map(marks.filter((mark) => shown(placeOf(mark).x, placeOf(mark).z)).map((mark) => [mark.id, mark]));
      for (const [id, mark] of wanted) {
        if (drawn.has(id) && drawn.get(id).key !== keyOf(mark)) drop(id);
        if (!drawn.has(id)) drawn.set(id, make(mark));
      }
      const ease = still ? 1 : Math.min(1, dt / EASE.seconds);
      for (const [id, one] of drawn) {
        const mark = wanted.get(id) ?? null;
        const breath = mark?.pulse && !still ? EASE.low + (1 - EASE.low) * (0.5 + 0.5 * Math.sin((seconds / EASE.breath) * Math.PI * 2)) : 1;
        one.level += ((mark ? GLOWS[mark.glow] : 0) - one.level) * ease;
        if (mark) one.colour.lerp(goal.set(SIDES[mark.side].colour), ease);
        one.flash = Math.max(0, one.flash - dt / FLASH.seconds);
        if (!mark && one.level < 0.01) {
          drop(id);
          continue;
        }
        // A flash is the colour it was struck in, white at its first moment for a guest who has not asked for less.
        const paint = one.mesh.material;
        paint.color.copy(one.colour);
        if (one.flash > 0) paint.color.lerp(one.flashTo, Math.min(1, one.flash * 1.6)).lerp(white, still ? 0 : FLASH.white * one.flash * one.flash);
        paint.opacity = Math.min(1, one.level * breath + one.flash * (1 - one.level * breath));
        one.mesh.visible = paint.opacity > 0.01;
      }
    },
    /** The mark `id` flashes in the colour of `side` (an effect of a stage, play/session.js `EFFECTS`). */
    flash(id, side) {
      const one = drawn.get(id);
      if (!one) return;
      one.flash = 1;
      one.flashTo.set(SIDES[side].colour);
    },
    /** What lies on the ground now, for the browser test: each mark's id, its colour as it is drawn and how much of it is there. */
    describe() {
      return [...drawn].map(([id, one]) => ({ id, colour: `#${one.mesh.material.color.getHexString()}`, level: Math.round(one.mesh.material.opacity * 100) / 100, flash: one.flash > 0 }));
    },
    dispose() {
      for (const id of [...drawn.keys()]) drop(id);
    },
  };
}
