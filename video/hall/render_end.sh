#!/bin/bash
# The left ("real") view for the whole of Act 1 in the pitch cut: Blender frames 197-430
# (render frames 196-429), full frame, same scene and camera as build_hall.py.
# compass_hall_short.mp4 wipes its left view away from frame 365 on, and it was rendered
# before the passage got its plain left wall and far end, so the cut takes none of its picture.
#   ./render_end.sh   -> work/real/still_0197.png ... still_0430.png + compass_hall_end_real.mp4
# Needs: Blender 5.3+. Encodes with Remotion's own ffmpeg from ../film55 (run `npm i` there first).
set -e
cd "$(dirname "$0")"
BLENDER=${BLENDER:-$(command -v blender || echo /Applications/Blender.app/Contents/MacOS/Blender)}
PASS=real FRAMES=$(seq -s, 197 430) "$BLENDER" -b --factory-startup --python build_hall.py 2>&1 | grep -E "Traceback|Error|DONE"
FF=../film55/node_modules/@remotion/compositor-darwin-arm64
DYLD_LIBRARY_PATH=$FF $FF/ffmpeg -v error -y -framerate 30 -start_number 197 -i work/real/still_%04d.png \
  -c:v libx264 -crf 12 -pix_fmt yuv420p compass_hall_end_real.mp4
echo "wrote compass_hall_end_real.mp4"
