import { Color, Vector4 } from "three";
import {
  SNOW_OPEN,
  SNOW_PARS,
  defineSurface,
  geometryBox,
  hashString,
  makeSurface,
  specVariant,
} from "./core.js";

const PARS = SNOW_PARS + /* glsl */ `
uniform vec3 uPale;
uniform vec3 uDark;
uniform vec4 uWoodA;
uniform vec4 uWoodB;
uniform vec4 uWoodC;
uniform vec4 uWoodD;
struct BmWood { vec3 col; float rough; float h; float pores; };
BmWood bmWood( vec3 p ) {
  float axis = uWoodA.y;
  vec3 q = p * uWoodA.x;
  vec2 cross2 = ( axis < 0.5 ) ? q.yz : ( axis < 1.5 ? q.xz : q.xy );
  if ( uWoodD.x > 0.5 ) cross2 = cross2.yx;
  float along = ( axis < 0.5 ) ? q.x : ( axis < 1.5 ? q.y : q.z );
  vec3 grainAxis = ( axis < 0.5 ) ? vec3( 1, 0, 0 ) : ( axis < 1.5 ? vec3( 0, 1, 0 ) : vec3( 0, 0, 1 ) );
  float endgrain = pow( abs( dot( normalize( vBmONrm ), grainAxis ) ), 6.0 );
  float woodSeed = uWoodC.x;
  vec2 seed = vec2( woodSeed, woodSeed * 0.637 );
  float across = cross2.x + cross2.y * 0.63;
  vec2 grainP = vec2( across, along );
  vec3 broad = bmF( grainP * vec2( 0.92, 0.22 ) + seed );
  vec3 curl = bmF( grainP * vec2( 2.3, 0.38 ) + seed + 17.0 );

  #if BM_Q > 0
    vec2 kg = grainP / vec2( 1.85, 4.6 ) + seed * 0.19;
    vec2 ki = floor( kg ), kr = bmHash2( ki + seed ) * 2.0 - 1.0;
    vec2 kp = ( fract( kg ) - 0.5 - kr * 0.23 ) * vec2( 1.85, 4.6 );
    float hasKnot = step( 1.0 - uWoodB.w, bmHash( ki + seed * 2.7 ) );
    float knotR = length( kp * vec2( 1.0, 0.30 ) );
    vec2 edgeFade = smoothstep( vec2( 0.0 ), vec2( 0.15 ), fract( kg ) ) * smoothstep( vec2( 0.0 ), vec2( 0.15 ), 1.0 - fract( kg ) );
    float knotFlow = hasKnot * exp( - knotR * knotR * 21.0 ) * edgeFade.x * edgeFade.y;
    float knotCore = hasKnot * ( 1.0 - smoothstep( 0.026, 0.080, knotR ) );
  #else
    vec2 kp = vec2( 0.0 );
    float knotFlow = 0.0, knotCore = 0.0;
  #endif

  float pithDrift = ( broad.r - 0.5 ) * 0.72 + ( curl.r - 0.5 ) * 0.19;
  vec2 radial = cross2 + vec2( - pithDrift, uWoodA.w + 0.48 );
  radial.x += knotFlow * kp.x * 0.85;
  float radius = length( radial * vec2( 1.0, 0.56 ) );
  float growth = radius * uWoodA.z;
  growth += ( bmF( vec2( growth * 0.31, woodSeed + 4.2 ) ).r - 0.5 ) * 2.5;
  growth += ( curl.g - 0.5 ) * 0.80 + knotFlow * 0.60;
  float ring = floor( growth ), phase = fract( growth );
  float annual = bmF( vec2( ring * 0.73, woodSeed + 25.0 ) ).r;
  float lateWidth = 0.065 + annual * 0.21;
  float late = smoothstep( 0.94 - lateWidth, 0.97 - lateWidth, phase ) * ( 1.0 - smoothstep( 0.965, 1.0, phase ) );
  float ringPx = fwidth( growth );
  late = mix( late, lateWidth * 0.65, smoothstep( 0.16, 0.72, ringPx ) );
  float early = pow( clamp( phase, 0.0, 1.0 ), 1.6 );
  early = mix( early, 0.38, smoothstep( 0.18, 0.72, ringPx ) );

  float pores = 0.0, fibres = 0.0, rays = 0.0, checks = 0.0, vesselPx = 1.0;
  #if BM_Q > 0
    float fiberX = across + pithDrift * 0.25 + knotFlow * kp.x * 0.38;
    vec2 vesselP = mix( vec2( fiberX * 96.0, along * 7.5 ), cross2 * 88.0, endgrain );
    vec3 vessels = bmF( vesselP + seed );
    vesselPx = max( length( dFdx( vesselP ) ), length( dFdy( vesselP ) ) );
    pores = smoothstep( 0.59, 0.75, vessels.r ) * smoothstep( 0.40, 0.65, vessels.b );
    pores *= 1.0 - smoothstep( 0.22, 0.90, vesselPx );
    vec2 fibreP = vec2( fiberX * 230.0, along * 2.4 ) + seed;
    fibres = ( bmF( fibreP ).r - 0.5 ) * ( 1.0 - endgrain * 0.75 );
    float fibrePx = max( length( dFdx( fibreP ) ), length( dFdy( fibreP ) ) );
    fibres *= 1.0 - smoothstep( 0.18, 0.85, fibrePx );
    checks = smoothstep( 0.70, 0.82, curl.b ) * uWoodB.z;
    checks *= smoothstep( 0.46, 0.66, vessels.b ) * ( 1.0 - endgrain * 0.5 );
    checks *= 1.0 - smoothstep( 0.16, 0.65, vesselPx );
  #endif
  #if BM_Q > 1
    vec2 rayP = vec2( across * 13.0, along * 115.0 ) + seed + 31.0;
    vec3 rayField = bmF( rayP );
    rays = smoothstep( 0.64, 0.78, rayField.r ) * smoothstep( 0.42, 0.66, rayField.b ) * uWoodB.y;
    float rayPx = max( length( dFdx( rayP ) ), length( dFdy( rayP ) ) );
    rays *= 1.0 - smoothstep( 0.15, 0.65, rayPx );
  #endif

  float tone = 0.075 + late * 0.40 + early * 0.070 + pores * 0.25 - fibres * 0.16
             + ( broad.g - 0.5 ) * 0.23 + knotCore * 0.44 + knotFlow * 0.075;
  BmWood w;
  w.col = mix( uPale, uDark, clamp( tone, 0.035, 0.83 ) );
  w.col *= 0.93 + annual * 0.095 + ( curl.b - 0.5 ) * 0.045;
  w.col = mix( w.col, uDark * 0.68, checks * 0.33 );
  w.col = mix( w.col, uPale * 1.035, rays * 0.26 );
  w.col *= 1.0 - endgrain * ( 0.045 + pores * 0.10 );
  w.rough = 0.91 + late * 0.13 + pores * 0.19 + ( broad.b - 0.5 ) * 0.20
          - rays * 0.075 + knotCore * 0.10 + endgrain * 0.14;
  float ringRelief = 1.0 - smoothstep( 0.07, 0.24, ringPx );
  float poreRelief = 1.0 - smoothstep( 0.05, 0.18, vesselPx );
  float tool = ( bmF( vec2( along * 17.0, across * 0.4 ) + seed ).r - 0.5 ) * uWoodC.z;
  w.h = late * 0.20 * ringRelief - pores * 0.42 * poreRelief + fibres * 0.09
      + rays * 0.06 + tool * 0.045 - checks * 0.20;
  w.pores = pores;
  return w;
}
#ifdef BM_LACQUER
uniform vec4 uLacquer;
vec4 bmCounterFilm( vec3 p, vec3 n ) {
  vec3 an = abs( n );
  vec2 c = an.y > 0.6 ? p.xz : ( an.x > 0.6 ? p.zy : p.xy );
  float top = smoothstep( 0.6, 0.9, n.y );
  vec3 wipe = bmF( c * vec2( 5.0, 17.0 ) + 40.0 );
  vec3 cloud = bmF( c * 2.6 + 9.0 );
  float smear = smoothstep( 0.42, 0.75, wipe.g * 0.65 + cloud.r * 0.45 );
  vec2 dn = vec2( 0.0 );
  float drop = 0.0;
  #if BM_Q > 1
    vec2 g = c * 46.0, id = floor( g ), f = fract( g );
    vec2 h = bmHash2( id + 3.1 );
    float rad = 0.04 + 0.10 * h.x * h.x;
    vec2 d = f - 0.5 - ( h - 0.5 ) * 0.4;
    float dist = length( d );
    float px = max( length( dFdx( g ) ), length( dFdy( g ) ) );
    float alive = step( 1.0 - uLacquer.x * ( 0.25 + cloud.g * 0.7 ), bmHash( id + 7.7 ) ) * top;
    drop = ( 1.0 - smoothstep( rad - 0.04 - px, rad, dist ) ) * alive * ( 1.0 - smoothstep( 0.25, 0.9, px ) );
    dn = d / rad * drop * 0.32;
  #endif
  return vec4( dn, smear, drop );
}
#endif
`;

