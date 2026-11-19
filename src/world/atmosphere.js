import * as THREE from "three";
import { mesh, random } from "./geometry.js";

export function createAtmosphere() {
  const root = new THREE.Group();
  const rng = random(423);
  const rainCount = 480;
  const vertices = new Float32Array(rainCount * 6);
  const seeds = Array.from({ length: rainCount }, () => [
    (rng() - 0.5) * 24,
    rng() * 12,
    (rng() - 0.5) * 20,
    3 + rng() * 4,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  const rain = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({
      color: "#d4e4dd",
      transparent: true,
      opacity: 0.27,
      depthWrite: false,
    }),
  );
  rain.frustumCulled = false;
  root.add(rain);
  const rippleMaterial = new THREE.MeshBasicMaterial({
    color: "#d2dfcc",
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ripples = Array.from({ length: 18 }, () => {
    const ring = mesh(
      root,
      new THREE.RingGeometry(0.16, 0.17, 32),
      rippleMaterial,
      [(rng() - 0.5) * 10, 0.015, rng() * 10 - 3],
    );
    ring.rotation.x = -Math.PI / 2;
    ring.userData.offset = rng();
    return ring;
  });
  const steamRoot = new THREE.Group();
  const puffMaterial = new THREE.ShaderMaterial({
    uniforms: {
      opacity: { value: 1 },
      tint: { value: new THREE.Color("#fff1d9") },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float opacity; uniform vec3 tint;
      void main() {
        vec2 p = (vUv - .5) * 2.;
        float cloud = pow(max(0., 1. - dot(p, p)), 2.5);
        gl_FragColor = vec4(tint, cloud * opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const steamGeometry = new THREE.PlaneGeometry(1, 1);
  const puffs = Array.from({ length: 25 }, (_, i) => {
    const surface = puffMaterial.clone();
    const puff = mesh(steamRoot, steamGeometry, surface);
    puff.userData.offset = i / 25;
    puff.userData.seed = rng() * Math.PI * 2;
    return puff;
  });
  puffMaterial.dispose();
  root.add(steamRoot);
  const breathRoot = new THREE.Group();
  const breath = mesh(breathRoot, steamGeometry, puffs[0].material.clone());
  root.add(breathRoot);
  return {
    root,
    steamRoot,
    update(time, camera, interior, phase, remaining) {
      rain.material.opacity = 0.26 * (1 - interior * 0.8);
      for (let i = 0; i < rainCount; i++) {
        const [x, y, z, speed] = seeds[i];
        const height = (((y - time * speed) % 12) + 12) % 12;
        const offset = i * 6;
        vertices[offset] = x;
        vertices[offset + 1] = height;
        vertices[offset + 2] = z;
        vertices[offset + 3] = x - 0.035;
        vertices[offset + 4] = height + 0.19;
        vertices[offset + 5] = z;
      }
      geometry.attributes.position.needsUpdate = true;
      for (const ring of ripples) {
        const age = (time * 0.55 + ring.userData.offset) % 1;
        ring.scale.setScalar(0.25 + age * 2.6);
        ring.visible = interior < 0.6 && age < 0.8;
      }
      steamRoot.visible = interior > 0.02 && phase !== "finished";
      for (const puff of puffs) {
        const age =
          (time * (phase === "cooking" ? 0.3 : 0.21) + puff.userData.offset) %
          1;
        const seed = puff.userData.seed;
        puff.position.set(
          Math.sin(seed + age * 4) * (0.12 + age * 0.29),
          2.04 + age * 1.75,
          Math.cos(seed + age * 2) * 0.22,
        );
        puff.scale.set(0.11 + age * 0.65, 0.28 + age * 0.92, 1);
        puff.quaternion.copy(camera.quaternion);
        puff.material.uniforms.opacity.value =
          Math.sin(age * Math.PI) * 0.24 * interior * Math.max(0.15, remaining);
      }
      const breathAge = (time * 0.2) % 1;
      breathRoot.visible = interior < 0.15;
      breath.position.set(
        0.22 + breathAge * 0.12,
        -0.4 + breathAge * 0.3,
        -1.4,
      );
      breath.scale.setScalar(0.18 + breathAge * 0.6);
      breath.material.uniforms.opacity.value =
        Math.sin(breathAge * Math.PI) * 0.17;
      breath.quaternion.identity();
      breathRoot.position.copy(camera.position);
      breathRoot.quaternion.copy(camera.quaternion);
    },
  };
}

export function createBowlShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(64, 64, 3, 64, 64, 62);
  gradient.addColorStop(0, "rgba(56,29,18,.84)");
  gradient.addColorStop(0.42, "rgba(65,30,17,.48)");
  gradient.addColorStop(1, "rgba(72,37,21,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 2),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0.09, 1.23, 0.025);
  return shadow;
}
