import { Color, DataTexture, Vector3, Vector4 } from "three";
import { defineSurface, makeSurface } from "./core.js";

const BROTH = defineSurface("broth", {
  pars: /* glsl */ `
uniform vec3 uBrothDeep;
uniform vec3 uBrothShallow;
uniform vec3 uBrothOil;
uniform vec3 uBrothPool;
uniform vec3 uBrothSpeck;
uniform vec3 uBrothWall;
uniform vec4 uBrothA;
uniform vec4 uBrothB;
uniform vec4 uBrothC;
uniform vec4 uBrothD;
uniform vec4 uBrothE;
uniform vec4 uBrothF;
uniform vec4 uBrothG;
uniform vec4 uBrothH;
uniform vec4 uBrothLamp;
uniform vec3 uBrothLampTint;
uniform sampler2D uBrothContact;
struct BmBroth { vec3 col; float rough; vec2 n; float oil; float matte; float bead; };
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
    float soft = clamp( px / max( rad, 1e-3 ), 0.06, 0.9 );
    float inside = ( 1.0 - smoothstep( 1.0 - soft, 1.0, x ) ) * step( 1e-3, rad );
    n += inside * d / max( length( d ), 1e-4 ) * smoothstep( 0.3, 0.95, x ) * 0.24;
    rim = max( rim, inside * smoothstep( 0.62, 0.92, x ) );
    m = max( m, inside );
  }
  float fade = 1.0 - smoothstep( 0.2, 0.62, px );
  return vec4( n, m, rim ) * fade;
}
float bmTouch( vec2 uv ) {
  vec3 cm = clamp( ( 1.0 - texture2D( uBrothContact, uv ).rgb ) * 1.6667, 0.0, 1.0 );
  float ck = uBrothG.x * 0.5;
  return mix( mix( cm.r, cm.g, clamp( ck, 0.0, 1.0 ) ), cm.b, clamp( ck - 1.0, 0.0, 1.0 ) ) * uBrothG.y;
}
float bmBowlDepth( vec2 c ) {
  return 0.056 * ( 1.0 - pow( min( length( c ) * 2.0, 1.0 ), 2.6 ) );
}
BmBroth bmBroth( vec2 uv0, vec3 vt ) {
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

  float contact = bmTouch( uv0 );
  vec2 climb = vec2( bmTouch( uv0 + vec2( 0.004, 0.0 ) ), bmTouch( uv0 + vec2( 0.0, 0.004 ) ) ) - contact;
  float touch = smoothstep( 0.06, 0.8, contact );
  float ring = smoothstep( 0.05, 0.3, contact ) * ( 1.0 - smoothstep( 0.45, 0.92, contact ) );

  float sinI = min( length( vt.xy ), 0.98 );
  float sinT = sinI / 1.34;
  float cosT = sqrt( 1.0 - sinT * sinT );
  vec2 slide = - vt.xy / max( sinI, 1e-4 ) * ( sinT / cosT ) * 5.15;
  float deep = bmBowlDepth( c );
  deep = 0.5 * ( deep + bmBowlDepth( c + slide * deep ) );
  deep = 0.5 * ( deep + bmBowlDepth( c + slide * deep ) );
  float path = deep * 1000.0 / cosT;
  float bodyT = exp( - path * uBrothH.y );
  float wallT = exp( - path * uBrothH.x );
  vec3 col = mix( uBrothDeep, uBrothShallow, bodyT );
  vec3 thin = uBrothShallow / max( max( uBrothShallow.r, uBrothShallow.g ), 1e-3 );
  col = mix( col, uBrothWall * mix( thin, vec3( 1.0 ), wallT * wallT * 0.7 ), wallT * 0.9 );

  vec3 cloud = bmF( p * 8.0 + sd + vec2( 0.0, t * 0.012 ) );
  float cells = smoothstep( 0.0, 0.11, abs( bmF( p * 5.0 - sd + vec2( t * 0.008, 0.0 ) ).r - 0.5 ) );
  col *= 1.0 + ( ( cloud.g - 0.5 ) * 0.5 - ( 1.0 - cells ) * 0.14 ) * uBrothB.z;
  col = mix( col, uBrothShallow, smoothstep( 0.55, 0.8, cloud.b ) * uBrothB.z * 0.35 );

  float g1 = bmF( p * 96.0 + sd * 3.0 ).r - 0.5;
  float grain = g1 * uBrothF.z;
  col *= 1.0 + grain * 0.4;

  float spin = r * 5.0 * uBrothE.y;
  float sc = cos( spin ), ss = sin( spin );
  vec2 pq = mix( p, vec2( sc * p.x - ss * p.y, ss * p.x + sc * p.y ) * vec2( 0.5, 1.7 ), uBrothE.y );
  vec3 pn = bmF( pq * 7.0 * uBrothF.w + sd * 2.3 + vec2( t * 0.008, 0.0 ) );
  vec3 pn2 = bmF( pq * 19.0 * uBrothF.w + sd );
  float pv = pn.g * 0.88 + pn2.r * 0.12 + smoothstep( 0.45, 1.0, r ) * ( 0.09 + uBrothF.y ) * ( 1.0 - uBrothE.y ) - ( 1.0 - smoothstep( 0.0, 0.5, r ) ) * uBrothF.y * 0.5 - ring * 0.08;
  float pth = 0.72 - uBrothA.z * 0.5;
  float ppx = fwidth( pv );
  float pedge = max( mix( 0.012, 0.2, uBrothE.w ), ppx * 1.5 );
  float pool = smoothstep( pth, pth + pedge, pv ) * step( 0.001, uBrothA.z );
  float poolDepth = smoothstep( pth + pedge * 0.4, pth + pedge + 0.12, pv );
  float lip = pool * ( 1.0 - smoothstep( pth + pedge, pth + pedge + 0.03 + ppx, pv ) );
  vec3 poolCol = uBrothPool * ( 0.8 + pn2.g * 0.4 );
  vec3 film = mix( col * ( uBrothOil * 1.6 + 0.1 ), uBrothOil, 0.3 );
  vec3 oilCol = mix( film, poolCol, mix( poolDepth, 1.0, uBrothD.y ) );
  col = mix( col, oilCol, pool * uBrothE.x );
  col += lip * uBrothE.z * uBrothOil * 0.2;

  vec4 d1 = bmDrops( p * 15.0 * uBrothD.x + sd, uBrothA.y, 1.3 );
  vec4 drops = d1;
  #if BM_Q > 0
    vec4 d2 = bmDrops( p * 37.0 * uBrothD.x + sd * 3.1, uBrothA.y * 0.6, 9.1 );
    drops = vec4( d1.xy + d2.xy * 0.7, max( d1.z, d2.z ), max( d1.w, d2.w ) );
  #endif
  drops *= 1.0 - pool * 0.7;
  col = mix( col, col * mix( 1.0, 0.86, uBrothF.x ) + uBrothOil * mix( 0.05, 0.3, uBrothF.x ), drops.z * 0.45 );
  col += uBrothOil * drops.w * 0.05;

  vec2 sq = ( p + slide * 0.0025 * bodyT ) * 62.0 + sd;
  vec2 sid = floor( sq ), sh = bmHash2( sid + 5.5 );
  vec2 sv = fract( sq ) - 0.5 - ( sh - 0.5 ) * 0.6;
  float sang = sh.y * 6.2832;
  sv = vec2( cos( sang ) * sv.x - sin( sang ) * sv.y, ( sin( sang ) * sv.x + cos( sang ) * sv.y ) * mix( 1.0, 2.6, sh.x ) );
  float spx = max( length( dFdx( sq ) ), length( dFdy( sq ) ) );
  float size = mix( 0.05, 0.19, sh.x * sh.y );
  float speck = ( 1.0 - smoothstep( size, size + 0.07 + spx, length( sv ) ) ) * step( 1.0 - uBrothA.w, bmHash( sid + 1.1 ) ) * ( 1.0 - smoothstep( 0.3, 0.9, spx ) );
  col = mix( col, uBrothSpeck * ( 0.6 + sh.x * 0.8 ), speck * 0.85 );

  col *= 1.0 - smoothstep( 0.5, 1.0, contact ) * 0.22;
  col = mix( col, col * 0.86 + uBrothOil * 0.2, ring * uBrothD.w * 0.4 );
  float froth = smoothstep( 0.5, 0.68, bmF( p * 58.0 + sd ).b ) * ring * uBrothD.z;

  float rimK = smoothstep( 0.86, 1.0, r );
  float foamN = bmF( vec2( atan( c.y, c.x ) * 20.3718, r * 44.0 ) + sd ).r;
  float foam = max( smoothstep( 0.93, 0.995, r + ( foamN - 0.5 ) * 0.11 ) * uBrothD.z, froth );
  col = mix( col, mix( uBrothShallow, vec3( 1.0 ), 0.5 ), foam * 0.62 );
  col = mix( col, col * 0.78 + uBrothOil * 0.3, rimK * 0.3 * uBrothD.w );

  vec2 bq = vec2( atan( c.y, c.x ) * 28.6479, ( 1.0 - r ) * 30.0 + 0.12 );
  vec2 bi = floor( bq ), bh = bmHash2( bi + sd + 3.3 );
  float bpx = max( length( dFdx( bq ) ), length( dFdy( bq ) ) );
  float brad = mix( 0.16, 0.44, bh.x * bh.x );
  vec2 bv = fract( bq ) - 0.5 - ( bh - 0.5 ) * ( 0.9 - 2.0 * brad ) * vec2( 1.0, bi.y < 0.5 ? 0.0 : 1.0 ) + vec2( 0.0, bi.y < 0.5 ? 0.5 - brad - 0.12 : 0.0 );
  float bx = length( bv ) / brad;
  float bon = step( bi.y, 2.5 ) * step( 0.0, bi.y ) * step( bh.y, uBrothH.z * ( 1.0 - bi.y * 0.34 ) ) * ( 1.0 - smoothstep( 0.25, 0.6, bpx ) );
  float bsoft = clamp( bpx / brad, 0.1, 0.9 );
  float bubble = ( 1.0 - smoothstep( 1.0 - bsoft, 1.0, bx ) ) * bon;
  float bskin = bubble * smoothstep( 0.45, 0.95, bx );
  col = mix( col, mix( col, uBrothShallow, 0.5 ) * 1.12 + 0.03, bubble * 0.5 );
  col += ( uBrothShallow * 0.3 + 0.05 ) * bskin;

  vec2 n = drops.xy;
  n += bv / max( length( bv ), 1e-4 ) * bskin * 0.4;
  n += ( bmF( p * 23.0 + vec2( t * 0.05, - t * 0.04 ) ).rg - 0.5 ) * 0.05;
  n += ( bmF( rc * 3.1 + vec2( t * 0.09, - t * 0.07 ) + sd ).rg - 0.5 ) * 0.1;
  n += ( bmF( rc * 6.7 - vec2( t * 0.11, t * 0.08 ) ).gb - 0.5 ) * 0.07;
  n += c / max( r * 0.5, 1e-4 ) * smoothstep( 0.955, 1.0, r ) * 0.55;
  n -= climb * 2.6;
  vec2 dc = uv0 - uBrothC.yz;
  float dd = length( dc );
  float wv = ( dd - uBrothC.w * 0.55 ) * 46.0;
  n += dc / max( dd, 1e-4 ) * sin( wv ) * exp( - wv * wv * 0.04 ) * uBrothC.x * 0.6;

  b.col = col;
  b.oil = max( drops.z, pool );
  b.bead = max( drops.w, bskin );
  b.matte = max( foam, speck );
  b.rough = mix( mix( 1.0 + grain * 2.0, 0.3, b.oil ), 5.0, foam );
  b.n = n;
  return b;
}
`,
  albedo: /* glsl */ `
vec3 bmNg = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
mat3 bmTbn = bmFrame( - vViewPosition, bmNg, vBmUv );
vec3 bmEye = normalize( vViewPosition );
BmBroth bmB = bmBroth( vBmUv, vec3( dot( bmEye, bmTbn[ 0 ] ), dot( bmEye, bmTbn[ 1 ] ), max( dot( bmEye, bmNg ), 0.05 ) ) );
diffuseColor.rgb *= bmB.col;
`,
  surface: /* glsl */ `
roughnessFactor = clamp( roughnessFactor * bmB.rough, 0.03, 0.7 );
metalnessFactor = 0.0;
`,
  normal: /* glsl */ `
normal = normalize( normal + bmTbn[ 0 ] * bmB.n.x + bmTbn[ 1 ] * bmB.n.y );
`,
  material: /* glsl */ `
bmWrap = vec3( 0.3 );
`,
  lit: /* glsl */ `
reflectedLight.directSpecular *= mix( vec3( 1.0 ), vec3( 1.3, 1.12, 0.82 ) * ( 1.0 + uBrothD.w ), bmB.oil );
reflectedLight.indirectSpecular *= mix( vec3( 1.0 ), vec3( 1.18, 1.06, 0.86 ), bmB.oil * 0.7 );
vec3 bmLampV = normalize( ( viewMatrix * vec4( uBrothLamp.xyz, 0.0 ) ).xyz );
float bmRL = dot( reflect( - bmEye, normal ), bmLampV );
float bmSpan = fwidth( bmRL ) * 1.4 + 0.0025;
float bmDisc = smoothstep( 0.9880 - bmSpan, 0.9945 + bmSpan, bmRL );
float bmCore = smoothstep( 0.9945, 0.9992, bmRL );
float bmHalo = pow( max( bmRL, 0.0 ), 22.0 );
float bmSkin = ( 1.0 - bmB.matte * 0.85 ) * mix( 0.7, 1.0, bmB.oil );
reflectedLight.directSpecular += uBrothLampTint * ( ( bmDisc * ( 0.9 + 0.9 * bmCore ) * uBrothH.w + bmHalo * 0.07 ) * uBrothLamp.w * bmSkin );
reflectedLight.directSpecular += uBrothLampTint * ( bmB.bead * bmHalo * 0.5 * uBrothLamp.w );
`,
});

