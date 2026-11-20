import {
  Color,
  CustomBlending,
  FrontSide,
  OneFactor,
  OneMinusSrcAlphaFactor,
  SrcAlphaFactor,
  Vector3,
  Vector4,
  ZeroFactor,
} from "three";
import { BROTH_LAMP } from "./broth.js";
import { defineSurface, makeSurface } from "./core.js";

const FOOD_PARTS = {
  pars: /* glsl */ `
uniform vec3 uFoodWrap;
uniform vec3 uFoodThrough;
uniform vec4 uFoodA;
uniform vec4 uFoodLamp;
`,
  albedo: /* glsl */ `
vec3 bmTone = bmF( vBmOPos.xy * 140.0 + vBmOPos.z * 97.0 );
diffuseColor.rgb = bmSat( diffuseColor.rgb, uFoodA.x ) * ( 1.0 + ( bmTone.g - 0.5 ) * uFoodA.z );
`,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor + ( bmTone.r - 0.5 ) * uFoodA.w, 0.04, 1.0 );
`,
  coatNormal: /* glsl */ `
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize( clearcoatNormal + normalMatrix * ( bmF( vBmOPos.zy * 310.0 + vBmOPos.x * 230.0 ).rgb - 0.5 ) * uFoodA.y );
#endif
`,
  material: /* glsl */ `
bmWrap = uFoodWrap;
bmTransmit = uFoodThrough * diffuseColor.rgb;
`,
  lit: /* glsl */ `
vec3 bmHalf = normalize( normalize( vViewPosition ) + normalize( ( viewMatrix * vec4( uFoodLamp.xyz, 0.0 ) ).xyz ) );
float bmNH = max( dot( normal, bmHalf ), 0.0 );
float bmWetLobe = pow( bmNH, 700.0 ) * 2.6 + pow( bmNH, 90.0 ) * 0.22;
reflectedLight.directSpecular += vec3( 1.0, 0.86, 0.66 ) * ( bmWetLobe * uFoodLamp.w * ( 0.55 + 0.9 * bmTone.b ) );
`,
};

const FOOD = defineSurface("food", FOOD_PARTS);

/**
 * Food seen through the broth it lies in. Only what is under the liquid is
 * drawn, tinted by the length of liquid the eye looks through and fading out
 * with it. `uFoodLiquid` is what a millimetre of the broth absorbs per colour
 * and how much it hides; `uFoodSurface` is the liquid's height in the mesh's
 * own space.
 *
 * Each sunk point is drawn where it is on screen but at the depth of the spot
 * on the surface it is seen through, a hair nearer the shallower it lies. So
 * it shows over the broth, the piece nearest the surface wins, and anything
 * that stands above the liquid still covers it.
 */
const SUNK = defineSurface("food-sunk", {
  ...FOOD_PARTS,
  vertexPars: /* glsl */ `
uniform float uFoodSurface;
varying float vBmSunk;
`,
  vertexEnd: /* glsl */ `
