import * as THREE from "three";
import { paintedPorcelain } from "./porcelain.js";
import { curveMesh, disposeTree, material, mesh, random } from "./geometry.js";

const RECIPES = {
  shoyu: { broth: "#edbd8c", oil: "#e8ad44", rim: "#30474a", pork: "#be7761" },
  miso: { broth: "#fff1b7", oil: "#f6cc73", rim: "#768766", pork: "#d1916b" },
  tantan: { broth: "#ed8c5b", oil: "#ee8e24", rim: "#763f34", pork: "#9d5133" },
};

export function createRamen() {
  const root = new THREE.Group();
  const food = new THREE.Group();
  const chopsticks = new THREE.Group();
  const lifted = new THREE.Group();
  const porcelain = material("#f8ead1", { roughness: 0.26 });
  const profile = [
    [0, 0.04],
    [0.37, 0.04],
    [0.41, 0.12],
    [0.56, 0.2],
    [0.74, 0.34],
    [0.94, 0.59],
    [1.07, 0.86],
    [1.09, 0.92],
    [1.04, 0.94],
    [1.01, 0.86],
    [0.87, 0.6],
    [0.68, 0.37],
    [0.36, 0.18],
    [0, 0.18],
  ];
  mesh(
    root,
    new THREE.LatheGeometry(
      profile.map((p) => new THREE.Vector2(...p)),
      80,
    ),
    porcelain,
  );
  const rim = mesh(
    root,
    new THREE.TorusGeometry(1.065, 0.027, 10, 80),
    material("#30474a"),
    [0, 0.917, 0],
  );
  rim.rotation.x = Math.PI / 2;
  const foot = mesh(
    root,
    new THREE.TorusGeometry(0.37, 0.035, 8, 48),
    porcelain,
    [0, 0.065, 0],
  );
  foot.rotation.x = Math.PI / 2;
  const motif = material("#687c79");
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const mark = mesh(root, new THREE.BoxGeometry(0.025, 0.095, 0.013), motif, [
      Math.cos(a) * 0.984,
      0.74,
      Math.sin(a) * 0.984,
    ]);
    mark.rotation.y = -a + Math.PI / 2;
    mark.rotation.z = 0.15;
  }
  const noodleTexture = new THREE.TextureLoader().load("/art/noodles.webp");
  noodleTexture.colorSpace = THREE.SRGBColorSpace;
  const broth = mesh(
    root,
    new THREE.CircleGeometry(0.978, 80),
    material("#9c481e", {
      roughness: 0.42,
      metalness: 0.02,
      map: noodleTexture,
      side: THREE.DoubleSide,
    }),
    [0, 0.78, 0],
  );
  broth.rotation.x = -Math.PI / 2;
  root.add(food, chopsticks);
  chopsticks.add(lifted);
  const wood = material("#603920", { roughness: 0.35 });
  for (const x of [-0.075, 0.075]) {
    const stick = mesh(
      chopsticks,
      new THREE.CylinderGeometry(0.025, 0.012, 2.25, 10),
      wood,
      [x, 0, 0],
    );
    stick.rotation.z = -0.12;
  }
  chopsticks.position.set(0.91, 1.03, 0.04);
  chopsticks.rotation.set(0.16, 0, -1.1);
  const noodleMaterial = material("#f2cf79", { roughness: 0.52 });
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.034;
    curveMesh(
      lifted,
      [
        [x, -0.7, 0],
        [x + 0.05, -1, 0.02],
        [x - 0.04, -1.35, 0.08],
        [x + 0.03, -1.66, 0.02],
      ],
      0.013,
      noodleMaterial,
      22,
    );
  }
  lifted.visible = false;
  let pieces = [];
  let fraction = 1;
  let biteTime = -100;
  let currentDish;

  function setDish(id) {
    if (!RECIPES[id] || id === currentDish) return;
    currentDish = id;
    disposeTree(food);
    food.clear();
    pieces = [];
    fraction = 1;
    const recipe = RECIPES[id];
    porcelain.map?.dispose();
    porcelain.map = paintedPorcelain(recipe.rim);
    porcelain.needsUpdate = true;
    rim.material.color.set(recipe.rim);
    broth.material.color.set(recipe.broth);
    const rng = random(id === "miso" ? 43 : id === "tantan" ? 79 : 12);
    const noodles = material("#f0d18a", { roughness: 0.48 });
    for (let i = 0; i < 22; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = Math.sqrt(rng()) * 0.73;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const points = Array.from({ length: 8 }, (_, j) => {
        const t = j / 7;
        return [
          x + Math.sin(t * 11 + i) * 0.12,
          0.8 + Math.sin(t * Math.PI) * 0.045,
          z + (t - 0.5) * 0.35,
        ];
      });
      pieces.push(curveMesh(food, points, 0.018, noodles, 24));
    }
    const oil = material(recipe.oil, {
      transparent: true,
      opacity: 0.65,
      roughness: 0.12,
    });
    for (let i = 0; i < 46; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 0.93;
      const drop = mesh(
        food,
        new THREE.CircleGeometry(0.009 + rng() * 0.033, 12),
        oil,
        [Math.cos(a) * r, 0.791, Math.sin(a) * r],
      );
      drop.rotation.x = -Math.PI / 2;
    }
    for (const x of [-0.24, 0.22]) {
      const egg = new THREE.Group();
      egg.position.set(x + 0.19, 0.86, 0.36);
      egg.rotation.set(0.19, x * 0.7, -0.08);
      mesh(
        egg,
        new THREE.SphereGeometry(1, 28, 16),
        material("#fff1cd"),
        [0, 0, 0],
        [0.235, 0.095, 0.29],
      );
      mesh(
        egg,
        new THREE.SphereGeometry(1, 28, 16),
        material("#ef9b20", { roughness: 0.22 }),
        [0, 0.085, 0.02],
        [0.135, 0.026, 0.16],
      );
      const glint = mesh(
        egg,
        new THREE.SphereGeometry(1, 12, 8),
        material("#ffd77c"),
        [-0.035, 0.111, 0.03],
        [0.045, 0.006, 0.055],
      );
      glint.rotation.y = 0.4;
      food.add(egg);
      pieces.push(egg);
    }
    if (id !== "tantan") {
      const pork = material(recipe.pork, { roughness: 0.68 });
      const porkTexture = new THREE.TextureLoader().load("/art/chashu.webp");
      porkTexture.colorSpace = THREE.SRGBColorSpace;
      const marbling = new THREE.MeshBasicMaterial({
        map: porkTexture,
        toneMapped: false,
      });
      for (let i = 0; i < 3; i++) {
        const slice = new THREE.Group();
        slice.position.set(
          -0.47 + i * 0.23,
          0.87 + i * 0.018,
          -0.27 - i * 0.08,
        );
        mesh(
          slice,
          new THREE.CylinderGeometry(0.26, 0.27, 0.055, 32),
          pork,
          [0, 0, 0],
          [1, 1, 0.83],
        );
        const top = mesh(
          slice,
          new THREE.CircleGeometry(0.259, 48),
          marbling,
          [0, 0.03, 0],
          [1, 0.83, 1],
        );
        top.rotation.x = -Math.PI / 2;
        slice.rotation.z = -0.12;
        food.add(slice);
        pieces.push(slice);
      }
      const nori = material("#233b29", {
        side: THREE.DoubleSide,
        roughness: 1,
      });
      for (let i = 0; i < 2; i++) {
        const sheet = mesh(
          food,
          new THREE.BoxGeometry(0.39, 0.53, 0.016, 5, 6),
          nori,
          [0.43 + i * 0.2, 1.05, -0.44],
        );
        sheet.rotation.set(-0.26, -0.25 + i * 0.5, -0.28);
        const positions = sheet.geometry.attributes.position;
        for (let j = 0; j < positions.count; j++)
          positions.setZ(j, positions.getZ(j) + rng() * 0.035);
        sheet.geometry.computeVertexNormals();
        pieces.push(sheet);
      }
    } else {
      const mince = material("#79422b");
      for (let i = 0; i < 62; i++) {
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(rng()) * 0.31;
        pieces.push(
          mesh(
            food,
            new THREE.DodecahedronGeometry(0.035 + rng() * 0.023, 0),
            mince,
            [
              -0.27 + Math.cos(a) * r,
              0.83 + rng() * 0.13,
              -0.22 + Math.sin(a) * r,
            ],
            [1.2, 0.7, 1],
          ),
        );
      }
      const green = material("#47733d");
      for (let i = 0; i < 4; i++) {
        const leaf = mesh(
          food,
          new THREE.SphereGeometry(1, 16, 10),
          green,
          [0.4 + i * 0.055, 0.87 + i * 0.008, -0.22],
          [0.12, 0.035, 0.36],
        );
        leaf.rotation.y = -0.35 + i * 0.24;
        pieces.push(leaf);
      }
      const chili = material("#a8291f");
      for (let i = 0; i < 9; i++) {
        const ring = mesh(
          food,
          new THREE.TorusGeometry(0.038, 0.012, 5, 12),
          chili,
          [(rng() - 0.5) * 1.2, 0.88, (rng() - 0.5) * 1.2],
        );
        ring.rotation.x = Math.PI / 2;
        pieces.push(ring);
      }
    }
    if (id === "miso") {
      const corn = material("#f4c63c", { roughness: 0.4 });
      for (let i = 0; i < 30; i++) {
        pieces.push(
          mesh(
            food,
            new THREE.SphereGeometry(0.044, 10, 8),
            corn,
            [-0.6 + rng() * 0.35, 0.85 + rng() * 0.05, 0.1 + rng() * 0.39],
            [1, 1, 0.72],
          ),
        );
      }
      pieces.push(
        mesh(
          food,
          new THREE.BoxGeometry(0.18, 0.065, 0.17),
          material("#ffdc88"),
          [-0.11, 0.9, 0.02],
        ),
      );
    }
    const scallion = material("#61924b");
    const scallionInside = material("#b8cf78");
    for (let i = 0; i < 45; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 0.24;
      const ring = mesh(
        food,
        new THREE.TorusGeometry(0.027, 0.009, 5, 9),
        i % 3 ? scallion : scallionInside,
        [0.05 + Math.cos(a) * r, 0.85 + rng() * 0.13, -0.17 + Math.sin(a) * r],
      );
      ring.rotation.set(Math.PI / 2 + rng() * 0.8, rng() * 2, rng());
      pieces.push(ring);
    }
    const sesame = material("#f4dfac");
    for (let i = 0; i < 35; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 0.8;
      pieces.push(
        mesh(
          food,
          new THREE.SphereGeometry(0.012, 6, 4),
          sesame,
          [Math.cos(a) * r, 0.87, Math.sin(a) * r],
          [0.6, 0.4, 1.7],
        ),
      );
    }
    pieces.forEach((piece, i) => {
      piece.userData.foodOrder = ((i * 37) % pieces.length) / pieces.length;
    });
  }

  function update(time, phase) {
    const eating = Math.max(0, 1 - (time - biteTime) / 1.65);
    const lift = Math.sin((1 - eating) * Math.PI) * (eating > 0 ? 1 : 0);
    chopsticks.position.set(
      0.88 - lift * 0.48,
      1.04 + lift * 1.28,
      0.02 + lift * 0.32,
    );
    chopsticks.rotation.set(0.16 + lift * 0.4, lift * -0.2, -1.1 + lift * 0.7);
    lifted.visible = eating > 0.15 && eating < 0.92;
    lifted.scale.y = 0.7 + lift * 0.3;
    const cooking = phase === "cooking";
    root.rotation.y = Math.sin(time * 0.16) * 0.025;
    food.position.y =
      fraction === 0
        ? -0.19
        : -(1 - fraction) * 0.1 + (cooking ? Math.sin(time * 3) * 0.003 : 0);
    broth.position.y = 0.78 - (1 - fraction) * 0.24;
    broth.visible = fraction > 0;
    const soupRadius = 0.7 + fraction * 0.3;
    broth.scale.set(soupRadius, soupRadius, 1);
    food.visible = phase !== "finished" && fraction > 0;
    for (const piece of pieces) {
      piece.visible = piece.userData.foodOrder < fraction;
    }
  }

  setDish("shoyu");
  return {
    root,
    setDish,
    update,
    bite(remaining, time) {
      fraction = THREE.MathUtils.clamp(remaining, 0, 1);
      biteTime = time;
    },
  };
}
