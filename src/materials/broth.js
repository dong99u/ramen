import { Color, DataTexture, Vector3, Vector4 } from "three";
import { defineSurface, makeSurface } from "./core.js";

const BROTH = defineSurface("broth", {
  pars: /* glsl */ `
uniform vec3 uBrothDeep;
uniform vec3 uBrothShallow;
uniform vec3 uBrothOil;
uniform vec3 uBrothPool;
uniform vec3 uBrothSpeck;
uniform vec4 uBrothA;
uniform vec4 uBrothB;
uniform vec4 uBrothC;
uniform vec4 uBrothD;
uniform vec4 uBrothE;
uniform vec4 uBrothF;
uniform vec4 uBrothG;
uniform vec4 uBrothLamp;
uniform vec3 uBrothLampTint;
uniform sampler2D uBrothContact;
struct BmBroth { vec3 col; float rough; vec2 n; float h; float oil; float matte; };
vec4 bmDrops( vec2 p, float density, float seed ) {
  vec2 id = floor( p ), f = fract( p );
  float px = max( length( dFdx( p ) ), length( dFdy( p ) ) );
  vec2 n = vec2( 0.0 );
  float m = 0.0, rim = 0.0;
  for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) {
    vec2 g = vec2( float( i ), float( j ) );
    vec2 h = bmHash2( id + g + seed );
    float k = bmHash( id + g + seed + 7.7 );
    float rad = mix( 0.10, 0.44, k * k ) * step( h.x * 0.999, density );
    vec2 d = f - ( g + 0.5 + ( h - 0.5 ) * 0.7 );
    float x = length( d ) / max( rad, 1e-4 );
    float inside = ( 1.0 - smoothstep( 1.0 - clamp( px / max( rad, 1e-3 ), 0.04, 0.9 ), 1.0, x ) ) * step( 1e-3, rad );
    n += inside * d / max( length( d ), 1e-4 ) * sin( min( x, 1.0 ) * 3.14159 ) * 0.62;
    rim = max( rim, inside * smoothstep( 0.6, 0.9, x ) * ( 1.0 - smoothstep( 0.9, 1.0, x ) ) );
    m = max( m, inside );
  }
  float fade = 1.0 - smoothstep( 0.18, 0.6, px );
  return vec4( n, m, rim ) * fade;
}
BmBroth bmBroth( vec2 uv0 ) {
  BmBroth b;
  vec2 c = uv0 - 0.5;
  float r = length( c ) * 2.0;
  float t = bmTime * uBrothB.x;
  float sd = uBrothB.y;
  float swirl = 0.3 * sin( t * 0.09 + sd ) * ( 1.0 - r * r );
  float cs = cos( swirl ), sn = sin( swirl );
  vec2 rc = vec2( cs * c.x - sn * c.y, sn * c.x + cs * c.y );
  vec2 w1 = bmF( rc * 5.0 + vec2( t * 0.021, - t * 0.017 ) + sd ).rg - 0.5;
  vec2 w2 = bmF( rc * 11.0 - vec2( t * 0.03, t * 0.012 ) + sd * 1.7 ).gb - 0.5;
  vec2 p = rc + w1 * 0.10 + w2 * 0.03;

  vec3 cm = clamp( ( 1.0 - texture2D( uBrothContact, uv0 ).rgb ) * 1.6667, 0.0, 1.0 );
  float ck = uBrothG.x * 0.5;
  float contact = mix( mix( cm.r, cm.g, clamp( ck, 0.0, 1.0 ) ), cm.b, clamp( ck - 1.0, 0.0, 1.0 ) ) * uBrothG.y;
  float touch = smoothstep( 0.06, 0.8, contact );
  float ring = smoothstep( 0.05, 0.3, contact ) * ( 1.0 - smoothstep( 0.45, 0.92, contact ) );

  float depth = clamp( 1.0 - r * r, 0.0, 1.0 );
  float through = exp( - depth * mix( 2.6, 9.0, uBrothA.x ) );
  vec3 col = mix( uBrothDeep, uBrothShallow, through );

  vec3 cloud = bmF( p * 8.0 + sd + vec2( 0.0, t * 0.012 ) );
  float cells = smoothstep( 0.0, 0.11, abs( bmF( p * 5.0 - sd + vec2( t * 0.008, 0.0 ) ).r - 0.5 ) );
  col *= 1.0 + ( ( cloud.g - 0.5 ) * 0.5 - ( 1.0 - cells ) * 0.14 ) * uBrothB.z;
  col = mix( col, uBrothShallow, smoothstep( 0.55, 0.8, cloud.b ) * uBrothB.z * 0.35 );

  float g1 = bmF( p * 96.0 + sd * 3.0 ).r - 0.5;
  float g2 = bmF( p * 211.0 - sd ).b - 0.5;
  float grain = ( g1 * 0.6 + g2 * 0.4 ) * uBrothF.z;
  col *= 1.0 + grain * 0.55;
  float silt = smoothstep( 0.6, 0.76, bmF( p * 150.0 + 7.0 ).g ) * uBrothF.z;
  col = mix( col, uBrothSpeck, silt * 0.3 );

  float spin = r * 5.0 * uBrothE.y;
  float sc = cos( spin ), ss = sin( spin );
  vec2 pq = mix( p, vec2( sc * p.x - ss * p.y, ss * p.x + sc * p.y ) * vec2( 0.5, 1.7 ), uBrothE.y );
  vec3 pn = bmF( pq * 7.0 * uBrothF.w + sd * 2.3 + vec2( t * 0.008, 0.0 ) );
  vec3 pn2 = bmF( pq * 19.0 * uBrothF.w + sd );
  float pv = pn.g * 0.88 + pn2.r * 0.12 + smoothstep( 0.45, 1.0, r ) * ( 0.09 + uBrothF.y ) * ( 1.0 - uBrothE.y ) - ( 1.0 - smoothstep( 0.0, 0.5, r ) ) * uBrothF.y * 0.5 + ring * 0.05;
  float pth = 0.64 - uBrothA.z * 0.25;
  float pedge = mix( 0.03, 0.2, uBrothE.w );
  float pool = smoothstep( pth, pth + pedge, pv ) * step( 0.001, uBrothA.z );
  float poolDepth = smoothstep( pth + pedge * 0.4, pth + pedge + 0.12, pv );
  float lip = ( smoothstep( pth - 0.03, pth, pv ) - smoothstep( pth, pth + 0.03, pv ) ) * step( 0.001, uBrothA.z );
  vec3 poolCol = uBrothPool * ( 0.8 + pn2.g * 0.4 );
  vec3 film = mix( col * ( uBrothOil * 1.6 + 0.1 ), uBrothOil, 0.3 );
  vec3 oilCol = mix( film, poolCol, mix( poolDepth, 1.0, uBrothD.y ) );
  col = mix( col, oilCol, pool * uBrothE.x );
  col += lip * uBrothE.z * uBrothOil * 0.22;

  vec4 d1 = bmDrops( p * 15.0 * uBrothD.x + sd, uBrothA.y, 1.3 );
  vec4 drops = d1;
  #if BM_Q > 0
    vec4 d2 = bmDrops( p * 37.0 * uBrothD.x + sd * 3.1, uBrothA.y * 0.85, 9.1 );
    drops = vec4( d1.xy + d2.xy * 0.7, max( d1.z, d2.z ), max( d1.w, d2.w ) );
  #endif
  drops *= 1.0 - pool * 0.7;
  col = mix( col, col * mix( 0.92, 0.62, uBrothF.x ) + uBrothOil * mix( 0.08, 0.6, uBrothF.x ), drops.z * 0.55 );
  col *= 1.0 - drops.w * 0.3;

  vec2 sq = p * 62.0 + sd;
  vec2 sid = floor( sq ), sh = bmHash2( sid + 5.5 );
  float sdist = length( fract( sq ) - 0.5 - ( sh - 0.5 ) * 0.6 );
  float spx = max( length( dFdx( sq ) ), length( dFdy( sq ) ) );
  float speck = ( 1.0 - smoothstep( 0.09, 0.17 + spx, sdist ) ) * step( 1.0 - uBrothA.w, bmHash( sid + 1.1 ) ) * ( 1.0 - smoothstep( 0.3, 0.9, spx ) );
  col = mix( col, uBrothSpeck * ( 0.55 + sh.x * 0.9 ), speck * 0.9 );

  col *= 1.0 - touch * 0.1;
  col = mix( col, col * 0.8 + uBrothOil * 0.26, ring * uBrothD.w * 0.42 );
  float froth = smoothstep( 0.5, 0.68, bmF( p * 58.0 + sd ).b ) * ring * uBrothD.z;

  float rimK = smoothstep( 0.86, 1.0, r );
  float wall = smoothstep( 0.7, 1.0, r );
  col = bmSat( col, 1.0 + wall * 0.1 ) * ( 1.0 - wall * wall * 0.32 );
  float foamN = bmF( vec2( atan( c.y, c.x ) * 20.3718, r * 44.0 ) + sd ).r;
  float foam = max( smoothstep( 0.94, 0.995, r + ( foamN - 0.5 ) * 0.09 ) * uBrothD.z, froth );
  col = mix( col, mix( uBrothShallow, vec3( 1.0 ), 0.45 ), foam * 0.6 );
  col = mix( col, col * 0.7 + uBrothOil * 0.4, rimK * 0.3 * uBrothD.w );
  float lipW = smoothstep( 0.962, 0.993, r );
  col = mix( col, uBrothShallow * 1.12 + 0.02, lipW * 0.4 );

  vec2 n = drops.xy * 0.85;
  n += ( bmF( p * 23.0 + vec2( t * 0.05, - t * 0.04 ) ).rg - 0.5 ) * 0.06;
  n += ( bmF( rc * 3.1 + vec2( t * 0.09, - t * 0.07 ) + sd ).rg - 0.5 ) * 0.12;
  n += ( bmF( rc * 6.7 - vec2( t * 0.11, t * 0.08 ) ).gb - 0.5 ) * 0.05;
  n += c / max( r * 0.5, 1e-4 ) * ( rimK * rimK * 0.45 + lipW * 0.7 );
  vec2 dc = uv0 - uBrothC.yz;
  float dd = length( dc );
  float wv = ( dd - uBrothC.w * 0.55 ) * 46.0;
  n += dc / max( dd, 1e-4 ) * sin( wv ) * exp( - wv * wv * 0.04 ) * uBrothC.x * 0.6;

  b.col = col;
  b.oil = max( drops.z, pool );
  b.matte = max( foam, speck );
  b.rough = mix( mix( 1.0 + ( grain + silt ) * 2.0, 0.3, b.oil ), 5.0, foam );
  b.n = n;
  b.h = poolDepth * pool * 0.0003 + speck * 0.0003 + foam * foamN * 0.0006 + smoothstep( 0.02, 0.7, contact ) * 0.0019;
  return b;
}
`,
  albedo: /* glsl */ `
BmBroth bmB = bmBroth( vBmUv );
diffuseColor.rgb *= bmB.col;
`,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor * bmB.rough, 0.025, 0.7 );
metalnessFactor = 0.0;
`,
  normal: /* glsl */ `
mat3 bmTbn = bmFrame( - vViewPosition, normal, vBmUv );
normal = normalize( normal + bmTbn[ 0 ] * bmB.n.x + bmTbn[ 1 ] * bmB.n.y );
normal = bmBump( - vViewPosition, normal, bmB.h, 1.0 );
`,
  material: /* glsl */ `
bmWrap = vec3( 0.3 );
`,
  lit: /* glsl */ `
reflectedLight.directSpecular *= mix( vec3( 1.0 ), vec3( 1.3, 1.12, 0.82 ) * ( 1.0 + uBrothD.w ), bmB.oil );
reflectedLight.indirectSpecular *= mix( vec3( 1.0 ), vec3( 1.18, 1.06, 0.86 ), bmB.oil * 0.7 );
vec3 bmEye = normalize( vViewPosition );
vec3 bmHalf = normalize( bmEye + normalize( ( viewMatrix * vec4( uBrothLamp.xyz, 0.0 ) ).xyz ) );
float bmNH = max( dot( normal, bmHalf ), 0.0 );
float bmLobe = pow( bmNH, 2200.0 ) * 6.0 + pow( bmNH, 420.0 ) * 0.45 + pow( bmNH, 60.0 ) * 0.012;
reflectedLight.directSpecular += uBrothLampTint * ( bmLobe * uBrothLamp.w * mix( 0.6, 1.0, bmB.oil ) * ( 1.0 - bmB.matte * 0.85 ) );
`,
});

/**
 * The paper lantern as the broth mirrors it: a direction in world space (every
 * guest faces the counter, so one direction serves every bowl), how bright,
 * and its colour. It adds the wide warm sheen, the lantern's own soft image
 * and the pin glints on oil beads and ripples that a point light alone cannot.
 */
export const BROTH_LAMP = { direction: [-0.14, 0.71, -0.69], gain: 1, tint: 0xffc890 };

/**
 * `soft` is how gradually an oil pool thins toward its edge: 0 is a hard blot,
 * 1 a film that fades out. `speck` is the colour of what floats in the broth.
 */
export const BROTHS = {
  shoyu: {
    deep: 0x3b1a04,
    shallow: 0xa2661a,
    oil: 0xf2d07a,
    pool: 0xc48a2c,
    speck: 0x6f9a3a,
    turbidity: 0.1,
    drops: 0.92,
    pools: 0.22,
    poolOpacity: 0.3,
    streak: 0,
    lip: 0.5,
    specks: 0.04,
    speed: 1,
    clouds: 0.22,
    dropScale: 1,
    poolDark: 0,
    foam: 0.1,
    film: 1,
    oilTint: 0.3,
    rimPools: 0,
    roughness: 0.05,
    grain: 0,
    poolScale: 1,
    soft: 0.7,
  },
  miso: {
    deep: 0xa27c46,
    shallow: 0xdfc494,
    oil: 0xe8a840,
    pool: 0xc9741c,
    speck: 0xf0dcae,
    turbidity: 1,
    drops: 0.5,
    pools: 0.13,
    poolOpacity: 0.3,
    streak: 0,
    lip: 0.4,
    specks: 0.16,
    speed: 0.8,
    clouds: 0.6,
    dropScale: 0.9,
    poolDark: 0,
    foam: 0.85,
    film: 0.5,
    oilTint: 0.35,
    rimPools: 0.04,
    roughness: 0.12,
    grain: 0.5,
    poolScale: 1.6,
    soft: 0.85,
  },
  tantan: {
    deep: 0xc08a50,
    shallow: 0xe6c28c,
    oil: 0xd84010,
    pool: 0x941204,
    speck: 0xf0dfb4,
    turbidity: 0.9,
    drops: 0.62,
    pools: 0.24,
    poolOpacity: 0.9,
    streak: 0,
    lip: 0.5,
    specks: 0.2,
    speed: 0.85,
    clouds: 0.4,
    dropScale: 1.1,
    poolDark: 0,
    foam: 0.35,
    film: 0.8,
    oilTint: 0.75,
    rimPools: 0.12,
    roughness: 0.1,
    grain: 0.25,
    poolScale: 1.5,
    soft: 0.9,
  },
  tonkotsu: {
    deep: 0xd8c3a0,
    shallow: 0xf1e6cf,
    oil: 0xf2dc9c,
    pool: 0x1b100a,
    speck: 0x2e2014,
    turbidity: 1,
    drops: 0.45,
    pools: 0.09,
    poolOpacity: 0.82,
    streak: 0.55,
    lip: 0,
    specks: 0.16,
    speed: 0.7,
    clouds: 0.45,
    dropScale: 0.9,
    poolDark: 1,
    foam: 0.55,
    film: 0.3,
    oilTint: 0.2,
    rimPools: 0.05,
    roughness: 0.1,
    grain: 0.18,
    poolScale: 2.3,
    soft: 0.3,
  },
  kimchi: {
    deep: 0x842806,
    shallow: 0xd67a22,
    oil: 0xf09434,
    pool: 0xa82a0a,
    speck: 0x6a0e05,
    turbidity: 0.34,
    drops: 0.6,
    pools: 0.14,
    poolOpacity: 0.5,
    streak: 0,
    lip: 0.6,
    specks: 0.2,
    speed: 1.1,
    clouds: 0.45,
    dropScale: 1.25,
    poolDark: 0,
    foam: 0.25,
    film: 0.9,
    oilTint: 0.5,
    rimPools: 0.08,
    roughness: 0.08,
    grain: 0.08,
    poolScale: 1.3,
    soft: 0.85,
  },
};

/**
 * What a millimetre of each broth does to food seen through it: the share of
 * red, green and blue it absorbs, and how much it hides. Shoyu is clear amber,
 * so its noodles show centimetres down; tonkotsu is milk, and they are gone in
 * two millimetres.
 */
export const LIQUID = {
  shoyu: [0.012, 0.045, 0.14, 0.13],
  miso: [0.008, 0.028, 0.075, 0.62],
  tantan: [0.006, 0.02, 0.05, 1.0],
  tonkotsu: [0.004, 0.012, 0.03, 0.85],
  kimchi: [0.012, 0.075, 0.16, 0.34],
};

let blank = null;

function noContact() {
  if (!blank) {
    blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    blank.needsUpdate = true;
  }
  return blank;
}

/**
 * The contact map baked into ramen.glb as the broth's base colour texture:
 * where food breaks the surface before any bite (r), after two (g) and after
 * four (b). `taken` is how many mouthfuls have left the bowl and `strength`
 * fades the map as the noodles under it go.
 */
export function setBrothContact(material, texture, taken = 0, strength = 1) {
  const uniforms = material?.surfaceUniforms;
  if (!uniforms?.uBrothG) return;
  if (texture) uniforms.uBrothContact.value = texture;
  const on = uniforms.uBrothContact.value !== blank ? 1 : 0;
  uniforms.uBrothG.value.set(taken, strength * on, 0, 0);
}

export function brothContact(material) {
  const held = material?.surfaceUniforms?.uBrothContact?.value;
  if (held && held !== blank) return held;
  return material?.map ?? null;
}

export function createBroth(ctx, dishId, seed) {
  const look = BROTHS[dishId];
  if (!look)
    throw new Error(`[materials] 알 수 없는 국물입니다: "${dishId}"`);
  const material = makeSurface(ctx, null, BROTH, {
    uBrothDeep: { value: new Color(look.deep) },
    uBrothShallow: { value: new Color(look.shallow) },
    uBrothOil: { value: new Color(look.oil) },
    uBrothPool: { value: new Color(look.pool) },
    uBrothSpeck: { value: new Color(look.speck) },
    uBrothA: { value: new Vector4(look.turbidity, look.drops, look.pools, look.specks) },
    uBrothB: { value: new Vector4(look.speed, seed, look.clouds, 0) },
    uBrothC: { value: new Vector4(0, 0.5, 0.5, 0) },
    uBrothD: { value: new Vector4(look.dropScale, look.poolDark, look.foam, look.film) },
    uBrothE: { value: new Vector4(look.poolOpacity, look.streak, look.lip, look.soft) },
    uBrothF: { value: new Vector4(look.oilTint, look.rimPools, look.grain, look.poolScale) },
    uBrothG: { value: new Vector4(0, 0, 0, 0) },
    uBrothLamp: { value: new Vector4(...new Vector3(...BROTH_LAMP.direction).normalize().toArray(), BROTH_LAMP.gain) },
    uBrothLampTint: { value: new Color(BROTH_LAMP.tint) },
    uBrothContact: { value: noContact() },
  });
  material.name = `M_broth_${dishId}`;
  material.color.set(0xffffff);
  material.metalness = 0;
  material.roughness = look.roughness;
  material.ior = 1.34;
  material.surfaceUniforms.bmEnv.value.set(1.25, 1);
  ctx.broths.push(material);
  material.addEventListener("dispose", () => {
    ctx.materials.delete(material);
    const index = ctx.broths.indexOf(material);
    if (index >= 0) ctx.broths.splice(index, 1);
  });
  return material;
}

export function brothBuilder(dishId) {
  return {
    shared: true,
    variant() {
      return "";
    },
    make({ ctx, source }) {
      const material = ctx.broth(dishId);
      if (source?.map) setBrothContact(material, source.map, 0, 1);
      return material;
    },
  };
}
