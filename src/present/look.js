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
};
export const EXPOSURE_RANGE = [0.08, 2.6];

/** Bloom runs after exposure, so the threshold is in displayed brightness. */
export const BLOOM = { strength: 0.42, radius: 0.6, threshold: 1.0 };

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
 * offset in metres from the guest's bowl: up and behind it, so its mirror
 * image lands on the open broth at the front left.
 * `poolSize` is the most practical lamps any tier lights at once.
 */
export const LIGHTS = {
  gain: 1.5,
  key: 1.25,
  flickerDepth: 2.75,
  nearLimit: [8, 4],
  poolSize: 12,
  avatarFill: { color: 0xffd2a8, intensity: 3.2, range: 6 },
  bowlGlint: { color: 0xffe2bd, intensity: 2.2, range: 2.6, offset: [-0.156, 0.638, -0.69] },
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
export const SURFACE_TONE = { M_wood_counter: 0.62 };

/**
 * Opacity of the soft dark pool under each bowl. It is the only thing that
 * seats a bowl on the counter on the low tier, which has no shadow map.
 */
export const CONTACT_SHADOW = { low: 0.62, medium: 0.4, high: 0.4 };

/**
 * Sky fill per quality tier. The low tier has fewer practical lights and no
 * key spot, so people in the alley need more of it to stay readable.
 */
export const SKY_FILL = { low: 0.6, medium: 0.42, high: 0.42 };
