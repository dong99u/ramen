import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { dishes } from "../../../shared/dishes.js";

let seed = 20261119;
function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
const spread = (amount) => (random() - 0.5) * 2 * amount;

function material(name, color, options = {}) {
  const made = new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, ...options });
  made.name = name;
  return made;
}

const glaze = {
  shoyu: material("M_porcelain_white", 0xf1ece0, { roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
  miso: material("M_porcelain_tenmoku", 0x2a1d17, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 }),
  tantan: material("M_porcelain_celadon", 0x9fb8a4, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }),
  tonkotsu: material("M_porcelain_indigo", 0x25324e, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }),
  kimchi: material("M_porcelain_black", 0x141416, { roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.12 }),
};
const noodle = material("M_noodle", 0xedd28c, { roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.2 });
const wood = material("M_wood_dark", 0x7c5230, { roughness: 0.5 });

function food(name, color, options) {
  return material(`M_food_${name}`, color, options);
}

function pile(geometry, count, radius, height, tilt = Math.PI) {
  const parts = [];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * radius;
    position.set(Math.cos(angle) * r, random() * height, Math.sin(angle) * r);
    euler.set(spread(tilt), spread(Math.PI), spread(tilt));
    quaternion.setFromEuler(euler);
    scale.setScalar(0.8 + random() * 0.4);
    matrix.compose(position, quaternion, scale);
    parts.push(geometry.clone().applyMatrix4(matrix));
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

function mesh(geometry, made) {
  const item = new THREE.Mesh(geometry, made);
  item.castShadow = true;
  item.receiveShadow = true;
  return item;
}

const makers = {
  chashu() {
    const group = new THREE.Group();
    const meat = mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.007, 36), food("chashu", 0xb9785a, { roughness: 0.5 }));
    const rind = mesh(new THREE.TorusGeometry(0.033, 0.0042, 8, 36), food("chashu_rind", 0x6e3f27, { roughness: 0.45 }));
    rind.rotation.x = Math.PI / 2;
    const swirl = mesh(new THREE.TorusGeometry(0.016, 0.0028, 6, 28, 5), food("chashu_fat", 0xe7c8ae, { roughness: 0.4 }));
    swirl.rotation.x = Math.PI / 2;
    swirl.position.y = 0.0025;
    group.add(meat, rind, swirl);
    group.rotation.set(0.32, random() * 3, 0.1);
    return group;
  },
  ajitama() {
    const group = new THREE.Group();
    const white = mesh(
      new THREE.SphereGeometry(0.021, 28, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      food("egg_white", 0xf4ecd9, { roughness: 0.3 }),
    );
    white.scale.set(1, 0.9, 1.28);
    const face = mesh(new THREE.CircleGeometry(0.021, 28), white.material);
    face.rotation.x = -Math.PI / 2;
    face.scale.set(1, 1.28, 1);
    const yolk = mesh(new THREE.SphereGeometry(0.0115, 20, 12), food("egg_yolk", 0xf08a14, { roughness: 0.22, clearcoat: 0.7 }));
    yolk.scale.set(1, 0.28, 1.15);
    group.add(white, face, yolk);
    group.position.y = 0.012;
    group.rotation.set(0.25, random() * 3, -0.15);
    return group;
  },
  menma() {
    const item = mesh(pile(new THREE.BoxGeometry(0.036, 0.004, 0.009), 5, 0.008, 0.008, 0.2), food("menma", 0xb98b48));
    return item;
  },
  naruto() {
    const group = new THREE.Group();
    const disc = mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.005, 14), food("naruto", 0xf6f0e6, { roughness: 0.4 }));
    const swirl = mesh(new THREE.TorusGeometry(0.009, 0.0022, 6, 24, 5.2), food("naruto_swirl", 0xe6708c));
    swirl.rotation.x = Math.PI / 2;
    swirl.position.y = 0.0022;
    group.add(disc, swirl);
    group.rotation.set(0.3, 0, 0.2);
    return group;
  },
  nori() {
    const sheet = mesh(new THREE.PlaneGeometry(0.055, 0.075), food("nori", 0x121b15, { roughness: 0.6, side: THREE.DoubleSide }));
    sheet.position.y = 0.03;
    sheet.rotation.x = -0.3;
    return sheet;
  },
  gim() {
    const sheet = mesh(pile(new THREE.PlaneGeometry(0.03, 0.03), 4, 0.012, 0.006, 0.5), food("gim", 0x0f1711, { roughness: 0.55, side: THREE.DoubleSide }));
    sheet.rotation.x = -Math.PI / 2 + 0.2;
    return sheet;
  },
  scallion() {
    return mesh(pile(new THREE.TorusGeometry(0.0036, 0.0013, 5, 10), 22, 0.017, 0.006), food("scallion", 0x7fb843, { roughness: 0.45 }));
  },
  butter() {
    const cube = mesh(new THREE.BoxGeometry(0.024, 0.013, 0.024), food("butter", 0xf8de78, { roughness: 0.28, clearcoat: 0.4 }));
    cube.position.y = 0.006;
    cube.rotation.set(0.1, 0.5, 0.12);
    return cube;
  },
  corn() {
    return mesh(pile(new THREE.SphereGeometry(0.0038, 8, 6), 34, 0.022, 0.008), food("corn", 0xf3c22e, { roughness: 0.35, clearcoat: 0.4 }));
  },
  sprouts() {
    return mesh(pile(new THREE.CylinderGeometry(0.0015, 0.0015, 0.036, 5), 18, 0.012, 0.012, 1.4), food("sprouts", 0xefe9d6, { roughness: 0.4 }));
  },
  mince() {
    return mesh(pile(new THREE.IcosahedronGeometry(0.0062, 0), 46, 0.024, 0.012), food("mince", 0x70391f, { roughness: 0.65 }));
  },
  bokchoy() {
    const group = new THREE.Group();
    const leaf = mesh(new THREE.SphereGeometry(1, 16, 10), food("bokchoy_leaf", 0x4e8a2c, { roughness: 0.5 }));
    leaf.scale.set(0.017, 0.006, 0.03);
    leaf.position.z = -0.02;
    const stem = mesh(new THREE.SphereGeometry(1, 16, 10), food("bokchoy_stem", 0xdbe6c0, { roughness: 0.4 }));
    stem.scale.set(0.012, 0.007, 0.024);
    stem.position.z = 0.014;
    group.add(leaf, stem);
    group.rotation.set(0.15, random() * 6, 0);
    return group;
  },
  peanut() {
    return mesh(pile(new THREE.SphereGeometry(0.004, 7, 5), 14, 0.016, 0.005), food("peanut", 0xcba56b));
  },
  chilithread() {
    return mesh(pile(new THREE.TorusGeometry(0.012, 0.0007, 4, 14, 2.4), 12, 0.008, 0.014), food("chilithread", 0xb2160b, { roughness: 0.5 }));
  },
  kikurage() {
    return mesh(pile(new THREE.BoxGeometry(0.03, 0.0022, 0.005), 12, 0.012, 0.01, 0.9), food("kikurage", 0x241913, { roughness: 0.35, clearcoat: 0.5 }));
  },
  benishoga() {
    return mesh(pile(new THREE.CylinderGeometry(0.0012, 0.0012, 0.02, 4), 22, 0.01, 0.01, 1.5), food("benishoga", 0xd9304a, { roughness: 0.4 }));
  },
  kimchi() {
    const group = new THREE.Group();
    group.add(
      mesh(pile(new THREE.BoxGeometry(0.026, 0.0028, 0.02), 6, 0.014, 0.012, 0.6), food("kimchi", 0xd3421a, { roughness: 0.4, clearcoat: 0.4 })),
      mesh(pile(new THREE.BoxGeometry(0.022, 0.003, 0.016), 3, 0.014, 0.012, 0.6), food("kimchi_stem", 0xe9c58c, { roughness: 0.45 })),
    );
    return group;
  },
  pork() {
    const slab = mesh(new THREE.BoxGeometry(0.042, 0.006, 0.024), food("pork", 0x9c6a48, { roughness: 0.55 }));
    slab.rotation.set(0.28, random() * 3, 0.1);
    return slab;
  },
  yolk() {
    const ball = mesh(new THREE.SphereGeometry(0.014, 20, 14), food("egg_yolk", 0xf6a41b, { roughness: 0.16, clearcoat: 1 }));
    ball.scale.y = 0.72;
    ball.position.y = 0.006;
    return ball;
  },
};

