/**
 * The public room: every guest who opens the site without an invite code is in
 * it, with everyone else. Any other code is a private cart that only an invite
 * link leads to.
 */
export const PUBLIC_ROOM = "bambi";

/** The public rooms there were beside it once. A link that still names one leads to the public room. */
const FORMER_PUBLIC = new Set(["bambi-2", "bambi-3"]);

/** The room a code leads to; no code leads to the public room. */
export const roomFor = (code) => (code == null || FORMER_PUBLIC.has(code) ? PUBLIC_ROOM : code);

/**
 * A cart we open to check the game (ph…, tv-…, test-…): analytics marks the visitor as ours,
 * and the server seats no regulars there, so a check sees only the guests it brought.
 */
export const isCheckRoom = (code) => /^(ph|tv-|test-)/.test(code ?? "");
