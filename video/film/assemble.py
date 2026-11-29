"""Compass demo film: assemble all acts into one 1080p60 MP4.

Usage:  python3 assemble.py                    -> out/compass_film.mp4
        PREVIEW=13.9,14.2,34.0,37.95,38.3,86,89 python3 assemble.py  -> out/still_*.png only
        ACT3=/path/to/act3.mp4 python3 assemble.py   -> use another Act 3 render
Needs ffmpeg and Python 3 with numpy, opencv-python, pillow. Act 3 is built first with ../act3/render_act3.py
(it needs the Nikos footage, which is not in the repo for his privacy).

Timeline (s):
  0.000  Act 1   hall walk (video/hall/compass_hall_short.mp4, 14.333 s, 30 fps, own sound)
 14.000  Act 2   glasses build (glasses_20s_preview.mp4, captions burned in), 0.3 s dissolve from Act 1
 34.000  Act 2b  iPhone 12 Pro bridge (iphone_bridge_clean.mp4), match cut on the round sensor
 38.000  Act 3   Nikos (act3_live_map.mp4), a circle opens from the iPhone's black
 T4      Act 4   end card, 0.5 s dissolve over the end of Act 3
"""
import os, sys, subprocess, wave, json, math
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)              # the video/ folder
sys.path.insert(0, os.path.join(HERE, "..", "act3"))
import hazard_sound

W, H, FPS, SR = 1920, 1080, 60, 48000
GROUND = np.array((5, 6, 7), np.float32)
SRC = {
    "a1": f"{REPO}/hall/compass_hall_short.mp4",
    "a2": f"{REPO}/glasses/glasses_20s_preview.mp4",
    "a2b": f"{REPO}/glasses/iphone_bridge_clean.mp4",
    "a3": os.environ.get("ACT3", os.path.join(HERE, "..", "act3", "out", "act3_live_map.mp4")),
}
def dur(p):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p],
                                capture_output=True, text=True).stdout)
D1, D2, D2B, D3 = dur(SRC["a1"]), 20.0, 4.0, dur(SRC["a3"])
T2, T2B, T3 = 14.0, 34.0, 38.0
XF1 = 0.3                      # Act 1 -> 2 dissolve
IRIS = 0.7                     # circle opening onto Act 3
XF4 = 0.5                      # Act 3 -> end card dissolve
T4 = T3 + D3 - XF4
D4 = 5.0
END = T4 + D4
NF = int(round(END * FPS))
PREVIEW = [float(x) for x in os.environ.get("PREVIEW", "").split(",") if x]
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)

F = lambda name, size: ImageFont.truetype(os.path.join(HERE, "fonts", f"Inter-{name}.ttf"), size)

def ease(a):
    a = min(max(a, 0.0), 1.0); return a * a * (3 - 2 * a)
def expo_out(a):
    a = min(max(a, 0.0), 1.0); return 1.0 if a >= 1 else 1 - 2 ** (-10 * a)

# ---------- sources ----------
class Reader:
    """Sequential 60 fps RGB reader; get(t) returns the frame at source time t (reads forward only)."""
    def __init__(self, path):
        self.p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-vf", f"fps={FPS},scale={W}:{H}",
                                   "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
        self.i, self.cur = -1, np.zeros((H, W, 3), np.uint8)
    def get(self, t):
        want = max(0, int(round(t * FPS)))
        while self.i < want:
            raw = self.p.stdout.read(W * H * 3)
            if len(raw) < W * H * 3: break
            self.cur = np.frombuffer(raw, np.uint8).reshape(H, W, 3); self.i += 1
        return self.cur
    def close(self):
        self.p.stdout.close(); self.p.kill()

def still(path, t):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(t, 0):.3f}", "-i", path, "-frames:v", "1",
                          "-vf", f"scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(H, W, 3) if len(raw) == W * H * 3 else np.zeros((H, W, 3), np.uint8)

