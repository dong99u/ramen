# /// script
# dependencies = ["numpy", "scipy"]
# ///
"""Cuts, loops and normalises the raw Higgsfield audio into public/audio/*.mp3.

Run from anywhere: uv run assets-src/higgsfield/tools/build_audio.py
Reads assets-src/higgsfield/audio-raw/, writes only the files listed in PLAN.
"""
import json
import subprocess
import tempfile
import warnings
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[3]
RAW = ROOT / "assets-src/higgsfield/audio-raw"
OUT = ROOT / "public/audio"
SR = 44100
TRUE_PEAK_CEILING = -1.5


def load(rel):
    sr, data = wavfile.read(RAW / rel)
    if sr != SR:
        raise SystemExit(f"{rel}: expected {SR} Hz, got {sr}")
    data = data.astype(np.float64) / 32768.0
    return data[:, None] if data.ndim == 1 else data


def mono(x):
    return x.mean(axis=1, keepdims=True)


def cut(x, start, end):
    return x[int(start * SR) : int(end * SR)].copy()


def fade(x, fade_in, fade_out):
    x = x.copy()
    n_in, n_out = int(fade_in * SR), int(fade_out * SR)
    if n_in:
        x[:n_in] *= np.sin(np.linspace(0, np.pi / 2, n_in))[:, None] ** 2
    if n_out:
        x[-n_out:] *= np.cos(np.linspace(0, np.pi / 2, n_out))[:, None] ** 2
    return x


def highpass(x, hz):
    sos = butter(2, hz, btype="highpass", fs=SR, output="sos")
    return sosfiltfilt(sos, x, axis=0)


def trim_silence(x, threshold_db=-42.0, pad_start=0.03, pad_end=0.12):
    hop = int(0.005 * SR)
    m = np.abs(x).max(axis=1)
    frames = len(m) // hop
    env = 20 * np.log10(m[: frames * hop].reshape(frames, hop).max(axis=1) + 1e-9)
    loud = np.where(env > threshold_db)[0]
    start = max(0, loud[0] * hop - int(pad_start * SR))
    end = min(len(x), (loud[-1] + 1) * hop + int(pad_end * SR))
    return x[start:end].copy()


def seamless_loop(x, start, end, overlap):
    body = cut(x, start, end)
    n = int(overlap * SR)
    t = np.linspace(0, np.pi / 2, n)[:, None]
    head = body[:n] * np.sin(t) + body[-n:] * np.cos(t)
    return np.concatenate([head, body[n:-n]])


def one_step(x, onset, rate, lead=0.05, hold=0.30, tail=0.11):
    """One footstep: the hit, then a splash tail that decays so the recording's noise bed does not pump."""
    s = cut(x, onset - lead, min(onset + hold, len(x) / SR))
    t = np.arange(len(s)) / SR - lead - 0.04
    s = fade(s * np.exp(-np.clip(t, 0, None) / tail)[:, None], 0.012, 0.03)
    if rate != 1.0:
        src = np.arange(0, len(s) - 1, rate)
        s = np.stack([np.interp(src, np.arange(len(s)), s[:, c]) for c in range(s.shape[1])], axis=1)
    return s


def step_grid(x, steps, spacing):
    """Places footsteps on an even grid so one loop is a whole number of walk cycles."""
    total = int(round(len(steps) * spacing * SR))
    out = np.zeros((total, x.shape[1]))
    slices = [one_step(x, onset, rate) for onset, rate in steps]
    peaks = np.array([20 * np.log10(np.abs(s).max() + 1e-9) for s in slices])
    for i, (s, peak) in enumerate(zip(slices, peaks)):
        gain = np.median(peaks) - peak + (1.0 if i % 2 == 0 else -1.0)
        at = int(round(i * spacing * SR))
        seg = s * 10 ** (gain / 20)
        room = min(len(seg), total - at)
        out[at : at + room] += seg[:room]
        if room < len(seg):
            out[: len(seg) - room] += seg[room:]
    return out