vBmSunk = ( uFoodSurface - position.y ) * bmScale.y;
if ( vBmSunk > 0.0 ) {
  float bmPlane = ( modelMatrix * vec4( 0.0, uFoodSurface, 0.0, 1.0 ) ).y;
  vec3 bmRay = vBmWPos - cameraPosition;
  float bmT = ( bmPlane - cameraPosition.y ) / min( bmRay.y, -1e-4 );
  vec3 bmSeen = cameraPosition + bmRay * bmT - normalize( bmRay ) * ( 0.0003 + 0.0016 * exp( - vBmSunk * 250.0 ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( bmSeen, 1.0 );
}
`,
  pars: /* glsl */ `${FOOD_PARTS.pars}
uniform vec4 uFoodLiquid;
varying float vBmSunk;
`,
  material: /* glsl */ `
bmWrap = vec3( 0.9 );
bmTransmit = uFoodThrough * diffuseColor.rgb;
`,
  final: /* glsl */ `
if ( vBmSunk < 0.0 ) discard;
vec3 bmUpward = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
float bmPath = vBmSunk * 1000.0 / max( dot( normalize( vViewPosition ), bmUpward ), 0.3 );
outgoingLight *= exp( - uFoodLiquid.rgb * bmPath );
diffuseColor.a = exp( - uFoodLiquid.a * bmPath );
`,
});

/**
 * A copy of a food material for the pass that shows it under the broth. The
 * mesh that wears it must draw after the broth it lies in.
 */
export function sunkFood(material, liquid) {
  if (!material?.surface) return null;
  const sunk = material.clone();
  sunk.surface = SUNK;
  sunk.surfaceUniforms.uFoodLiquid = { value: new Vector4(...liquid) };
  sunk.surfaceUniforms.uFoodSurface = { value: 0 };
  sunk.name = `${material.name}_sunk`;
  sunk.transparent = false;
  sunk.blending = CustomBlending;
  sunk.blendSrc = SrcAlphaFactor;
  sunk.blendDst = OneMinusSrcAlphaFactor;
  sunk.blendSrcAlpha = ZeroFactor;
  sunk.blendDstAlpha = OneFactor;
  sunk.side = FrontSide;
  sunk.clearcoat = 0;
  sunk.roughness = 0.85;
  return sunk;
}

/**
 * `gain` darkens a near-white topping so the counter lamp does not clip it.
 * `wet` is how strongly the lantern glints off the film of broth on a piece.
 */
const DEFAULT = {
  wet: 0.4,
  rough: [0.35, 0.6],
  coat: [0.4, 0.2],
  wrap: [0.35, 0.25, 0.18],
  through: [0.15, 0.08, 0.04],
  sat: 1.1,
  glisten: 0.12,
  tone: 0.14,
  roughVar: 0.14,
};

const PRESETS = [
  {
    match: ["mince"],
    wet: 0.25,
    rough: [0.5, 0.72],
    coat: [0.3, 0.3],
    wrap: [0.42, 0.26, 0.16],
    through: [0.12, 0.05, 0.02],
    sat: 1.0,
    glisten: 0.3,
    tone: 0.26,
    roughVar: 0.3,
  },
  {
    match: ["kimchi"],
    rough: [0.34, 0.55],
    coat: [0.42, 0.22],
    wrap: [0.4, 0.3, 0.2],
    through: [0.14, 0.08, 0.04],
    sat: 1.0,
    glisten: 0.22,
    tone: 0.14,
    roughVar: 0.16,
  },
  {
    match: ["chashu", "pork", "meat"],
    wet: 0.7,
    rough: [0.36, 0.58],
    coat: [0.6, 0.18],
    wrap: [0.36, 0.2, 0.14],
    through: [0.14, 0.05, 0.03],
    sat: 1.1,
    glisten: 0.26,
    tone: 0.2,
    roughVar: 0.2,
  },
  {
    match: ["yolk"],
    wet: 1,
    rough: [0.12, 0.24],
    coat: [1, 0.06],
    wrap: [0.6, 0.45, 0.15],
    through: [0.6, 0.3, 0.03],
    sat: 1.2,
    glisten: 0.03,
    tone: 0.04,
    roughVar: 0.04,
  },
  {
    match: ["ajitama", "egg"],
    wet: 0.8,
    gain: 0.76,
    rough: [0.28, 0.48],
    coat: [0.5, 0.12],
    wrap: [0.46, 0.4, 0.3],
    through: [0.3, 0.22, 0.1],
    sat: 1.0,
    glisten: 0.06,
    tone: 0.06,
    roughVar: 0.08,
  },
  {
    match: ["nori", "gim", "seaweed"],
    wet: 0.5,
    rough: [0.46, 0.7],
    coat: [0.3, 0.3],
    wrap: [0.05, 0.07, 0.05],
    through: [0.01, 0.04, 0.01],
    sat: 1.1,
    glisten: 0.3,
    tone: 0.3,
    roughVar: 0.3,
    sheen: [0.05, 0.4, 0x4f7a3e],
  },
  {
    match: ["bokchoy"],
    wet: 0.8,
    rough: [0.3, 0.5],
    coat: [0.65, 0.14],
    wrap: [0.4, 0.46, 0.26],
    through: [0.16, 0.24, 0.06],
    sat: 1.08,
    glisten: 0.1,
    tone: 0.12,
    roughVar: 0.12,
  },
  {
    match: ["scallion", "negi", "green", "leaf"],
    rough: [0.3, 0.5],
    coat: [0.5, 0.15],
    wrap: [0.3, 0.42, 0.2],
    through: [0.15, 0.3, 0.05],
    sat: 1.14,
    glisten: 0.1,
    tone: 0.16,
    roughVar: 0.12,
  },
  {
    match: ["butter"],
    rough: [0.2, 0.34],
    coat: [0.6, 0.1],
    wrap: [0.6, 0.55, 0.3],
    through: [0.5, 0.42, 0.12],
    sat: 1.1,
    glisten: 0.04,
    tone: 0.04,
    roughVar: 0.06,
  },
  {
    match: ["peanut"],
    wet: 0.3,
    rough: [0.4, 0.6],
    coat: [0.3, 0.3],
    wrap: [0.4, 0.34, 0.2],
    through: [0.16, 0.12, 0.05],
    sat: 1.15,
    glisten: 0.1,
    tone: 0.16,
    roughVar: 0.14,
  },
  {
    match: ["corn", "menma", "sprout"],
    rough: [0.26, 0.42],
    coat: [0.6, 0.12],
    wrap: [0.45, 0.4, 0.16],
    through: [0.34, 0.27, 0.05],
    sat: 1.18,
    glisten: 0.08,
    tone: 0.12,
    roughVar: 0.1,
  },
  {
    match: ["kimchi", "benishoga", "chili", "chilli", "ginger"],
    rough: [0.25, 0.45],
    coat: [0.7, 0.12],
    wrap: [0.3, 0.14, 0.1],
    through: [0.14, 0.04, 0.02],
    sat: 1.06,
    glisten: 0.2,
    tone: 0.2,
    roughVar: 0.14,
  },
  {
    match: ["kikurage", "mushroom"],
    rough: [0.2, 0.35],
    coat: [0.8, 0.1],
    wrap: [0.12, 0.1, 0.08],
    through: [0.05, 0.03, 0.02],
    sat: 1,
    glisten: 0.12,
    tone: 0.2,
    roughVar: 0.1,
  },
  {
    match: ["naruto", "kamaboko"],
    gain: 0.86,
    rough: [0.4, 0.55],
    coat: [0.35, 0.2],
    wrap: [0.4, 0.35, 0.3],
    through: [0.2, 0.15, 0.12],
    sat: 1.1,
    glisten: 0.05,
    tone: 0.04,
    roughVar: 0.06,
  },
];

/**
 * Cooked noodles just out of the broth: a starchy, faintly translucent strand
 * under a film of soup that catches the lamp along its length. The film is
 * broken up by `glisten` so it reads as wet, not as lacquer.
 */
const NOODLE = {
  wet: 1,
  rough: [0.4, 0.55],
  coat: [0.62, 0.2],
  wrap: [0.5, 0.38, 0.2],
  through: [0.4, 0.26, 0.08],
  sat: 1,
  glisten: 0.26,
  tone: 0.3,
  roughVar: 0.26,
};

function dress(ctx, source, look) {
  const material = makeSurface(ctx, source, FOOD, {
    uFoodWrap: { value: new Vector3(...look.wrap) },
    uFoodThrough: { value: new Vector3(...look.through) },
    uFoodA: { value: new Vector4(look.sat, look.glisten, look.tone, look.roughVar) },
    uFoodLamp: {
      value: new Vector4(...new Vector3(...BROTH_LAMP.direction).normalize().toArray(), (look.wet ?? DEFAULT.wet) * BROTH_LAMP.gain),
    },
  });
  material.metalness = 0;
  if (look.gain) material.color.multiplyScalar(look.gain);
  material.roughness = Math.min(Math.max(material.roughness, look.rough[0]), look.rough[1]);
  material.ior = 1.45;
  if (ctx.q > 0) {
    material.clearcoat = look.coat[0];
    material.clearcoatRoughness = look.coat[1];
    if (look.sheen) {
      material.sheen = look.sheen[0];
      material.sheenRoughness = look.sheen[1];
      material.sheenColor = new Color(look.sheen[2]);
    }
  } else {
    material.roughness = Math.max(look.rough[0] * 0.7, look.coat[1]);
  }
  material.surfaceUniforms.bmEnv.value.set(0.9, 1.15);
  return material;
}

export const foodBuilders = {
  M_noodle: {
    variant() {
      return "";
    },
    make({ ctx, source }) {
      return dress(ctx, source, NOODLE);
    },
  },
  M_food: {
    variant() {
      return "";
    },
    make({ ctx, source, suffix }) {
      const look =
        PRESETS.find((entry) => entry.match.some((word) => suffix.includes(word))) ??
        DEFAULT;
      return dress(ctx, source, look);
    },
  },
};
