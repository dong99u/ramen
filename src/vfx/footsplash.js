import * as THREE from "three";

const POOL = { low: 24, medium: 48, high: 48 };
const HIDE = "vec4(2., 2., 2., 1.)";

const COMMON = /* glsl */ `
attribute vec4 iAt;
attribute vec3 iLook;
uniform float uTime;
varying vec2 vUv;
varying float vU;
varying float vLevel;
`;

const RING_VERTEX = /* glsl */ `
${COMMON}
void main() {
  float u = (uTime - iAt.z) / max(iLook.x, .01);
  vec3 wp = vec3(iAt.x, .012, iAt.y) + vec3(position.x, 0., position.y) * 2. * iAt.w;
  vUv = position.xy * 2.;
  vU = u;
  vLevel = iLook.y;
  gl_Position = u >= 0. && u < 1. ? projectionMatrix * viewMatrix * vec4(wp, 1.) : ${HIDE};
}
`;

const RING_FRAGMENT = /* glsl */ `
uniform vec3 uTint;
varying vec2 vUv;
varying float vU;
varying float vLevel;
void main() {
  float r = length(vUv);
  float rad = mix(.12, .92, sqrt(vU));
  float wide = mix(.2, .06, vU);
  float band = smoothstep(wide, 0., abs(r - rad));
  float inner = smoothstep(wide * .8, 0., abs(r - rad * .5)) * .35 * smoothstep(.2, .45, vU);
  float a = (band + inner) * (1. - vU) * (1. - vU) * vLevel;
  gl_FragColor = vec4(uTint * a, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SPRAY_VERTEX = /* glsl */ `
${COMMON}
varying float vSeed;
void main() {
  float life = max(iLook.x * .55, .01);
  float u = (uTime - iAt.z) / life;
  float size = iLook.z;
  vec3 foot = vec3(iAt.x, 0., iAt.y);
  vec3 toEye = normalize(cameraPosition - foot);
  vec3 right = normalize(vec3(toEye.z, 0., -toEye.x));
  float rise = sin(min(u, 1.) * 2.2);
  vec3 wp = foot + right * position.x * size * 2.2 * (.5 + .5 * u)
    + vec3(0., (position.y + .5) * size * (.35 + rise), 0.);
  vUv = vec2(position.x * 2., position.y + .5);
  vU = u;
  vLevel = iLook.y;
  vSeed = iAt.z * 7.31;
  gl_Position = size > 0. && u >= 0. && u < 1. ? projectionMatrix * viewMatrix * vec4(wp, 1.) : ${HIDE};
}
`;

const SPRAY_FRAGMENT = /* glsl */ `
uniform vec3 uTint;
varying vec2 vUv;
varying float vU;
varying float vLevel;
varying float vSeed;
void main() {
  float angle = atan(vUv.x, vUv.y + .05);
  float streak = pow(abs(sin(angle * 5. + vSeed)), 5.);
  float fan = smoothstep(1.25, .2, abs(angle));
  float reach = length(vec2(vUv.x, vUv.y));
  float front = smoothstep(.0, .25, reach) * smoothstep(1., .55, reach);
  float a = streak * fan * front * (1. - vU) * vLevel;
  gl_FragColor = vec4(uTint * a * 1.2, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * What a guest's steps throw up from the wet ground: a ring that spreads from
 * each footfall, and from a running foot a short spray. Two draw calls over a
 * small pool that is reused in turn, whatever the number of guests.
 *
 * spawn({ x, z, radius, life, spray, level }) is one footfall: metres, seconds,
 * the height of the spray (0 for none) and 0..1 how much of it shows.
 */
export function createFootSplash({ scene, quality }) {
  const count = POOL[quality] ?? POOL.high;
  const at = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(-1e3), 4);
  const look = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  at.setUsage(THREE.DynamicDrawUsage);
  look.setUsage(THREE.DynamicDrawUsage);
  const quad = new THREE.PlaneGeometry(1, 1);
  const uniforms = {
    uTime: { value: 0 },
    uTint: { value: new THREE.Color(0.4, 0.47, 0.56) },
  };
  const meshes = [
    ["vfx_step_rings", RING_VERTEX, RING_FRAGMENT, 11],
    ["vfx_step_spray", SPRAY_VERTEX, SPRAY_FRAGMENT, 12],
  ].map(([name, vertexShader, fragmentShader, renderOrder]) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.getAttribute("position"));
    geometry.setAttribute("iAt", at);
    geometry.setAttribute("iLook", look);
    geometry.instanceCount = count;
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    scene.add(mesh);
    return mesh;
  });

  let next = 0;
  let time = 0;
  let spawned = 0;
  let last = null;

  return {
    spawn(splash) {
      at.setXYZW(next, splash.x, splash.z, time, splash.radius);
      look.setXYZ(next, splash.life, splash.level, splash.spray);
      at.needsUpdate = look.needsUpdate = true;
      next = (next + 1) % count;
      spawned += 1;
      last = splash;
    },
    update(_dt, t) {
      time = t % 3600;
      uniforms.uTime.value = time;
    },
    /** How many footfalls have been drawn, and the last of them. */
    get count() {
      return spawned;
    },
    get last() {
      return last;
    },
    dispose() {
      for (const mesh of meshes) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      quad.dispose();
    },
  };
}
