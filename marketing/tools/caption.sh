#!/usr/bin/env bash
# Burns a hook caption into a vertical clip for Shorts and Reels.
#   marketing/tools/caption.sh <in.mp4> <out.mp4> "<line 1>" ["<line 2>"] [start] [length] [top%]
# top% is where the caption's top sits, as a share of the height (default 12). Keep it in the
# upper half: the apps put their buttons along the bottom and the right edge.
set -euo pipefail
in=$1 out=$2 l1=$3 l2=${4:-} start=${5:-0} len=${6:-} top=${7:-12}
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
marginv=$(( 1920 * top / 100 ))
text=$l1; [ -n "$l2" ] && text="$l1\\N$l2"
cat > "$dir/c.ass" <<EOF
[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Hook,Apple SD Gothic Neo,78,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,6,0,8,60,60,$marginv,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,9:59:59.00,Hook,,0,0,0,,$text
EOF
trim=(-ss "$start"); [ -n "$len" ] && trim+=(-t "$len")
ffmpeg -v error -y "${trim[@]}" -i "$in" -vf "subtitles=$dir/c.ass" -c:v libx264 -pix_fmt yuv420p -crf 18 -r 30 -movflags +faststart -an "$out"
echo "CAPTIONED $out"
