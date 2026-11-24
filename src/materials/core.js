import {
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  ShaderChunk,
  Vector2,
} from "three";

export const TIER_INDEX = { low: 0, medium: 1, high: 2 };

const VERTEX_PARS = /* glsl */ `
varying vec3 vBmOPos;
varying vec3 vBmONrm;
varying vec3 vBmWPos;
varying vec2 vBmUv;
`;

const VERTEX_MAIN = /* glsl */ `
vec3 bmScale = vec3( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) );
vBmOPos = position * bmScale;
vBmONrm = normal;
vBmWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vBmUv = uv;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D bmField;
uniform float bmTime;
uniform float bmWet;
uniform float bmFlick[ 8 ];
uniform vec2 bmEnv;
uniform float bmGlint;
uniform vec2 bmNear;
uniform vec4 bmShelter;
#ifndef USE_NORMALMAP_OBJECTSPACE
  uniform mat3 normalMatrix;
#endif
varying vec3 vBmOPos;
varying vec3 vBmONrm;
varying vec3 vBmWPos;
varying vec2 vBmUv;
vec3 bmWrap = vec3( 0.0 );
vec3 bmTransmit = vec3( 0.0 );
float bmEC = 1.0;
vec3 bmF( vec2 p ) { return texture2D( bmField, p * 0.015625 ).rgb; }
float bmHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
vec2 bmHash2( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.xx + p3.yz ) * p3.zy );
}
float bmLuma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
vec3 bmSat( vec3 c, float s ) { return max( mix( vec3( bmLuma( c ) ), c, s ), 0.0 ); }
vec3 bmBump( vec3 posVS, vec3 nrm, float h, float scale ) {
  vec3 sx = dFdx( posVS ), sy = dFdy( posVS );
  vec3 r1 = cross( sy, nrm ), r2 = cross( nrm, sx );
  float det = dot( sx, r1 );
  vec2 dh = vec2( dFdx( h ), dFdy( h ) ) * scale;
  vec3 grad = sign( det ) * ( dh.x * r1 + dh.y * r2 );
  float lim = abs( det ) * 0.38;
  grad *= min( 1.0, lim / max( length( grad ), 1e-20 ) );
  grad *= smoothstep( 0.04, 0.28, abs( dot( nrm, normalize( posVS ) ) ) );
  return normalize( abs( det ) * nrm - grad );
}
float bmCover( vec2 p ) {
  vec2 lo = smoothstep( bmShelter.xz - 0.55, bmShelter.xz + 0.25, p );
  vec2 hi = 1.0 - smoothstep( bmShelter.yw - 0.25, bmShelter.yw + 0.55, p );
  return lo.x * lo.y * hi.x * hi.y;
}
vec3 bmTri( vec3 n ) {
  vec3 w = abs( n );
  w = w * w * w * w;
  return w / ( w.x + w.y + w.z + 1e-5 );
}
mat3 bmFrame( vec3 eye, vec3 n, vec2 st ) {
  vec3 q0 = dFdx( eye ), q1 = dFdy( eye );
  vec2 s0 = dFdx( st ), s1 = dFdy( st );
  vec3 q1p = cross( q1, n ), q0p = cross( n, q0 );
  vec3 t = q1p * s0.x + q0p * s1.x;
  vec3 b = q1p * s0.y + q0p * s1.y;
  float det = max( dot( t, t ), dot( b, b ) );
  float sc = det == 0.0 ? 0.0 : inversesqrt( det );
  return mat3( t * sc, b * sc, n );
}
`;

/**
 * Snow on what a model says stands under the open sky: vertex alpha below 1
 * (tools/blender/park/build.py OPEN). It settles on what of that faces up,
 * as much as `bmSnow` says, and not under the cart's canopy. Goes at the end
 * of a surface's albedo; leaves `bmSnowW`, 0..1, for its roughness. A mesh
 * with no vertex alpha, or alpha 1 as all of the alley has, takes none.
 */
