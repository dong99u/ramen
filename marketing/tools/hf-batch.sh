#!/usr/bin/env bash
# Queues every shot in marketing/reels/shots.tsv on the Higgsfield web creator, one at a time,
# skipping shots already saved in marketing/clips/hf/, then downloads what has finished.
#   SPACE=15 marketing/tools/hf-batch.sh [name ...]
set -u
cd "$(dirname "$0")/../.."
tail="Stylized 3D game render, keep the characters, outfits, lighting and art style exactly as in the reference image. Vertical 9:16. No new characters, no text, no logos."
grep -v '^#' marketing/reels/shots.tsv | while IFS=$'\t' read -r name ref prompt; do
  [ -z "$name" ] && continue
  if [ $# -gt 0 ] && ! printf '%s\n' "$@" | grep -qx "$name"; then continue; fi
  [ -s "marketing/clips/hf/$name.mp4" ] && { echo "have $name"; continue; }
  for try in 1 2; do
    if marketing/tools/hf-shot.sh "marketing/refs/$ref" "$prompt $tail" >/tmp/hf-shot-$$.log 2>&1; then echo "queued $name"; break; fi
    echo "retry $name: $(grep -vE '^\s+at ' /tmp/hf-shot-$$.log | tail -1)"; sleep 10
  done
done
pairs=$(grep -v '^#' marketing/reels/shots.tsv | awk -F'\t' 'NF>=3 {split($3,w," "); printf "%s %s %s %s %s=%s\n", w[1],w[2],w[3],w[4],w[5],$1}')
args=(); while IFS= read -r p; do args+=("$p"); done <<<"$pairs"
marketing/tools/hf-fetch.sh "${args[@]}"
