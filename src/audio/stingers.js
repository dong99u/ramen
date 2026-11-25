// 놀이터 놀이의 소리: the short sounds of a game on the field, made on the spot
// from a few tones and a breath of noise, no recordings. `STINGERS` is the
// table; each is `(context, output, when, volume)`, as audio.js `sting`
// plays it. They are set low: the rain is the room, and these sit on it.

const noises = new WeakMap();

/** A second of white noise, made once per audio context. */
function noise(context) {
  let buffer = noises.get(context);
  if (buffer) return buffer;
  buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  noises.set(context, buffer);
  return buffer;
}

/**
 * One tone: `wave` gliding from `from` hertz to `to` over its `seconds`,
 * starting `at` seconds in, as loud as `gain`; `warble` hertz of tremble
 * (the pea in a whistle).
 */
function tone(context, output, when, volume, { wave = "sine", from, to = from, at = 0, seconds, gain, warble = 0 }) {
  const start = when + at;
  const source = context.createOscillator();
  const level = context.createGain();
  source.type = wave;
  source.frequency.setValueAtTime(from, start);
  source.frequency.exponentialRampToValueAtTime(to, start + seconds);
  level.gain.setValueAtTime(0, start);
  level.gain.linearRampToValueAtTime(gain * volume, start + Math.min(0.012, seconds / 4));
  level.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(level).connect(output);
  let wobble = null;
  if (warble) {
    wobble = context.createOscillator();
    const depth = context.createGain();
    wobble.frequency.value = warble;
    depth.gain.value = from * 0.035;
    wobble.connect(depth).connect(source.frequency);
    wobble.start(start);
    wobble.stop(start + seconds + 0.02);
  }
  source.onended = () => {
    source.disconnect();
    level.disconnect();
    wobble?.disconnect();
  };
  source.start(start);
  source.stop(start + seconds + 0.02);
}

/** A breath of noise through a `band` hertz wide filter: the air of a whistle, the slap of a foot. */
function breath(context, output, when, volume, { band, at = 0, seconds, gain, kind = "bandpass" }) {
  const start = when + at;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const level = context.createGain();
  source.buffer = noise(context);
  filter.type = kind;
  filter.frequency.value = band;
  level.gain.setValueAtTime(0, start);
  level.gain.linearRampToValueAtTime(gain * volume, start + 0.004);
  level.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(filter).connect(level).connect(output);
  source.onended = () => {
    source.disconnect();
    filter.disconnect();
    level.disconnect();
  };
  source.start(start, Math.random() * 0.5);
  source.stop(start + seconds + 0.02);
}

/** A stinger out of its `tones` and `breaths`. */
const made = ({ tones = [], breaths = [] }) => (context, output, when, volume) => {
  for (const one of tones) tone(context, output, when, volume, one);
  for (const one of breaths) breath(context, output, when, volume, one);
};

/**
 * The stingers by name: the whistle that starts a game and sends the 술래
 * off, the tick of the last seconds of a gathering, the alarm of a guest
 * found, the thud of a foot on the can, the whoop of a body whisked away,
 * the pop of a burst, the fanfare of the freed, the result won or lost, the
 * smack of two bodies meeting and the slam of a body coming down on the can.
 */
