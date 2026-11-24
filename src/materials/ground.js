import { Box3, Vector4 } from "three";
import { SNOW_OPEN, defineSurface, geometryBox, makeSurface } from "./core.js";

const WET_PARS = /* glsl */ `
uniform sampler2D bmRipple;
uniform float bmRain;
uniform float bmSnow;
uniform sampler2D bmRefl;
uniform mat4 bmReflMat;
uniform vec4 bmReflA;
vec2 bmRings( vec2 p ) {
  vec2 r = texture2D( bmRipple, p * 0.59 ).rg - 0.5;
  #if BM_Q > 1
    r += ( texture2D( bmRipple, p.yx * 0.93 + 0.37 ).gr - 0.5 ) * 0.6;
  #endif
  return r;
}
vec3 bmPlanarTap( vec3 wpos, vec3 wv, vec3 wn, float lod ) {
  vec3 wr = reflect( wv, wn );
  wr.y = abs( wr.y ) + 0.02;
  vec4 rc = bmReflMat * vec4( wpos + normalize( wr ) * bmReflA.w, 1.0 );
  return textureLod( bmRefl, rc.xy / max( rc.w, 1e-4 ), lod ).rgb;
}
vec3 bmPlanar( vec3 wpos, vec3 wn, float rough ) {
  vec3 wv = normalize( wpos - cameraPosition );
  vec3 spread = normalize( vec3( wv.x, 0.0, wv.z ) + 1e-5 ) * rough * bmReflA.z;
  float lod = rough * 4.5;
  #if BM_Q > 1
    return bmPlanarTap( wpos, wv, wn, lod ) * 0.28
         + bmPlanarTap( wpos, wv, normalize( wn + spread * 0.5 ), lod ) * 0.22
         + bmPlanarTap( wpos, wv, normalize( wn - spread * 0.5 ), lod ) * 0.22
         + bmPlanarTap( wpos, wv, normalize( wn + spread ), lod + 0.5 ) * 0.14
         + bmPlanarTap( wpos, wv, normalize( wn - spread ), lod + 0.5 ) * 0.14;
  #elif BM_Q > 0
    return bmPlanarTap( wpos, wv, wn, lod ) * 0.5
         + bmPlanarTap( wpos, wv, normalize( wn + spread * 0.7 ), lod + 0.5 ) * 0.25
         + bmPlanarTap( wpos, wv, normalize( wn - spread * 0.7 ), lod + 0.5 ) * 0.25;
  #else
    return bmPlanarTap( wpos, wv, wn, lod + 0.8 );
  #endif
}
`;

const MIRROR = /* glsl */ `
  if ( bmReflA.x > 0.5 ) {
    vec3 bmWN = inverseTransformDirection( normal, viewMatrix );
    float bmNVg = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
    float bmFr = 0.045 + 0.955 * pow( 1.0 - bmNVg, 4.2 );
    vec3 bmRc = bmPlanar( vBmWPos, bmWN, material.roughness );
    float bmMirror = bmFr * bmMirrorK * ( 1.0 - material.roughness * 0.7 ) * bmReflA.y;
    outgoingLight += bmRc * bmMirror - reflectedLight.indirectSpecular * bmMirrorK * 0.7;
  }
`;