const ALBEDO = /* glsl */ `
BmWood bmW = bmWood( vBmOPos );
diffuseColor.rgb *= mix( vec3( 1.0 ), bmW.col, uWoodC.y );
#ifdef BM_LACQUER
  vec4 bmFilm = bmCounterFilm( vBmOPos, vBmONrm );
  diffuseColor.rgb *= 1.0 - bmFilm.w * 0.12;
#endif
` + SNOW_OPEN;

const SURFACE = /* glsl */ `
roughnessFactor = clamp( roughnessFactor * bmW.rough * uWoodC.w, 0.2, 1.0 );
roughnessFactor = mix( roughnessFactor, 0.92, bmSnowW );
`;

const NORMAL = /* glsl */ `
normal = bmBump( - vViewPosition, normal, bmW.h, uWoodB.x );
`;

const COAT_NORMAL = /* glsl */ `
#if defined( BM_LACQUER ) && defined( USE_CLEARCOAT )
  vec3 bmPeel = bmF( vBmOPos.xz * 57.0 + vBmOPos.y * 41.0 ).rgb - 0.5;
  clearcoatNormal = normalize( clearcoatNormal + normalMatrix * ( vec3( bmFilm.x, 0.0, bmFilm.y ) + bmPeel * uLacquer.z ) );
#endif
`;

