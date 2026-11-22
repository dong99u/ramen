#!/usr/bin/env python3
"""Cuts a reel from an edit list: clips in order, burned-in captions per language, a sound bed and
timed sound effects. Clip audio is dropped; every sound comes from the edit list, and the mix is levelled to -14 LUFS
(the loudness short-video apps play at).

    python3 marketing/tools/assemble.py marketing/reels/edits/A.json [ko|en ...] [--narr]

Writes marketing/reels/out/<name>-<lang>.mp4 at 1080x1920, 30 fps. With --narr (or --narr=<key>,
e.g. --narr=ko-docu) it also lays the edit list's narration for that language or key over the reel, lowers the beds while it plays, and writes
<name>-<lang>-narr.mp4 instead. Paths in the edit list are
relative to the repository root. Times are seconds on the reel's own clock.

Edit list shape:
  {"name": "A",
   "clips": [{"src": "...mp4", "from": 0.3, "len": 2.5}, ...],
   "beds": [{"src": "public/audio/rain.mp3", "volume": 0.3},
            {"src": "public/audio/music-hanadoki.mp3", "volume": 0.6, "from": 0, "fade_in": 0.3, "fade_out": 1.5}],
   "sfx": [{"src": "...mp3", "at": 4.85, "volume": 1.0}, ...],
   "narration": {"ko-docu": [{"src": "...mp3", "at": 0.05, "len": 4.5, "fade": 0.1, "tempo": 1.2}], ...},
   "captions": {"ko": [{"start": 0, "end": 4.5, "text": "line one\\Nline two", "style": "hook"}, ...]}}
Beds loop under the whole reel; "bed" (one object) is still read. Music credits belong in the post text.
Caption styles: hook (big, upper area), timer (top right), note (mid-upper), callout (just above the
phone layout's bottom bar, to point at a button), end (lower-middle card).
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
edit = json.loads(Path(sys.argv[1]).read_text())
narr_keys = [a.split("=", 1)[1] for a in sys.argv[2:] if a.startswith("--narr=")]
narr = bool(narr_keys) or "--narr" in sys.argv
langs = narr_keys or [a for a in sys.argv[2:] if not a.startswith("--")] or list(edit["captions"])
DUCK = 0.35  # bed gain while narration plays
out_dir = root / "marketing/reels/out"
out_dir.mkdir(parents=True, exist_ok=True)

STYLES = """[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: hook,Apple SD Gothic Neo,80,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,7,0,8,60,60,230,1
Style: timer,Apple SD Gothic Neo,96,&H004DE3FF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,7,0,9,60,70,560,1
Style: note,Apple SD Gothic Neo,86,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,7,0,8,60,60,420,1
Style: callout,Apple SD Gothic Neo,64,&H004DE3FF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,6,0,2,60,60,540,1
Style: end,Apple SD Gothic Neo,72,&H00FFFFFF,&H00FFFFFF,&H00000000,&H96000000,-1,0,0,0,100,100,0,0,3,18,0,5,80,80,0,1
"""


def ts(seconds):
    h, rem = divmod(seconds, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


total = sum(c["len"] for c in edit["clips"])
for key in langs:
    lang = key.split("-")[0]
    lines = edit.get("narration", {}).get(key, []) if narr else []
    if narr and not lines:
        sys.exit(f"no narration {key} in {sys.argv[1]}")
    spans = [(n["at"], n["at"] + n.get("len", 30)) for n in lines]
    with tempfile.TemporaryDirectory() as tmp:
        ass = Path(tmp) / "captions.ass"
        events = [
            f"Dialogue: 0,{ts(c['start'])},{ts(c['end'])},{c.get('style', 'note')},,0,0,0,,{c['text']}"
            for c in edit["captions"][lang]
        ]
        ass.write_text(
            "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n\n" + STYLES
            + "\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
            + "\n".join(events) + "\n"
        )
        cmd = ["ffmpeg", "-v", "error", "-y"]
        for c in edit["clips"]:
            cmd += ["-ss", str(c["from"]), "-t", str(c["len"]), "-i", str(root / c["src"])]
        beds = edit.get("beds") or ([edit["bed"]] if edit.get("bed") else [])
        for bed in beds:
            cmd += ["-stream_loop", "-1", "-ss", str(bed.get("from", 0)), "-i", str(root / bed["src"])]
        for s in edit.get("sfx", []):
            cmd += ["-i", str(root / s["src"])]
        for n_ in lines:
            cmd += ["-i", str(root / n_["src"])]
        n = len(edit["clips"])
        parts = [
            f"[{i}:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1,setpts=PTS-STARTPTS[v{i}]"
            for i in range(n)
        ]
        parts.append("".join(f"[v{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=0[cat]")
        parts.append(f"[cat]subtitles={ass}[vout]")
        mix = []
        k = n
        for b, bed in enumerate(beds):
            chain = f"[{k}:a]atrim=0:{total},asetpts=PTS-STARTPTS,volume={bed.get('volume', 0.35)}"
            if bed.get("fade_in"):
                chain += f",afade=t=in:d={bed['fade_in']}"
            if bed.get("fade_out"):
                chain += f",afade=t=out:st={max(total - bed['fade_out'], 0)}:d={bed['fade_out']}"
            if spans:
                inside = "+".join(f"between(t,{a},{b})" for a, b in spans)
                chain += f",volume='if({inside},{DUCK},1)':eval=frame"
            parts.append(chain + f"[bed{b}]")
            mix.append(f"[bed{b}]")
            k += 1
        for j, s in enumerate(edit.get("sfx", [])):
            delay = int(s["at"] * 1000)
            parts.append(f"[{k + j}:a]volume={s.get('volume', 1.0)},adelay={delay}|{delay}[s{j}]")
            mix.append(f"[s{j}]")
        k += len(edit.get("sfx", []))
        for j, n_ in enumerate(lines):
            delay = int(n_["at"] * 1000)
            chain = f"[{k + j}:a]volume={n_.get('volume', 1.0)}"
            if n_.get("tempo", 1) != 1:
                chain += f",atempo={n_['tempo']}"
            if n_.get("len"):
                fade = n_.get("fade", 0.1)
                chain += f",atrim=0:{n_['len']},afade=t=out:st={max(n_['len'] - fade, 0)}:d={fade}"
            parts.append(chain + f",adelay={delay}|{delay}[n{j}]")
            mix.append(f"[n{j}]")
        if mix:
            parts.append("".join(mix) + f"amix=inputs={len(mix)}:duration=first:normalize=0,atrim=0:{total},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]")
        cmd += ["-filter_complex", ";".join(parts), "-map", "[vout]"]
        if mix:
            cmd += ["-map", "[aout]", "-c:a", "aac", "-b:a", "192k"]
        out = out_dir / f"{edit['name']}-{key}{'-narr' if narr else ''}.mp4"
        cmd += ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-t", str(total), "-movflags", "+faststart", str(out)]
        subprocess.run(cmd, check=True)
        print(f"wrote {out.relative_to(root)} ({total:.1f}s)")