export const SNOW_PARS = /* glsl */ `
uniform float bmSnow;
`;
export const SNOW_OPEN = /* glsl */ `
float bmSnowW = 0.0;
#ifdef USE_COLOR_ALPHA
  {
    vec3 bmSnowN = bmF( vBmWPos.xz * 1.9 + vBmWPos.y * 1.3 + 4.0 );
    float bmSnowLine = mix( 0.1, 0.9, bmSnow );
    bmSnowW = smoothstep( bmSnowLine + 0.1, bmSnowLine - 0.16, bmSnowN.b * 0.6 + bmSnowN.g * 0.4 )
            * smoothstep( 0.0, 0.12, bmSnow ) * smoothstep( 0.25, 0.6, normalize( cross( dFdx( vBmWPos ), dFdy( vBmWPos ) ) ).y )
            * smoothstep( 0.97, 0.7, vColor.a ) * ( 1.0 - bmCover( vBmWPos.xz ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.66, 0.7, 0.78 ) * ( 0.82 + 0.3 * bmSnowN.r ), bmSnowW * 0.9 );
  }
#endif
`;

const LIT_COMMON = /* glsl */ `
reflectedLight.indirectSpecular *= bmEnv.x;
reflectedLight.directSpecular *= min( 1.0, bmGlint / max( max3( reflectedLight.directSpecular ), 1e-4 ) );
#ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= bmEnv.y;
  clearcoatSpecularDirect *= min( 1.0, bmGlint * 0.45 / max( max3( clearcoatSpecularDirect ), 1e-4 ) );
#endif
`;

let lightChunk = null;

function patchedLightChunk() {
  if (lightChunk !== null) return lightChunk;
  const source = ShaderChunk.lights_physical_pars_fragment;
  const entry = "void RE_Direct_Physical( const in IncidentLight directLight,";
  const first = "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );";
  const sheen = "irradiance *= sheenEnergyComp;";
  const diffuse =
    "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );";
  if (!source.includes(diffuse) || !source.includes(entry) || !source.includes(first)) {
    console.warn(
      "[materials] three.js의 조명 셰이더가 예상과 달라 부드러운 산란 조명을 끕니다.",
    );
    lightChunk = "";
    return lightChunk;
  }
  lightChunk = source
    .replace(entry, "void RE_Direct_Physical( const in IncidentLight bmLightIn,")
    .replace(
      first,
      /* glsl */ `
  IncidentLight directLight = bmLightIn;
  float bmPeak = max( directLight.color.r, max( directLight.color.g, directLight.color.b ) );
  float bmOver = max( bmPeak - bmNear.x, 0.0 );
  directLight.color *= ( min( bmPeak, bmNear.x ) + bmOver / ( 1.0 + bmOver / bmNear.y ) ) / max( bmPeak, 1e-4 );
  ${first}`,
    )
    .replace(sheen, `${sheen} bmEC = sheenEnergyComp;`)
    .replace(
      diffuse,
      /* glsl */ `
  float bmNL = dot( geometryNormal, directLight.direction );
  vec3 bmIrr = directLight.color * bmEC * clamp( ( bmNL + bmWrap ) / ( ( 1.0 + bmWrap ) * ( 1.0 + bmWrap ) ), 0.0, 1.0 );
  reflectedLight.directDiffuse += bmIrr * diffuseBRDF * ( 1.0 - F );
  reflectedLight.directDiffuse += directLight.color * clamp( 0.12 - bmNL * 0.88, 0.0, 1.0 ) * bmTransmit * RECIPROCAL_PI;`,
    );
  return lightChunk;
}

function inject(source, anchor, code, where) {
  if (!code) return source;
  if (!source.includes(anchor))
    throw new Error(`[materials] 셰이더에서 ${anchor} 위치를 찾지 못했습니다.`);
  return source.replace(
    anchor,
    where === "before" ? `${code}\n${anchor}` : `${anchor}\n${code}`,
  );
}

function applySurface(shader, material) {
  const spec = material.surface;
  if (!spec) return;
  Object.assign(shader.uniforms, material.surfaceGlobals, material.surfaceUniforms);

  let vertex = shader.vertexShader;
  vertex = inject(
    vertex,
    "#include <common>",
    VERTEX_PARS + (spec.vertexPars ?? ""),
  );
  vertex = inject(vertex, "#include <begin_vertex>", spec.vertex);
  vertex = inject(
    vertex,
    "#include <project_vertex>",
    VERTEX_MAIN + (spec.vertexEnd ?? ""),
  );
  shader.vertexShader = vertex;

  let fragment = shader.fragmentShader;
  fragment = inject(
    fragment,
    "#include <common>",
    FRAGMENT_PARS + (spec.pars ?? ""),
  );
  const lights = patchedLightChunk();
  if (lights)
    fragment = fragment.replace("#include <lights_physical_pars_fragment>", lights);
  fragment = inject(fragment, "#include <color_fragment>", spec.albedo);
  fragment = inject(fragment, "#include <metalnessmap_fragment>", spec.surface);
  fragment = inject(fragment, "#include <normal_fragment_maps>", spec.normal);
  fragment = inject(
    fragment,
    "#include <clearcoat_normal_fragment_maps>",
    spec.coatNormal,
  );
  fragment = inject(fragment, "#include <emissivemap_fragment>", spec.emissive);
  fragment = inject(fragment, "#include <lights_physical_fragment>", spec.material);
  fragment = inject(
    fragment,
    "#include <lights_fragment_end>",
    LIT_COMMON + (spec.lit ?? ""),
  );
  fragment = inject(fragment, "#include <opaque_fragment>", spec.final, "before");
  shader.fragmentShader = fragment;
}

