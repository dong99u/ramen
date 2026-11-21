import * as THREE from "three";

const LAYER_WEIGHT = 9;

/**
 * Clip state machine over one AnimationMixer.
 * - `setBase(name)` names the looping clip the body returns to.
 * - `play(name)` runs a one-shot over the whole body, then falls back to base.
 *   `{ queue: true }` waits for the running shot instead of cutting it,
 *   `{ from }` starts it that many seconds in.
 * - `play(name, { layer: true })` adds an upper-body clip on top of whatever runs,
 *   one at a time. `{ from }` starts it that many seconds in, for a clip that
 *   began on the room's clock before the news of it arrived. `stopLayer()`
 *   takes it off again. Whether a layered clip may play at all is not decided
 *   here: see `bodyGoal` in present/gaze.js.
 * State: { base, shot, layer } clip names; shot is null when the base clip
 * shows, layer is null when no layered clip plays.
 */
export function createAnimator(root, clips, { loops, label }) {
  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map();
  for (const [name, rule] of Object.entries(loops)) {
    const clip = clips.find((item) => item.name === name);
    if (!clip) throw new Error(`${label}에 애니메이션 클립 "${name}"이(가) 없습니다.`);
    const action = mixer.clipAction(clip);
    action.setLoop(rule.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !rule.loop;
    actions.set(name, action);
  }

  let base = null;
  let shown = null;
  let shot = null;
  let layer = null;
  let hold = null;
  const queue = [];
  const state = { base: null, shot: null, layer: null, hold: null };

  function show(name, fade) {
    const next = actions.get(name);
    if (next === shown) {
      next.reset().play();
      return;
    }
    next.reset();
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();
    if (shown && fade > 0) shown.crossFadeTo(next, fade, false);
    else if (shown) shown.stop();
    shown = next;
  }

  function startShot(entry) {
    shot = entry;
    state.shot = entry.name;
    show(entry.name, entry.fade ?? 0.18);
    if (entry.from > 0) actions.get(entry.name).time = entry.from;
  }

  function endShot() {
    shot = null;
    state.shot = null;
    const next = queue.shift();
    if (next) startShot(next);
    else if (base) show(base, 0.28);
  }

  mixer.addEventListener("finished", (event) => {
    if (shot && event.action === actions.get(shot.name)) endShot();
    if (layer && event.action === layer) stopLayer(0.2);
  });

  function stopLayer(fade = 0.15) {
    layer?.fadeOut(fade);
    layer = null;
    state.layer = null;
  }

  return {
    mixer,
    state,
    setBase(name, fade = 0.3) {
      if (base === name) return;
      base = name;
      state.base = name;
      if (!shot) show(name, shown ? fade : 0);
    },
    play(name, options = {}) {
      if (!actions.has(name)) return;
      if (options.layer) {
        const action = actions.get(name);
        if (layer !== action) layer?.fadeOut(0.15);
        action.reset();
        action.time = Math.max(0, options.from ?? 0);
        action.setEffectiveWeight(LAYER_WEIGHT);
        action.fadeIn(0.18);
        action.play();
        layer = action;
        state.layer = name;
        return;
      }
      const entry = { name, ...options };
      if (shot && options.queue) queue.push(entry);
      else {
        queue.length = 0;
        startShot(entry);
      }
    },
    stopLayer,
    /** Ends the one-shot `name` if it is the one running, and goes on to what waits behind it or to the base. */
    stopShot(name) {
      if (shot?.name === name) endShot();
    },
    /** Shows the running one-shot `name` as it is `time` seconds in, on this frame; it plays on from there. */
    seekShot(name, time) {
      if (shot?.name !== name) return;
      actions.get(name).time = time;
      mixer.update(0);
    },
    setSpeed(scale) {
      if (shown && !shot) shown.setEffectiveTimeScale(scale);
    },
    /**
     * The looping layered clip of something carried (a can in the hand), or
     * null for none. It is not the `layer` of the state: a one-shot layered
     * clip plays in its place and it comes back afterwards, so the caller says
     * every frame whether it shows (`on`).
     */
    setHold(name, on = true) {
      const next = name && on ? (actions.get(name) ?? null) : null;
      if (next === hold) return;
      hold?.fadeOut(0.2);
      hold = next;
      state.hold = next ? name : null;
      if (!next) return;
      next.reset();
      next.setEffectiveWeight(LAYER_WEIGHT);
      next.fadeIn(0.22);
      next.play();
    },
    update(dt) {
      mixer.update(dt);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}
