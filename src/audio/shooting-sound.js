// 사격 소리: the cork gun and what it hits, made on the spot like the
// fireworks (fireworks-sound.js), so the stall needs no recordings. Each is
// `(context, output, when, options)` for audio.js `voice`; `volume` 0..1
// falls off with the listener's distance and `pan` places it left or right.

const noises = new WeakMap();

function noise(context) {
  let buffer = noises.get(context);
  if (buffer) return buffer;
  buffer = context.createBuffer(1, context.sampleRate * 0.5, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  noises.set(context, buffer);
  return buffer;
}

function envelope(context, when, peak, attack, decay) {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(peak, when + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  return gain;
}

function burst(context, when, seconds) {
  const source = context.createBufferSource();
  source.buffer = noise(context);
  source.start(when, Math.random() * 0.3);
  source.stop(when + seconds);
  return source;
}

function panned(context, output, pan) {
  const out = context.createStereoPanner();
  out.pan.value = Math.max(-1, Math.min(1, pan));
  out.connect(output);
  return out;
}

function tone(context, out, when, from, to, peak, seconds, type = "sine") {
  const osc = context.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, when);
  osc.frequency.exponentialRampToValueAtTime(to, when + seconds);
  osc.connect(envelope(context, when, peak, 0.002, seconds)).connect(out);
  osc.start(when);
  osc.stop(when + seconds + 0.05);
}

/** The gun: air let out of a tube behind a cork, a hollow pop with a short thump. */
export function pop(context, output, when, { volume = 1, pan = 0 } = {}) {
  const out = panned(context, output, pan);
  const band = context.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.setValueAtTime(1500, when);
  band.frequency.exponentialRampToValueAtTime(600, when + 0.06);
  band.Q.value = 2.2;
  burst(context, when, 0.1).connect(band).connect(envelope(context, when, 0.7 * volume, 0.001, 0.07)).connect(out);
  tone(context, out, when, 320, 110, 0.35 * volume, 0.08);
}

/** A cork on a prize: a dry knock of cork on card or wood. */
export function tok(context, output, when, { volume = 1, pan = 0 } = {}) {
  const out = panned(context, output, pan);
  const band = context.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 2400;
  band.Q.value = 3;
  burst(context, when, 0.05).connect(band).connect(envelope(context, when, 0.55 * volume, 0.001, 0.035)).connect(out);
  tone(context, out, when, 980, 620, 0.22 * volume, 0.05, "triangle");
}

/** A cork into the cloth at the back: hardly a sound. */
export function thud(context, output, when, { volume = 1, pan = 0 } = {}) {
  const out = panned(context, output, pan);
  const low = context.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 420;
  burst(context, when, 0.08).connect(low).connect(envelope(context, when, 0.4 * volume, 0.002, 0.06)).connect(out);
}

/** A prize going off the back of its shelf: a tumble of knocks, then a little bell from the keeper. */
export function fall(context, output, when, { volume = 1, pan = 0, bell = true } = {}) {
  const out = panned(context, output, pan);
  const band = context.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 1400;
  band.Q.value = 1.6;
  band.connect(out);
  for (const [at, peak] of [[0.18, 0.5], [0.27, 0.32], [0.33, 0.18]])
    burst(context, when + at, 0.05).connect(envelope(context, when + at, peak * volume, 0.001, 0.04)).connect(band);
  if (!bell) return;
  for (const [hertz, at] of [[1318.5, 0.05], [1760, 0.15]]) tone(context, out, when + at, hertz, hertz * 0.998, 0.12 * volume, 0.6);
}
