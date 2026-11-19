import * as THREE from "three";

export const NIGHT = {
  fog: 0x121a33,
  fogDensity: 0.034,
  skyTop: 0x05070f,
  skyHorizon: 0x1c2748,
  cityGlow: 0x4a3a5c,
};

function gradientDome({ top, horizon, glow, radius }) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(top) },
      horizon: { value: new THREE.Color(horizon) },
      glow: { value: new THREE.Color(glow) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, horizon, glow;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 c = mix(horizon, top, smoothstep(0.0, 0.55, h));
        c = mix(c, horizon * 0.5, smoothstep(0.0, -0.4, h));
        float haze = exp(-abs(h) * 7.0);
        c += glow * haze * (0.35 + 0.25 * vDir.z);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 12), material);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return dome;
}

/**
 * Cold overcast night with one warm source where the cart stands, baked into a
 * small PMREM so wet stone, steel and broth have something to mirror.
 */
export function createEnvironment({ renderer, scene }) {
  scene.fog = new THREE.FogExp2(NIGHT.fog, NIGHT.fogDensity);
  scene.background = new THREE.Color(NIGHT.fog);

  const dome = gradientDome({
    top: NIGHT.skyTop,
    horizon: NIGHT.skyHorizon,
    glow: NIGHT.cityGlow,
    radius: 120,
  });
  scene.add(dome);

  const bake = new THREE.Scene();
  bake.add(
    gradientDome({
      top: 0x0b1022,
      horizon: 0x26335e,
      glow: 0x3d3350,
      radius: 40,
    }),
  );
  const card = (color, strength, w, h, x, y, z) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(strength),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 1, 0);
    bake.add(mesh);
  };
  card(0xffb060, 9, 3.2, 1.6, 0, 2.6, -5);
  card(0xff5a32, 7, 0.9, 1.2, 3.6, 2.4, -3);
  card(0xff8a48, 5, 0.8, 0.8, -4, 2.2, -2.5);
  card(0x7a96ff, 1.4, 14, 5, 0, 12, 6);
  card(0xffd9a0, 3, 0.7, 1.2, -6, 3, 9);
  card(0xff6a40, 3, 0.6, 0.9, 6, 3, 14);

  const targets = [];
  function rebake() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(bake, 0.035, 0.1, 80);
    pmrem.dispose();
    targets.push(target);
    scene.environment = target.texture;
    return target.texture;
  }
  rebake();
  scene.environmentIntensity = 0.55;

  const hemi = new THREE.HemisphereLight(0x5a72b8, 0x1a1420, 0.42);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0x8ea6ff, 0.55);
  moon.position.set(-6, 14, 9);
  moon.target.position.set(0, 0, 6);
  scene.add(moon, moon.target);

  return {
    dome,
    hemi,
    moon,
    /** Bakes the PMREM again after the GL context came back and returns the new texture. */
    rebake,
    follow(camera) {
      dome.position.copy(camera.position);
    },
    dispose() {
      for (const target of targets) target.dispose();
      bake.traverse((node) => {
        node.geometry?.dispose();
        node.material?.dispose();
      });
      scene.environment = null;
      dome.geometry.dispose();
      dome.material.dispose();
      scene.remove(dome, hemi, moon, moon.target);
    },
  };
}
