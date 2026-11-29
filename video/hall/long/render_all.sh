#!/bin/bash
# The first, longer hall walk (27 s, with logo). Not used in the film. Renders both passes, then the split-screen MP4.
#   ./render_all.sh            -> work/echo, work/real (PNG frames, resumable) + compass_hall.mp4
#   FRAMES=30,200,470 PASS=real blender -b --factory-startup --python build_hall.py   -> test stills only
# Needs: Blender 5.3+, ffmpeg, Python 3 with numpy, opencv-python, pillow.
set -e
cd "$(dirname "$0")"
BLENDER=${BLENDER:-$(command -v blender || echo /Applications/Blender.app/Contents/MacOS/Blender)}
for P in echo real; do
  PASS=$P "$BLENDER" -b --factory-startup --python build_hall.py 2>&1 | grep -E "Traceback|Error|ACTIVE|max active|DONE"
done
${PYTHON:-python3} composite.py 2>&1 | tail -2
echo ALL_DONE
