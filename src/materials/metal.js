import { Color, Matrix3, Vector3, Vector4 } from "three";
import {
  SNOW_OPEN,
  SNOW_PARS,
  defineSurface,
  geometryBox,
  luminance,
  makeSurface,
} from "./core.js";

const PARS = /* glsl */ `
uniform vec4 uMetalA;
uniform vec4 uMetalB;
uniform vec3 uPatina;
`;

const SPUN = defineSurface("metal-spun", {
  vertexPars: /* glsl */ `
uniform vec3 uBrushAxis;
varying vec3 vBmTan;
varying vec3 vBmAxis;
`,
  vertexEnd: /* glsl */ `
vec3 bmRad = position - uBrushAxis * dot( position, uBrushAxis );
vBmTan = mat3( modelViewMatrix ) * cross( uBrushAxis, bmRad );
vBmAxis = mat3( modelViewMatrix ) * uBrushAxis;
`,
  pars:
    PARS +
    /* glsl */ `
uniform vec3 uBrushAxis;
varying vec3 vBmTan;
varying vec3 vBmAxis;
`,
  albedo: /* glsl */ `
float bmAx = dot( vBmOPos, uBrushAxis );
vec3 bmRadial = vBmOPos - uBrushAxis * bmAx;
float bmTop = smoothstep( 0.7, 0.95, abs( dot( normalize( vBmONrm ), uBrushAxis ) ) );
float bmS = mix( bmAx, length( bmRadial ), bmTop );
float bmAround = dot( vBmOPos, uBrushAxis.yzx ) * 6.0 + dot( vBmOPos, uBrushAxis.zxy ) * 4.0;
float bmFw = fwidth( bmS );
float bmStreak = ( bmF( vec2( bmS * 520.0, bmAround ) ).r - 0.5 ) * ( 1.0 - smoothstep( 0.2, 0.9, bmFw * 520.0 ) )
               + ( bmF( vec2( bmS * 1500.0, bmAround * 2.0 + 5.0 ) ).g - 0.5 ) * 0.7 * ( 1.0 - smoothstep( 0.2, 0.9, bmFw * 1500.0 ) );
vec3 bmSmear = bmF( vBmOPos.xy * 14.0 + vBmOPos.z * 9.0 + 3.0 );
float bmPatN = bmSmear.r * 0.4 + bmF( vBmOPos.zy * 95.0 + vBmOPos.x * 71.0 ).g * 0.6;
float bmPat = smoothstep( 0.66 - uMetalB.x * 0.35, 0.80 - uMetalB.x * 0.35, bmPatN ) * step( 0.001, uMetalB.x );
diffuseColor.rgb = mix( diffuseColor.rgb, uPatina, bmPat * uMetalB.w );
`,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor + bmStreak * uMetalA.x + smoothstep( 0.45, 0.8, bmSmear.g ) * uMetalA.y, 0.08, 0.9 );
roughnessFactor = mix( roughnessFactor, uMetalB.y, bmPat );
metalnessFactor = mix( metalnessFactor, uMetalB.z, bmPat );
`,
  normal: /* glsl */ `
#if BM_Q > 0
  normal = bmBump( - vViewPosition, normal, bmStreak + bmPat * 2.0, uMetalA.z );
#endif
`,
  material: /* glsl */ `
#ifdef USE_ANISOTROPY
  vec3 bmWall = cross( normalize( vBmAxis ), normal );
  vec3 bmT = mix( bmWall, vBmTan, bmTop );
  bmT = normalize( bmT - normal * dot( bmT, normal ) + vec3( 1e-5, 0.0, 0.0 ) );
  material.anisotropyB = bmT;
  material.anisotropyT = normalize( cross( normal, bmT ) );
#endif
`,
});

const ROOF = defineSurface("metal-roof", {
  pars:
    PARS +
    /* glsl */ `
uniform vec4 uRoof;
uniform vec3 uRoofSpan;
uniform float bmSnow;
`,
  albedo: /* glsl */ `
float bmDown = dot( vBmWPos.xz, uRoof.xy ), bmAcross = dot( vBmWPos.xz, vec2( - uRoof.y, uRoof.x ) );
float bmEdge = clamp( ( bmDown - uRoofSpan.x ) * uRoofSpan.y, 0.0, 1.0 );
float bmEave = mix( smoothstep( 0.84, 1.0, bmEdge ) + smoothstep( 0.05, 0.0, bmEdge ) * 0.4, smoothstep( 0.5, 1.0, abs( bmEdge - 0.5 ) * 2.0 ), uRoofSpan.z );
vec2 bmRp = vec2( bmAcross, bmDown );
vec3 bmBig = bmF( bmRp * 1.7 + 5.0 );
vec3 bmRun = bmF( vec2( bmAcross * 26.0, bmDown * 0.8 ) + 13.0 );
vec3 bmGrit = bmF( bmRp * 60.0 + vBmWPos.y * 37.0 );
float bmZone = mix( smoothstep( 0.5, 0.92, bmEdge ), smoothstep( 0.2, 0.9, abs( bmEdge - 0.5 ) * 2.0 ), uRoofSpan.z );
float bmRustN = bmEave * 0.6 + bmRun.r * 0.55 * bmZone + bmGrit.r * 0.2 + smoothstep( 0.60, 0.72, bmBig.g ) * ( 0.35 + bmRun.g * 0.5 );
float bmTh = 0.96 - uRoof.z * 0.3;
float bmRust = smoothstep( bmTh, bmTh + 0.045, bmRustN );
float bmHalo = smoothstep( bmTh - 0.12, bmTh, bmRustN ) * 0.6;
float bmSp = bmGrit.b;
#if BM_Q > 1
  vec2 bmSq = vec2( bmAcross, bmDown + vBmWPos.y ) * uRoof.w;
  vec2 bmSi = floor( bmSq ), bmSf = fract( bmSq ), bmBest = vec2( 0.0 );
  float bmNear = 8.0;
  for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) {
    vec2 o = vec2( float( i ), float( j ) );
    float d = length( o + bmHash2( bmSi + o ) - bmSf );
    if ( d < bmNear ) { bmNear = d; bmBest = bmSi + o; }
  }
  bmSp = mix( bmSp, bmHash( bmBest + 3.3 ), 1.0 - smoothstep( 0.3, 1.1, max( length( dFdx( bmSq ) ), length( dFdy( bmSq ) ) ) ) );
