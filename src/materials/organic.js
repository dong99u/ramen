import { Color, DoubleSide, Vector3, Vector4 } from "three";
import { defineSurface, makeSurface } from "./core.js";

const SOFT = defineSurface("soft", {
  pars: /* glsl */ `
uniform vec3 uSoftWrap;
uniform vec3 uSoftThrough;
uniform vec4 uSoftA;
`,
  albedo: /* glsl */ `
vec3 bmTone = bmF( vBmOPos.xy * uSoftA.z + vBmOPos.z * uSoftA.z * 0.77 );
diffuseColor.rgb *= 1.0 + ( bmTone.g - 0.5 ) * uSoftA.x;
`,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor + ( bmTone.r - 0.5 ) * uSoftA.y, 0.05, 1.0 );
roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.45, bmWet * uSoftA.w );
`,
  material: /* glsl */ `
bmWrap = uSoftWrap;
bmTransmit = uSoftThrough * mix( vec3( 1.0 ), diffuseColor.rgb, 0.6 );
#ifdef USE_SHEEN
  material.sheenColor *= mix( vec3( 1.0 ), diffuseColor.rgb * 1.6 + 0.1, 0.7 );
#endif
`,
});

const KINDS = {
  skin: {
    wrap: [0.5, 0.24, 0.14],
    through: [0.2, 0.045, 0.02],
    tone: 0.06,
    rough: 0.16,
    scale: 38,
    wet: 0,
    roughness: [0.46, 0.62],
    sheen: [0.3, 0.45, 0xffd9c8],
    specular: 0.55,
    env: 0.6,
  },
  hair: {
    wrap: [0.22, 0.2, 0.18],
    through: [0.05, 0.03, 0.02],
    tone: 0.22,
    rough: 0.3,
    scale: 90,
    wet: 0.5,
    roughness: [0.38, 0.6],
    sheen: [0.55, 0.4, 0xffffff],
    specular: 0.7,
    env: 0.7,
  },
  eye: {
    wrap: [0.1, 0.1, 0.1],
    through: [0, 0, 0],
    tone: 0,
    rough: 0,
    scale: 10,
    wet: 0,
    roughness: [0.05, 0.2],
    coat: [1, 0.03],
    specular: 1,
    env: 1.2,
  },
  shoes: {
    wrap: [0.08, 0.08, 0.08],
    through: [0, 0, 0],
    tone: 0.18,
    rough: 0.25,
    scale: 60,
    wet: 0.8,
    roughness: [0.4, 0.62],
    coat: [0.3, 0.3],
    specular: 0.8,
    env: 0.8,
  },
  plant: {
    wrap: [0.35, 0.42, 0.2],
    through: [0.22, 0.34, 0.06],
    tone: 0.3,
    rough: 0.25,
    scale: 24,
    wet: 0.85,
    roughness: [0.42, 0.7],
    sheen: [0.3, 0.5, 0xdfffc8],
    specular: 0.7,
    env: 0.7,
    doubleSided: true,
  },
  // Packed snow: light goes a little way in and comes back blue, and the crust glints.
  snow: {
    wrap: [0.5, 0.55, 0.62],
    through: [0.1, 0.16, 0.24],
    tone: 0.1,
    rough: 0.22,
    scale: 70,
    wet: 0,
    roughness: [0.62, 0.86],
    sheen: [0.45, 0.35, 0xeaf4ff],
    specular: 0.5,
    env: 0.75,
  },
  character: {
    wrap: [0.28, 0.14, 0.1],
    through: [0.05, 0.02, 0.012],
    tone: 0,
    rough: 0.1,
    scale: 40,
    wet: 0,
    roughness: [0.55, 0.9],
    sheen: [0.35, 0.6, 0xffffff],
    specular: 0.6,
    env: 0.55,
  },
};

function build(kind) {
  const look = KINDS[kind];
  return {
    variant() {
      return "";
    },
    make({ ctx, source }) {
      const material = makeSurface(ctx, source, SOFT, {
        uSoftWrap: { value: new Vector3(...look.wrap) },
        uSoftThrough: { value: new Vector3(...look.through) },
        uSoftA: { value: new Vector4(look.tone, look.rough, look.scale, look.wet) },
      });
      material.metalness = 0;
      material.roughness = Math.min(
        Math.max(material.roughness, look.roughness[0]),
        look.roughness[1],
      );
      material.specularIntensity = look.specular;
      if (look.sheen && ctx.q > 0) {
        material.sheen = look.sheen[0];
        material.sheenRoughness = look.sheen[1];
        material.sheenColor = new Color(look.sheen[2]);
      }
      if (look.coat && ctx.q > 0) {
        material.clearcoat = look.coat[0];
        material.clearcoatRoughness = look.coat[1];
      }
      if (look.doubleSided) material.side = DoubleSide;
      material.surfaceUniforms.bmEnv.value.set(look.env, 1);
      return material;
    },
  };
}

export const organicBuilders = {
  M_skin: build("skin"),
  M_hair: build("hair"),
  M_eye: build("eye"),
  M_shoes: build("shoes"),
  M_plant: build("plant"),
  M_character: build("character"),
  M_snow: build("snow"),
};
