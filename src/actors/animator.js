import * as THREE from "three";

const LAYER_WEIGHT = 9;

/**
 * Clip state machine over one AnimationMixer.
 * - `setBase(name)` names the looping clip the body returns to.
 * - `play(name)` runs a one-shot over the whole body, then falls back to base.
 *   `{ queue: true }` waits for the running shot instead of cutting it.
 * - `play(name, { layer: true })` adds an upper-body clip on top of whatever runs.
 * State: { base, shot } both clip names, shot null when the base clip shows.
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
  const queue = [];
  const state = { base: null, shot: null };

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
  }

  function endShot() {
    const done = shot;
    shot = null;
    state.shot = null;
    const next = queue.shift();
    if (next) startShot(next);
    else if (base) show(base, done?.out ?? 0.28);
    done?.onDone?.();
  }

  mixer.addEventListener("finished", (event) => {
    if (shot && event.action === actions.get(shot.name)) endShot();
    if (layer && event.action === layer) {
      layer.fadeOut(0.2);
      layer = null;
    }
  });

  return {
    mixer,
    state,
    duration(name) {
      return actions.get(name)?.getClip().duration ?? 0;
    },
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
        layer?.fadeOut(0.15);
        action.reset();
        action.setEffectiveWeight(LAYER_WEIGHT);
        action.fadeIn(0.18);
        action.play();
        layer = action;
        return;
      }
      const entry = { name, ...options };
      if (shot && options.queue) queue.push(entry);
      else {
        queue.length = 0;
        startShot(entry);
      }
    },
    cancelShot() {
      queue.length = 0;
      if (shot) endShot();
    },
    setSpeed(scale) {
      if (shown && !shot) shown.setEffectiveTimeScale(scale);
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
