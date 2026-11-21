// Every number that decides how bright the night reads lives here, because
// exposure, bloom and the practical lights only look right when they are
// tuned against each other on the real materials.

/**
 * Exposure key per camera mode: the average brightness of the lit scene,
 * before bloom, that the frame is steered toward. Low in the alley so night
 * stays night, higher under the lamps. The eating close-up is held down so
 * broth and noodles keep their colour instead of riding the tone curve's
 * shoulder.
 */
export const EXPOSURE_KEY = {
  portrait: 0.039,
  follow: 0.039,
  seat: 0.056,
  glance: 0.047,
  bowl: 0.045,
  sky: 0.05,
};
export const EXPOSURE_RANGE = [0.08, 2.6];

/**
 * Bloom runs after exposure, so the threshold is in displayed brightness. It
 * is kept tight: a bare bulb over the counter and its mirror image on the
 * lacquer are many times over the threshold, and a wide bloom turns each into
 * a white ball that hides the owner at the stove.
 */
export const BLOOM = { strength: 0.24, radius: 0.4, threshold: 1.45 };

/**
 * The grade of the eating close-up, blended in with the camera move and out
 * again when the guest looks up. Everywhere else the night keeps its blue lift
 * in the shadows; over a bowl that lift is a purple veil on the food. Here the
 * blacks go down to neutral, the mid-tones warm and gain colour, and a gentle
 * S-curve gives broth and fat the snap of a lamp-lit photograph.
 * `contrast` is the share of the S-curve and `toe` how hard the darkest tones
 * are pressed down, both on the display-encoded frame; `warm` multiplies the
 * mid-tones only.
 */
export const CLOSE_GRADE = {
  saturation: 1.12,
  contrast: 0.34,
  toe: 0.35,
  vignette: 0.5,
  warm: [1.045, 1.0, 0.93],
  seconds: 0.9,
};

/**
 * Practical lights. `gain` scales every light_ anchor's intensity extra into
 * candela. `key` is the extra gain of the one shadow-casting spot.
 * `flickerDepth` turns the material library's flicker table (about 8% swing)
 * into a light's swing: an anchor with flicker 1 wavers by about 22%.
 * `nearLimit` is [knee, span] for light arriving at a surface: above the knee
 * (about what a counter bulb puts on the counter) it is rolled off, so a face
 * or a lifted bowl half a metre under a bulb does not burn out.
 * `avatarFill` is a lamp that walks with the guest in the alley on the low
 * tier only, where too few practicals are lit to show a person.
 * `bowlGlint` is where that same lamp sits during the eating close-up, as an
 * offset in metres from the guest's bowl: low at the guest's front left, the
 * warm light the counter throws back, so the near side of the bowl is
 * porcelain and not a navy silhouette. The lantern's mirror image on the
 * broth is drawn by the broth itself (BROTH_LAMP in src/materials/broth.js).
 * `bowlKey` and `bowlRim` light the guest's own bowl only while the camera is
 * on it, each an offset from the bowl: the key is the paper lantern, up and to
 * the left behind the bowl, so broth, fat and glaze throw its light back at
 * the eye; the rim is the cold street, low behind on the right, which draws
 * the far lip of the bowl and the steam against the dark wall. They take the
 * two lamps that matter least to the view, so the count of lights the shaders
 * loop over never changes.
 * `poolSize` is the most practical lamps any tier lights at once.
 */
export const LIGHTS = {
  gain: 1.5,
  key: 1.25,
  flickerDepth: 2.75,
  nearLimit: [8, 4],
  poolSize: 12,
  avatarFill: { color: 0xffd2a8, intensity: 3.2, range: 6 },
  bowlGlint: { color: 0xffd9b0, intensity: 1.5, range: 2.4, offset: [-0.34, 0.36, 0.4] },
  bowlKey: { color: 0xffb46a, intensity: 3.2, range: 2.6, flicker: 0.12, offset: [-0.26, 0.5, -0.5] },
  bowlRim: { color: 0x9db8ff, intensity: 1.1, range: 2.2, flicker: 0, offset: [0.4, 0.26, -0.46] },
};

/**
 * Particle brightness against the real scene. 1 is what the vfx author tuned
 * in a bare room. Steam is brighter under the lamps, where exposure is low,
 * than out in the alley where breath should stay a faint wisp. `potIdle` is
 * how hard the stock pots steam while nobody is cooking: at full rate the two
 * columns hide the menu plaques behind them.
 */
export const VFX = { steam: 1.6, steamStreet: 1, rain: 1, potIdle: 0.4 };

/**
 * Base-colour multipliers for cart surfaces that fill the frame at the counter.
 * The lacquered slab is held darker than it was painted so porcelain and broth
 * are the brightest things in the close-up.
 */
export const SURFACE_TONE = { M_wood_counter: 0.6 };

/**
 * Opacity of the soft dark pool under each bowl. It is the only thing that
 * seats a bowl on the counter on the low tier, which has no shadow map.
 */
export const CONTACT_SHADOW = { low: 0.62, medium: 0.4, high: 0.4 };

/**
 * The warm light a lit bowl throws back onto the lacquer round its foot:
 * opacity of an additive glow, and its colour. Without it the bowl stands in
 * a flat dark patch.
 */
export const BOWL_BOUNCE = { opacity: 0.16, color: 0xffb070 };

/**
 * Sky fill per quality tier. The low tier has fewer practical lights and no
 * key spot, so people in the alley need more of it to stay readable.
 */
export const SKY_FILL = { low: 0.6, medium: 0.42, high: 0.42 };

/**
 * Brightness of the ad TV, as a multiplier on its picture. The screen is
 * self-lit and the frame is HDR, so at 1 a white ad blows past the bloom
 * threshold and glares over the counter. Lower it until a bright ad reads as
 * a lit picture, not a lamp.
 */
export const AD_SCREEN_GLOW = 0.9;
