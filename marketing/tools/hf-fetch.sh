#!/usr/bin/env bash
# Saves finished Higgsfield web generations to marketing/clips/hf/<name>.mp4, naming each by its prompt.
#   SPACE=15 marketing/tools/hf-fetch.sh "<prompt start>=<name>" ["<prompt start>=<name>" ...]
# Reads the creator's history in ego-browser task space $SPACE, pairs every result video with the
# prompt shown beside it, and downloads the newest match for each pair. Skips files already saved.
set -euo pipefail
space=${SPACE:?set SPACE to the ego-browser task space id}
out=$(cd "$(dirname "$0")/.." && pwd)/clips/hf
mkdir -p "$out"
list=$(ego-browser nodejs 2>&1 <<EOF
const task = await taskSpace($space);
const page = task.page("p1");
const items = await page.evaluate(() => {
  const rows = [];
  for (const v of document.querySelectorAll("video")) {
    const src = v.currentSrc || v.src || v.querySelector("source")?.src || "";
    if (!/cloudfront\.net\/user_/.test(src)) continue;
    let node = v, text = "";
    for (let i = 0; i < 8 && node; i++) {
      node = node.parentElement;
      if (node && node.innerText && node.innerText.length > 40) { text = node.innerText; break; }
    }
    rows.push({ src, text: text.replace(/\s+/g, " ").slice(0, 400) });
  }
  return rows;
});
for (const r of items) console.log(r.src + "\t" + r.text);
EOF
)
for pair in "$@"; do
  key=${pair%%=*} name=${pair#*=}
  [ -s "$out/$name.mp4" ] && { echo "have $name"; continue; }
  src=$(printf '%s\n' "$list" | grep -F -- "$key" | head -1 | cut -f1 || true)
  if [ -z "$src" ]; then echo "missing $name"; continue; fi
  curl -sf -o "$out/$name.mp4" "$src" && echo "saved $name $(ffprobe -v error -show_entries stream=width,height -of csv=p=0 "$out/$name.mp4" | head -1)"
done
