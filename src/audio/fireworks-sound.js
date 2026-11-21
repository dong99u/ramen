// 불꽃놀이 소리: made on the spot from noise and a falling tone, no
// recordings. Each is `(context, output, when, options)` for audio.js `voice`.

const noises = new WeakMap();

/** Two seconds of white noise, made once per audio context. */
function noise(context) {
  let buffer = noises.get(context);
  if (buffer) return buffer;
  buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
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

function noiseFrom(context, when, seconds) {
  const source = context.createBufferSource();
  source.buffer = noise(context);
  source.start(when, Math.random() * 0.8);
  source.stop(when + seconds);
  return source;
}

/**
 * A burst far off: a low thump under a dull roar that rolls off, and for a
 * crackling preset a scatter of small cracks after it. `volume` 0..1 by distance, `size` the burst's.
 */
export function boom(context, output, when, { volume = 1, size = 1, crackle = false, pan = 0 } = {}) {
  const out = context.createStereoPanner();
  out.pan.value = Math.max(-1, Math.min(1, pan));
  out.connect(output);
  const length = 1.1 + 0.5 * size;
  const roar = noiseFrom(context, when, length + 0.1);
  const low = context.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.setValueAtTime(1400, when);
  low.frequency.exponentialRampToValueAtTime(140, when + 0.5);
  roar.connect(low).connect(envelope(context, when, 0.55 * volume, 0.006, length)).connect(out);
  const thump = context.createOscillator();
  thump.frequency.setValueAtTime(78, when);
  thump.frequency.exponentialRampToValueAtTime(34, when + 0.45);
  thump.connect(envelope(context, when, 0.7 * volume, 0.004, 0.55)).connect(out);
  thump.start(when);
  thump.stop(when + 0.65);
  if (!crackle) return;
  const high = context.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 2600;
  high.connect(out);
  for (let n = 0; n < 14; n += 1) {
    const at = when + 0.25 + Math.random() * 1.4;
    noiseFrom(context, at, 0.03).connect(envelope(context, at, 0.22 * volume, 0.001, 0.025)).connect(high);
  }
}

/** A rocket leaving its tube behind the roofs: a soft pop. */
export function launch(context, output, when, { volume = 1 } = {}) {
  const pop = noiseFrom(context, when, 0.2);
  const band = context.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 420;
  band.Q.value = 1.4;
  pop.connect(band).connect(envelope(context, when, 0.35 * volume, 0.003, 0.14)).connect(output);
}
