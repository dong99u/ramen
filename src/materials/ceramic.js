import { Vector4 } from "three";
import { defineSurface, hashString, luminance, makeSurface } from "./core.js";

const PORCELAIN = defineSurface("porcelain", {
  pars: /* glsl */ `
uniform vec4 uGlaze;
`,
  albedo: /* glsl */ `
vec2 bmGp = vBmOPos.xy * 610.0 + vBmOPos.z * 377.0;
vec3 bmSpeck = bmF( bmGp );
vec3 bmPool = bmF( vBmOPos.xz * 31.0 + vBmOPos.y * 19.0 );
float bmGpx = max( length( dFdx( bmGp ) ), length( dFdy( bmGp ) ) );
float bmDots = smoothstep( 0.80, 0.87, bmSpeck.r ) * smoothstep( 0.45, 0.6, bmSpeck.b ) * ( 1.0 - smoothstep( 0.3, 1.0, bmGpx ) );
diffuseColor.rgb *= 1.0 - bmDots * uGlaze.x * 0.55;
diffuseColor.rgb *= 1.0 + ( bmPool.g - 0.5 ) * 0.16 * uGlaze.y;
`,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor + ( bmPool.r - 0.5 ) * 0.08 + bmDots * 0.2, 0.05, 1.0 );
`,
  coatNormal: /* glsl */ `
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize( clearcoatNormal + normalMatrix * ( bmF( vBmOPos.xy * 93.0 + vBmOPos.z * 71.0 ).rgb - 0.5 ) * uGlaze.z );
#endif
`,
  material: /* glsl */ `
bmWrap = vec3( uGlaze.w );
`,
});

const GLASS = defineSurface("glass", {
  pars: /* glsl */ `
uniform vec4 uGlass;
`,
  surface: /* glsl */ `
vec3 bmSmudge = bmF( vBmOPos.xy * 22.0 + vBmOPos.z * 17.0 );
roughnessFactor = clamp( roughnessFactor + smoothstep( 0.5, 0.8, bmSmudge.g ) * uGlass.y, 0.02, 1.0 );
`,
  final: /* glsl */ `
float bmNV = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
float bmFres = pow( 1.0 - bmNV, 4.0 );
float bmGlint = bmLuma( reflectedLight.directSpecular + reflectedLight.indirectSpecular );
diffuseColor.a = clamp( uGlass.x + bmFres * 0.7 + bmGlint * uGlass.z + bmWet * uGlass.w * smoothstep( 0.45, 0.7, bmSmudge.r ) * 0.2, 0.0, 1.0 );
`,
});

const EMIT = defineSurface("emit", {
  pars: /* glsl */ `
uniform vec4 uEmit;
`,
  emissive: /* glsl */ `
float bmNV = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
totalEmissiveRadiance *= uEmit.x * mix( 1.0, 0.5 + 0.95 * bmNV * bmNV, uEmit.y ) * mix( 1.0, bmFlick[ int( uEmit.z ) ], uEmit.w );
`,
});

const GLAZES = [
  { match: ["black", "dark", "tenmoku", "iron"], speckle: 0.9, pool: 1.4, peel: 0.02, wrap: 0, body: 0.3 },
  { match: ["celadon", "green", "blue", "indigo"], speckle: 0.35, pool: 1.2, peel: 0.02, wrap: 0.12, body: 0.3 },
  { match: ["red", "shu", "orange"], speckle: 0.2, pool: 1, peel: 0.018, wrap: 0.06, body: 0.3 },
  { match: [], speckle: 0.3, pool: 0.7, peel: 0.016, wrap: 0.2, body: 0.32 },
];

const porcelain = {
  variant() {
    return "";
  },
  make({ ctx, source, suffix }) {
    const glaze =
      GLAZES.find((entry) => entry.match.some((word) => suffix.includes(word))) ??
      GLAZES[GLAZES.length - 1];
    const material = makeSurface(ctx, source, PORCELAIN, {
      uGlaze: { value: new Vector4(glaze.speckle, glaze.pool, glaze.peel, glaze.wrap) },
    });
    material.metalness = 0;
    material.ior = 1.5;
    if (ctx.q > 0) {
      material.roughness = Math.min(material.roughness, glaze.body);
      material.clearcoat = 1;
      material.clearcoatRoughness = 0.045;
    } else {
      material.roughness = 0.14;
    }
    material.surfaceUniforms.bmEnv.value.set(0.9, 1.2);
    return material;
  },
};

const glass = {
  variant() {
    return "";
  },
  make({ ctx, source }) {
    const material = makeSurface(ctx, source, GLASS, {
      uGlass: { value: new Vector4(0.16, 0.12, 1.4, 1) },
    });
    const base = Math.min(source?.transparent ? source.opacity : 0.16, 0.6);
    material.surfaceUniforms.uGlass.value.x = Math.max(base, 0.08);
    material.transparent = true;
    material.opacity = 1;
    material.depthWrite = false;
    material.metalness = 0;
    material.roughness = Math.min(material.roughness, 0.06);
    material.ior = 1.5;
    material.surfaceUniforms.bmEnv.value.set(1.6, 1);
    return material;
  },
};

const LAMPS = [
  { match: ["bulb", "lamp"], boost: 3, shape: 1, flicker: 0.6 },
  { match: ["neon", "tube"], boost: 2.4, shape: 0.5, flicker: 0.25 },
  { match: ["stove", "fire", "flame", "ember", "coal"], boost: 2.5, shape: 0.3, flicker: 1 },
  { match: ["vending"], boost: 0.6, shape: 0, flicker: 0.08 },
  { match: ["window", "panel", "screen", "sign"], boost: 1.15, shape: 0, flicker: 0.08 },
  { match: [], boost: 1.6, shape: 0.3, flicker: 0.15 },
];

const emit = {
  variant({ mesh }) {
    return mesh ? String(hashString(mesh.name + mesh.id) % 8) : "0";
  },
  make({ ctx, source, mesh, suffix }) {
    const lamp =
      LAMPS.find((entry) => entry.match.some((word) => suffix.includes(word))) ??
      LAMPS[LAMPS.length - 1];
    const channel = mesh ? hashString(mesh.name + mesh.id) % 8 : 0;
    const material = makeSurface(ctx, source, EMIT, {
      uEmit: {
        value: new Vector4(lamp.boost * ctx.emissiveBoost, lamp.shape, channel, lamp.flicker),
      },
    });
    if (luminance(material.emissive) < 0.004) {
      material.emissive.copy(material.color);
      if (!material.emissiveMap && material.map) material.emissiveMap = material.map;
    }
    material.emissiveIntensity = Math.max(material.emissiveIntensity, 1);
    material.color.multiplyScalar(0.25);
    material.metalness = 0;
    material.roughness = Math.max(material.roughness, 0.35);
    material.userData.flickerChannel = channel;
    if (mesh) mesh.userData.flickerChannel = channel;
    return material;
  },
};

export const ceramicBuilders = {
  M_porcelain: porcelain,
  M_glass: glass,
  M_emit: emit,
};