function bowlGeometry() {
  const profile = [
    [0.0001, 0.006],
    [0.036, 0.006],
    [0.037, 0],
    [0.045, 0],
    [0.047, 0.011],
    [0.062, 0.022],
    [0.082, 0.045],
    [0.099, 0.068],
    [0.108, 0.087],
    [0.1115, 0.0915],
    [0.1085, 0.0925],
    [0.105, 0.088],
    [0.095, 0.066],
    [0.077, 0.043],
    [0.056, 0.026],
    [0.03, 0.018],
    [0.0001, 0.016],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const curve = new THREE.SplineCurve(profile);
  const geometry = new THREE.LatheGeometry(curve.getPoints(60), 72);
  geometry.computeVertexNormals();
  return geometry;
}

function nestGeometry() {
  const parts = [];
  for (let i = 0; i < 18; i++) {
    const points = [];
    const base = 0.018 + random() * 0.034;
    const offset = random() * 6.283;
    const squash = 0.6 + random() * 0.4;
    for (let k = 0; k < 9; k++) {
      const angle = offset + (k / 9) * Math.PI * 2;
      const r = base * (0.75 + random() * 0.5);
      points.push(
        new THREE.Vector3(
          Math.cos(angle) * r,
          random() * 0.011,
          Math.sin(angle) * r * squash,
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(points, true, "catmullrom", 0.6);
    const tube = new THREE.TubeGeometry(curve, 54, 0.0019, 5, true);
    tube.rotateY(random() * 3);
    tube.translate(spread(0.012), 0, spread(0.012));
    parts.push(tube);
  }
  return mergeGeometries(parts);
}

function clumpGeometry() {
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const points = [];
    const offset = random() * 6.283;
    for (let k = 0; k < 6; k++) {
      const angle = offset + (k / 6) * Math.PI * 2;
      const r = 0.006 + random() * 0.007;
      points.push(new THREE.Vector3(Math.cos(angle) * r, -0.004 - random() * 0.012, Math.sin(angle) * r));
    }
    const curve = new THREE.CatmullRomCurve3(points, true, "catmullrom", 0.6);
    const tube = new THREE.TubeGeometry(curve, 30, 0.0019, 5, true);
    tube.rotateZ(spread(0.8));
    tube.rotateX(spread(0.8));
    parts.push(tube);
  }
  return mergeGeometries(parts);
}

export function createStandinRamen() {
  const ramen = new THREE.Group();
  ramen.name = "ramen_standin";
  const bowlShape = bowlGeometry();
  const brothShape = new THREE.CircleGeometry(0.0985, 64).rotateX(-Math.PI / 2);
  const nestShape = nestGeometry();

  dishes.forEach((dish, index) => {
    const group = new THREE.Group();
    group.name = `dish_${dish.id}`;
    group.position.x = (index - 2) * 0.3;

    const bowl = mesh(bowlShape, glaze[dish.id]);
    bowl.name = "bowl";
    const broth = mesh(brothShape, material(`M_broth_${dish.id}`, 0x7a4a1c, { roughness: 0.15 }));
    broth.name = "broth";
    broth.position.y = 0.0745;
    broth.castShadow = false;
    const noodles = mesh(nestShape, noodle);
    noodles.name = "noodles";
    noodles.position.set(0.006, 0.071, 0.012);
    group.add(bowl, broth, noodles);

    const total = dish.toppings.length;
    dish.toppings.forEach((name, slot) => {
      const maker = makers[name];
      const item = maker ? maker() : mesh(new THREE.SphereGeometry(0.012), food(name, 0x888888));
      const holder = new THREE.Group();
      holder.name = `top_${slot + 1}_${name}`;
      holder.add(item);
      if (name === "nori" || name === "gim") {
        holder.position.set(-0.03, 0.078, -0.082);
        holder.rotation.y = 0.35;
      } else {
        const angle = -Math.PI * 0.62 + (slot / total) * Math.PI * 2;
        const flat = name === "scallion" || name === "chilithread" || name === "peanut";
        const r = flat ? 0.012 + random() * 0.012 : 0.056;
        holder.position.set(Math.cos(angle) * r, flat ? 0.083 : 0.0775, Math.sin(angle) * r);
      }
      group.add(holder);
    });
    ramen.add(group);
  });

  const chopsticks = new THREE.Group();
  chopsticks.name = "chopsticks";
  const stickShape = new THREE.CylinderGeometry(0.0021, 0.0036, 0.225, 8)
    .rotateX(-Math.PI / 2)
    .translate(0, 0, -0.0375);
  for (const [name, x] of [
    ["stick_a", 0.0048],
    ["stick_b", -0.0048],
  ]) {
    const stick = mesh(stickShape, wood);
    stick.name = name;
    stick.position.x = x;
    chopsticks.add(stick);
  }
  chopsticks.position.set(0, 0, 0.3);
  ramen.add(chopsticks);

  const renge = new THREE.Group();
  renge.name = "renge";
  const scoop = mesh(new THREE.SphereGeometry(0.022, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), glaze.shoyu);
  scoop.scale.set(1, 0.55, 1.4);
  scoop.position.z = -0.1;
  const handle = mesh(new THREE.BoxGeometry(0.014, 0.004, 0.1), glaze.shoyu);
  handle.position.z = -0.04;
  handle.rotation.x = 0.18;
  renge.add(scoop, handle);
  renge.position.set(0.3, 0, 0.3);
  ramen.add(renge);

  const clump = mesh(clumpGeometry(), noodle);
  clump.name = "noodle_clump";
  clump.position.set(-0.3, 0, 0.3);
  ramen.add(clump);

  return ramen;
}