#endif
vec3 bmZinc = diffuseColor.rgb * ( 0.94 + bmSp * 0.12 ) * mix( 1.0, 0.66, bmHalo );
vec3 bmRustCol = mix( vec3( 0.19, 0.068, 0.028 ), vec3( 0.42, 0.18, 0.06 ), bmRun.b ) * ( 0.7 + bmGrit.g * 0.6 );
diffuseColor.rgb = mix( bmZinc, bmRustCol * mix( 1.0, 0.6, bmWet ), bmRust );
float bmSnowLine = mix( 0.1, 0.9, bmSnow );
float bmDust = smoothstep( bmSnowLine + 0.1, bmSnowLine - 0.16, bmBig.b * 0.45 + bmRun.g * 0.35 + bmGrit.g * 0.2 )
             * smoothstep( 0.0, 0.12, bmSnow ) * smoothstep( 0.15, 0.5, normalize( cross( dFdx( vBmWPos ), dFdy( vBmWPos ) ) ).y );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.66, 0.7, 0.78 ) * ( 0.85 + 0.3 * bmGrit.b ), bmDust * 0.88 );
`,
  surface: /* glsl */ `
metalnessFactor = mix( metalnessFactor, 0.04, bmRust );
roughnessFactor = mix( clamp( roughnessFactor + ( bmSp - 0.5 ) * 0.16 + bmHalo * 0.16, 0.2, 1.0 ), 0.94, bmRust );
roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.35 + 0.05, bmWet * uMetalA.w * ( 0.5 + bmRun.g * 0.5 ) * step( 0.0, normalize( cross( dFdx( vBmWPos ), dFdy( vBmWPos ) ) ).y ) );
metalnessFactor = mix( metalnessFactor, 0.0, bmDust );
roughnessFactor = mix( roughnessFactor, 0.92, bmDust );
`,
  normal: /* glsl */ `