function cloneUniforms(uniforms) {
  const out = {};
  for (const key in uniforms) {
    const value = uniforms[key].value;
    out[key] = {
      value: value && typeof value.clone === "function" && !value.isTexture
        ? value.clone()
        : value,
    };
  }
  return out;
}

/**
 * A MeshPhysicalMaterial that carries a shader patch as data, so clone() keeps
 * the patch and every instance of one patch shares one compiled program.
 */
export class SurfaceMaterial extends MeshPhysicalMaterial {
  constructor() {
    super();
    this.surface = null;
    this.surfaceUniforms = {};
    this.surfaceGlobals = {};
  }

  onBeforeCompile(shader) {
    applySurface(shader, this);
  }

  customProgramCacheKey() {
    return this.surface ? this.surface.key : "";
  }

  copy(source) {
    if (source.isMeshPhysicalMaterial) super.copy(source);
    else {
      MeshStandardMaterial.prototype.copy.call(this, source);
      this.defines = { STANDARD: "", PHYSICAL: "" };
    }
    if (source.surface) {
      this.defines = { ...source.defines };
      this.surface = source.surface;
      this.surfaceGlobals = source.surfaceGlobals;
      this.surfaceUniforms = cloneUniforms(source.surfaceUniforms);
    }
    return this;
  }
}

const TEXTURE_SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "emissiveMap",
];

function adopt(material, source) {
  if (!source) return;
  if (source.isMeshStandardMaterial) {
    material.copy(source);
    return;
  }
  material.name = source.name ?? "";
  if (source.color) material.color.copy(source.color);
  if (source.map) material.map = source.map;
  if (source.emissive) material.emissive.copy(source.emissive);
  if (source.emissiveMap) material.emissiveMap = source.emissiveMap;
  material.side = source.side ?? material.side;
  material.transparent = Boolean(source.transparent);
  material.opacity = source.opacity ?? 1;
  material.alphaTest = source.alphaTest ?? 0;
  material.vertexColors = Boolean(source.vertexColors);
}

/**
 * Builds a SurfaceMaterial from a GLB material. Every map and scalar the source
 * carries is kept, then `spec` adds what glTF cannot express.
 */
export function makeSurface(ctx, source, spec, uniforms = {}) {
  const material = new SurfaceMaterial();
  adopt(material, source);
  material.surface = spec;
  material.surfaceGlobals = ctx.globals;
  material.surfaceUniforms = { bmEnv: { value: new Vector2(1, 1) }, ...uniforms };
  material.defines = { ...material.defines, BM_Q: ctx.q, ...(spec.defines ?? {}) };
  for (const slot of TEXTURE_SLOTS) {
    const texture = material[slot];
    if (texture && texture.anisotropy < ctx.anisotropy) {
      texture.anisotropy = ctx.anisotropy;
      texture.needsUpdate = true;
    }
  }
  material.transmission = 0;
  material.thickness = 0;
  if (ctx.environment) material.envMap = ctx.environment;
  ctx.materials.add(material);
  return material;
}

/** One spec object per shader variant, so equal variants share a program. */
export function defineSurface(key, parts) {
  return { key: `bambi:${key}`, ...parts };
}

export function specVariant(cache, base, name, defines) {
  const id = `${base.key}|${name}`;
  let spec = cache.get(id);
  if (!spec) {
    spec = { ...base, key: id, defines: { ...(base.defines ?? {}), ...defines } };
    cache.set(id, spec);
  }
  return spec;
}

export function luminance(color) {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function geometryBox(mesh) {
  const geometry = mesh?.geometry;
  if (!geometry) return null;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox;
}
