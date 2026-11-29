"""The hall walk's beeps again, from work/tracks.json, with the wall sound louder.

composite.py made the beeps in compass_hall_short.mp4 from the echo pass's tracks.json. This is
the same synthesis, line for line, except that the wall tone (130 Hz, easy to lose on small
speakers) is multiplied by WALL_BOOST. The mix is scaled by the SAME factor as the original
(computed with the original gains), so every other beep keeps its level exactly.

  PASS=echo FRAMES=1 SAMPLES=1 blender -b --factory-startup --python build_hall.py   # writes work/tracks.json
  /Applications/Blender.app/Contents/Resources/5.3/python/bin/python3.13 synth_beeps.py

Writes ../film55/public/sfx/hall_beeps.wav (48 kHz stereo, same length and timing as the mp4's
audio). With WALL_BOOST=1 the output matches the mp4's audio exactly (checked: correlation
1.0000 on both channels, 0.0 dB).
Needs numpy (Blender's own Python has it).
"""
import json, os, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
W, FPS, NF = 1920, 30, 430
WALL_BOOST = float(os.environ.get("WALL_BOOST", "1.6"))  # ~ +4 dB on the wall tone
OUT = os.environ.get("OUT", os.path.join(HERE, "..", "film55", "public", "sfx", "hall_beeps.wav"))
tr = json.load(open(os.path.join(HERE, "work", "tracks.json")))

def ease(a):
    a = np.clip(a, 0, 1); return a * a * (3 - 2 * a)

def divider(f):  # composite.py's divider
    if f < 20: return float(W)
    if f < 60: return W - 960 * ease((f - 20) / 40)
    if f < 365: return 960.0
    return 960 * (1 - ease((f - 365) / 45))

SR = 48000
ts = np.arange(int(SR * NF / FPS)) / SR
ft = np.arange(NF) / FPS
HZ = {"drop": 880.0, "object": 330.0, "wall": 130.0}
echo_share = np.interp(ts, ft, [np.clip((W - divider(f)) / 960, 0, 1) for f in range(NF)])
outro = np.interp(ts, ft, [1 - ease((f - 412) / 18) for f in range(NF)])

def mix_with(wall_gain):
    L = np.zeros_like(ts); R = np.zeros_like(ts)
    for k, cat in enumerate(tr["cats"]):
        lv = np.interp(ts, ft, tr["level"][k]); pu = np.interp(ts, ft, tr["pulse"][k]); az = np.interp(ts, ft, tr["azim"][k])
        ph = 2 * np.pi * HZ[cat] * ts
        sig = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph) + 0.12 * np.sin(5 * ph)) / 1.9
        gain = {"drop": 0.55, "object": 0.9, "wall": 1.0 * wall_gain}[cat]
        sig *= gain * lv ** 1.2 * (0.12 + 0.88 * pu) * np.where(np.cos(az) < 0, 0.6, 1.0)
        a = (np.clip(np.sin(az) * 1.2, -1, 1) + 1) * np.pi / 4
        L += sig * np.cos(a); R += sig * np.sin(a)
    m = np.stack([L, R], 1) * (echo_share * outro)[:, None]
    return m * np.clip(ts / 0.05, 0, 1)[:, None]

scale = 0.85 / (np.abs(mix_with(1.0)).max() + 1e-9)  # the original normalisation
mix = mix_with(WALL_BOOST) * scale
peak = np.abs(mix).max()
if peak > 0.99:
    raise SystemExit(f"WALL_BOOST={WALL_BOOST} would clip (peak {peak:.3f}); use a smaller boost")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with wave.open(OUT, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype(np.int16).tobytes())
print(f"wrote {OUT}  wall x{WALL_BOOST}  peak {20 * np.log10(peak):.1f} dBFS")