def measure(path):
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "loudnorm=print_format=json", "-f", "null", "-"]
    err = subprocess.run(cmd, capture_output=True, text=True).stderr
    stats = json.loads(err[err.rindex("{") : err.rindex("}") + 1])
    return float(stats["input_i"]), float(stats["input_tp"])


def encode(name, x, mode, target, channels):
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "in.wav"
        if channels == 1:
            x = mono(x)
        pcm = np.clip(x, -1, 1)
        wavfile.write(wav, SR, (pcm * 32767).astype(np.int16))
        loudness, true_peak = measure(wav)
        if mode == "lufs" and np.isfinite(loudness) and loudness > -60:
            gain = target - loudness
        else:
            gain = target - true_peak
        gain = min(gain, TRUE_PEAK_CEILING - true_peak)
        bitrate = "128k" if channels == 1 else "160k"
        dest = OUT / f"{name}.mp3"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav),
             "-af", f"volume={gain:.2f}dB", "-ar", str(SR), "-ac", str(channels),
             "-c:a", "libmp3lame", "-b:a", bitrate, "-map_metadata", "-1", str(dest)],
            check=True,
        )
    print(f"{name}.mp3  {len(x) / SR:.2f}s  in {loudness:.1f} LUFS / {true_peak:.1f} dBTP  gain {gain:+.1f} dB")


def voice(rel):
    return fade(trim_silence(highpass(load(rel), 70)), 0.01, 0.08)


def build():
    for line in ("welcome", "order", "serve", "thanks", "clear", "eat-up", "make-room", "hands-off", "hush", "seat-please"):
        encode(f"owner-{line}", voice(f"voice/owner-{line}_t1.wav"), "lufs", -17.5, 1)

    encode("ladle-pour", fade(cut(load("sfx/ladle-pour_v1.wav"), 0.08, 3.45), 0.04, 0.30), "lufs", -21.0, 1)
    encode("strainer-shake", fade(cut(load("sfx/strainer-shake_v1.wav"), 0.0, 3.40), 0.004, 0.25), "peak", -4.0, 1)
    encode("bowl-set", fade(cut(load("sfx/bowl-set_v2.wav"), 0.42, 1.02), 0.005, 0.15), "peak", -4.0, 1)
    encode("sip", fade(cut(load("sfx/sip_v1.wav"), 2.05, 3.25), 0.05, 0.15), "lufs", -20.0, 1)
    encode("exhale", fade(cut(load("sfx/exhale_v2.wav"), 1.22, 3.20), 0.04, 0.50), "lufs", -23.0, 1)
    encode("stool", fade(cut(load("sfx/stool_v1.wav"), 0.80, 1.65), 0.04, 0.20), "lufs", -22.0, 1)
    encode("noren", fade(cut(load("sfx/noren_v2.wav"), 0.12, 1.75), 0.06, 0.25), "lufs", -23.0, 1)

    drips = load("sfx/drip_v1.wav")
    encode("drip", fade(cut(drips, 0.52, 1.15), 0.004, 0.20), "peak", -6.0, 1)
    encode("drip-b", fade(cut(drips, 3.14, 3.62), 0.004, 0.15), "peak", -6.0, 1)
    encode("drip-c", fade(cut(drips, 6.92, 7.65), 0.004, 0.20), "peak", -6.0, 1)

    steps = highpass(load("sfx/steps-wet_v2.wav"), 60)
    walk = [(0.60, 1.0), (1.73, 1.0), (2.42, 1.0), (4.49, 1.0), (5.63, 1.0), (6.19, 1.0), (1.73, 0.95), (0.60, 1.05)]
    encode("steps-wet", step_grid(steps, walk, 0.5), "lufs", -22.0, 2)

    encode("kettle", seamless_loop(load("sfx/kettle_v1.wav"), 2.0, 7.0, 0.6), "lufs", -26.0, 2)


if __name__ == "__main__":
    build()
