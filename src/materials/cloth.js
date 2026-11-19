import { Color, DoubleSide, Vector4 } from "three";
import { defineSurface, makeSurface } from "./core.js";
import { WEAVE_THREADS } from "./fields.js";

const PARS = /* glsl */ `
uniform sampler2D uWeave;
uniform vec4 uClothA;
uniform vec4 uClothB;
uniform vec3 uClothPale;
vec4 bmWeave( vec3 p, vec3 n, out vec3 slope ) {
  vec3 s = p * uClothA.x;
  #if BM_Q > 1
    vec3 w = bmTri( n );
    vec4 tx = texture2D( uWeave, s.zy ), ty = texture2D( uWeave, s.xz ), tz = texture2D( uWeave, s.xy );
    slope = w.x * vec3( 0.0, tx.g - 0.5, tx.r - 0.5 )
          + w.y * vec3( ty.r - 0.5, 0.0, ty.g - 0.5 )
          + w.z * vec3( tz.r - 0.5, tz.g - 0.5, 0.0 );
    return tx * w.x + ty * w.y + tz * w.z;
  #else
    vec3 an = abs( n );
    vec4 t;
    if ( an.x > an.y && an.x > an.z ) { t = texture2D( uWeave, s.zy ); slope = vec3( 0.0, t.g - 0.5, t.r - 0.5 ); }
    else if ( an.y > an.z ) { t = texture2D( uWeave, s.xz ); slope = vec3( t.r - 0.5, 0.0, t.g - 0.5 ); }
    else { t = texture2D( uWeave, s.xy ); slope = vec3( t.r - 0.5, t.g - 0.5, 0.0 ); }
    return t;
  #endif
}
`;

const ALBEDO = /* glsl */ `
vec3 bmSlope = vec3( 0.0 );
vec4 bmThread = vec4( 0.5, 0.5, 0.6, 0.5 );
#if BM_Q > 0
  bmThread = bmWeave( vBmOPos, vBmONrm, bmSlope );
#endif
vec3 bmDye = bmF( vBmOPos.xy * 7.0 + vBmOPos.z * 4.3 + 2.0 );
float bmStreak = bmF( vec2( vBmOPos.x * 60.0 + vBmOPos.z * 47.0, vBmOPos.y * 2.5 ) ).r;
float bmCavity = mix( 0.60, 1.0, smoothstep( 0.05, 0.85, bmThread.b ) ) * 1.16;
diffuseColor.rgb *= mix( 1.0, mix( 0.94, 1.06, bmThread.a ) * bmCavity, uClothB.w );
diffuseColor.rgb *= 1.0 + uClothA.w * ( ( bmDye.g - 0.5 ) * 0.62 + ( bmStreak - 0.5 ) * 0.22 );
float bmWear = clamp( uClothB.z * ( 0.25 + bmThread.b ) + ( bmDye.b - 0.5 ) * 0.3 * uClothB.z, 0.0, 1.0 );
diffuseColor.rgb = mix( diffuseColor.rgb, uClothPale * max( bmLuma( diffuseColor.rgb ) * 2.2, 0.12 ), bmWear * smoothstep( 0.45, 0.9, bmThread.b ) * 0.6 );
`;

const NORMAL = /* glsl */ `
#if BM_Q > 0
  normal = normalize( normal + normalMatrix * bmSlope * uClothA.y * faceDirection );
#endif
`;

const MATERIAL = /* glsl */ `
#ifdef USE_SHEEN
  material.sheenColor = clamp( diffuseColor.rgb * 0.92 + 0.045, 0.0, 1.0 ) * uClothB.x;
#endif
bmWrap = vec3( uClothB.y );
bmTransmit = min( diffuseColor.rgb, vec3( 0.55 ) ) * vec3( 1.7, 1.2, 0.85 ) * uClothA.z * mix( 1.0, 0.42, bmThread.b );
`;

const BASE = defineSurface("cloth", {
  pars: PARS,
  albedo: ALBEDO,
  normal: NORMAL,
  material: MATERIAL,
});

const FABRICS = {
  noren: {
    weave: "plain",
    pitch: 0.0026,
    strength: 1.25,
    roughness: 0.9,
    sheen: [0.55, 0.55],
    transmit: 0.42,
    variation: 0.5,
    wear: 0.22,
    fuzz: 0.12,
    cavity: 1,
    doubleSided: true,
    dataColors: true,
  },
  apron: {
    weave: "twill",
    pitch: 0.0019,
    strength: 0.9,
    roughness: 0.92,
    sheen: [0.6, 0.5],
    transmit: 0.08,
    variation: 0.75,
    wear: 0.4,
    fuzz: 0.1,
    cavity: 0.9,
  },
  towel: {
    weave: "terry",
    pitch: 0.003,
    strength: 1.5,
    roughness: 0.97,
    sheen: [0.9, 0.85],
    transmit: 0.3,
    variation: 0.25,
    wear: 0.05,
    fuzz: 0.3,
    cavity: 1,
  },
  coat: {
    weave: "twill",
    pitch: 0.0026,
    strength: 1.35,
    roughness: 0.96,
    sheen: [1, 0.82],
    transmit: 0.03,
    variation: 0.3,
    wear: 0.12,
    fuzz: 0.3,
    cavity: 0.85,
  },
  pants: {
    weave: "twill",
    pitch: 0.0021,
    strength: 1,
    roughness: 0.9,
    sheen: [0.4, 0.5],
    transmit: 0.02,
    variation: 0.45,
    wear: 0.3,
    fuzz: 0.1,
    cavity: 0.9,
  },
  scarf: {
    weave: "knit",
    pitch: 0.0052,
    strength: 1.9,
    roughness: 0.97,
    sheen: [1, 0.8],
    transmit: 0.06,
    variation: 0.2,
    wear: 0.05,
    fuzz: 0.38,
    cavity: 1,
  },
};

const tintScratch = new Color();

function tintKey(tint) {
  if (tint === undefined || tint === null) return "";
  return tintScratch.set(tint).getHexString();
}

function build(kind) {
  const fabric = FABRICS[kind];
  const tintable = kind === "scarf";
  return {
    variant({ tint }) {
      return tintable ? tintKey(tint) : "";
    },
    make({ ctx, source, tint }) {
      const tile = WEAVE_THREADS[fabric.weave] * fabric.pitch;
      const material = makeSurface(ctx, source, BASE, {
        uWeave: { value: ctx.weave(fabric.weave) },
        uClothA: {
          value: new Vector4(1 / tile, fabric.strength, fabric.transmit, fabric.variation),
        },
        uClothB: {
          value: new Vector4(1, fabric.fuzz, fabric.wear, fabric.cavity),
        },
        uClothPale: { value: new Color(0.92, 0.9, 0.86) },
      });
      material.metalness = 0;
      material.roughness = Math.max(material.roughness, fabric.roughness);
      if (ctx.q > 0) {
        material.sheen = fabric.sheen[0];
        material.sheenRoughness = fabric.sheen[1];
        material.sheenColor.set(0xffffff);
      }
      if (fabric.doubleSided) material.side = DoubleSide;
      if (fabric.dataColors) material.vertexColors = false;
      if (tintable && tintKey(tint)) material.color.multiply(tintScratch.set(tint));
      material.surfaceUniforms.bmEnv.value.set(0.55, 1);
      return material;
    },
  };
}

export const clothBuilders = {
  M_cloth_noren: build("noren"),
  M_cloth_apron: build("apron"),
  M_cloth_towel: build("towel"),
  M_cloth_coat: build("coat"),
  M_cloth_scarf: build("scarf"),
  M_cloth_pants: build("pants"),
};