/**
 * The paper lantern as the broth mirrors it: a direction in world space (every
 * guest faces the counter, so one direction serves every bowl), how bright,
 * and its colour. It adds the wide warm sheen, the lantern's own soft image
 * and the pin glints on oil beads and ripples that a point light alone cannot.
 */
export const BROTH_LAMP = { direction: [-0.11, 0.66, -0.74], gain: 1, tint: 0xffc890 };

/**
 * `soft` is how gradually an oil pool thins toward its edge: 0 is a hard blot,
 * 1 a film that fades out. `speck` is the colour of what floats in the broth.
 * `wall` is the glaze inside the bowl, seen through the liquid where it is
 * shallow; `wallFade` and `bodyFade` are how fast the wall and the pale
 * shallow colour are lost per millimetre of liquid the eye looks through, so
 * shoyu stays clear a centimetre down and tonkotsu is milk at once.
 * `bubbles` is the share of the ring of small bubbles at the bowl wall that is
 * filled, and `lamp` how strongly the surface mirrors the lantern.
 */
export const BROTHS = {
  shoyu: {
    deep: 0x260e02,
    shallow: 0xa86212,
    oil: 0xf6d27c,
    pool: 0xc48a2c,
    speck: 0x6f9a3a,
    wall: 0xe9dcc0,
    wallFade: 0.2,
    bodyFade: 0.055,
    bubbles: 0.5,
    lamp: 1,
    turbidity: 0.1,
    drops: 0.9,
    pools: 0.26,
    poolOpacity: 0.26,
    streak: 0,
    lip: 0.5,
    specks: 0.035,
    speed: 1,
    clouds: 0.2,
    dropScale: 1,
    poolDark: 0,
    foam: 0.06,
    film: 1,
    oilTint: 0.28,
    rimPools: 0,
    roughness: 0.05,
    grain: 0,
    poolScale: 1,
    soft: 0.7,
  },
  miso: {
    deep: 0x8e6c3e,
    shallow: 0xc8a878,
    oil: 0xd8a050,
    pool: 0xb4641c,
    speck: 0x7a4a20,
    wall: 0xb7cdb6,
    wallFade: 1.1,
    bodyFade: 0.4,
    bubbles: 0.75,
    lamp: 0.85,
    turbidity: 1,
    drops: 0.5,
    pools: 0.22,
    poolOpacity: 0.34,
    streak: 0,
    lip: 0.4,
    specks: 0.07,
    speed: 0.8,
    clouds: 0.75,
    dropScale: 0.9,
    poolDark: 0,
    foam: 0.9,
    film: 0.5,
    oilTint: 0.35,
    rimPools: 0.04,
    roughness: 0.1,
    grain: 0.4,
    poolScale: 1.6,
    soft: 0.8,
  },
  tantan: {
    deep: 0xb48a5a,
    shallow: 0xd8c09a,
    oil: 0xa83008,
    pool: 0x3e0802,
    speck: 0xf0dfb4,
    wall: 0x40342c,
    wallFade: 1.5,
    bodyFade: 0.6,
    bubbles: 0.65,
    lamp: 0.9,
    turbidity: 0.9,
    drops: 0.5,
    pools: 0.2,
    poolOpacity: 0.9,
    streak: 0,
    lip: 0.7,
    specks: 0.12,
    speed: 0.85,
    clouds: 0.35,
    dropScale: 1.1,
    poolDark: 0.8,
    foam: 0.3,
    film: 0.25,
    oilTint: 0.7,
    rimPools: 0.26,
    roughness: 0.1,
    grain: 0.22,
    poolScale: 1.7,
    soft: 0.4,
  },
  tonkotsu: {
    deep: 0xdcc9a6,
    shallow: 0xf3e8d2,
    oil: 0xf2dc9c,
    pool: 0x1c0f07,
    speck: 0x2e2014,
    wall: 0xa23020,
    wallFade: 1.7,
    bodyFade: 0.7,
    bubbles: 0.7,
    lamp: 0.9,
    turbidity: 1,
    drops: 0.5,
    pools: 0.085,
    poolOpacity: 0.96,
    streak: 0,
    lip: 0,
    specks: 0.05,
    speed: 0.7,
    clouds: 0.4,
    dropScale: 0.9,
    poolDark: 1,
    foam: 0.55,
    film: 0.3,
    oilTint: 0.2,
    rimPools: 0.03,
    roughness: 0.09,
    grain: 0.16,
    poolScale: 2.2,
    soft: 0.32,
  },
  kimchi: {
    deep: 0x450c02,
    shallow: 0xa23a10,
    oil: 0xe07a24,
    pool: 0xa82a0a,
    speck: 0x8a1206,
    wall: 0xe2d4b4,
    wallFade: 0.32,
    bodyFade: 0.11,
    bubbles: 0.5,
    lamp: 1,
    turbidity: 0.34,
    drops: 0.72,
    pools: 0.24,
    poolOpacity: 0.55,
    streak: 0,
    lip: 0.6,
    specks: 0.13,
    speed: 1.1,
    clouds: 0.4,
    dropScale: 1.25,
    poolDark: 0,
    foam: 0.15,
    film: 0.9,
    oilTint: 0.5,
    rimPools: 0.1,
    roughness: 0.07,
    grain: 0.06,
    poolScale: 1.3,
    soft: 0.8,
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
    uBrothWall: { value: new Color(look.wall) },
    uBrothH: { value: new Vector4(look.wallFade, look.bodyFade, look.bubbles, look.lamp) },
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