const MATERIAL = /* glsl */ `
#if defined( BM_LACQUER ) && defined( USE_CLEARCOAT )
  material.clearcoatRoughness = clamp( material.clearcoatRoughness + bmFilm.z * uLacquer.y - bmFilm.w * 0.05 + bmW.pores * 0.05, 0.03, 1.0 );
#endif
`;

const BASE = defineSurface("wood", {
  pars: PARS,
  albedo: ALBEDO,
  surface: SURFACE,
  normal: NORMAL,
  coatNormal: COAT_NORMAL,
  material: MATERIAL,
});

const SPECIES = {
  cart: {
    ringFreq: 46,
    offAxis: 0.15,
    rays: 0.1,
    checks: 0.3,
    tool: 0.32,
    knots: 0.26,
    bump: 0.15,
    roughMul: 0.94,
    contrast: 1,
    coat: [0.12, 0.5],
    env: 0.7,
  },
  counter: {
    ringFreq: 38,
    offAxis: 0.0,
    rays: 0.3,
    checks: 0.04,
    tool: 0,
    knots: 0.12,
    bump: 0.05,
    roughMul: 1,
    contrast: 1.05,
    coat: [1, 0.13],
    env: 0.9,
    lacquer: true,
  },
  dark: {
    ringFreq: 36,
    offAxis: 0.3,
    rays: 0.3,
    checks: 0.18,
    tool: 0.15,
    knots: 0.2,
    bump: 0.13,
    roughMul: 0.9,
    contrast: 0.95,
    coat: [0.24, 0.36],
    env: 0.7,
  },
  plaque: {
    ringFreq: 60,
    offAxis: 0.7,
    rays: 0.12,
    checks: 0.03,
    tool: 0.1,
    knots: 0.08,
    bump: 0.07,
    roughMul: 0.95,
    contrast: 0.7,
    coat: [0.1, 0.5],
    env: 0.6,
  },
};