# ---------- text ----------
def text_rgba(s, font, color):
    l, t, r, b = font.getbbox(s)
    im = Image.new("RGBA", (r + 8, b + 8), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((0, 0), s, font=font, fill=color + (255,))
    return np.array(im).astype(np.float32) / 255, font.getmetrics()[0]

def blit(fr, rgba, x, y, a=1.0, clip_w=None):
    h, w = rgba.shape[:2]
    if clip_w is not None: w = max(0, min(w, int(clip_w)))
    x, y = int(x), int(y)
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, W), min(y + h, H)
    if x1 <= x0 or y1 <= y0 or a <= 0: return
    src = rgba[y0 - y:y1 - y, x0 - x:x1 - x]
    al = src[..., 3:4] * a
    fr[y0:y1, x0:x1] = fr[y0:y1, x0:x1] * (1 - al) + src[..., :3] * 255 * al

CAP2B, CAP2B_ASC = text_rgba("Today: Compass Lite, on iPhone LiDAR", F("Medium", 44), (255, 255, 255))
CAP2B_IN, CAP2B_OUT = 1.35, 3.05          # Act 2b time; same place/style as the Act 2 captions (x 120, baseline 990)

# ---------- end card ----------
WORD, WORD_ASC = text_rgba("Compass", F("SemiBold", 104), (244, 245, 246))
TAG, _ = text_rgba("See with sound.", F("Regular", 44), (201, 205, 210))
LINE2, _ = text_rgba("Works with the white cane  ·  hazard sounds work offline", F("Regular", 30), (138, 144, 153))
MARK_R = 60
GAP = 40
LOCK_W = 2 * MARK_R + GAP + WORD.shape[1]
LX = (W - LOCK_W) / 2
MCX, MCY = LX + MARK_R, H / 2 - 40
WX = LX + 2 * MARK_R + GAP

def end_card(t):
    ss = 2
    img = np.zeros((H * ss, W * ss, 3), np.uint8); img[:] = GROUND.astype(np.uint8)
    P = lambda x, y: (int(x * ss), int(y * ss))
    # ring lands: shrinks from a wide sonar ring onto the mark (expo out), brightening
    k = expo_out(t / 0.9)
    r = MARK_R + (420 - MARK_R) * (1 - k)
    col = tuple(int(c) for c in (np.array((240, 242, 244)) * min(1, 0.25 + k)))
    cv2.circle(img, P(MCX, MCY), int(r * ss), col, int(5 * ss), cv2.LINE_AA)
    # forward wedge opens inside the ring (the dial's sensing cone)
    w = expo_out((t - 0.6) / 0.6) * 35
    if w > 0.5:
        pts = [P(MCX, MCY)] + [P(MCX + (MARK_R - 9) * math.sin(math.radians(a)), MCY - (MARK_R - 9) * math.cos(math.radians(a)))
                               for a in np.linspace(-w, w, 24)]
        over = img.copy()
        cv2.fillPoly(over, [np.array(pts, np.int32)], (90, 150, 255), cv2.LINE_AA)
        img = cv2.addWeighted(over, 0.55, img, 0.45, 0)
    if t > 0.5:
        cv2.circle(img, P(MCX, MCY), int(9 * ss), (240, 242, 244), -1, cv2.LINE_AA)
    fr = cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)
    # wordmark wipes in, then the tagline and the second line
    wipe = expo_out((t - 0.9) / 0.7)
    blit(fr, WORD, WX, MCY - WORD_ASC * 0.72, 1.0, clip_w=WORD.shape[1] * wipe)
    blit(fr, TAG, WX + 4, MCY + 50, ease((t - 1.6) / 0.5))
    blit(fr, LINE2, (W - LINE2.shape[1]) / 2, H - 170, ease((t - 2.3) / 0.5))
    fade = ease((t - (D4 - 0.45)) / 0.45)            # to black at the very end
    return fr * (1 - fade)

