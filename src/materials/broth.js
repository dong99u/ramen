import { Color, Vector4 } from "three";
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
struct BmBroth { vec3 col; float rough; vec2 n; float h; float oil; };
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
    n += inside * d / max( rad, 1e-4 ) * ( 0.3 + 0.7 * x * x );
    rim = max( rim, inside * smoothstep( 0.72, 1.0, x ) );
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

  float depth = clamp( 1.0 - r * r, 0.0, 1.0 );
  float through = exp( - depth * mix( 2.6, 9.0, uBrothA.x ) );
  vec3 col = mix( uBrothDeep, uBrothShallow, through );

  vec3 cloud = bmF( p * 8.0 + sd + vec2( 0.0, t * 0.012 ) );
  float cells = smoothstep( 0.0, 0.11, abs( bmF( p * 5.0 - sd + vec2( t * 0.008, 0.0 ) ).r - 0.5 ) );
  col *= 1.0 + ( ( cloud.g - 0.5 ) * 0.5 - ( 1.0 - cells ) * 0.14 ) * uBrothB.z;
  col = mix( col, uBrothShallow, smoothstep( 0.55, 0.8, cloud.b ) * uBrothB.z * 0.35 );

  float clear = ( 1.0 - uBrothA.x ) * uBrothB.w;
  float s1 = abs( fract( p.x * 13.0 + bmF( p * 3.1 + 5.0 ).r * 3.0 ) - 0.5 ) * 2.0;
  float s2 = abs( fract( p.y * 11.0 + p.x * 4.0 + bmF( p * 2.7 + 9.0 ).g * 3.4 ) - 0.5 ) * 2.0;
  float strands = max( smoothstep( 0.62, 0.2, s1 ), smoothstep( 0.6, 0.25, s2 ) * 0.8 );
  col = mix( col, uBrothShallow * 1.18 + 0.03, strands * clear * ( 0.25 + 0.55 * through ) );

  float spin = r * 5.0 * uBrothE.y;
  float sc = cos( spin ), ss = sin( spin );
  vec2 pq = mix( p, vec2( sc * p.x - ss * p.y, ss * p.x + sc * p.y ) * vec2( 0.5, 1.7 ), uBrothE.y );
  vec3 pn = bmF( pq * 7.0 + sd * 2.3 + vec2( t * 0.008, 0.0 ) );
  vec3 pn2 = bmF( pq * 19.0 + sd );
  float pv = pn.g * 0.88 + pn2.r * 0.12 + smoothstep( 0.45, 1.0, r ) * ( 0.09 + uBrothF.y ) * ( 1.0 - uBrothE.y ) - ( 1.0 - smoothstep( 0.0, 0.5, r ) ) * uBrothF.y * 0.5;
  float pth = 0.64 - uBrothA.z * 0.25;
  float pool = smoothstep( pth, pth + 0.025, pv ) * step( 0.001, uBrothA.z );
  float poolDepth = smoothstep( pth, pth + 0.13, pv );
  float lip = ( smoothstep( pth - 0.03, pth, pv ) - pool ) * step( 0.001, uBrothA.z );
  vec3 poolCol = uBrothPool * ( 0.8 + pn2.g * 0.4 );
  vec3 oilCol = mix( col * ( poolCol * 2.4 + 0.2 ), poolCol, mix( 0.3 + 0.55 * poolDepth, 1.0, uBrothD.y ) );
  col = mix( col, oilCol, pool * uBrothE.x );
  col += lip * uBrothE.z * poolCol * 0.3;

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

  float rimK = smoothstep( 0.86, 1.0, r );
  float foamN = bmF( vec2( atan( c.y, c.x ) * 20.3718, r * 44.0 ) + sd ).r;
  float foam = smoothstep( 0.94, 0.995, r + ( foamN - 0.5 ) * 0.09 ) * uBrothD.z;
  col = mix( col, mix( uBrothShallow, vec3( 1.0 ), 0.45 ), foam * 0.6 );
  col = mix( col, col * 0.7 + uBrothOil * 0.4, rimK * 0.3 * uBrothD.w );

  vec2 n = drops.xy * 0.85;
  n += ( bmF( p * 23.0 + vec2( t * 0.05, - t * 0.04 ) ).rg - 0.5 ) * 0.06;
  n += c / max( r * 0.5, 1e-4 ) * rimK * rimK * 0.45;
  vec2 dc = uv0 - uBrothC.yz;
  float dd = length( dc );
  float wv = ( dd - uBrothC.w * 0.55 ) * 46.0;
  n += dc / max( dd, 1e-4 ) * sin( wv ) * exp( - wv * wv * 0.04 ) * uBrothC.x * 0.6;

  b.col = col;
  b.oil = max( drops.z, pool );
  b.rough = mix( mix( 1.0, 0.3, b.oil ), 5.0, foam );
  b.n = n;
  b.h = poolDepth * pool * 0.0003 + speck * 0.0003 + foam * foamN * 0.0006;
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
`,
});

export const BROTHS = {
  shoyu: {
    deep: 0x2e1304,
    shallow: 0x884a10,
    oil: 0xe8c46a,
    pool: 0xa8782a,
    speck: 0x6f9a3a,
    turbidity: 0.12,
    drops: 0.8,
    pools: 0.2,
    poolOpacity: 0.3,
    streak: 0,
    lip: 0.4,
    specks: 0.05,
    speed: 1,
    clouds: 0.18,
    noodles: 1,
    dropScale: 1,
    poolDark: 0,
    foam: 0.12,
    film: 1,
    oilTint: 0.25,
    rimPools: 0,
    roughness: 0.06,
  },
  miso: {
    deep: 0x8a5a2a,
    shallow: 0xc08a45,
    oil: 0xe8b84a,
    pool: 0xc08a34,
    speck: 0x5f3814,
    turbidity: 0.95,
    drops: 0.45,
    pools: 0.2,
    poolOpacity: 0.45,
    streak: 0,
    lip: 0.5,
    specks: 0.12,
    speed: 0.8,
    clouds: 0.9,
    noodles: 0,
    dropScale: 0.8,
    poolDark: 0,
    foam: 0.55,
    film: 0.5,
    oilTint: 0.3,
    rimPools: 0.03,
    roughness: 0.09,
  },
  tantan: {
    deep: 0xc09868,
    shallow: 0xdcb888,
    oil: 0xd9431a,
    pool: 0xb4220a,
    speck: 0xead8a8,
    turbidity: 0.9,
    drops: 0.6,
    pools: 0.28,
    poolOpacity: 0.8,
    streak: 0,
    lip: 0.8,
    specks: 0.2,
    speed: 0.85,
    clouds: 0.5,
    noodles: 0,
    dropScale: 1.1,
    poolDark: 0.35,
    foam: 0.25,
    film: 0.8,
    oilTint: 0.55,
    rimPools: 0.1,
    roughness: 0.08,
  },
  tonkotsu: {
    deep: 0xb89a72,
    shallow: 0xd8c4a0,
    oil: 0xf0d896,
    pool: 0x140d08,
    speck: 0x2a1c10,
    turbidity: 1,
    drops: 0.35,
    pools: 0.24,
    poolOpacity: 0.94,
    streak: 0.3,
    lip: 0,
    specks: 0.14,
    speed: 0.7,
    clouds: 0.6,
    noodles: 0,
    dropScale: 0.9,
    poolDark: 1,
    foam: 0.6,
    film: 0.3,
    oilTint: 0.25,
    rimPools: 0,
    roughness: 0.085,
  },
  kimchi: {
    deep: 0x5e1004,
    shallow: 0x962808,
    oil: 0xd9501a,
    pool: 0xa81c06,
    speck: 0x5a0b04,
    turbidity: 0.55,
    drops: 0.75,
    pools: 0.3,
    poolOpacity: 0.8,
    streak: 0,
    lip: 0.6,
    specks: 0.3,
    speed: 1.1,
    clouds: 0.4,
    noodles: 0.3,
    dropScale: 1,
    poolDark: 0.2,
    foam: 0.2,
    film: 0.9,
    oilTint: 0.5,
    rimPools: 0.05,
    roughness: 0.075,
  },
};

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
    uBrothB: { value: new Vector4(look.speed, seed, look.clouds, look.noodles) },
    uBrothC: { value: new Vector4(0, 0.5, 0.5, 0) },
    uBrothD: { value: new Vector4(look.dropScale, look.poolDark, look.foam, look.film) },
    uBrothE: { value: new Vector4(look.poolOpacity, look.streak, look.lip, 0) },
    uBrothF: { value: new Vector4(look.oilTint, look.rimPools, 0, 0) },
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
    make({ ctx }) {
      return ctx.broth(dishId);
    },
  };
}
