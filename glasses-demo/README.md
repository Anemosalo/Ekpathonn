# Compass Glasses: stage prototype

A webcam on a pair of glasses, plugged into a laptop by USB. The laptop plays the role of the iPhone in the pocket. It shows on stage what Compass Glasses do: **what is near you plays as a sound from its direction**.

This is a stand-in for the real design. The glasses are meant to use two small depth sensors. Here, one ordinary camera and a depth AI estimate what is near. It's **not** the Compass Lite app's LiDAR code.

## What it does

1. The webcam looks ahead from the glasses.
2. A small depth AI, [Depth Anything V2 Small](https://github.com/DepthAnything/Depth-Anything-V2), estimates from that one picture what is near and what is far.
3. The view is cut into **9 slices, left to right**, like the app. The floor at the bottom of the picture is left out.
4. The nearest thing, with things in the middle (in your path) counting more, plays as a **parking-sensor beep** from its side:
   - The closer it is, the faster, higher and louder the beep.
   - A steady tone means it's very close.
   - Nothing near means silence.
5. The screen is for the audience:
   - the camera picture, with near things tinted amber
   - the 9 slices, with the one that's sounding highlighted
   - "Sounding: close, on the left"
   - 9 closeness bars

One camera can't measure metres, so closeness is *relative*: near and far, not distances. It adapts to the scene over about 4 seconds, so walking **up to** something is what makes it sound.

## Set up the Windows laptop (once, with internet)

1. Install **Python 3.12** from [python.org](https://www.python.org/downloads/windows/). Tick **"Add python.exe to PATH"**.
2. Get this folder onto the laptop (`git pull`, or download the repository as a ZIP).
3. Double-click **`setup_windows.bat`**. It installs the libraries and downloads the depth model (about 100 MB) into `models/`.

## Run it on stage

1. Plug in the webcam and connect the laptop to the projector. Set the volume up, or connect the venue's sound.
2. Double-click **`run.bat`**. It opens full screen on camera 1, the usual number for a USB webcam on a laptop with its own camera. If camera 1 doesn't open, it tries camera 0.

| Key | Does |
|---|---|
| **C** | Switch camera (if it shows the laptop's own camera) |
| **F** | Full screen on or off |
| **D** | Depth tint on or off |
| **M** | Mute |
| **]** and **[** | More or less sensitive |
| **Q** or **Esc** | Quit |

The top-right corner shows how fast it runs (`view` and `depth` frames per second) and where the AI runs:
- **Dml** = the laptop's graphics card. Fast.
- **CPU** = the processor. Expect about 3–6 depth updates a second, which is still fine for the demo.

**Tip for the demo:** walk slowly towards a wall or a person, then step to one side. The beep speeds up, then moves to the other speaker.

## Test on a Mac or with a video

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python compass_glasses.py --camera 0
.venv/bin/python compass_glasses.py --video some_walk.mp4 --mute
```
