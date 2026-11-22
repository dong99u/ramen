#!/usr/bin/env python3
"""Generates the reel narration with ElevenLabs.

    python3 marketing/tools/narrate.py [file ...]

Reads marketing/audio/narration/lines.json and writes <file>.mp3 next to it, skipping files that
already exist (name some to redo them). The API key is read from ~/.config/elevenlabs/api_key, or
from the path in ELEVENLABS_API_KEY_FILE. Lines in one group pass their neighbours as
previous_text / next_text so a passage split into shots keeps one delivery.
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

here = Path(__file__).resolve().parent.parent / "audio" / "narration"
spec = json.loads((here / "lines.json").read_text())
key_path = Path(os.environ.get("ELEVENLABS_API_KEY_FILE", Path.home() / ".config/elevenlabs/api_key"))
key = key_path.read_text().strip()
wanted = set(sys.argv[1:])

lines = spec["lines"]
for i, line in enumerate(lines):
    out = here / f"{line['file']}.mp3"
    if wanted and line["file"] not in wanted:
        continue
    if out.exists() and not wanted:
        print(f"have {out.name}")
        continue
    voice = spec["voices"][line["voice"]]
    body = {"text": line["text"], "model_id": spec["model"], "voice_settings": voice["settings"]}
    group = line.get("group")
    if group:
        before = [l for l in lines[:i] if l.get("group") == group]
        after = [l for l in lines[i + 1 :] if l.get("group") == group]
        if before:
            body["previous_text"] = " ".join(l["text"] for l in before)
        if after:
            body["next_text"] = " ".join(l["text"] for l in after)
    request = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice['id']}?output_format=mp3_44100_128",
        data=json.dumps(body).encode(),
        headers={"xi-api-key": key, "content-type": "application/json", "accept": "audio/mpeg"},
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            out.write_bytes(response.read())
    except urllib.error.HTTPError as error:
        sys.exit(f"{line['file']}: HTTP {error.code} {error.read().decode()[:300]}")
    print(f"saved {out.name} ({voice['name']})")
