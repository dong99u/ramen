/**
 * The background music. It plays through the whole visit at one level, in the
 * alley and at the counter alike, and starts by itself once the start card is
 * gone. The radio on the cart shelf is its excuse in the scene, but the sound
 * is not placed there: from the far end of the alley a placed radio was a
 * thread nobody could hear.
 *
 * One playlist runs on the room's clock, so every cart is on the same bar of
 * the same song and a guest who arrives late joins it mid-song. Songs are
 * fetched one at a time, after the game has started, and only one is ever held
 * decoded: a stalled or failed download leaves the music off and nothing else
 * waits for it.
 *
 * `seconds` is the length every client agrees on. It is written here instead
 * of read from the decoded file, because decoders differ by a few milliseconds.
 */
export const PLAYLIST = [
  { file: "music-hanadoki.mp3", seconds: 182.12 },
  { file: "music-minamo.mp3", seconds: 194.16 },
  { file: "music-hanagoyomi.mp3", seconds: 120.24 },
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
 * How loud the music is against the master. Measured in the browser at the
 * alley spawn in steady rain, this puts the music level with the rain bed
 * (0.45 was 2 dB over it): plainly there, and the rain is still the night.
 */
const LEVEL = 0.36;
/** The files are 32 kHz mono. Decoding at that rate holds the longest song in 25 MB, not 68. */
const FILE_RATE = 32000;
const FETCH_AHEAD = 30;
const FETCH_TIMEOUT_MS = 40000;
const RETRY_SECONDS = 30;
/** A song is joined in sync again once it has been this far off for this long. */
const DRIFT = { seconds: 0.5, patience: 2 };
/** Too little of a song left to be worth starting. */
const TAIL = 2;

export function createMusic({ context, output, root = "", signal }) {
  const level = context.createGain();
  level.gain.value = LEVEL;
  const ducking = context.createGain();
  level.connect(ducking).connect(output);

  const packed = { index: -1, job: null };
  let decoded = null;
  let decoding = -1;
  let playing = null;
  let retryAt = 0;
  let driftSince = null;
  let warned = false;
  let disposed = false;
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
    source.connect(gain).connect(level);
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
    /** Once a frame while sound is on. `now` is the room clock in ms. */
    update({ now }) {
      if (!disposed) follow(now);
    },
    /** Follows the ambience bed down under the owner's voice or the guest's own slurp. */
    duck(amount, seconds) {
      fade(ducking.gain, amount, 0.15);
      fade(ducking.gain, 1, 0.7, context.currentTime + seconds);
    },
    stop,
    /** For the browser test and the curious: what is on, and how loud it is. */
    get state() {
      if (!meter) {
        meter = context.createAnalyser();
        samples = new Float32Array(meter.fftSize);
        ducking.connect(meter);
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
      for (const node of [level, ducking, meter]) node?.disconnect();
    },
  };
}
