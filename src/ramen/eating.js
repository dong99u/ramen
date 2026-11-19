import * as THREE from "three";

const TIERS = {
  low: { strands: 6, radial: 4 },
  medium: { strands: 10, radial: 5 },
  high: { strands: 14, radial: 6 },
};

/**
 * Radius of a lifted strand in metres. The nest in ramen.glb is about 2 mm
 * thick; a neighbour's strands are drawn a little fatter so they survive the
 * distance.
 */
const STRAND_RADIUS = { camera: 0.0012, hand: 0.0017 };

const NODES = 9;
const SUB = 2;
const SAMPLES = (NODES - 1) * SUB + 1;
const DRIPS = 18;
const EAT = { dip: 0.5, pinch: 0.62, mouth: 1.2, slurp: 2.0, end: 2.6 };
const SIP = { raise: 0.95, lower: 2.1, end: 3 };

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _hand = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _restTip = new THREE.Vector3();
const _show = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _box = new THREE.Box3();
const _scale = new THREE.Vector3();

function smooth(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function need(ramen, name) {
  const node = ramen?.getObjectByName?.(name);
  if (!node) throw new Error(`createNoodleLift: ramen.glb has no node "${name}"`);
  return node;
}

function firstMaterial(root) {
  let material = null;
  root.traverse((node) => {
    if (!material && node.isMesh) material = Array.isArray(node.material) ? node.material[0] : node.material;
  });
  return material;
}

function worldOf(target, out) {
  if (!target) return null;
  if (target.isObject3D) return target.getWorldPosition(out);
  if (target.isVector3) return out.copy(target);
  return out.set(target.x ?? 0, target.y ?? 0, target.z ?? 0);
}

function basis(out, back, upHint) {
  _z.copy(back).normalize();
  _x.crossVectors(upHint, _z);
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _y.crossVectors(_z, _x);
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}

export function createNoodleLift({
  ramen,
  materials = null,
  scene,
  steam = null,
  quality = "high",
} = {}) {
  if (!scene) throw new Error("createNoodleLift needs a scene");
  const tier = TIERS[quality] ?? TIERS.high;
  const sourceSticks = need(ramen, "chopsticks");
  const sourceClump = need(ramen, "noodle_clump");

  const root = new THREE.Group();
  root.name = "noodle_lift";
  root.visible = false;
  scene.add(root);

  const sticks = sourceSticks.clone(true);
  sticks.position.set(0, 0, 0);
  sticks.quaternion.identity();
  sticks.updateMatrixWorld(true);
  root.add(sticks);

  let tipReach = 0.15;
  {
    _box.setFromObject(sticks);
    if (!_box.isEmpty() && -_box.min.z > 0.04) tipReach = -_box.min.z - 0.004;
  }

  const pivots = [];
  {
    const parts = [];
    for (const child of [...sticks.children])
      if (/^stick_/i.test(child.name)) parts.push(child);
    if (parts.length >= 2) {
      const centres = parts.slice(0, 2).map((part) => {
        _box.setFromObject(part);
        return _box.getCenter(new THREE.Vector3());
      });
      const apart = centres[0].clone().sub(centres[1]);
      apart.z = 0;
      const gap = apart.length();
      if (gap < 1e-4) apart.set(1, 0, 0);
      apart.normalize();
      parts.slice(0, 2).forEach((part, index) => {
        const pivot = new THREE.Group();
        pivot.name = `${part.name}_pivot`;
        sticks.add(pivot);
        pivot.add(part);
        const side = apart.clone().multiplyScalar(index === 0 ? 1 : -1);
        pivots.push({
          pivot,
          axis: new THREE.Vector3(0, 0, -1).cross(side).normalize(),
          close: Math.min(0.09, Math.atan(Math.max(0, gap * 0.5 - 0.0016) / tipReach)),
        });
      });
    }
  }

  const clump = sourceClump.clone(true);
  clump.position.set(0, 0, 0);
  clump.quaternion.identity();
  clump.visible = false;
  root.add(clump);
  const clumpScale = clump.scale.clone();

  const noodleMaterial =
    firstMaterial(sourceClump) ??
    new THREE.MeshPhysicalMaterial({
      color: 0xe9cf8a,
      roughness: 0.36,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
    });

  const count = tier.strands;
  const radial = tier.radial;
  const vertexCount = count * SAMPLES * radial;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const indices = [];
  for (let s = 0; s < count; s++)
    for (let i = 0; i < SAMPLES - 1; i++)
      for (let j = 0; j < radial; j++) {
        const base = s * SAMPLES * radial;
        const a = base + i * radial + j;
        const b = base + i * radial + ((j + 1) % radial);
        const c = a + radial;
        const d = b + radial;
        indices.push(a, b, c, b, d, c);
      }
  const strandGeometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(positions, 3);
  const normalAttribute = new THREE.BufferAttribute(normals, 3);
  positionAttribute.setUsage(THREE.DynamicDrawUsage);
  normalAttribute.setUsage(THREE.DynamicDrawUsage);
  strandGeometry.setAttribute("position", positionAttribute);
  strandGeometry.setAttribute("normal", normalAttribute);
  strandGeometry.setIndex(indices);
  const strandMesh = new THREE.Mesh(strandGeometry, noodleMaterial);
  strandMesh.name = "noodle_strands";
  strandMesh.frustumCulled = false;
  strandMesh.castShadow = true;
  strandMesh.visible = false;
  root.add(strandMesh);

  const dripGeometry = new THREE.SphereGeometry(1, 8, 6);
  const dripMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xd7a35c,
    roughness: 0.08,
    transmission: 0,
    clearcoat: 1,
    transparent: true,
    opacity: 0.85,
  });
  const dripMesh = new THREE.InstancedMesh(dripGeometry, dripMaterial, DRIPS);
  dripMesh.name = "noodle_drips";
  dripMesh.frustumCulled = false;
  dripMesh.count = 0;
  root.add(dripMesh);
  const drips = Array.from({ length: DRIPS }, () => ({
    alive: false,
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    size: 0.002,
    life: 0,
  }));

  const steamAnchor = new THREE.Object3D();
  root.add(steamAnchor);
  const wisp = steam?.emitter?.({ parent: steamAnchor, kind: "bowl", scale: 0.42, rate: 0 }) ?? null;
  wisp?.setActive(false);

  let seed = 1234567;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const strands = Array.from({ length: count }, () => ({
    points: new Float32Array(NODES * 3),
    previous: new Float32Array(NODES * 3),
    length: 0.1,
    root: new THREE.Vector3(),
    pin: new THREE.Vector3(),
    released: false,
    slurpAt: 0,
    slurpFor: 0.4,
    scale: 1,
    phase: 0,
    dripIn: 0,
    live: false,
  }));

  let holder = null;
  let mode = "none";
  let camera = null;
  let active = null;
  let held = true;
  let pinch = 0;
  let clock = 0;
  let strandsOn = false;
  let thickness = STRAND_RADIUS.camera;
  const tipWorld = new THREE.Vector3();
  const tipVelocity = new THREE.Vector3();
  const lastTip = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  let surfaceY = 0;

  function restPose(tip, hand) {
    if (mode === "camera") {
      camera.updateWorldMatrix(true, false);
      hand.set(0.21, -0.2, -0.2).applyMatrix4(camera.matrixWorld);
      tip.set(0.075, -0.125, -0.4).applyMatrix4(camera.matrixWorld);
      return;
    }
    holder.updateWorldMatrix(true, false);
    holder.matrixWorld.decompose(hand, _q2, _scale);
    tip.set(0, 0, -tipReach).applyQuaternion(_q2).add(hand);
  }

  function startStrands(from) {
    strandsOn = true;
    const reach = mode === "camera" ? 1.25 : 1;
    for (let s = 0; s < count; s++) {
      const strand = strands[s];
      strand.length = (0.075 + random() * 0.085) * reach;
      strand.root.set((random() - 0.5) * 0.012, (random() - 0.5) * 0.008, (random() - 0.5) * 0.012);
      const angle = random() * 6.283;
      const r = Math.sqrt(random()) * 0.028;
      strand.pin.set(from.x + Math.cos(angle) * r, from.y - 0.004, from.z + Math.sin(angle) * r);
      strand.released = false;
      strand.scale = 1;
      strand.slurpAt = random() * 0.34;
      strand.slurpFor = 0.3 + random() * 0.22;
      strand.phase = random() * 6.283;
      strand.dripIn = 0.05 + random() * 0.3;
      strand.live = true;
      for (let i = 0; i < NODES; i++) {
        const u = i / (NODES - 1);
        const o = i * 3;
        strand.points[o] = tipWorld.x + (strand.pin.x - tipWorld.x) * u + (random() - 0.5) * 0.004;
        strand.points[o + 1] = tipWorld.y + (strand.pin.y - tipWorld.y) * u;
        strand.points[o + 2] = tipWorld.z + (strand.pin.z - tipWorld.z) * u + (random() - 0.5) * 0.004;
      }
      strand.previous.set(strand.points);
    }
  }

  function spawnDrip(x, y, z) {
    for (const drip of drips) {
      if (drip.alive) continue;
      drip.alive = true;
      drip.position.set(x, y, z);
      drip.velocity.set(tipVelocity.x * 0.3, Math.min(0, tipVelocity.y * 0.2), tipVelocity.z * 0.3);
      drip.size = 0.0016 + random() * 0.0014;
      drip.life = 1.2;
      return;
    }
  }

  function simulate(dt, slurpTime) {
    const steps = 2;
    const h = dt / steps;
    const damping = Math.pow(0.12, h);
    for (let step = 0; step < steps; step++) {
      for (let s = 0; s < count; s++) {
        const strand = strands[s];
        if (!strand.live) continue;
        const p = strand.points;
        const prev = strand.previous;
        if (slurpTime >= 0) {
          const u = (slurpTime - strand.slurpAt) / strand.slurpFor;
          strand.scale = 1 - smooth(0, 1, u);
          if (strand.scale < 0.03) {
            strand.live = false;
            continue;
          }
          strand.released = true;
        }
        _a.copy(strand.root).applyQuaternion(orientation).add(tipWorld);
        p[0] = _a.x;
        p[1] = _a.y;
        p[2] = _a.z;
        if (!strand.released) {
          const reach = _a.distanceTo(strand.pin);
          if (reach > strand.length * 0.98) strand.released = true;
        }
        const whip = slurpTime >= 0 ? strand.scale * (1 - strand.scale) * 60 : 0;
        for (let i = 1; i < NODES; i++) {
          const o = i * 3;
          const vx = (p[o] - prev[o]) * damping;
          const vy = (p[o + 1] - prev[o + 1]) * damping;
          const vz = (p[o + 2] - prev[o + 2]) * damping;
          prev[o] = p[o];
          prev[o + 1] = p[o + 1];
          prev[o + 2] = p[o + 2];
          const wave = Math.sin(clock * 31 + strand.phase + i * 0.9) * whip * (i / NODES);
          p[o] += vx + wave * h * h;
          p[o + 1] += vy - 9.8 * h * h;
          p[o + 2] += vz + Math.cos(clock * 27 + strand.phase + i) * whip * (i / NODES) * h * h;
          if (!strand.released && p[o + 1] < surfaceY - 0.004) {
            p[o + 1] = surfaceY - 0.004;
            prev[o] = p[o] + (prev[o] - p[o]) * 0.4;
            prev[o + 2] = p[o + 2] + (prev[o + 2] - p[o + 2]) * 0.4;
          }
        }
        const segment = (strand.length * strand.scale) / (NODES - 1);
        for (let pass = 0; pass < 4; pass++) {
          if (!strand.released) {
            const o = (NODES - 1) * 3;
            p[o] = strand.pin.x;
            p[o + 1] = strand.pin.y;
            p[o + 2] = strand.pin.z;
          }
          for (let i = 1; i < NODES; i++) {
            const a = (i - 1) * 3;
            const b = i * 3;
            let dx = p[b] - p[a];
            let dy = p[b + 1] - p[a + 1];
            let dz = p[b + 2] - p[a + 2];
            const distance = Math.hypot(dx, dy, dz) || 1e-6;
            const pinnedTail = !strand.released && i === NODES - 1;
            const slack = !strand.released && distance < segment;
            if (slack) continue;
            const diff = (distance - segment) / distance;
            dx *= diff;
            dy *= diff;
            dz *= diff;
            if (i === 1) {
              if (!pinnedTail) {
                p[b] -= dx;
                p[b + 1] -= dy;
                p[b + 2] -= dz;
              }
            } else if (pinnedTail) {
              p[a] += dx;
              p[a + 1] += dy;
              p[a + 2] += dz;
            } else {
              p[a] += dx * 0.5;
              p[a + 1] += dy * 0.5;
              p[a + 2] += dz * 0.5;
              p[b] -= dx * 0.5;
              p[b + 1] -= dy * 0.5;
              p[b + 2] -= dz * 0.5;
            }
          }
        }
        if (strand.released && slurpTime < 0.5) {
          strand.dripIn -= h;
          if (strand.dripIn <= 0) {
            strand.dripIn = 0.25 + random() * 0.7;
            const o = (NODES - 1) * 3;
            if (p[o + 1] > surfaceY + 0.01) spawnDrip(p[o], p[o + 1], p[o + 2]);
          }
        }
      }
    }
  }

  function point(points, index, out) {
    const i = Math.min(NODES - 1, Math.max(0, index)) * 3;
    return out.set(points[i], points[i + 1], points[i + 2]);
  }

  function writeStrands() {
    let cursor = 0;
    let any = false;
    for (let s = 0; s < count; s++) {
      const strand = strands[s];
      if (!strand.live) {
        positions.fill(0, cursor, cursor + SAMPLES * radial * 3);
        cursor += SAMPLES * radial * 3;
        continue;
      }
      any = true;
      const p = strand.points;
      for (let k = 0; k < SAMPLES; k++) {
        const f = k / SUB;
        const i = Math.min(NODES - 2, Math.floor(f));
        const t = f - i;
        point(p, i - 1, _a);
        point(p, i, _b);
        point(p, i + 1, _c);
        point(p, i + 2, _d);
        const t2 = t * t;
        const t3 = t2 * t;
        const w0 = -0.5 * t3 + t2 - 0.5 * t;
        const w1 = 1.5 * t3 - 2.5 * t2 + 1;
        const w2 = -1.5 * t3 + 2 * t2 + 0.5 * t;
        const w3 = 0.5 * t3 - 0.5 * t2;
        const cx = _a.x * w0 + _b.x * w1 + _c.x * w2 + _d.x * w3;
        const cy = _a.y * w0 + _b.y * w1 + _c.y * w2 + _d.y * w3;
        const cz = _a.z * w0 + _b.z * w1 + _c.z * w2 + _d.z * w3;
        _z.set(_c.x - _b.x, _c.y - _b.y, _c.z - _b.z);
        if (_z.lengthSq() < 1e-8) _z.set(0, -1, 0);
        _z.normalize();
        if (Math.abs(_z.x) < 0.9) _x.set(1, 0, 0);
        else _x.set(0, 0, 1);
        _y.crossVectors(_z, _x).normalize();
        _x.crossVectors(_y, _z);
        const end = k / (SAMPLES - 1);
        const radius = thickness * (1 - 0.35 * smooth(0.8, 1, end)) * smooth(0.03, 0.3, strand.scale);
        for (let j = 0; j < radial; j++) {
          const angle = (j / radial) * 6.283185;
          const ca = Math.cos(angle);
          const sa = Math.sin(angle);
          const nx = _x.x * ca + _y.x * sa;
          const ny = _x.y * ca + _y.y * sa;
          const nz = _x.z * ca + _y.z * sa;
          positions[cursor] = cx + nx * radius;
          positions[cursor + 1] = cy + ny * radius;
          positions[cursor + 2] = cz + nz * radius;
          normals[cursor] = nx;
          normals[cursor + 1] = ny;
          normals[cursor + 2] = nz;
          cursor += 3;
        }
      }
    }
    strandMesh.visible = any;
    if (any) {
      positionAttribute.needsUpdate = true;
      normalAttribute.needsUpdate = true;
    }
  }

  function updateDrips(dt) {
    let n = 0;
    for (const drip of drips) {
      if (!drip.alive) continue;
      drip.life -= dt;
      drip.velocity.y -= 9.8 * dt;
      drip.position.addScaledVector(drip.velocity, dt);
      if (drip.life <= 0 || drip.position.y < surfaceY) {
        drip.alive = false;
        continue;
      }
      const stretch = 1 + Math.min(2.2, Math.abs(drip.velocity.y) * 0.9);
      _scale.set(drip.size, drip.size * stretch, drip.size);
      _m.compose(drip.position, _q.identity(), _scale);
      dripMesh.setMatrixAt(n++, _m);
    }
    dripMesh.count = n;
    if (n > 0) dripMesh.instanceMatrix.needsUpdate = true;
  }

  function setPinch(amount) {
    for (const item of pivots) {
      const angle = 0.035 * (1 - amount) - item.close * amount;
      item.pivot.quaternion.setFromAxisAngle(item.axis, angle);
    }
  }

  function findBowl(play) {
    const given = play.bowl;
    if (!given) return null;
    const object = given.isObject3D ? given : given.object;
    if (!object) return null;
    return {
      object,
      position: object.position.clone(),
      quaternion: object.quaternion.clone(),
      radius: given.shape?.outer ?? 0.11,
      height: given.shape?.rimY ?? 0.09,
    };
  }

  function finish() {
    if (!active) return;
    const done = active;
    active = null;
    if (done.carried) {
      done.carried.object.position.copy(done.carried.position);
      done.carried.object.quaternion.copy(done.carried.quaternion);
    }
    wisp?.setActive(false);
    done.resolve();
  }

  function update(dt, t) {
    dt = Math.min(Math.max(dt, 0), 0.05);
    clock = t ?? clock + dt;
    if (mode === "none" || !holder || (mode === "socket" && !holder.parent)) {
      root.visible = false;
      return;
    }
    root.visible = held || active !== null;
    restPose(_restTip, _hand);

    let wantPinch = 0;
    let slurpTime = -1;
    let clumpSize = 0;
    let weight = 0;
    _tip.copy(_restTip);

    if (active) {
      active.time += dt;
      const k = active.duration / (active.sip ? SIP.end : EAT.end);
      const time = active.time / k;
      worldOf(active.from, _from);
      let hasMouth = worldOf(active.to, _to) !== null;
      if (mode === "camera") {
        camera.updateWorldMatrix(true, false);
        if (!hasMouth) _to.set(0, -0.105, -0.15).applyMatrix4(camera.matrixWorld);
        _show.set(0.01, -0.012, -0.29).applyMatrix4(camera.matrixWorld);
        hasMouth = true;
      } else {
        if (!hasMouth) _to.copy(_from).add(_a.set(0, 0.3, 0.2));
        _show.copy(_to);
      }

      if (active.sip) {
        const raise = Math.min(smooth(0, SIP.raise, time), 1 - smooth(SIP.lower, SIP.end - 0.1, time));
        if (mode === "camera") {
          _a.set(0.16, -0.16, 0.02).applyQuaternion(camera.getWorldQuaternion(_q));
          _tip.addScaledVector(_a, raise);
          _hand.addScaledVector(_a, raise);
        }
        const carried = active.carried;
        if (carried) {
          const drink = smooth(SIP.raise * 0.5, SIP.raise + 0.35, time) * (1 - smooth(SIP.lower - 0.2, SIP.end - 0.25, time));
          _a.copy(_to).sub(carried.position);
          _a.y = 0;
          if (_a.lengthSq() < 1e-6) _a.set(0, 0, 1);
          _a.normalize();
          _b.set(0, 1, 0).cross(_a).normalize();
          const angle = (0.2 + 0.36 * drink + 0.03 * Math.sin(time * 9) * drink) * raise;
          _q.setFromAxisAngle(_b, angle);
          _c.copy(_a).multiplyScalar(carried.radius * 0.96);
          _c.y = carried.height;
          _c.applyQuaternion(_q);
          _d.copy(_to).sub(_c);
          carried.object.position.lerpVectors(carried.position, _d, raise);
          carried.object.quaternion.copy(_q).multiply(carried.quaternion);
        }
        if (active.time >= active.duration) finish();
      } else {
        surfaceY = _from.y;
        const dip = smooth(0, EAT.dip, time);
        const lift = smooth(EAT.pinch, EAT.mouth, time);
        const back = smooth(EAT.slurp, EAT.end, time);
        _a.copy(_from);
        _a.y -= 0.007;
        _tip.lerpVectors(_restTip, _a, dip);
        if (time > EAT.dip && time < EAT.pinch + 0.1) {
          const stir = Math.sin(((time - EAT.dip) / (EAT.pinch + 0.1 - EAT.dip)) * Math.PI);
          _tip.x += Math.sin(time * 26) * 0.004 * stir;
          _tip.z += Math.cos(time * 22) * 0.004 * stir;
        }
        if (lift > 0) {
          _b.lerpVectors(_from, _show, 0.22);
          _b.y = _from.y + Math.max(0.1, (_show.y - _from.y) * 0.75);
          const u = lift;
          const v = 1 - u;
          _tip.set(
            v * v * _a.x + 2 * v * u * _b.x + u * u * _show.x,
            v * v * _a.y + 2 * v * u * _b.y + u * u * _show.y,
            v * v * _a.z + 2 * v * u * _b.z + u * u * _show.z,
          );
          _tip.lerp(_to, smooth(EAT.mouth + 0.22, EAT.slurp - 0.05, time));
        }
        if (back > 0) _tip.lerp(_restTip, back);
        wantPinch = smooth(EAT.dip - 0.06, EAT.pinch - 0.02, time) * (1 - smooth(EAT.slurp - 0.1, EAT.slurp + 0.15, time));
        weight = smooth(0, 0.22, time) * (1 - smooth(EAT.slurp + 0.1, EAT.end, time));
        if (time >= EAT.pinch - 0.04 && !active.grabbed) {
          active.grabbed = true;
          tipWorld.copy(_tip);
          lastTip.copy(_tip);
          startStrands(_from);
          wisp?.setActive(true);
          wisp?.setRate(1);
        }
        if (active.grabbed) {
          if (time >= EAT.mouth - 0.05) slurpTime = (time - (EAT.mouth - 0.05)) * k;
          clumpSize = 1 - smooth(EAT.mouth + 0.15, EAT.slurp - 0.15, time);
          if (time > EAT.pinch + (EAT.mouth - EAT.pinch) * 0.7)
            for (const strand of strands) strand.released = true;
          wisp?.setRate(clumpSize);
        }
        if (active.time >= active.duration) {
          strandsOn = false;
          for (const strand of strands) strand.live = false;
          finish();
        }
      }
    }

    pinch += (wantPinch - pinch) * Math.min(1, dt * 22);
    setPinch(pinch);

    if (mode === "camera") {
      _a.copy(_hand).sub(_tip);
      camera.getWorldQuaternion(_q2);
      _b.set(0.25, 1, 0).normalize().applyQuaternion(_q2);
      basis(orientation, _a, _b);
      _grip.copy(_tip).addScaledVector(_a.normalize(), tipReach);
    } else {
      holder.matrixWorld.decompose(_grip, _q2, _scale);
      orientation.copy(_q2);
      if (weight > 0) {
        _a.copy(_grip).sub(_tip);
        if (_a.lengthSq() > 1e-6) {
          _b.set(0, 1, 0).applyQuaternion(_q2);
          basis(_q, _a, _b);
          orientation.slerp(_q, weight);
          _c.copy(_tip).addScaledVector(_a.normalize(), tipReach).sub(_grip);
          const far = _c.length();
          if (far > 0.14) _c.multiplyScalar(0.14 / far);
          _grip.addScaledVector(_c, weight);
        }
      }
    }
    sticks.position.copy(_grip);
    sticks.quaternion.copy(orientation);
    _a.set(0, 0, -tipReach).applyQuaternion(orientation).add(_grip);
    if (dt > 0) tipVelocity.copy(_a).sub(lastTip).divideScalar(dt);
    lastTip.copy(_a);
    tipWorld.copy(_a);

    clump.visible = clumpSize > 0.02;
    if (clump.visible) {
      clump.position.copy(tipWorld);
      clump.quaternion.copy(orientation);
      clump.scale.copy(clumpScale).multiplyScalar(clumpSize);
      steamAnchor.position.copy(tipWorld);
    }
    if (strandsOn && dt > 0) simulate(dt, slurpTime);
    writeStrands();
    updateDrips(dt);
  }

  function place(nextMode, nextHolder) {
    mode = nextMode;
    holder = nextHolder;
    thickness = nextMode === "camera" ? STRAND_RADIUS.camera : STRAND_RADIUS.hand;
    root.visible = true;
  }

  return {
    object: root,
    chopsticks: sticks,
    attach(handSocket) {
      if (!handSocket) return;
      camera = null;
      place("socket", handSocket);
    },
    attachToCamera(target) {
      if (!target) return;
      camera = target;
      place("camera", target);
    },
    setHeld(value) {
      held = Boolean(value);
    },
    get busy() {
      return active !== null;
    },
    play({ from, to = null, duration, sip = false, bowl = null } = {}) {
      finish();
      strandsOn = false;
      for (const strand of strands) strand.live = false;
      return new Promise((resolve) => {
        active = {
          from,
          to,
          sip: Boolean(sip),
          duration: duration ?? (sip ? SIP.end : EAT.end),
          time: 0,
          grabbed: false,
          carried: sip ? findBowl({ bowl }) : null,
          resolve,
        };
        if (mode === "none" || !from) finish();
      });
    },
    update,
    dispose() {
      finish();
      wisp?.dispose();
      scene.remove(root);
      strandGeometry.dispose();
      dripGeometry.dispose();
      dripMaterial.dispose();
      dripMesh.dispose();
    },
  };
}
