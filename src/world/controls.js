export function createControls(canvas) {
  const keys = new Set();
  const look = { x: 0, y: 0 };
  const touch = { x: 0, y: 0 };
  const pointers = new Map();
  const previousTouchAction = canvas.style.touchAction;
  canvas.style.touchAction = "none";
  function editable(event) {
    return (
      event.target?.isContentEditable ||
      /INPUT|TEXTAREA|SELECT/.test(event.target?.tagName)
    );
  }
  const movementKeys = new Set([
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "ArrowUp",
    "ArrowLeft",
    "ArrowDown",
    "ArrowRight",
  ]);
  function down(event) {
    if (editable(event) || !movementKeys.has(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  }
  function up(event) {
    keys.delete(event.code);
  }
  function clear() {
    keys.clear();
    pointers.clear();
    touch.x = touch.y = 0;
  }
  function pointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const joystick =
      event.pointerType === "touch" &&
      event.clientX - rect.left < rect.width * 0.44 &&
      event.clientY - rect.top > rect.height * 0.5;
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      joystick,
    });
    canvas.setPointerCapture(event.pointerId);
  }
  function pointerMove(event) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    if (pointer.joystick) {
      touch.x = Math.max(
        -1,
        Math.min(1, (event.clientX - pointer.startX) / 55),
      );
      touch.y = Math.max(
        -1,
        Math.min(1, (event.clientY - pointer.startY) / 55),
      );
    } else {
      look.x = Math.max(
        -0.55,
        Math.min(0.55, look.x - (event.clientX - pointer.x) * 0.003),
      );
      look.y = Math.max(
        -0.24,
        Math.min(0.24, look.y - (event.clientY - pointer.y) * 0.002),
      );
    }
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  }
  function pointerUp(event) {
    if (pointers.get(event.pointerId)?.joystick) touch.x = touch.y = 0;
    pointers.delete(event.pointerId);
  }
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", clear);
  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointermove", pointerMove);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", pointerUp);
  canvas.addEventListener("lostpointercapture", pointerUp);
  return {
    look,
    movement() {
      let x =
        Number(keys.has("KeyD") || keys.has("ArrowRight")) -
        Number(keys.has("KeyA") || keys.has("ArrowLeft")) +
        touch.x;
      let z =
        Number(keys.has("KeyS") || keys.has("ArrowDown")) -
        Number(keys.has("KeyW") || keys.has("ArrowUp")) +
        touch.y;
      const length = Math.max(1, Math.hypot(x, z));
      x /= length;
      z /= length;
      return { x, z };
    },
    reset() {
      clear();
      look.x = look.y = 0;
    },
    dispose() {
      clear();
      canvas.style.touchAction = previousTouchAction;
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      canvas.removeEventListener("pointerdown", pointerDown);
      canvas.removeEventListener("pointermove", pointerMove);
      canvas.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("pointercancel", pointerUp);
      canvas.removeEventListener("lostpointercapture", pointerUp);
    },
  };
}