const GROUND = defineSurface("wet-ground", {
  pars:
    WET_PARS +
    /* glsl */ `
uniform vec4 uGround;
uniform vec4 uGroundB;
uniform vec4 uGroundC;
uniform vec4 uGroundD;
uniform vec4 uGroundE;
struct BmGround { float h; float water; float damp; vec3 tone; vec2 tilt; float sheen; float low; float snow; float rim; };
float bmLow = 0.0;
BmGround bmGround( vec2 p ) {
  BmGround g;
  float px = max( length( dFdx( p ) ), length( dFdy( p ) ) );
  vec3 broad = bmF( p * 0.55 + 3.1 );
  vec3 mid = bmF( p * 3.7 + 17.0 );
  vec3 fine = bmF( p * 46.0 + 5.0 );
  vec3 grit = bmF( p * 190.0 + 9.0 );
  float fineFade = 1.0 - smoothstep( 0.006, 0.03, px );
  float gritFade = 1.0 - smoothstep( 0.0015, 0.007, px );
  float wet = bmWet * mix( 1.0, 0.42, bmCover( p ) );
  float h = ( broad.g - 0.5 ) * 0.03 + ( mid.r - 0.5 ) * 0.007;
  g.tone = vec3( 0.92 + ( ( mid.g - 0.5 ) * 0.28 + ( broad.b - 0.5 ) * 0.22 + ( fine.b - 0.5 ) * 0.2 * fineFade + ( grit.r - 0.5 ) * 0.16 * gritFade ) * uGroundB.z );
  g.tilt = vec2( 0.0 );
  g.low = 0.0;
  float joint = 0.0;
  if ( uGround.x > 0.5 ) {
    vec2 size = uGroundB.xy;
    vec2 q = p / size;
    float row = floor( q.y );
    q.x += 0.5 * mod( row, 2.0 ) + ( bmHash( vec2( row, 3.7 ) ) - 0.5 ) * 0.3;
    vec2 id = floor( q ), f = fract( q );
    vec2 hs = bmHash2( id + 11.0 );
    vec2 e2 = min( f, 1.0 - f ) * size;
    float e = min( e2.x, e2.y );
    float jw = 0.005 + hs.x * 0.004;
    float jf = 1.0 - smoothstep( 0.012, 0.06, px );
    float jwide = 0.014 + px * 1.5;
    float jt = clamp( ( e - jw ) / jwide, 0.0, 1.0 );
    float stone = jt * jt * ( 3.0 - 2.0 * jt );
    joint = ( 1.0 - stone ) * jf;
    vec2 inward = e2.x < e2.y ? vec2( f.x < 0.5 ? 1.0 : - 1.0, 0.0 ) : vec2( 0.0, f.y < 0.5 ? 1.0 : - 1.0 );
    g.tilt = ( bmHash2( id + 31.0 ) - 0.5 ) * 0.085 * stone * jf
           - inward * ( 6.0 * jt * ( 1.0 - jt ) / jwide ) * 0.0075 * jf;
    g.low = joint;
    g.tone *= ( 0.76 + hs.x * 0.44 ) * mix( vec3( 1.03, 0.99, 0.94 ), vec3( 0.93, 0.98, 1.06 ), hs.y );
    g.tone *= 1.0 - joint * uGround.w;
  }
  h += ( ( fine.r - 0.5 ) * 0.0026 * fineFade + ( grit.g - 0.5 ) * 0.0011 * gritFade ) * uGround.y;
  float level = mix( 0.16, 0.50, wet ) + uGround.z + bmLow * uGroundD.y * smoothstep( 0.02, 0.4, wet );
  float lie0 = broad.g + ( mid.r - 0.5 ) * 0.12 + ( fine.r - 0.5 ) * 0.02 * fineFade;
  float pool = smoothstep( level + 0.035 * uGroundD.x, level - 0.02 * uGroundD.x, lie0 );
  g.rim = uGroundD.z > 0.0 ? smoothstep( level + 0.035 * uGroundD.x + uGroundD.z, level, lie0 ) * smoothstep( 0.02, 0.2, wet ) : 0.0;
  g.water = max( pool, joint * smoothstep( 0.25, 0.7, wet ) * 0.85 ) * smoothstep( 0.02, 0.2, wet );
  g.damp = wet;
  g.h = mix( h, - 0.004, g.water );
  g.sheen = fine.g;
  float lie = mid.b * 0.44 + broad.r * 0.22 + mix( 0.5, fine.b, fineFade ) * 0.24 + mix( 0.5, grit.b, gritFade ) * 0.1;
  float line = mix( 0.14, 0.82, bmSnow );
  float lying = smoothstep( line + 0.08, line - 0.1, lie );
  g.snow = lying * ( 0.5 + 0.5 * smoothstep( line - 0.05, line - 0.3, lie ) ) * smoothstep( 0.0, 0.12, bmSnow )
         * ( 1.0 - bmCover( p ) ) * ( 1.0 - g.water ) * ( 1.0 - joint * 0.9 );
  g.h = mix( g.h, 0.0035 + ( fine.r - 0.5 ) * 0.002 * fineFade, g.snow );
  return g;
}
`,
  albedo: /* glsl */ `
vec3 bmSnowTone = vec3( 0.66, 0.7, 0.78 );
#ifdef USE_COLOR_ALPHA
  bmLow = 1.0 - vColor.a;
#endif
#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
  bmSnowTone *= mix( vec3( 1.0 ), clamp( vColor.rgb * uGroundE.rgb, 0.0, 1.7 ), uGroundE.a );
#endif
BmGround bmG = bmGround( vBmWPos.xz );
diffuseColor.rgb *= bmG.tone * ( 1.0 - bmG.rim * ( 1.0 - bmG.water ) * uGroundD.w );
diffuseColor.rgb = bmSat( diffuseColor.rgb, 1.0 + bmG.damp * 0.25 )
                 * mix( 1.0, uGroundB.w, bmG.damp * ( 0.7 + 0.3 * bmG.sheen ) ) * mix( 1.0, uGroundC.w, bmG.water );
diffuseColor.rgb = mix( diffuseColor.rgb, bmSnowTone * ( 0.8 + 0.4 * bmG.sheen ), bmG.snow * 0.8 );
`,
  surface: /* glsl */ `
roughnessFactor = mix( mix( roughnessFactor, uGroundC.x + bmG.sheen * 0.3, bmG.damp * 0.9 ), 0.045, bmG.water );
roughnessFactor = mix( roughnessFactor, 0.92, bmG.snow );
metalnessFactor = 0.0;
`,
  normal: /* glsl */ `
normal = bmBump( - vViewPosition, normal, bmG.h, 1.0 );
float bmExposed = ( 1.0 - bmCover( vBmWPos.xz ) ) * bmRain;
vec2 bmTilt = bmG.tilt * ( 1.0 - bmG.water ) + bmRings( vBmWPos.xz ) * bmExposed * mix( 0.04, 1.1, bmG.water );
normal = normalize( normal + ( viewMatrix * vec4( bmTilt.x, 0.0, bmTilt.y, 0.0 ) ).xyz );
`,
  final:
    /* glsl */ `
float bmMirrorK = smoothstep( 0.05, 0.5, bmG.damp ) * ( 1.0 - bmG.snow * 0.9 ) * mix( uGroundC.y, uGroundC.z, bmG.water );
` + MIRROR,
});

