// 후기 판과 에마 걸이 in the scene: the newest notes drawn onto the cork of the
// review board as post-its and onto the empty hooks of the ema rack as small
// plaques. Each is one mesh with one canvas texture, so the boards cost two
// draw calls however many notes there are.
import * as THREE from "three";
import contract from "../../shared/contract.json" with { type: "json" };

const F = contract.world.festival;
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

/** The paper of a note, by its `tint` (shared/festival.js NOTE.tints). */
export const TINTS = Object.freeze(["#fff07a", "#ffb5c8", "#a6e4ff", "#bdf2a2", "#ffcd8a", "#dac6ff"]);

/** Post-its on the cork: columns and rows, the newest top left. */
const CORK = { cols: 3, rows: 4, width: 512 };
/** Plaques on the rack: cells of the texture they are drawn in. */
const ATLAS = { cols: 4, rows: 3, cell: [256, 171] };

const hashOf = (text) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** -1..1 from a note's id, the same on every page. */
const wobble = (id, salt) => ((hashOf(id + salt) % 2001) / 1000) - 1;

/**
 * Lines of `text` that fit `width` pixels in the context's font, at most
 * `most`; the last ends in "…" when the text runs on. Korean breaks anywhere,
 * a space is preferred.
 */
export function wrapLines(text, width, most, measure) {
  const lines = [];
  let rest = [...text];
  while (rest.length && lines.length < most) {
    let n = 1;
    while (n < rest.length && measure(rest.slice(0, n + 1).join("")) <= width) n += 1;
    if (n < rest.length) {
      const space = rest.slice(0, n).lastIndexOf(" ");
      if (space > n / 2) n = space + 1;
    }
    lines.push(rest.slice(0, n).join("").trim());
    rest = rest.slice(n);
    while (rest[0] === " ") rest.shift();
  }
  if (rest.length && lines.length) {
    let last = lines.at(-1);
    while (last.length && measure(last + "…") > width) last = last.slice(0, -1);
    lines[lines.length - 1] = last + "…";
  }
  return lines;
}

function roundRect(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function texture(canvas) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** Paper that shows a little in the dark: lit by the lamps and glowing faintly of itself. */
const paper = (map) =>
  new THREE.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: 0.32,
    roughness: 0.85,
    metalness: 0,
    alphaTest: 0.5,
  });

