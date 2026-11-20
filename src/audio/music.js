/**
 * The radio on the cart shelf. One playlist runs on the room's clock, so every
 * cart is on the same bar of the same song and a guest who arrives late joins
 * it mid-song. Songs are fetched one at a time, after the game has started,
 * and only one is ever held decoded: a stalled or failed download leaves the
 * radio quiet and nothing else waits for it.
 *
 * `seconds` is the length every client agrees on. It is written here instead
 * of read from the decoded file, because decoders differ by a few milliseconds.
 */
export const PLAYLIST = [
  { file: "radio-ramen.mp3", seconds: 112.9 },
  { file: "radio-busted-jazz.mp3", seconds: 149.28 },
  { file: "radio-ease-into-night.mp3", seconds: 151.85 },
];

/** Seconds of quiet between two songs. The next song is decoded in it. */
export const GAP = 5;

/**
 * Where the radio is at `ms` on the shared clock: which song, and how many
 * seconds into it. `playing` is false in the quiet after the song.
 */
export function nowPlaying(ms, list = PLAYLIST, gap = GAP) {
  const cycle = list.reduce((sum, song) => sum + song.seconds + gap, 0);
  let offset = (((ms / 1000) % cycle) + cycle) % cycle;
  let index = 0;
  while (index < list.length - 1 && offset >= list[index].seconds + gap) {
    offset -= list[index].seconds + gap;
    index += 1;
  }
  return { index, offset, playing: offset < list[index].seconds };
}

/**
 * Band edges in hertz and the level of the small speaker. The alley level is
 * the higher one because the thin band has already lost most of a song's
 * energy; measured in the browser the radio sits about 15 dB under the rain
 * out there and about 6 dB under the roof on a stool.
 */
const TONE = {
  alley: { gain: 0.55, highpass: 400, lowpass: 2700 },
  stool: { gain: 0.3, highpass: 150, lowpass: 6200 },
  /** How far toward the stool sound a guest standing under the canopy gets. */
  standing: 0.7,
};

/**
 * What the radio sounds like from where the listener is. `cover` is 0 out in
 * the rain and 1 under the canopy. Out in the alley only a thin middle band
 * carries; on a stool the low end and the air come back.
 */
export function radioTone({ cover = 0, seated = false } = {}) {
  const warmth = Math.min(1, Math.max(0, cover)) * (seated ? 1 : TONE.standing);
  const between = (key) => TONE.alley[key] * (TONE.stool[key] / TONE.alley[key]) ** warmth;
  return { gain: between("gain"), highpass: between("highpass"), lowpass: between("lowpass") };
}

/**
 * The radio carries farther than a slurp does: full level at the counter,
 * halving with each doubling of the distance, so a guest at the far end of
 * the alley catches a thread of it and it does not jump when they sit down.
 */
const REACH = { refDistance: 2.2, rolloffFactor: 1, maxDistance: 40 };
/** The music drops this much further than the rain when something ducks the bed. */
const DUCK_DEPTH = 0.6;
/** The files are 22.05 kHz mono. Decoding at that rate holds a song in 13 MB, not 29. */
const FILE_RATE = 22050;
const FETCH_AHEAD = 30;
const FETCH_TIMEOUT_MS = 40000;
const RETRY_SECONDS = 30;
/** A song is joined in sync again once it has been this far off for this long. */
const DRIFT = { seconds: 0.5, patience: 2 };
/** Too little of a song left to be worth starting. */
const TAIL = 2;