const PUDDLE = defineSurface("puddle", {
  pars:
    WET_PARS +
    /* glsl */ `
uniform vec4 uPuddle;
uniform vec4 uPuddleB;
`,
  albedo: /* glsl */ `
float bmPr = length( ( vBmWPos.xz - uPuddle.xy ) * uPuddle.zw );
vec3 bmPn = bmF( vBmWPos.xz * 7.0 + 21.0 );
float bmFill = mix( 0.2, 1.0, bmWet ) * ( 1.0 - bmCover( vBmWPos.xz ) * 0.8 );
float bmShore = 1.0 - smoothstep( bmFill - 0.2, bmFill, bmPr + ( bmPn.g - 0.5 ) * uPuddleB.w );
diffuseColor.rgb *= uPuddleB.y;
`,
  surface: /* glsl */ `
roughnessFactor = 0.045;
metalnessFactor = 0.0;
`,
  normal: /* glsl */ `
float bmExposed = ( 1.0 - bmCover( vBmWPos.xz ) ) * bmRain;
vec2 bmTilt = bmRings( vBmWPos.xz ) * bmExposed * uPuddleB.z
            + ( bmF( vBmWPos.xz * 9.0 + bmTime * vec2( 0.31, 0.17 ) ).rg - 0.5 ) * 0.03;
normal = normalize( normal + ( viewMatrix * vec4( bmTilt.x, 0.0, bmTilt.y, 0.0 ) ).xyz );
`,
  final:
    /* glsl */ `
float bmMirrorK = 1.0;
` +
    MIRROR +
    /* glsl */ `
float bmNVp = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
float bmGlint = bmLuma( reflectedLight.directSpecular );
diffuseColor.a = clamp( uPuddleB.x + pow( 1.0 - bmNVp, 3.0 ) * 0.6 + bmGlint, 0.0, 1.0 ) * bmShore * smoothstep( 0.0, 0.15, bmWet );
`,
});

