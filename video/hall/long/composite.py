"""Split-screen edit + spatial audio for the EKPA hall walk.

Usage: python3 composite.py   (after both Blender passes are rendered)
Reads work/{real,echo}/f_NNNN.png and work/tracks.json, writes ./compass_hall.mp4.

0-2 s full real view, 2-4 s the divider slides in (echo half appears), 4-23 s split walk,
23-25 s the divider slides out (echo fills the screen), 25-27 s logo.
Sound mirrors the app: only the sensed hazards (max 3) play, beeping faster as they get closer.
"""
import json, os, subprocess, wave
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
W, H, FPS, NF = 1920, 1080, 30, 810
work = os.path.join(HERE, "work")
tr = json.load(open(os.path.join(work, "tracks.json")))

def ease(a):
    a = np.clip(a, 0, 1); return a * a * (3 - 2 * a)

def divider(f):
    if f < 60: return float(W)
    if f < 120: return W - 960 * ease((f - 60) / 60)
    if f < 690: return 960.0
    return 960 * (1 - ease((f - 690) / 60))

font = "/System/Library/Fonts/Helvetica.ttc"
F_LAB, F_SMALL, F_LOGO, F_TAG = (ImageFont.truetype(font, s) for s in (34, 24, 120, 44))
COL = {"drop": (255, 60, 50), "object": (255, 160, 40), "wall": (90, 150, 255)}
LEGEND = [("drop", "edge / drop: high tone"), ("object", "object: mid pulse"), ("wall", "wall: low hum")]

def text_c(d, cx, y, s, f, fill):
    w = d.textlength(s, font=f)
    d.text((cx - w / 2 + 2, y + 2), s, font=f, fill=(0, 0, 0, int(fill[3] * 0.7)))
    d.text((cx - w / 2, y), s, font=f, fill=fill)

vid = os.path.join(work, "video.mp4")
ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                       "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", vid], stdin=subprocess.PIPE)
for f in range(NF):
    real = cv2.cvtColor(cv2.imread(os.path.join(work, "real", f"f_{f + 1:04d}.png")), cv2.COLOR_BGR2RGB)
    echo = cv2.cvtColor(cv2.imread(os.path.join(work, "echo", f"f_{f + 1:04d}.png")), cv2.COLOR_BGR2RGB)
    d = divider(f); di = int(round(d))
    rx, ex = int(round((d - W) / 2)), int(round(d / 2))  # parallax push: each half shows its view's centre
    out = np.zeros((H, W, 3), np.uint8)
    if di > 0:
        a, b = max(0, rx), min(di, rx + W)
        out[:, a:b] = real[:, a - rx:b - rx]
    if di < W:
        out[:, di:] = echo[:, di - ex:W - ex]
    if f >= 750:  # dim the echo under the logo
        out = (out * (1 - 0.75 * ease((f - 750) / 25))).astype(np.uint8)
    img = Image.fromarray(out); dr = ImageDraw.Draw(img, "RGBA")
    if 0 < di < W:
        dr.rectangle([di - 1, 0, di + 1, H], fill=(255, 255, 255, 200))
    lab = int(255 * min(ease((f - 95) / 20), 1 - ease((f - 680) / 15)))
    if lab > 0:
        text_c(dr, di / 2, 52, "WHAT YOU SEE", F_LAB, (255, 255, 255, lab))
        text_c(dr, (di + W) / 2, 52, "WHAT THEY HEAR", F_LAB, (255, 255, 255, lab))
        text_c(dr, (di + W) / 2, 100, "phone LiDAR: 5 m range, 3 nearest hazards", F_SMALL, (190, 200, 220, int(lab * 0.85)))
    if f < 75:
        a = int(255 * min(ease(f / 12), 1 - ease((f - 50) / 20)))
        dr.text((60, H - 90), "EKPA main hall, a walk to the hackathon room", font=F_SMALL, fill=(255, 255, 255, a))
    leg = int(220 * min(ease((f - 120) / 20), 1 - ease((f - 740) / 15)))
    if leg > 0:
        dr.rectangle([di, H - 104, W, H], fill=(0, 0, 0, int(leg * 0.6)))
        x = di + 40
        for cat, s in LEGEND:
            dr.ellipse([x, H - 74, x + 18, H - 56], fill=(*COL[cat], leg))
            dr.text((x + 28, H - 80), s, font=F_SMALL, fill=(230, 230, 230, leg)); x += 28 + dr.textlength(s, font=F_SMALL) + 44
    if f >= 755:
        a = int(255 * ease((f - 755) / 20))
        text_c(dr, W / 2, H / 2 - 110, "Compass", F_LOGO, (255, 255, 255, a))
        text_c(dr, W / 2, H / 2 + 40, "See with sound.", F_TAG, (210, 210, 210, a))
    ff.stdin.write(np.asarray(img.convert("RGB")).tobytes())
    if f % 100 == 0: print("frame", f, flush=True)
ff.stdin.close(); ff.wait()

# ---------- audio: one continuous tone per hazard, pulsing like a parking sensor, placed by direction ----------
SR = 48000
ts = np.arange(int(SR * NF / FPS)) / SR
ft = np.arange(NF) / FPS
HZ = {"drop": 880.0, "object": 330.0, "wall": 130.0}
echo_share = np.interp(ts, ft, [np.clip((W - divider(f)) / 960, 0, 1) for f in range(NF)])
outro = np.interp(ts, ft, [1 - ease((f - 750) / 50) for f in range(NF)])
L = np.zeros_like(ts); R = np.zeros_like(ts)
for k, cat in enumerate(tr["cats"]):
    lv = np.interp(ts, ft, tr["level"][k]); pu = np.interp(ts, ft, tr["pulse"][k]); az = np.interp(ts, ft, tr["azim"][k])
    ph = 2 * np.pi * HZ[cat] * ts
    sig = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph) + 0.12 * np.sin(5 * ph)) / 1.9
    gain = {"drop": 0.55, "object": 0.9, "wall": 1.0}[cat]
    sig *= gain * lv ** 1.2 * (0.12 + 0.88 * pu) * np.where(np.cos(az) < 0, 0.6, 1.0)
    a = (np.clip(np.sin(az) * 1.2, -1, 1) + 1) * np.pi / 4
    L += sig * np.cos(a); R += sig * np.sin(a)
mix = np.stack([L, R], 1) * (echo_share * outro)[:, None]
mix *= np.clip(ts / 0.05, 0, 1)[:, None]
mix = mix / (np.abs(mix).max() + 1e-9) * 0.85
wav = os.path.join(work, "audio.wav")
with wave.open(wav, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype(np.int16).tobytes())
dst = os.path.join(HERE, "compass_hall.mp4")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", vid, "-i", wav, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", dst], check=True)
print("wrote", dst)