# ---------- compose ----------
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
RAD = np.hypot(XX - W / 2, YY - H / 2)

def compose(t, get):
    if t < T2:
        fr = get("a1", t).astype(np.float32)
    elif t < T2 + XF1:
        a = ease((t - T2) / XF1)
        fr = get("a1", t).astype(np.float32) * (1 - a) + get("a2", t - T2).astype(np.float32) * a
    elif t < T2B:
        fr = get("a2", t - T2).astype(np.float32)
    elif t < T3:
        u = t - T2B
        fr = get("a2b", u).astype(np.float32)
        a = ease((u - CAP2B_IN) / 0.25) * (1 - ease((u - (CAP2B_OUT - 0.25)) / 0.25))
        blit(fr, CAP2B, 120, 990 - CAP2B_ASC, a)
    elif t < T4:
        u = t - T3
        fr = get("a3", u).astype(np.float32)
        if u < IRIS:                                  # the LiDAR's black becomes a window onto Act 3
            r = expo_out(u / IRIS) * (math.hypot(W, H) / 2 + 20)
            m = np.clip((r - RAD) / 3.0, 0, 1)[..., None]
            fr = fr * m
    else:
        u = t - T4
        ec = end_card(u)
        if u < XF4:
            a = ease(u / XF4)
            fr = get("a3", t - T3).astype(np.float32) * (1 - a) + ec * a
        else:
            fr = ec
    return np.clip(fr, 0, 255).astype(np.uint8)

