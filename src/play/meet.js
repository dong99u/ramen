const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * Where two guests' bodies go for a clip they play together, so that hands
 * which reach along each body's own centre line meet between them.
 *
 * `a` and `b` are { x, z, yaw, seated } as the bodies are drawn now (yaw 0
 * faces +Z, positive toward +X). Two guests on their feet turn to face each
 * other and close or open the space between them to `gap` metres, each going
 * half of the way. A guest on a stool stays on it and turns `swivel` radians
 * toward the other.
 *
 * Answers one { yaw, x, z } for each: the yaw the body turns to, and the
 * metres it moves by.
 */
export function meeting(a, b, { gap, swivel }) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const apart = Math.hypot(dx, dz);
  const toB = Math.atan2(dx, dz);
  const step = !a.seated && !b.seated && apart > 1e-3 ? (apart - gap) / 2 / apart : 0;
  const place = (guest, bearing, sign) => {
    if (!guest.seated) return { yaw: bearing, x: sign * dx * step, z: sign * dz * step };
    const side = Math.sign(wrap(bearing - guest.yaw)) || 1;
    return { yaw: guest.yaw + side * swivel, x: 0, z: 0 };
  };
  return [place(a, toB, 1), place(b, toB + Math.PI, -1)];
}
