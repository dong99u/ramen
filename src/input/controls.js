const MOVE_KEYS = {
  KeyW: [0, 1],
  KeyS: [0, -1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
const RUN_KEYS = ["ShiftLeft", "ShiftRight"];
const JUMP_KEY = "Space";
/** What Space presses when it has focus, for a keyboard user: Space jumps everywhere else. */
const KEYED = "button:focus-visible, a:focus-visible, [role='button']:focus-visible";
const DRAG_PIXELS = 7;
const TAP_MS = 450;
/** A finger or button held this long in one place is a long press, not a tap. */
const LONG_MS = 520;

/**
 * The touch stick, in shares of its radius: the knob is at the end of its
 * travel at `reach`, a push under `dead` on an axis is no push, and a thumb at
 * the rim (`run`) runs until it comes back inside `walk`.
 */
export const STICK = { reach: 0.72, dead: 0.12, run: 0.92, walk: 0.8 };

/**
 * What a thumb `dx`, `dy` pixels from the middle of a stick of `radius` asks
 * for: { x, z } in -1..1 (z forward), `run`, and the knob's place { x, y } in
 * -1..1. `running` is whether the push before this one ran.
 */
export function stickPush(dx, dy, radius, running = false) {
  const rim = Math.hypot(dx, dy) / radius;
  let x = dx / (radius * STICK.reach);
  let y = dy / (radius * STICK.reach);
  const length = Math.hypot(x, y);
  if (length > 1) {
    x /= length;
    y /= length;
  }
  return {
    x: Math.abs(x) < STICK.dead ? 0 : x,
    z: Math.abs(y) < STICK.dead ? 0 : -y,
    run: rim >= (running ? STICK.walk : STICK.run),
    knob: { x, y },
  };
}

/**
 * Input as intent, never as game state.
 *   move()        -> { x, z, run } x and z in -1..1, camera-relative (x right,
 *                    z forward); run while Shift is held with a walk key or the
 *                    stick is pushed to its rim
 *   takeLook()    -> { dx, dy } pixels dragged since the last call
 *   takeJump()    -> { presses, held } presses of Space or the jump button
 *                    since the last call, and whether one is down now
 *   onTap(x, y), onHover(x, y), onLongPress(x, y) in client pixels
 * Keyboard WASD and arrows, Space, drag to look, a touch stick and the round
 * jump button beside it, taps and long presses. A long press is told while
 * still held, and its lift is no tap. Space is the jump's only while
 * `wantsJump()` (the guest is on their feet, no wheel open): on a stool it is
 * the help box's, to take a bite.
 */
export function createControls({ canvas, stick, jump = null, onTap, onHover, onLongPress, isTyping, wantsJump = () => true }) {
  const held = new Set();
  const look = { dx: 0, dy: 0 };
  const stickVector = { x: 0, z: 0, run: false };
  let shift = false;
  let pointer = null;
  let stickPointer = null;
  let arrowsMove = true;
  const knob = stick?.querySelector(".stick-knob");
  /** Presses not yet taken, and whether Space and the button are down. */
  const leap = { presses: 0, key: false, thumb: null };

  function onKeyDown(event) {
    if (isTyping?.() || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === JUMP_KEY && wantsJump() && !document.activeElement?.matches?.(KEYED)) {
      // A button the mouse left focused does not take the press as a click.
      event.preventDefault();
      if (!event.repeat) leap.presses += 1;
      leap.key = true;
      return;
    }
    if (RUN_KEYS.includes(event.code)) shift = true;
    if (!(event.code in MOVE_KEYS)) return;
    if (event.code.startsWith("Arrow") && !arrowsMove) return;
    held.add(event.code);
    event.preventDefault();
  }
  function onKeyUp(event) {
    held.delete(event.code);
    if (event.code === JUMP_KEY && leap.key) {
      leap.key = false;
      event.preventDefault();
    }
    // One Shift coming up with the other still down is not told apart: the guest slows to a walk.
    if (RUN_KEYS.includes(event.code)) shift = false;
  }
  function clearKeys() {
    held.clear();
    shift = false;
    leap.key = false;
  }
  /** A key held down when the guest starts typing would never be seen coming up as a walk key. */
  function onFocusIn() {
    if (isTyping?.()) clearKeys();
  }

  function onPointerDown(event) {
    if (pointer || event.button > 0) return;
    pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      time: performance.now(),
      dragged: false,
      long: false,
    };
    const press = pointer;
    press.timer = setTimeout(() => {
      if (pointer !== press || press.dragged) return;
      press.long = true;
      onLongPress?.(press.x, press.y);
    }, LONG_MS);
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {}
  }
  function onPointerMove(event) {
    if (!pointer || pointer.id !== event.pointerId) {
      if (event.pointerType === "mouse" && !event.buttons) onHover?.(event.clientX, event.clientY);
      return;
    }
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (
      !pointer.dragged &&
      Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > DRAG_PIXELS
    )
      pointer.dragged = true;
    if (pointer.dragged) {
      look.dx += dx;
      look.dy += dy;
    }
  }
  function onPointerUp(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const tap = !pointer.dragged && !pointer.long && performance.now() - pointer.time < TAP_MS;
    clearTimeout(pointer.timer);
    pointer = null;
    if (tap && event.type === "pointerup") onTap?.(event.clientX, event.clientY);
  }

  function moveStick(event) {
    const rect = stick.getBoundingClientRect();
    const radius = rect.width / 2;
    const push = stickPush(
      event.clientX - rect.left - radius,
      event.clientY - rect.top - radius,
      radius,
      stickVector.run,
    );
    stickVector.x = push.x;
    stickVector.z = push.z;
    stickVector.run = push.run;
    stick.classList.toggle("run", push.run);
    if (knob)
      knob.style.transform = `translate(${push.knob.x * radius * 0.5}px, ${push.knob.y * radius * 0.5}px)`;
  }
  function onStickDown(event) {
    if (stickPointer !== null) return;
    stickPointer = event.pointerId;
    try {
      stick.setPointerCapture(event.pointerId);
    } catch {}
    stick.classList.add("held");
    moveStick(event);
    event.preventDefault();
  }
  function onStickMove(event) {
    if (event.pointerId === stickPointer) moveStick(event);
  }
  function onStickUp(event) {
    if (event.pointerId !== stickPointer) return;
    stickPointer = null;
    stickVector.x = stickVector.z = 0;
    stickVector.run = false;
    stick.classList.remove("held", "run");
    if (knob) knob.style.transform = "";
  }

  function onJumpDown(event) {
    if (leap.thumb !== null) return;
    leap.thumb = event.pointerId;
    leap.presses += 1;
    try {
      jump.setPointerCapture(event.pointerId);
    } catch {}
    jump.classList.add("held");
    event.preventDefault();
  }
  function onJumpUp(event) {
    if (event.pointerId !== leap.thumb) return;
    leap.thumb = null;
    jump.classList.remove("held");
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clearKeys);
  window.addEventListener("focusin", onFocusIn);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("lostpointercapture", onPointerUp);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  if (stick) {
    stick.addEventListener("pointerdown", onStickDown);
    stick.addEventListener("pointermove", onStickMove);
    stick.addEventListener("pointerup", onStickUp);
    stick.addEventListener("pointercancel", onStickUp);
    stick.addEventListener("lostpointercapture", onStickUp);
  }
  if (jump) {
    jump.addEventListener("pointerdown", onJumpDown);
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) jump.addEventListener(type, onJumpUp);
    jump.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  return {
    move() {
      let x = stickVector.x;
      let z = stickVector.z;
      let keyed = false;
      for (const code of held) {
        if (code.startsWith("Arrow") && !arrowsMove) continue;
        x += MOVE_KEYS[code][0];
        z += MOVE_KEYS[code][1];
        keyed = true;
      }
      const length = Math.hypot(x, z);
      if (length > 1) {
        x /= length;
        z /= length;
      }
      return { x, z, run: stickVector.run || (keyed && shift) };
    },
    takeLook() {
      const out = { dx: look.dx, dy: look.dy };
      look.dx = look.dy = 0;
      return out;
    },
    takeJump() {
      const out = { presses: leap.presses, held: leap.key || leap.thumb !== null };
      leap.presses = 0;
      return out;
    },
    setArrowsMove(value) {
      arrowsMove = value;
      if (!value)
        for (const code of [...held]) if (code.startsWith("Arrow")) held.delete(code);
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearKeys);
      window.removeEventListener("focusin", onFocusIn);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("lostpointercapture", onPointerUp);
    },
  };
}
