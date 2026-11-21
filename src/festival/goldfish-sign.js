// 금붕어 뜨기의 반 순위 판: a small standing board at the near end of the
// booth, facing the guests who walk in from the spawn, with tonight's three
// best classes drawn on a canvas texture.
import * as THREE from "three";
import contract from "../../shared/contract.json" with { type: "json" };
import { FISH } from "../../shared/goldfish.js";

const { tub } = contract.world.festival.goldfish;
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

/**
 * Where the board stands: against the booth's near end, between the wall and
 * the nobori, inside the booth's collider so nobody walks through it, its
 * face to +Z, below the nobori's cloth. `y` is the middle of the face; two
 * legs hold it up.
 */
export const SIGN = Object.freeze({
  x: tub.minX + 0.15,
  y: 0.84,
  z: tub.maxZ + 0.25,
  width: 0.6,
  height: 0.4,
  pixels: [600, 400],
});

const MEDALS = ["#e8b923", "#c9ccd6", "#d08a4e"];

function draw(context, classes) {
  const [w, h] = SIGN.pixels;
  context.clearRect(0, 0, w, h);
  // A board of pale wood with a dark frame, a red title band like the banner's ink.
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
  context.fillText("오늘 밤 금붕어 반 순위", w / 2, 54);
  context.textAlign = "left";
  if (!classes.length) {
    context.fillStyle = "#5a3d22";
    context.font = `700 34px ${FONT}`;
    context.textAlign = "center";
    context.fillText("아직 기록이 없어요", w / 2, 190);
    context.font = `600 26px ${FONT}`;
    context.fillStyle = "rgba(90, 61, 34, 0.75)";
    context.fillText("첫 기록의 주인공이 되어 보세요!", w / 2, 240);
    context.fillText(`금붕어 ${FISH.red.points}점 · 데메킨 ${FISH.black.points}점 · 황금 ${FISH.gold.points}점`, w / 2, 320);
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
    context.textAlign = "left";
    context.font = `800 40px ${FONT}`;
    context.fillText(`${row.campus} ${row.cls}반`, 112, y + 2);
    context.textAlign = "right";
    context.fillStyle = "#b8231a";
    context.font = `800 40px ${FONT}`;
    context.fillText(`${row.best}점`, w - 40, y + 2);
    context.textAlign = "left";
  });
}

export function createSign({ scene }) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = SIGN.pixels;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(SIGN.width, SIGN.height),
    new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.85, metalness: 0 }),
  );
  board.name = "goldfish_sign";
  board.position.set(0, 0, 0.014);
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b2516, roughness: 0.9, metalness: 0 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(SIGN.width + 0.04, SIGN.height + 0.04, 0.024), wood);
  const stand = new THREE.Group();
  stand.name = "goldfish_sign_stand";
  stand.position.set(SIGN.x, SIGN.y, SIGN.z);
  stand.add(back, board);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.03, SIGN.y - SIGN.height / 2, 0.03), wood);
    leg.position.set(side * 0.2, -(SIGN.y + SIGN.height / 2) / 2, -0.01);
    stand.add(leg);
  }
  scene.add(stand);
  let shown = null;

  function show(classes) {
    const key = JSON.stringify(classes.slice(0, 3).map((row) => [row.campus, row.cls, row.best]));
    if (key === shown) return;
    shown = key;
    draw(canvas.getContext("2d"), classes);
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
