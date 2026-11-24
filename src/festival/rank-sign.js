// 반 순위 판: a small standing board at a festival game with tonight's three
// best classes drawn on a canvas texture. Each game says where it stands and
// what it reads (goldfish-sign.js, shooting.js).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
const PIXELS = [600, 400];
const MEDALS = ["#e8b923", "#c9ccd6", "#d08a4e"];

function draw(context, { title, empty }, classes) {
  const [w, h] = PIXELS;
  context.clearRect(0, 0, w, h);
  // A board of pale wood with a dark frame, a red title band like the banners' ink.
  context.fillStyle = "#4a2e1a";
  context.fillRect(0, 0, w, h);
  const wood = context.createLinearGradient(0, 0, 0, h);
  wood.addColorStop(0, "#f6e7c8");
  wood.addColorStop(1, "#e9d2a6");
  context.fillStyle = wood;
  context.fillRect(14, 14, w - 28, h - 28);
  context.fillStyle = "#c4321e";
  context.fillRect(14, 14, w - 28, 76);
  context.fillStyle = "#fff4e0";
  context.font = `800 40px ${FONT}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(title, w / 2, 54);
  context.textAlign = "left";
  if (!classes.length) {
    context.fillStyle = "#5a3d22";
    context.font = `700 34px ${FONT}`;
    context.textAlign = "center";
    context.fillText("아직 기록이 없어요", w / 2, 190);
    context.font = `600 26px ${FONT}`;
    context.fillStyle = "rgba(90, 61, 34, 0.75)";
    context.fillText("첫 기록의 주인공이 되어 보세요!", w / 2, 240);
    context.fillText(empty, w / 2, 320);
    return;
  }
  classes.slice(0, 3).forEach((row, n) => {
    const y = 140 + n * 84;
    context.fillStyle = MEDALS[n];
    context.beginPath();
    context.arc(64, y, 28, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#3a2312";
    context.font = `800 32px ${FONT}`;
    context.textAlign = "center";
    context.fillText(String(n + 1), 64, y + 2);
    // A three-digit score takes room from the class's name: the name gets smaller rather than run into it.
    context.font = `800 40px ${FONT}`;
    const score = `${row.best}점`;
    const room = w - 40 - context.measureText(score).width - 24 - 112;
    const name = `${row.campus} ${row.cls}반`;
    context.textAlign = "left";
    context.font = `800 ${Math.max(24, Math.min(40, Math.floor((40 * room) / context.measureText(name).width)))}px ${FONT}`;
    context.fillText(name, 112, y + 2, room);
    context.textAlign = "right";
    context.fillStyle = "#b8231a";
    context.font = `800 40px ${FONT}`;
    context.fillText(score, w - 40, y + 2);
    context.textAlign = "left";
  });
}

/**
 * scene      where the board goes
 * name       the name of its face mesh (`<name>`) and its stand (`<name>_stand`)
 * at         { x, y, z, yaw, floor }: the middle of the face, which way it
 *            faces (0 is +Z) and the height its two legs stand on
 * size       [width, height] of the face in metres
 * title      the red band's words; `empty` the last line while nobody has played
 */
export function createRankSign({ scene, name, at, size: [width, height] = [0.6, 0.4], title, empty }) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = PIXELS;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.85, metalness: 0 }),
  );
  board.name = name;
  board.position.set(0, 0, 0.014);
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b2516, roughness: 0.9, metalness: 0 });
  // The frame and its two legs are one mesh: one draw for the wood.
  const legs = at.y - height / 2 - (at.floor ?? 0);
  const parts = [new THREE.BoxGeometry(width + 0.04, height + 0.04, 0.024)];
  for (const side of [-1, 1]) parts.push(new THREE.BoxGeometry(0.03, legs, 0.03).translate(side * width * 0.33, -(height + legs) / 2, -0.01));
  const frame = new THREE.Mesh(mergeGeometries(parts), wood);
  for (const part of parts) part.dispose();
  const stand = new THREE.Group();
  stand.name = `${name}_stand`;
  stand.position.set(at.x, at.y, at.z);
  stand.rotation.y = at.yaw ?? 0;
  stand.add(frame, board);
  scene.add(stand);
  let shown = null;

  function show(classes) {
    const key = JSON.stringify(classes.slice(0, 3).map((row) => [row.campus, row.cls, row.best]));
    if (key === shown) return;
    shown = key;
    draw(canvas.getContext("2d"), { title, empty }, classes);
    map.needsUpdate = true;
  }
  show([]);

  return {
    /** Draws the top of tonight's standings (shared/leaderboard.js `standings`). */
    show,
    /** The classes on the board, for the browser test. */
    describe: () => JSON.parse(shown),
    dispose() {
      scene.remove(stand);
      stand.traverse((part) => part.geometry?.dispose());
      board.material.dispose();
      wood.dispose();
      map.dispose();
    },
  };
}