export const STINGERS = {
  whistle: made({
    tones: [
      { wave: "square", from: 2350, to: 2420, seconds: 0.16, gain: 0.05, warble: 38 },
      { wave: "square", from: 2350, to: 2480, at: 0.2, seconds: 0.42, gain: 0.055, warble: 38 },
    ],
    breaths: [{ band: 2400, seconds: 0.16, gain: 0.05 }, { band: 2400, at: 0.2, seconds: 0.42, gain: 0.05 }],
  }),
  tick: made({ tones: [{ wave: "triangle", from: 1320, seconds: 0.09, gain: 0.14 }, { from: 660, seconds: 0.12, gain: 0.08 }] }),
  alarm: made({
    tones: [
      { wave: "triangle", from: 988, to: 1319, seconds: 0.11, gain: 0.13 },
      { wave: "triangle", from: 988, to: 1319, at: 0.13, seconds: 0.11, gain: 0.13 },
      { wave: "triangle", from: 1319, to: 1568, at: 0.26, seconds: 0.2, gain: 0.12 },
    ],
  }),
  thud: made({ tones: [{ from: 150, to: 46, seconds: 0.26, gain: 0.5 }], breaths: [{ band: 900, seconds: 0.07, gain: 0.3, kind: "lowpass" }] }),
  whisk: made({ tones: [{ from: 320, to: 1250, seconds: 0.5, gain: 0.13 }, { from: 1250, to: 420, at: 0.5, seconds: 0.28, gain: 0.11 }] }),
  pop: made({ tones: [{ from: 520, to: 1500, seconds: 0.07, gain: 0.16 }], breaths: [{ band: 3200, seconds: 0.09, gain: 0.1 }] }),
  fanfare: made({
    tones: [
      { wave: "triangle", from: 784, seconds: 0.12, gain: 0.13 },
      { wave: "triangle", from: 988, at: 0.1, seconds: 0.12, gain: 0.13 },
      { wave: "triangle", from: 1175, at: 0.2, seconds: 0.12, gain: 0.13 },
      { wave: "triangle", from: 1568, at: 0.3, seconds: 0.42, gain: 0.14 },
    ],
  }),
  win: made({
    tones: [
      { wave: "triangle", from: 659, seconds: 0.16, gain: 0.13 },
      { wave: "triangle", from: 784, at: 0.15, seconds: 0.16, gain: 0.13 },
      { wave: "triangle", from: 1047, at: 0.3, seconds: 0.16, gain: 0.13 },
      { wave: "triangle", from: 1319, at: 0.45, seconds: 0.7, gain: 0.14 },
      { from: 1047, at: 0.45, seconds: 0.7, gain: 0.07 },
    ],
  }),
  lose: made({
    tones: [
      { wave: "triangle", from: 523, seconds: 0.22, gain: 0.12 },
      { wave: "triangle", from: 466, at: 0.22, seconds: 0.22, gain: 0.12 },
      { wave: "triangle", from: 392, to: 330, at: 0.44, seconds: 0.6, gain: 0.12 },
    ],
  }),
  // 대시: a whoosh. 외침: a neener of two notes, a cry that rises, a ping, and a small crowd's "와아".
  dash: made({ tones: [{ from: 420, to: 150, seconds: 0.22, gain: 0.05 }], breaths: [{ band: 1500, seconds: 0.26, gain: 0.3 }, { band: 5200, at: 0.03, seconds: 0.14, gain: 0.08 }] }),
  taunt: made({ tones: [{ wave: "triangle", from: 784, seconds: 0.13, gain: 0.12 }, { wave: "triangle", from: 622, at: 0.14, seconds: 0.13, gain: 0.12 }, { wave: "triangle", from: 784, at: 0.28, seconds: 0.2, gain: 0.12 }] }),
  help: made({ tones: [{ wave: "triangle", from: 660, to: 990, seconds: 0.2, gain: 0.12 }, { wave: "triangle", from: 660, to: 1100, at: 0.24, seconds: 0.28, gain: 0.13 }] }),
  spot: made({ tones: [{ from: 1568, seconds: 0.09, gain: 0.13 }, { from: 2093, at: 0.1, seconds: 0.2, gain: 0.12 }] }),
  cheer: made({
    tones: [{ wave: "triangle", from: 520, to: 880, seconds: 0.3, gain: 0.07 }, { wave: "triangle", from: 660, to: 1040, at: 0.05, seconds: 0.34, gain: 0.06 }, { wave: "triangle", from: 440, to: 780, at: 0.1, seconds: 0.36, gain: 0.06 }],
    breaths: [{ band: 2600, seconds: 0.5, gain: 0.14 }],
  }),
  smack: made({ tones: [{ from: 240, to: 90, seconds: 0.12, gain: 0.34 }, { wave: "triangle", from: 880, to: 1320, seconds: 0.06, gain: 0.1 }], breaths: [{ band: 1800, seconds: 0.06, gain: 0.26 }] }),
  slam: made({
    tones: [{ from: 190, to: 38, seconds: 0.42, gain: 0.6 }, { wave: "triangle", from: 1320, to: 1760, at: 0.02, seconds: 0.09, gain: 0.1 }],
    breaths: [{ band: 700, seconds: 0.12, gain: 0.42, kind: "lowpass" }, { band: 4200, at: 0.01, seconds: 0.08, gain: 0.12 }],
  }),
};