const WALL = defineSurface("wet-wall", {
  pars:
    WET_PARS +
    /* glsl */ `
uniform vec4 uWall;
`,
  albedo: /* glsl */ `
vec3 bmAn = abs( normalize( cross( dFdx( vBmWPos ), dFdy( vBmWPos ) ) ) );
vec2 bmWc = bmAn.y > 0.6 ? vBmWPos.xz : ( bmAn.x > bmAn.z ? vBmWPos.zy : vBmWPos.xy );
float bmUpright = 1.0 - smoothstep( 0.4, 0.75, bmAn.y );
vec3 bmBroad = bmF( bmWc * 0.8 + 2.0 );
vec2 bmFineP = bmWc * 37.0 + 8.0;
vec3 bmFineW = bmF( bmFineP );
float bmFineFade = 1.0 - smoothstep( 0.25, 1.0, max( length( dFdx( bmFineP ) ), length( dFdy( bmFineP ) ) ) );
vec2 bmGritP = bmWc * 150.0 + 3.0;
vec3 bmGritW = bmF( bmGritP );
float bmGritFade = 1.0 - smoothstep( 0.25, 1.0, max( length( dFdx( bmGritP ) ), length( dFdy( bmGritP ) ) ) );
vec3 bmRunW = bmF( vec2( bmWc.x * 9.0, bmWc.y * 0.4 ) + 31.0 );
float bmWetW = bmWet * ( 1.0 - bmCover( vBmWPos.xz ) * 0.8 );
vec3 bmMidW = bmF( bmWc * 5.3 + 5.0 );
float bmStreakW = smoothstep( 0.55, 0.9, bmRunW.r * 0.4 + bmBroad.g * 0.5 + bmMidW.r * 0.35 );
float bmSplash = 1.0 - smoothstep( 0.0, 0.7, vBmWPos.y );
float bmDampW = clamp( bmWetW * mix( 0.85, bmStreakW * uWall.z + bmSplash * 0.6 + 0.12, bmUpright ), 0.0, 1.0 );
diffuseColor.rgb *= mix( 0.8, 1.0, smoothstep( 0.0, 0.6, vBmWPos.y ) * 0.5 + 0.5 * bmMidW.b ) * ( 1.0 + ( bmMidW.g - 0.5 ) * uWall.x * 0.9 );
diffuseColor.rgb *= 1.0 + ( bmBroad.r - 0.5 ) * uWall.x + ( bmFineW.g - 0.5 ) * uWall.x * 0.5 * bmFineFade + ( bmGritW.g - 0.5 ) * uWall.x * 0.5 * bmGritFade;
diffuseColor.rgb = bmSat( diffuseColor.rgb, 1.0 + bmDampW * 0.2 ) * mix( 1.0, 0.72, bmDampW );
` + SNOW_OPEN,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor + ( bmFineW.r - 0.5 ) * 0.2 * bmFineFade, 0.1, 1.0 );
roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.55, bmDampW * 0.9 );
roughnessFactor = mix( roughnessFactor, 0.92, bmSnowW );
`,
  material: /* glsl */ `
#ifdef USE_CLEARCOAT
  material.clearcoat *= 1.0 - bmSnowW;
#endif
`,
  normal: /* glsl */ `
#if BM_Q > 0
  normal = bmBump( - vViewPosition, normal, ( bmGritW.r - 0.5 ) * 0.0007 * bmGritFade + ( bmFineW.r - 0.5 ) * 0.0008 * bmFineFade + ( bmBroad.b - 0.5 ) * 0.0025, uWall.y );