export function createMusic({ context, output, root = "", signal }) {
  const highpass = context.createBiquadFilter();
  highpass.type = "highpass";
  highpass.Q.value = 0.8;
  const lowpass = context.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.Q.value = 0.8;
  const level = context.createGain();
  const ducking = context.createGain();
  const panner = context.createPanner();
  panner.panningModel = "equalpower";
  panner.distanceModel = "inverse";
  Object.assign(panner, REACH);
  highpass.connect(lowpass).connect(level).connect(ducking).connect(panner).connect(output);

  const packed = { index: -1, job: null };
  let decoded = null;
  let decoding = -1;
  let playing = null;
  let retryAt = 0;
  let driftSince = null;
  let warned = false;
  let disposed = false;
  let placed = null;
  let tone = null;
  let meter = null;
  let samples = null;

  function fade(param, value, seconds, when = context.currentTime) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
    else param.cancelScheduledValues(when);
    param.setTargetAtTime(value, when, seconds / 3);
  }

  function download(index) {
    if (packed.index === index) return packed.job;
    const { file } = PLAYLIST[index];
    const job = fetch(`${root}/audio/${file}`, {
      signal: AbortSignal.any
        ? AbortSignal.any([signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)])
        : signal,
      priority: "low",
    }).then((response) => {
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      return response.arrayBuffer();
    });
    job.catch((error) => {
      if (packed.job === job) packed.index = -1;
      retryAt = context.currentTime + RETRY_SECONDS;
      if (disposed || warned) return;
      warned = true;
      console.warn(`라디오 음악을 불러오지 못했어요: ${file}`, error?.message ?? error);
    });
    packed.index = index;
    packed.job = job;
    return job;
  }

  function decode(data) {
    try {
      if (globalThis.OfflineAudioContext)
        return new OfflineAudioContext(1, 1, FILE_RATE).decodeAudioData(data);
    } catch {}
    return context.decodeAudioData(data);
  }

  /** Fetches song `index`. With `open` it is also decoded, in place of the song held before. */
  function prepare(index, open) {
    if (decoded?.index === index || decoding === index) return;
    if (packed.index !== index && context.currentTime < retryAt) return;
    const job = download(index);
    if (!open) return;
    decoding = index;
    decoded = null;
    job
      .then(decode)
      .then((buffer) => {
        if (!disposed && decoding === index) decoded = { index, buffer };
      })
      .catch(() => {
        retryAt = context.currentTime + RETRY_SECONDS;
      })
      .finally(() => {
        if (packed.job === job) packed.index = -1;
        if (decoding === index) decoding = -1;
      });
  }

  function stop(seconds = 0.06) {
    if (!playing) return;
    const { source, gain } = playing;
    playing = null;
    fade(gain.gain, 0, seconds);
    source.stop(context.currentTime + seconds + 0.03);
  }

  function start(index, offset) {
    stop();
    const { buffer } = decoded;
    if (offset >= buffer.duration - 0.1) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const now = context.currentTime;
    source.buffer = buffer;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + (offset > 0.2 ? 0.8 : 0.03));
    source.connect(gain).connect(highpass);
    const entry = { index, source, gain, startedAt: now, offset };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (playing === entry) playing = null;
    };
    source.start(now, offset);
    playing = entry;
    driftSince = null;
  }

  function follow(ms) {
    const spot = nowPlaying(ms);
    const left = PLAYLIST[spot.index].seconds - spot.offset;
    const next = (spot.index + 1) % PLAYLIST.length;
    if (!spot.playing) {
      stop();
      prepare(next, true);
      return;
    }
    if (playing?.index === spot.index) {
      const now = context.currentTime;
      const heard = playing.offset + now - playing.startedAt;
      if (Math.abs(heard - spot.offset) < DRIFT.seconds) driftSince = null;
      else if (driftSince === null) driftSince = now;
      else if (now - driftSince > DRIFT.patience) start(spot.index, spot.offset);
      if (left < FETCH_AHEAD) prepare(next, false);
      return;
    }
    stop();
    if (left < TAIL) return;
    if (decoded?.index === spot.index) start(spot.index, spot.offset);
    else prepare(spot.index, true);
  }

  return {
    /**
     * Once a frame while sound is on. `now` is the room clock in ms, `at` the
     * radio's world position, `cover` and `seated` describe the listener.
     */
    update({ now, at, cover, seated }) {
      if (disposed) return;
      if (at && at !== placed) {
        placed = at;
        panner.positionX.value = at.x;
        panner.positionY.value = at.y;
        panner.positionZ.value = at.z;
      }
      const next = radioTone({ cover, seated });
      if (!tone || Math.abs(next.gain - tone.gain) > 0.001) {
        const when = context.currentTime;
        const glide = tone ? 0.3 : 0;
        level.gain.setTargetAtTime(next.gain, when, glide);
        highpass.frequency.setTargetAtTime(next.highpass, when, glide);
        lowpass.frequency.setTargetAtTime(next.lowpass, when, glide);
        tone = next;
      }
      follow(now);
    },
    /** Follows the ambience bed down under the owner's voice or the guest's own slurp. */
    duck(amount, seconds) {
      fade(ducking.gain, amount * DUCK_DEPTH, 0.15);
      fade(ducking.gain, 1, 0.7, context.currentTime + seconds);
    },
    stop,
    /** For the browser test and the curious: what is on, and how loud it leaves the radio. */
    get state() {
      if (!meter) {
        meter = context.createAnalyser();
        samples = new Float32Array(meter.fftSize);
        panner.connect(meter);
      }
      meter.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const value of samples) sum += value * value;
      return {
        song: playing ? PLAYLIST[playing.index].file : null,
        offset: playing ? playing.offset + context.currentTime - playing.startedAt : null,
        level: Math.sqrt(sum / samples.length),
      };
    },
    dispose() {
      disposed = true;
      stop(0.01);
      decoded = null;
      for (const node of [highpass, lowpass, level, ducking, panner, meter]) node?.disconnect();
    },
  };
}
