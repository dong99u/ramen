import { Color, DoubleSide, Vector4 } from "three";
import {
  defineSurface,
  geometryBox,
  hashString,
  luminance,
  makeSurface,
} from "./core.js";

const LANTERN = defineSurface("paper-lantern", {
  pars: /* glsl */ `
uniform vec3 uLamp;
uniform vec4 uPaperA;
uniform vec4 uPaperB;
struct BmPaper { float trans; float rib; float h; float core; float fall; };
BmPaper bmPaper( vec3 p ) {
  BmPaper o;
  float y = p.y - uPaperB.x;
  float ang = atan( p.z, p.x ) * 10.1859;
  vec3 form = bmF( vec2( ang, y * 44.0 ) );
  vec2 warp = ( bmF( vec2( ang * 0.5, y * 20.0 ) + 7.0 ).rg - 0.5 ) * 2.4;
  vec2 fa = vec2( ang * 5.0, y * 34.0 ) + warp, fb = vec2( ang * 0.5, y * 520.0 ) + warp.yx * 3.0;
  float fibre = smoothstep( 0.60, 0.80, bmF( fa ).r ) * ( 1.0 - smoothstep( 0.2, 0.9, max( length( dFdx( fa ) ), length( dFdy( fa ) ) ) ) )
              + smoothstep( 0.62, 0.82, bmF( fb ).b ) * 0.7 * ( 1.0 - smoothstep( 0.2, 0.9, max( length( dFdx( fb ) ), length( dFdy( fb ) ) ) ) );
  o.trans = clamp( 0.78 + ( 0.5 - form.g ) * 0.85 + ( 0.5 - form.b ) * 0.3 - fibre * 0.24, 0.25, 1.4 );
  float v = y / max( uPaperA.y, 1e-4 );
  float cell = fract( v );
  float d = min( cell, 1.0 - cell ) * uPaperA.y;
  float px = fwidth( y );
  float ribFade = 1.0 - smoothstep( 0.35, 1.2, px / max( uPaperA.y, 1e-4 ) );
  o.rib = ( 1.0 - smoothstep( 0.0007 + px * 0.5, 0.0022 + px, d ) ) * uPaperA.z * ribFade;
  o.h = sin( cell * 3.14159 ) * uPaperA.y * 0.09 * uPaperA.z * ribFade + fibre * 0.00018 + ( form.r - 0.5 ) * 0.0002;
  float vy = clamp( y * uPaperB.y, - 1.0, 1.0 );
  o.fall = 1.0 - 0.62 * vy * vy;
  o.core = 0.0;
  return o;
}
`,
  albedo: /* glsl */ `
BmPaper bmP = bmPaper( vBmOPos );
vec3 bmPaperCol = diffuseColor.rgb;
diffuseColor.rgb *= ( 0.9 + bmP.trans * 0.12 ) * ( 1.0 - bmP.rib * 0.35 );
`,
  normal: /* glsl */ `
#if BM_Q > 0
  normal = bmBump( - vViewPosition, normal, bmP.h, 1.0 );
#endif
`,
  emissive: /* glsl */ `
float bmCore = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
bmCore = bmCore * bmCore;
float bmHot = mix( 0.42, 1.3, bmCore ) * bmP.fall;
vec3 bmThrough = mix( bmPaperCol, sqrt( bmPaperCol ), 0.12 + 0.42 * bmCore * bmP.fall );
float bmFl = mix( 1.0, bmFlick[ int( uPaperA.w ) ], uPaperB.w );
totalEmissiveRadiance = uLamp * bmThrough * bmP.trans * ( 1.0 - bmP.rib * 0.55 ) * bmHot * uPaperA.x * bmFl;
`,
  material: /* glsl */ `
bmWrap = vec3( 0.25 );
`,
});

