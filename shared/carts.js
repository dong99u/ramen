/**
 * 서버: the public carts every guest can pick from, always the same three and
 * always listed, numbered as the chain of the first one numbers its carts.
 * Any other code is a private cart that only an invite link leads to.
 */
export const PUBLIC_CARTS = Object.freeze(["bambi", "bambi-2", "bambi-3"]);
export const PUBLIC_ROOT = PUBLIC_CARTS[0];

/**
 * A cart we open to check the game (ph…, tv-…, test-…): analytics marks the visitor as ours,
 * and the server seats no regulars there, so a check sees only the guests it brought.
 */
export const isCheckRoom = (code) => /^(ph|tv-|test-)/.test(code ?? "");

/** The number of a public cart, 1 to 3, or null for a private code. */
export const publicNumber = (code) => {
  const n = PUBLIC_CARTS.indexOf(code) + 1;
  return n > 0 ? n : null;
};

export const cartName = (n) => `${n}호점`;

/** Stools a guest who walks up could take at once: none while anyone waits. */
export const freeSeats = (cart) => (cart.waiting > 0 ? 0 : Math.max(0, cart.seats - cart.seated));

/**
 * The cart to offer first: one with a free stool (the lowest number, so the
 * evening fills one cart before the next), otherwise the shortest line with a
 * place left in it, otherwise any that still lets guests in. Null when every
 * cart is full. `list` is what GET /carts answers.
 */
export function bestCart(list) {
  const open = list.filter((cart) => !cart.full);
  const byNumber = (a, b) => a.n - b.n;
  const seats = open.filter((cart) => freeSeats(cart) > 0).sort(byNumber);
  if (seats.length) return seats[0];
  const lines = open.filter((cart) => cart.waiting < cart.lineMax).sort((a, b) => a.waiting - b.waiting || byNumber(a, b));
  return lines[0] ?? open.sort(byNumber)[0] ?? null;
}