#if BM_Q > 0
  normal = bmBump( - vViewPosition, normal, bmRust * ( 0.6 + bmGrit.r ) + bmHalo * 0.3, uMetalA.z );
#endif
`,
});

const IRON = defineSurface("metal-iron", {
  pars: PARS + SNOW_PARS,
  albedo: /* glsl */ `
vec3 bmMot = bmF( vBmOPos.xy * 30.0 + vBmOPos.z * 23.0 );
vec2 bmPitP = vBmOPos.zy * 240.0 + vBmOPos.x * 190.0;
vec3 bmPit = bmF( bmPitP );
float bmPitFade = 1.0 - smoothstep( 0.25, 0.9, max( length( dFdx( bmPitP ) ), length( dFdy( bmPitP ) ) ) );
float bmRust = smoothstep( 0.70, 0.84, bmMot.g * 0.6 + bmPit.r * 0.4 + uMetalB.x * 0.3 ) * step( 0.001, uMetalB.x );
diffuseColor.rgb *= 0.8 + bmMot.r * 0.4;
diffuseColor.rgb = mix( diffuseColor.rgb, uPatina * ( 0.6 + bmPit.g ), bmRust * 0.8 );
` + SNOW_OPEN,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor + ( bmMot.b - 0.5 ) * 0.3 + bmRust * 0.3, 0.22, 1.0 );
metalnessFactor = mix( metalnessFactor, 0.1, bmRust );
float bmUpright = 1.0 - smoothstep( 0.4, 0.75, abs( normalize( cross( dFdx( vBmWPos ), dFdy( vBmWPos ) ) ).y ) );
float bmRunW = mix( bmF( vBmWPos.xz * 2.3 ).g, bmF( vec2( ( vBmWPos.x + vBmWPos.z ) * 38.0, vBmWPos.y * 1.5 ) ).r, bmUpright );
roughnessFactor = mix( roughnessFactor, 0.14, bmWet * uMetalA.w * ( 1.0 - bmCover( vBmWPos.xz ) ) * smoothstep( 0.4, 0.7, bmRunW ) );
metalnessFactor = mix( metalnessFactor, 0.0, bmSnowW );
roughnessFactor = mix( roughnessFactor, 0.92, bmSnowW );
`,
  normal: /* glsl */ `
#if BM_Q > 0
  normal = bmBump( - vViewPosition, normal, ( bmPit.r + bmMot.g * 0.5 ) * bmPitFade, uMetalA.z );
#endif
`,
});

const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const normalMatrix = new Matrix3();
const sum = new Vector3();
const corner = new Vector3();
const one = new Vector3();

function conductor(material, source, f0, floor) {
  const keep =
    source && source.metalness > 0.5 && luminance(source.color) > floor && !source.map;
  if (!keep && !source?.map) material.color.setRGB(f0[0], f0[1], f0[2]);
  material.metalness = 1;
}

function spun(kind) {
  const steel = kind === "steel";
  return {
    variant({ mesh }) {
      return mesh?.userData?.brushAxis ?? "y";
    },
    make({ ctx, source, mesh }) {
      const axis = AXES[mesh?.userData?.brushAxis] ?? AXES.y;
      const material = makeSurface(ctx, source, SPUN, {
        uBrushAxis: { value: new Vector3(...axis) },
        uMetalA: {
          value: steel
            ? new Vector4(0.2, 0.14, 0.00003, 0)
            : new Vector4(0.12, 0.16, 0.00003, 0),
        },
        uMetalB: {
          value: steel
            ? new Vector4(0.18, 0.5, 0.85, 0.7)
            : new Vector4(0.3, 0.5, 0.7, 0.45),
        },
        uPatina: {
          value: steel ? new Color(0.3, 0.29, 0.27) : new Color(0.1, 0.06, 0.022),
        },
      });
      conductor(
        material,
        source,
        steel ? [0.56, 0.57, 0.58] : [0.89, 0.72, 0.36],
        steel ? 0.2 : 0.3,
      );
      material.roughness = steel
        ? Math.min(Math.max(material.roughness, 0.2), 0.32)
        : Math.min(Math.max(material.roughness, 0.16), 0.28);
      if (ctx.q > 0) material.anisotropy = steel ? 0.78 : 0.45;
      material.surfaceUniforms.bmEnv.value.set(steel ? 1.15 : 1.25, 1);
      return material;
    },
  };
}