const SIGN = defineSurface("paper-sign", {
  pars: /* glsl */ `
uniform vec4 uPaperA;
`,
  albedo: /* glsl */ `
vec3 bmForm = bmF( vBmOPos.xy * 46.0 + vBmOPos.z * 31.0 );
vec2 bmFibP = vec2( vBmOPos.x * 9.0 + vBmOPos.z * 7.0, vBmOPos.y * 150.0 );
float bmFib = smoothstep( 0.6, 0.8, bmF( bmFibP ).r );
vec3 bmStain = bmF( vBmOPos.xy * 3.1 + vBmOPos.z * 2.3 + 11.0 );
diffuseColor.rgb *= 0.93 + ( bmForm.g - 0.5 ) * 0.12 - bmFib * 0.03;
diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.86, 0.78, 0.62 ), smoothstep( 0.5, 0.8, bmStain.g ) * uPaperA.x );
diffuseColor.rgb *= mix( 1.0, 0.72, bmWet * uPaperA.y * smoothstep( 0.4, 0.7, bmStain.r ) );
`,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor - bmWet * uPaperA.y * 0.3 * smoothstep( 0.4, 0.7, bmStain.r ), 0.4, 1.0 );
`,
  normal: /* glsl */ `
#if BM_Q > 0
  normal = bmBump( - vViewPosition, normal, bmFib * 0.00012 + ( bmForm.r - 0.5 ) * 0.0003 + ( bmStain.b - 0.5 ) * 0.004, 1.0 );
#endif
`,
  material: /* glsl */ `
bmTransmit = diffuseColor.rgb * 0.3;
bmWrap = vec3( 0.2 );
`,
});

const lantern = {
  variant({ mesh }) {
    return mesh ? String(mesh.id) : "";
  },
  make({ ctx, source, mesh }) {
    const box = geometryBox(mesh);
    const scaleY = mesh ? mesh.scale.y : 1;
    const centre = box ? (box.max.y + box.min.y) * 0.5 * scaleY : 0;
    const half = box ? Math.max((box.max.y - box.min.y) * 0.5 * scaleY, 0.02) : 0.2;
    const channel = mesh ? hashString(mesh.name + mesh.id) % 8 : 0;
    const paper = source?.map || !source ? 0.3 : luminance(source.color);
    const fade = Math.min(1, Math.max(0, (paper - 0.1) / 0.7));
    const gain = 2.9 - 2.1 * fade * fade * (3 - 2 * fade);
    const material = makeSurface(ctx, source, LANTERN, {
      uLamp: { value: new Color(1, 0.63, 0.3) },
      uPaperA: {
        value: new Vector4(gain * ctx.emissiveBoost, Math.max(half / 9, 0.012), 1, channel),
      },
      uPaperB: { value: new Vector4(centre, 1 / half, 0, 1) },
    });
    if (source && luminance(source.color) < 0.03 && luminance(source.emissive) > 0.03)
      material.color.copy(source.emissive);
    material.emissive.set(0xffffff);
    material.emissiveIntensity = 1;
    material.emissiveMap = null;
    material.metalness = 0;
    material.roughness = 0.93;
    if (ctx.q > 0) {
      material.sheen = 0.4;
      material.sheenRoughness = 0.6;
      material.sheenColor.set(0xfff1dc);
    }
    material.side = DoubleSide;
    material.surfaceUniforms.bmEnv.value.set(0.4, 1);
    material.userData.flickerChannel = channel;
    if (mesh) mesh.userData.flickerChannel = channel;
    return material;
  },
};

const sign = {
  variant() {
    return "";
  },
  make({ ctx, source }) {
    const material = makeSurface(ctx, source, SIGN, {
      uPaperA: { value: new Vector4(0.6, 0.7, 0, 0) },
    });
    material.metalness = 0;
    material.roughness = Math.max(material.roughness, 0.86);
    if (ctx.q > 0) {
      material.sheen = 0.25;
      material.sheenRoughness = 0.6;
      material.sheenColor.set(0xfff6e6);
    }
    material.surfaceUniforms.bmEnv.value.set(0.4, 1);
    return material;
  },
};

export const paperBuilders = {
  M_paper_lantern: lantern,
  M_paper_sign: sign,
};
