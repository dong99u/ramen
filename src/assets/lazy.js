import { DISTRICTS } from "../../shared/street.js";

/**
 * Models that nothing shows at the first frame: the props of the play round,
 * the stamp stand of the 고슈인 rally and the okamochi of 데마에 (a few
 * kilobytes each, read as the visit begins) and every district of the wider map. They are left out while the loading
 * bar is up and read when something first asks for them.
 */
export const LAZY_MODELS = ["props", "rally", "demae", ...DISTRICTS.map((district) => district.model)];

/** The bodies a guest can wear, as model names. */
const isBody = (name) => name.startsWith("guest_");

/**
 * What the start card waits for before "골목으로 들어가기" can be pressed: the
 * alley, the cart, the festival corners, the owner, the ramen and the one body
 * the guest starts in. The festival stays here: its goldfish booth stands 2 m
 * from the spawn, behind the guest on the card. Every other body is read when a guest wearing it is in the room, or when
 * the guest picks it on the card.
 */
export function firstModels(names, body) {
  return names.filter((name) => !LAZY_MODELS.includes(name) && (!isBody(name) || name === "guest_" + body));
}

/**
 * The model a guest wearing `body` is drawn with: their own once it is read,
 * until then the first body that is, so nobody is missing from the alley
 * while theirs is on its way. Null only before any body is read.
 */
export function bodyModel(models, body) {
  const own = models["guest_" + body];
  if (own) return own;
  const name = Object.keys(models).filter(isBody).sort()[0];
  return name ? models[name] : null;
}
