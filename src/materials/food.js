import { Color, Vector3, Vector4 } from "three";
import { defineSurface, makeSurface } from "./core.js";

const FOOD = defineSurface("food", {
  pars: /* glsl */ `
uniform vec3 uFoodWrap;
uniform vec3 uFoodThrough;
uniform vec4 uFoodA;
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
});

/** `gain` darkens a near-white topping so the counter lamp does not clip it. */
const DEFAULT = {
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
    match: ["chashu", "pork", "mince", "meat"],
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
    gain: 0.76,
    rough: [0.28, 0.48],
    coat: [0.5, 0.12],
    wrap: [0.46, 0.4, 0.3],
    through: [0.3, 0.22, 0.1],
    sat: 1.12,
    glisten: 0.06,
    tone: 0.06,
    roughVar: 0.08,
  },
  {
    match: ["nori", "gim", "seaweed"],
    rough: [0.42, 0.7],
    coat: [0.45, 0.22],
    wrap: [0.06, 0.08, 0.06],
    through: [0.01, 0.04, 0.01],
    sat: 1.05,
    glisten: 0.22,
    tone: 0.3,
    roughVar: 0.25,
    sheen: [0.12, 0.4, 0x5f8a4e],
  },
  {
    match: ["scallion", "bokchoy", "negi", "green", "leaf"],
    rough: [0.3, 0.5],
    coat: [0.5, 0.15],
    wrap: [0.3, 0.42, 0.2],
    through: [0.15, 0.3, 0.05],
    sat: 1.2,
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
    match: ["corn", "peanut", "menma", "sprout"],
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

const NOODLE = {
  rough: [0.3, 0.42],
  coat: [0.85, 0.08],
  wrap: [0.3, 0.25, 0.15],
  through: [0.28, 0.18, 0.05],
  sat: 1.08,
  glisten: 0.06,
  tone: 0.12,
  roughVar: 0.1,
};

function dress(ctx, source, look) {
  const material = makeSurface(ctx, source, FOOD, {
    uFoodWrap: { value: new Vector3(...look.wrap) },
    uFoodThrough: { value: new Vector3(...look.through) },
    uFoodA: { value: new Vector4(look.sat, look.glisten, look.tone, look.roughVar) },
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