const AXES = { x: 0, y: 1, z: 2 };
const variants = new Map();

const CROSS = [
  [1, 2],
  [0, 2],
  [0, 1],
];

/** Grain runs along the longest side; the widest face is cut flat-sawn. */
function grainFrame(mesh) {
  const box = geometryBox(mesh);
  const size = box
    ? [
        (box.max.x - box.min.x) * Math.abs(mesh.scale.x),
        (box.max.y - box.min.y) * Math.abs(mesh.scale.y),
        (box.max.z - box.min.z) * Math.abs(mesh.scale.z),
      ]
    : [1, 0.1, 0.5];
  const hint = mesh?.userData?.grain;
  let axis = 0;
  if (hint in AXES) axis = AXES[hint];
  else if (size[1] >= size[0] && size[1] >= size[2]) axis = 1;
  else if (size[2] >= size[0] && size[2] >= size[1]) axis = 2;
  const [a, b] = CROSS[axis];
  return { axis, swap: size[a] < size[b] ? 1 : 0 };
}

function build(kind) {
  const species = SPECIES[kind];
  return {
    variant({ mesh }) {
      const bucket = mesh ? hashString(mesh.name + mesh.id) % 16 : 0;
      const frame = grainFrame(mesh);
      return `${frame.axis}:${frame.swap}:${bucket}`;
    },
    make({ ctx, source, mesh }) {
      const { axis, swap } = grainFrame(mesh);
      const bucket = mesh ? hashString(mesh.name + mesh.id) % 16 : 0;
      const mapped = Boolean(source?.map);
      const grainScale = 4;
      const lacquer = Boolean(species.lacquer);
      const spec = lacquer
        ? specVariant(variants, BASE, "lacquer", { BM_LACQUER: "" })
        : BASE;
      const strength = (mapped ? 0.55 : 1) * species.contrast;
      const material = makeSurface(ctx, source, spec, {
        uPale: { value: new Color(1.15, 1.1, 1.01) },
        uDark: { value: new Color(0.5, 0.42, 0.34) },
        uWoodA: {
          value: new Vector4(grainScale, axis, species.ringFreq, species.offAxis),
        },
        uWoodB: {
          value: new Vector4(
            (species.bump * 0.02) / grainScale,
            species.rays,
            species.checks,
            species.knots,
          ),
        },
        uWoodC: {
          value: new Vector4(
            (bucket + 1) * 7.113 + axis * 3.3,
            strength,
            species.tool,
            species.roughMul,
          ),
        },
        uWoodD: { value: new Vector4(swap, 0, 0, 0) },
        ...(lacquer ? { uLacquer: { value: new Vector4(0.08, 0.04, 0.012, 0) } } : {}),
      });
      material.ior = 1.43;
      material.specularIntensity = 0.72;
      material.metalness = 0;
      const coated = ctx.q === 2 || (ctx.q === 1 && species.coat[0] > 0.5) || lacquer;
      if (coated) {
        material.clearcoat = species.coat[0];
        material.clearcoatRoughness = species.coat[1];
      }
      if (lacquer) {
        material.roughness = 0.62;
        material.specularIntensity = 0.45;
        if (ctx.q === 0) {
          material.clearcoat = 0;
          material.roughness = 0.16;
        }
      }
      material.surfaceUniforms.bmEnv.value.set(species.env, lacquer ? 1.15 : 0.8);
      return material;
    },
  };
}

export const woodBuilders = {
  M_wood_cart: build("cart"),
  M_wood_counter: build("counter"),
  M_wood_dark: build("dark"),
  M_wood_plaque: build("plaque"),
};