function drawPostIt(context, note, x, y, size) {
  context.save();
  context.translate(x + size / 2, y + size / 2);
  context.rotate(wobble(note.id, "r") * 0.07);
  context.fillStyle = "rgba(40, 24, 10, 0.35)";
  context.fillRect(-size / 2 + 3, -size / 2 + 5, size, size);
  context.fillStyle = TINTS[note.tint] ?? TINTS[0];
  context.fillRect(-size / 2, -size / 2, size, size);
  context.fillStyle = "rgba(0, 0, 0, 0.07)";
  context.fillRect(-size / 2, -size / 2, size, size * 0.16);
  context.fillStyle = "#2b2118";
  context.font = `700 22px ${FONT}`;
  context.textBaseline = "top";
  const lines = wrapLines(note.text, size - 18, 4, (part) => context.measureText(part).width);
  lines.forEach((line, i) => context.fillText(line, -size / 2 + 9, -size / 2 + 28 + i * 25));
  context.font = `600 14px ${FONT}`;
  context.fillStyle = "rgba(43, 33, 24, 0.7)";
  const by = note.tag ? `${note.name} · ${note.tag}` : note.name;
  context.fillText(wrapLines(by, size - (note.bowls ? 62 : 18), 1, (part) => context.measureText(part).width)[0] ?? "", -size / 2 + 9, size / 2 - 22);
  if (note.bowls) {
    context.translate(size / 2 - 28, size / 2 - 26);
    context.rotate(-0.25);
    context.strokeStyle = "#c4321e";
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(0, 0, 21, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = "#c4321e";
    context.font = `800 14px ${FONT}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(`${note.bowls}그릇`, 0, 1);
  }
  context.restore();
}

function drawPlaque(context, note, x, y, w, h) {
  context.save();
  context.translate(x, y);
  const cut = h * 0.24;
  const shape = () => {
    context.beginPath();
    context.moveTo(6, cut + 6);
    context.lineTo(w / 2, 6);
    context.lineTo(w - 6, cut + 6);
    context.lineTo(w - 6, h - 6);
    context.lineTo(6, h - 6);
    context.closePath();
  };
  shape();
  const wood = context.createLinearGradient(0, 0, 0, h);
  wood.addColorStop(0, "#f2d3a2");
  wood.addColorStop(1, "#d9ae73");
  context.fillStyle = wood;
  context.fill();
  context.lineWidth = 5;
  context.strokeStyle = "#8a5a2b";
  context.stroke();
  context.fillStyle = "#b8231a";
  context.beginPath();
  context.arc(w / 2, cut + 2, 5, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#3a2312";
  context.font = `700 25px ${FONT}`;
  context.textAlign = "center";
  context.textBaseline = "top";
  const lines = wrapLines(note.text, w - 30, 3, (part) => context.measureText(part).width);
  lines.forEach((line, i) => context.fillText(line, w / 2, cut + 16 + i * 29));
  context.restore();
}

/**
 * The two boards. `setNotes(review, ema)` takes each board's notes newest
 * first, as the festival store keeps them, and redraws what changed.
 */
export function createBoards({ scene }) {
  const group = new THREE.Group();
  group.name = "festival_boards";
  scene.add(group);

  const rect = F.reviewBoard.rect;
  const cork = document.createElement("canvas");
  cork.width = CORK.width;
  cork.height = Math.round((CORK.width * rect.height) / rect.width);
  const corkMap = texture(cork);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(rect.width, rect.height), paper(corkMap));
  board.name = "review_postits";
  board.position.fromArray(rect.centre).addScaledVector(new THREE.Vector3().fromArray(rect.normal), 0.004);
  board.lookAt(board.position.clone().add(new THREE.Vector3().fromArray(rect.normal)));
  board.renderOrder = 1;
  group.add(board);

  const atlas = document.createElement("canvas");
  atlas.width = ATLAS.cols * ATLAS.cell[0];
  atlas.height = ATLAS.rows * ATLAS.cell[1];
  const atlasMap = texture(atlas);
  const rack = new THREE.Mesh(new THREE.BufferGeometry(), paper(atlasMap));
  rack.name = "ema_plaques";
  group.add(rack);

  let drawn = { review: [], ema: [] };

  function drawCork(notes) {
    const context = cork.getContext("2d");
    context.clearRect(0, 0, cork.width, cork.height);
    const cellW = cork.width / CORK.cols;
    const cellH = cork.height / CORK.rows;
    const size = Math.min(cellW, cellH) - 18;
    notes.slice(0, CORK.cols * CORK.rows).forEach((note, n) => {
      const col = n % CORK.cols;
      const row = Math.floor(n / CORK.cols);
      const x = col * cellW + (cellW - size) / 2 + wobble(note.id, "x") * 5;
      const y = row * cellH + (cellH - size) / 2 + wobble(note.id, "y") * 6;
      drawPostIt(context, note, x, y, size);
    });
    corkMap.needsUpdate = true;
  }

  function drawRack(notes) {
    const context = atlas.getContext("2d");
    context.clearRect(0, 0, atlas.width, atlas.height);
    const [cw, ch] = ATLAS.cell;
    const { width, height, thickness, drop, out } = F.ema.plaque;
    const hung = notes.slice(0, Math.min(F.ema.hooks.length, ATLAS.cols * ATLAS.rows));
    const positions = [];
    const uvs = [];
    const indices = [];
    hung.forEach((note, n) => {
      const col = n % ATLAS.cols;
      const row = Math.floor(n / ATLAS.cols);
      drawPlaque(context, note, col * cw, row * ch, cw, ch);
      const [hx, hy, hz] = F.ema.hooks[n];
      const cx = hx;
      const cy = hy - drop;
      // In front of the blank plaques the model hangs beside them, and of a neighbour it overlaps, so no two faces share a plane.
      const cz = hz + out + thickness / 2 + 0.004 + (n % 2) * 0.002;
      const tilt = wobble(note.id, "t") * 0.08;
      const corner = (sx, sy) => {
        const dx = (sx * width) / 2;
        const dy = (sy * height) / 2 - height / 2;
        return [cx + dx * Math.cos(tilt) - dy * Math.sin(tilt), cy + height / 2 + dx * Math.sin(tilt) + dy * Math.cos(tilt), cz];
      };
      const base = positions.length / 3;
      positions.push(...corner(-1, -1), ...corner(1, -1), ...corner(1, 1), ...corner(-1, 1));
      const u0 = (col * cw) / atlas.width;
      const u1 = ((col + 1) * cw) / atlas.width;
      const v1 = 1 - (row * ch) / atlas.height;
      const v0 = 1 - ((row + 1) * ch) / atlas.height;
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    rack.geometry.dispose();
    rack.geometry = geometry;
    rack.visible = hung.length > 0;
    atlasMap.needsUpdate = true;
  }

  const ids = (notes) => notes.map((note) => note.id).join("|");

  return {
    group,
    setNotes(review, ema) {
      const next = { review: review.slice(0, CORK.cols * CORK.rows), ema: ema.slice(0, F.ema.hooks.length) };
      if (ids(next.review) !== ids(drawn.review)) drawCork(next.review);
      if (ids(next.ema) !== ids(drawn.ema)) drawRack(next.ema);
      drawn = next;
    },
    /** What the boards show right now, for the browser test: the ids on each, newest first. */
    describe: () => ({ review: drawn.review.map((note) => note.id), ema: drawn.ema.map((note) => note.id) }),
    dispose() {
      scene.remove(group);
      for (const mesh of [board, rack]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      corkMap.dispose();
      atlasMap.dispose();
    },
  };
}