# ---------- audio ----------
def read_audio(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "2", "-ar", str(SR), "-f", "s16le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, "<i2").reshape(-1, 2).astype(np.float32) / 32768

def tap(n_len, f=220.0, pan=0.0, level=0.18):
    """A soft woody tap, like the app's touch-zone tap (VoiceSynth.swift)."""
    t = np.arange(int(0.16 * SR)) / SR
    env = np.where(t < 0.003, t / 0.003, np.exp(-(t - 0.003) / 0.045))
    ph = 2 * np.pi * f * t
    tone = (np.sin(ph) + .7 * np.sin(2 * ph) + .45 * np.sin(3 * ph) + .25 * np.sin(4 * ph)) / 2.4
    knock = np.random.default_rng(3).uniform(-1, 1, len(t)) * np.where(t < 0.005, 1 - t / 0.005, 0) * 0.25
    s = (tone + knock) * env * level
    a = (pan + 1) * np.pi / 4
    return np.stack([s * np.cos(a), s * np.sin(a)], 1).astype(np.float32)

def place(mix, clip, t0, gain=1.0):
    p = int(t0 * SR)
    if p >= len(mix): return
    n = min(len(clip), len(mix) - p)
    mix[p:p + n] += clip[:n] * gain

def db(x): return 10 ** (x / 20)

def build_audio():
    n = int(END * SR)
    mix = np.zeros((n, 2), np.float32)
    # Act 1: its own spatial beeps, faded under the dissolve
    a1 = read_audio(SRC["a1"])
    env = np.ones(len(a1), np.float32)
    i0 = int((T2 - 0.1) * SR); env[i0:] = np.linspace(1, 0, len(env) - i0) if len(env) > i0 else env[i0:]
    place(mix, a1 * env[:, None], 0.0, db(-1.5))
    # Acts 2 + 2b: a quiet bed made of the app's own wall hum, brightening on the two push-ins
    bed = hazard_sound.render([
        dict(type="wall", t0=T2 - 0.2, t1=T2 + 17.6, near0=.10, near1=.25, pan0=0, pan1=0),
        dict(type="wall", t0=T2 + 17.3, t1=T2B + 0.6, near0=.25, near1=.55, pan0=0, pan1=0),
        dict(type="wall", t0=T2B + 0.3, t1=T2B + 2.9, near0=.25, near1=.30, pan0=0, pan1=0),
        dict(type="wall", t0=T2B + 2.7, t1=T3 - 0.02, near0=.35, near1=.95, pan0=0, pan1=0),
    ], END, SR)
    i3 = int((T3 - 0.08) * SR); bed[i3:] *= 0.0          # silence exactly as the frame goes black
    place(mix, bed, 0.0, db(-31) / (np.sqrt((bed[int(T2 * SR):int(T3 * SR)] ** 2).mean()) + 1e-9))
    # one tap as each glasses part lands (beat times from video/glasses/NOTES.md)
    for bt, f, pan in [(3.15, 220, 0), (6.6, 196, 0), (10.05, 247, .2), (12.55, 220, .7), (12.65, 220, -.7),
                       (13.85, 165, .5), (14.2, 185, .5), (14.5, 208, .5), (16.9, 220, 0)]:
        place(mix, tap(0, f, pan), T2 + bt, 1.0)
    # Act 3: as delivered (voices + hazard sounds), fading out under the end card dissolve
    a3 = read_audio(SRC["a3"])
    place(mix, a3, T3, db(0.0))
    # Act 4: one tap as the ring lands on the mark, and a short hum tail
    place(mix, tap(0, 220, 0, 0.22), T4 + 0.75)
    tail = hazard_sound.render([dict(type="wall", t0=0.6, t1=4.3, near0=.25, near1=.1, pan0=0, pan1=0)], D4, SR)
    place(mix, tail / (np.abs(tail).max() + 1e-9) * db(-30), T4)
    f = int(0.45 * SR); mix[-f:] *= np.linspace(1, 0, f)[:, None]
    path = os.path.join(OUT, "film_mix_raw.wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(mix / max(1.0, np.abs(mix).max() / 0.95), -1, 1) * 32767).astype("<i2").tobytes())
    return path

def loudnorm(src, dst):
    m = subprocess.run(["ffmpeg", "-hide_banner", "-i", src, "-af", "loudnorm=I=-15:TP=-1.5:LRA=11:print_format=json",
                        "-f", "null", "-"], capture_output=True, text=True).stderr
    j = json.loads(m[m.rindex("{"):m.rindex("}") + 1])
    af = (f"loudnorm=I=-15:TP=-1.5:LRA=11:measured_I={j['input_i']}:measured_TP={j['input_tp']}:"
          f"measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af", af, "-ar", str(SR), dst], check=True)

# ---------- main ----------
if PREVIEW:
    for t in PREVIEW:
        def get(k, u): return still(SRC[k], u)
        Image.fromarray(compose(t, get)).save(os.path.join(OUT, f"still_{t:06.2f}.png"))
    print("stills", PREVIEW, "END", round(END, 3))
    raise SystemExit

print(f"acts: A1 {D1:.3f}  A2 {D2}  A2b {D2B}  A3 {D3:.3f}  A4 {D4}  -> {END:.3f} s, {NF} frames", flush=True)
raw = build_audio()
norm = os.path.join(OUT, "film_mix.wav"); loudnorm(raw, norm)
vid = os.path.join(OUT, "film_video.mp4")
enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                        "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p",
                        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", vid], stdin=subprocess.PIPE)
readers = {}
def get(k, u):
    if k not in readers: readers[k] = Reader(SRC[k])
    return readers[k].get(u)
done = set()
for f in range(NF):
    t = f / FPS
    for k, until in (("a1", T2 + XF1), ("a2", T2B), ("a2b", T3), ("a3", T3 + D3)):
        if k in readers and t > until and k not in done:
            readers[k].close(); done.add(k)
    enc.stdin.write(compose(t, get).tobytes())
    if f % 600 == 0: print(f"frame {f}/{NF}", flush=True)
enc.stdin.close(); enc.wait()
final = os.path.join(OUT, "compass_film.mp4")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", vid, "-i", norm, "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
                "-shortest", "-movflags", "+faststart", final], check=True)
print("DONE", final, round(END, 3), "s")