#endif
`,
});

const PAVING = ["paving", "stone", "cobble", "sett", "flag"];
const box = new Box3();

/**
 * Packed earth (the park's field, suffix _earth) is wet ground of another
 * kind than stone: it stands less water, darkens less when damp, and the damp
 * of it is dull. Only its puddles mirror, and a muddy puddle mirrors less
 * than one on stone. Its water lies where the model says the earth is low
 * (vertex alpha, tools/blender/park/build.py HOLLOWS): `hollow` is how much
 * higher the water stands at the bottom of one. A puddle in earth has no
 * edge: `shore` widens the shallows and `rim` is the band of darker mud
 * round them, `mud` how dark; and its water is brown, not black: `murk` is
 * how much of the earth's colour shows through it. Under snow the earth keeps the lamplight the
 * model baked into its vertex colour: `tint` is the colour the model gives
 * unlit earth (build.py EARTH times its mean tone and the bake's floor).
 */
const EARTH = {
  water: -0.2, damp: 0.52, gloss: 0.55, mirror: [0.25, 0.42], murk: 0.68,
  hollow: 0.46, shore: 3.4, rim: 0.16, mud: 0.2,
  tint: [0.62 * 0.66 * 0.6, 0.51 * 0.66 * 0.63, 0.39 * 0.66 * 0.7],
};

const ground = {
  variant({ source, suffix, ctx }) {
    return usePaving(ctx, source, suffix) + (suffix.includes("earth") ? "|earth" : "");
  },
  make({ ctx, source, suffix }) {
    const paving = usePaving(ctx, source, suffix);
    const earth = suffix.includes("earth");
    const material = makeSurface(ctx, source, GROUND, {
      // x: pavers, y: how much fine grain stands up, z: how much higher or lower the water stands, w: how dark the joints are
      uGround: { value: new Vector4(paving ? 1 : 0, paving ? 0.5 : 1.5, earth ? EARTH.water : 0, 0.5) },
      uGroundB: {
        value: new Vector4(0.44, 0.27, paving ? 1.25 : 1.2, earth ? EARTH.damp : 0.4),
      },
      // x: roughness of the ground where it is damp, y and z: how much of the mirror damp ground and standing water take, w: how much of the ground's colour shows through standing water
      uGroundC: { value: earth ? new Vector4(EARTH.gloss, ...EARTH.mirror, EARTH.murk) : new Vector4(0.2, 1, 1, 0.5) },
      // x: how wide the shallows of a pool are, y: how much higher water stands in a hollow of the model, z and w: the width and the dark of the mud round a pool
      uGroundD: { value: earth ? new Vector4(EARTH.shore, EARTH.hollow, EARTH.rim, EARTH.mud) : new Vector4(1, 0, 0, 0) },
      // rgb: what turns the model's vertex colour into the light on lying snow, a: whether it does
      uGroundE: { value: earth ? new Vector4(...EARTH.tint.map((unlit) => 0.85 / unlit), 1) : new Vector4(1, 1, 1, 0) },
    });
    material.metalness = 0;
    material.roughness = Math.max(material.roughness, 0.82);
    ctx.reflectors.add(material);
    return material;
  },
};

function usePaving(ctx, source, suffix) {
  if (ctx.groundStyle === "paving") return true;
  if (ctx.groundStyle === "asphalt") return false;
  if (PAVING.some((word) => suffix.includes(word))) return true;
  if (suffix.includes("asphalt_flat") || suffix.includes("tar")) return false;
  return !(source?.map || source?.normalMap);
}

const puddle = {
  variant({ mesh }) {
    return mesh ? String(mesh.id) : "";
  },
  make({ ctx, source, mesh }) {
    let cx = 0;
    let cz = 0;
    let hx = 1;
    let hz = 1;
    const local = geometryBox(mesh);
    if (local) {
      mesh.updateWorldMatrix(true, false);
      box.copy(local).applyMatrix4(mesh.matrixWorld);
      cx = (box.min.x + box.max.x) * 0.5;
      cz = (box.min.z + box.max.z) * 0.5;
      hx = Math.max((box.max.x - box.min.x) * 0.5, 0.02);
      hz = Math.max((box.max.z - box.min.z) * 0.5, 0.02);
    }
    const material = makeSurface(ctx, source, PUDDLE, {
      uPuddle: { value: new Vector4(cx, cz, 1 / hx, 1 / hz) },
      uPuddleB: { value: new Vector4(0.5, 0.3, 1.2, local ? 0.45 : 0) },
    });
    if (!local) material.surfaceUniforms.uPuddle.value.set(0, 0, 0, 0);
    material.metalness = 0;
    material.transparent = true;
    material.opacity = 1;
    material.depthWrite = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    material.polygonOffsetUnits = -2;
    ctx.reflectors.add(material);
    if (mesh) {
      mesh.castShadow = false;
      mesh.renderOrder = Math.max(mesh.renderOrder, 1);
    }
    return material;
  },
};

function wall(kind) {
  const look = {
    concrete: { tone: 0.42, bump: 1, streak: 0.55, rough: [0.8, 1] },
    plaster: { tone: 0.26, bump: 0.6, streak: 0.4, rough: [0.74, 0.95] },
    tile: { tone: 0.26, bump: 0.35, streak: 0.5, rough: [0.26, 0.5], coat: [0.5, 0.14] },
  }[kind];
  return {
    variant() {
      return "";
    },
    make({ ctx, source }) {
      const material = makeSurface(ctx, source, WALL, {
        uWall: { value: new Vector4(look.tone, look.bump, look.streak, 0) },
      });
      material.metalness = 0;
      material.roughness = Math.min(
        Math.max(material.roughness, look.rough[0]),
        look.rough[1],
      );
      if (look.coat && ctx.q > 0) {
        material.clearcoat = look.coat[0];
        material.clearcoatRoughness = look.coat[1];
      }
      material.surfaceUniforms.bmEnv.value.set(0.8, 1);
      return material;
    },
  };
}

export const groundBuilders = {
  M_wet_asphalt: ground,
  M_puddle: puddle,
  M_concrete: wall("concrete"),
  M_plaster: wall("plaster"),
  M_tile: wall("tile"),
};