function roofSlope(mesh) {
  const out = { x: 0, z: 1, min: 0, inv: 1, symmetric: 1 };
  const box = geometryBox(mesh);
  if (!box) return out;
  mesh.updateWorldMatrix(true, false);
  const normals = mesh.geometry.attributes.normal;
  sum.set(0, 0, 0);
  if (normals) {
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    const step = Math.max(1, Math.floor(normals.count / 1500));
    for (let i = 0; i < normals.count; i += step) {
      one.fromBufferAttribute(normals, i).applyMatrix3(normalMatrix).normalize();
      if (one.y > 0) sum.add(one);
    }
    sum.normalize();
  }
  let x = sum.x;
  let z = sum.z;
  const flat = Math.hypot(x, z);
  let min = Infinity;
  let max = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < 8; i++) {
    corner
      .set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      )
      .applyMatrix4(mesh.matrixWorld);
    minX = Math.min(minX, corner.x);
    maxX = Math.max(maxX, corner.x);
    minZ = Math.min(minZ, corner.z);
    maxZ = Math.max(maxZ, corner.z);
  }
  if (flat < 0.06) {
    const alongX = maxX - minX < maxZ - minZ;
    x = alongX ? 1 : 0;
    z = alongX ? 0 : 1;
  } else {
    x /= flat;
    z /= flat;
    out.symmetric = 0;
  }
  for (let i = 0; i < 4; i++) {
    const d = (i & 1 ? maxX : minX) * x + (i & 2 ? maxZ : minZ) * z;
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  out.x = x;
  out.z = z;
  out.min = min;
  out.inv = 1 / Math.max(max - min, 0.01);
  return out;
}

const roof = {
  variant({ mesh }) {
    return mesh ? String(mesh.id) : "";
  },
  make({ ctx, source, mesh, suffix }) {
    const slope = roofSlope(mesh);
    const rust = suffix.includes("clean") ? 0.2 : suffix.includes("rust") ? 0.85 : 0.58;
    const material = makeSurface(ctx, source, ROOF, {
      uMetalA: { value: new Vector4(0, 0, 0.0009, 1) },
      uMetalB: { value: new Vector4(0, 0, 0, 0) },
      uPatina: { value: new Color(0.19, 0.068, 0.028) },
      uRoof: { value: new Vector4(slope.x, slope.z, rust, 58) },
      uRoofSpan: { value: new Vector3(slope.min, slope.inv, slope.symmetric) },
    });
    if (!source?.map && (!source || luminance(source.color) < 0.12))
      material.color.setRGB(0.6, 0.62, 0.64);
    material.metalness = Math.max(material.metalness, 0.88);
    material.roughness = Math.min(Math.max(material.roughness, 0.36), 0.5);
    material.surfaceUniforms.bmEnv.value.set(1, 1);
    return material;
  },
};

const iron = {
  variant() {
    return "";
  },
  make({ ctx, source }) {
    const material = makeSurface(ctx, source, IRON, {
      uMetalA: { value: new Vector4(0, 0, 0.00035, 0.85) },
      uMetalB: { value: new Vector4(0.4, 0, 0, 0) },
      uPatina: { value: new Color(0.17, 0.065, 0.028) },
    });
    material.metalness = Math.min(Math.max(material.metalness, 0.55), 0.85);
    material.roughness = Math.min(Math.max(material.roughness, 0.42), 0.7);
    material.surfaceUniforms.bmEnv.value.set(1, 1);
    return material;
  },
};

export const metalBuilders = {
  M_metal_steel: spun("steel"),
  M_metal_brass: spun("brass"),
  M_metal_roof: roof,
  M_metal_dark: iron,
};
