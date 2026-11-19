#!/bin/sh
# Runs a Blender Python script headless. Usage: tools/blender/run.sh <script.py> [args...]
set -e
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
script="$1"
shift
exec "$BLENDER" --background --factory-startup --python-exit-code 1 --python "$script" -- "$@"
